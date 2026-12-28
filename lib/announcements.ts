import { prisma } from './prisma';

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
  try { const p = new URL(u);
    // Loopback strands the seller on their own machine / probes local
    // services from the platform domain; userinfo disguises the host.
    // Same set as redirects/delivery gates (next32).
    const h = p.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    const local = h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '::'
      || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h) || /^0\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
    return p.protocol === 'https:' && !!h && !local && !p.username && !p.password ? u.slice(0, 500) : ''; }
  catch { return ''; }
}
export function normalizeMeta(input: Partial<AnnouncementMeta> | any): AnnouncementMeta {
  const iso = (v: any) => { const d = v ? new Date(v) : null; return d && !isNaN(d.getTime()) ? d.toISOString() : ''; };
  return {
    level: LEVELS.includes(input?.level) ? input.level : 'info',
    audience: AUDIENCES.includes(input?.audience) ? input.audience : 'all',
    linkUrl: safeLink(input?.linkUrl || ''),
    linkLabel: String(input?.linkLabel || '').trim().slice(0, 60),
    pinned: !!input?.pinned,
    startsAt: iso(input?.startsAt),
    expiresAt: iso(input?.expiresAt),
  };
}
export function serializeBody(body: string, meta: AnnouncementMeta): string {
  return `${MARKER}${JSON.stringify(normalizeMeta(meta))}]]\n${String(body || '').trim()}`.slice(0, 5000);
}
export function parseAnnouncement(row: { id: string; title: string; body: string; active: boolean; createdAt: Date | string }): AnnouncementView {
  let meta = { ...defaultMeta }; let body = row.body || '';
  if (body.startsWith(MARKER)) {
    const end = body.indexOf(']]');
    if (end > 0) {
      try { meta = normalizeMeta(JSON.parse(body.slice(MARKER.length, end))); } catch { /* keep defaults */ }
      body = body.slice(end + 2).replace(/^\n/, '');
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
