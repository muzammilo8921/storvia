import { prisma } from './prisma';
import { isPublicHttpUrl } from './url-guard';

// Owner announcements. The Announcement table only has title/body/active, so
// richer metadata (level, audience, CTA link, pin, schedule) is stored as a
// single machine-readable first line of `body` and stripped before display.
// Legacy rows without the marker parse with safe defaults, so no DB migration
// is needed and old announcements keep working.
export type AnnouncementLevel = 'info' | 'success' | 'warning' | 'critical';
export type AnnouncementAudience = 'all' | 'sellers' | 'owner';
export interface AnnouncementMeta {
  level: AnnouncementLevel;
  audience: AnnouncementAudience;
  linkUrl: string;
  linkLabel: string;
  pinned: boolean;
  startsAt: string; // ISO or ''
  expiresAt: string; // ISO or ''
}
export interface AnnouncementView extends AnnouncementMeta {
  id: string;
  title: string;
  body: string;
  active: boolean;
  createdAt: string;
}
export const defaultMeta: AnnouncementMeta = {
  level: 'info', audience: 'all', linkUrl: '', linkLabel: '',
  pinned: false, startsAt: '', expiresAt: '',
};
const MARKER = '[[storvia-announcement:';
const LEVELS: AnnouncementLevel[] = ['info', 'success', 'warning', 'critical'];
const AUDIENCES: AnnouncementAudience[] = ['all', 'sellers', 'owner'];

/** Only internal paths and https links may be used as an announcement CTA. */
export function safeLink(url: string): string {
  const u = String(url || '').trim();
  if (!u) return '';
  if (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/\\') && !/[\u0000-\u0020\u007f\\]/.test(u)) return u.slice(0, 500);
  // Shared guard: also catches mapped-IPv6 loopback ([::ffff:7f00:1])
  // and integer/hex IPv4 forms the inline set here missed (next36).
  return isPublicHttpUrl(u,{httpsOnly:true}) ? u.slice(0, 500) : '';
}
export function normalizeMeta(input: Partial<AnnouncementMeta> | any): AnnouncementMeta {
  // String dates only: new Date(true|[]) is the epoch, which made a
  // scheduled announcement live instantly (and pinned:"false" pin).
  const iso = (v: any) => { const d = typeof v === 'string' && v ? new Date(v) : null; return d && !isNaN(d.getTime()) ? d.toISOString() : ''; };
  return {
    level: LEVELS.includes(input?.level) ? input.level : 'info',
    audience: AUDIENCES.includes(input?.audience) ? input.audience : 'all',
    linkUrl: safeLink(input?.linkUrl || ''),
    linkLabel: String(input?.linkLabel || '').trim().slice(0, 60),
    pinned: input?.pinned === true || input?.pinned === 'true' || input?.pinned === 1,
    startsAt: iso(input?.startsAt),
    expiresAt: iso(input?.expiresAt),
  };
}
export function serializeBody(body: string, meta: AnnouncementMeta): string {
  return `${MARKER}${JSON.stringify(normalizeMeta(meta))}]]\n${String(body || '').trim()}`.slice(0, 5000);
}
export function parseAnnouncement(row: { id: string; title: string; body: string; active: boolean; createdAt: Date | string }): AnnouncementView {
  let meta = { ...defaultMeta }; let body = row.body || '';
  let corruptMeta = false;
  if (body.startsWith(MARKER)) {
    const end = body.indexOf(']]');
    if (end > 0) {
      // Corrupt meta must not read as defaults (next45): audience
      // 'all' leaked owner/seller-only announcements to everyone and
      // empty expiry resurrected expired ones. Fail closed: owner
      // audience + already expired, so isLive() is false for every
      // viewer; the owner list still shows the row for repair.
      // Legacy rows with NO marker keep the safe defaults above.
      try {
        const parsed = JSON.parse(body.slice(MARKER.length, end));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('meta');
        meta = normalizeMeta(parsed);
        // Present-but-invalid audience/schedule fields are the same
        // leak in miniature: normalizeMeta widened unknown audience
        // to 'all' and dropped unparseable expiry to '' (never).
        if (parsed.audience !== undefined && !AUDIENCES.includes(parsed.audience)) corruptMeta = true;
        if (parsed.expiresAt && (typeof parsed.expiresAt !== 'string' || isNaN(new Date(parsed.expiresAt).getTime()))) corruptMeta = true;
        if (parsed.startsAt && (typeof parsed.startsAt !== 'string' || isNaN(new Date(parsed.startsAt).getTime()))) corruptMeta = true;
      } catch { corruptMeta = true; }
      if (corruptMeta) meta = { ...defaultMeta, audience: 'owner', expiresAt: new Date(0).toISOString() };
      body = body.slice(end + 2).replace(/^\n/, '');
    } else {
      // Marker with no terminator: meta is unreadable, same fail-closed.
      meta = { ...defaultMeta, audience: 'owner', expiresAt: new Date(0).toISOString() };
    }
  }
  return {
    ...meta, id: row.id, title: row.title, body: body.trim(), active: row.active,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}
export function isLive(a: AnnouncementView, now = new Date()): boolean {
  if (!a.active) return false;
  if (a.startsAt && new Date(a.startsAt) > now) return false;
  if (a.expiresAt && new Date(a.expiresAt) <= now) return false;
  return true;
}
/**
 * Announcements a given signed-in user should see right now: active, inside
 * their schedule window, matching audience, pinned first then newest.
 * Also surfaces the owner Settings "announcementBar" text (previously saved
 * but never rendered anywhere) as a synthetic pinned info banner.
 */
export async function getVisibleAnnouncements(
  viewer: { isOwner?: boolean; hasStore?: boolean } = {}, limit = 3,
): Promise<AnnouncementView[]> {
  const [rows, bar] = await Promise.all([
    prisma.announcement.findMany({ where: { active: true }, orderBy: { createdAt: 'desc' }, take: 50 }).catch(() => [] as any[]),
    prisma.platformSetting.findUnique({ where: { key: 'announcementBar' } }).catch(() => null),
  ]);
  const now = new Date();
  const visible = rows.map(parseAnnouncement).filter(a => isLive(a, now)).filter(a =>
    a.audience === 'all' ||
    (a.audience === 'sellers' && !!viewer.hasStore) ||
    (a.audience === 'owner' && !!viewer.isOwner));
  visible.sort((x, y) => Number(y.pinned) - Number(x.pinned) || +new Date(y.createdAt) - +new Date(x.createdAt));
  const out = visible.slice(0, limit);
  const barText = (bar?.value || '').trim();
  if (barText) out.unshift({
    ...defaultMeta, pinned: true, id: 'platform-announcement-bar',
    title: barText, body: '', active: true, createdAt: now.toISOString(),
  });
  return out;
}
export async function listAnnouncements(): Promise<AnnouncementView[]> {
  const rows = await prisma.announcement.findMany({ orderBy: { createdAt: 'desc' } });
  return rows.map(parseAnnouncement);
}
