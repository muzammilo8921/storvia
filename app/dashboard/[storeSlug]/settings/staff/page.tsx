// Staff lives INSIDE the Settings shell (left tabs stay visible) —
// clicking Staff no longer exits Settings. Legacy /staff redirects here.
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { Crud } from '@/components/crud';
import { StaffGuardrails } from '@/components/staff-guardrails';
import { redirect } from 'next/navigation';
import { staffEditActions, staffRoleLabel, staffRowState, staffStatusLabel } from '@/components/staff-actions';
import { parseStaffRole } from '@/lib/staff-roles';
import { panelDate } from '@/components/panel-date';
import { parseJSON } from '@/lib/utils';
import { normalizeTimezone } from '@/lib/analytics-insights';

export const dynamic = 'force-dynamic';
export const metadata={title:'Staff'}; // dec30-next99 own tab title (was layout default)

export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx || ctx.role === 'staff') redirect(`/dashboard/${storeSlug}`);
  const sid = ctx.store.id;

  const items = await prisma.staff.findMany({
    where: { storeId: sid },
    orderBy: { createdAt: 'asc' },
  });
  const plain = JSON.parse(JSON.stringify(items));
  // dec31-next144: counts use the same classifier as the pills —
  // corrupt-role/expired/suspendedAt rows were counted active/invited.
  const states = plain.map((s: any) => staffRowState(s));
  const expired = states.filter((x: string) => x === 'expired').length;
  const invited = plain.filter((s: any, ix: number) => states[ix] === 'invited' && parseStaffRole(s.role)).length;
  const active = plain.filter((s: any, ix: number) => states[ix] === 'active' && parseStaffRole(s.role)).length;
  const suspended = states.filter((x: string) => x === 'suspended').length;
  const needsFixing = plain.filter((s: any, ix: number) => !parseStaffRole(s.role) || states[ix] === 'unknown').length;
  const tz = normalizeTimezone(parseJSON<any>(ctx.store.settings, {}).timezone);
  const fmtDate = (v: any) => panelDate(v, tz);
  // dec31-next141: Edit offered an editable email the PATCH allowlist
  // (role/status) silently drops — a changed email then failed Crud's
  // echo check as a false "could not be confirmed" while the role had
  // saved — and Edit showed on the actor's own row and, for admins,
  // on admin/corrupt rows the API 403s. Edit is now Change role
  // (readonly email) only where a real role change can save.
  const editActions = staffEditActions(plain, ctx.role, ctx.user.email);
  const rows = plain.map((s: any, ix: number) => ({ ...s,
    roleLabel: staffRoleLabel(s.role),
    statusLabel: staffStatusLabel(s),
    inviteExpiresAt: staffRowState(s) === 'invited' || staffRowState(s) === 'expired' ? fmtDate(s.inviteExpiresAt) : '—',
    lastActiveAt: fmtDate(s.lastActiveAt),
    __canEdit: editActions[ix].canEdit,
    __actionNote: editActions[ix].note }));

  return (
    <div>
      <h1>Staff</h1>
      
      <p className="muted">Invite by email (expires in 48 hours). Owner &gt; admin &gt; staff.</p>
      {items.length > 0 && (
        <p className="muted" aria-live="polite">
          {active} active · {invited} invited{suspended ? ` · ${suspended} suspended` : ''}{expired ? ` · ${expired} expired` : ''}{needsFixing ? ` · ${needsFixing} need fixing` : ''}
        </p>
      )}
      <StaffGuardrails slug={storeSlug} myRole={ctx.role} myEmail={ctx.user.email} rows={plain.map((s: any) => ({ id: s.id, email: s.email, role: s.role, status: s.status, suspendedAt: s.suspendedAt, inviteExpiresAt: s.inviteExpiresAt }))} />
      <Crud
        slug={storeSlug}
        resource="staff"
        items={rows}
        columns={[
          { key: 'email', label: 'Email' },
          { key: 'roleLabel', label: 'Role' },
          { key: 'statusLabel', label: 'Status' },
          { key: 'inviteExpiresAt', label: 'Invite expires' },
          { key: 'lastActiveAt', label: 'Last active' },
        ]}
        fields={[
                { key: 'email', label: 'Email', type: 'email', placeholder: 'teammate@example.com' },
                { key: 'role', label: 'Role', type: 'select',
                  options: ctx.role === 'owner' ? ['admin', 'staff'] : ['staff'] },
                // No Status field: invites always start 'invited' (48h);
                // suspend/remove live in the sharing card above.
              ]}
        editFields={[
                { key: 'email', label: 'Email (cannot change)', type: 'readonly' },
                // Staff first: a corrupt stored role clamps to the
                // first option (next140), and repair must default to
                // least privilege, never silently pre-pick admin.
                { key: 'role', label: 'Role', type: 'select', options: ['staff', 'admin'] },
              ]}
        editLabel="Change role"
        addLabel="Invite staff"
        staffInviteCreate
        createNote="They are not staff yet — access starts when they sign in with this email within 48 hours. Inviting someone already listed resets them to invited."
        hideDelete
      />
    </div>
  );
}
