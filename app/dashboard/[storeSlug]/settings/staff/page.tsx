// Staff lives INSIDE the Settings shell (left tabs stay visible) —
// clicking Staff no longer exits Settings. Legacy /staff redirects here.
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { Crud } from '@/components/crud';
import { StaffGuardrails } from '@/components/staff-guardrails';
import { redirect } from 'next/navigation';
import { isInviteExpired } from '@/lib/staff-roles';

export const dynamic = 'force-dynamic';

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
  const expired = items.filter((s) => s.status === 'expired' || isInviteExpired(s as any)).length;
  const invited = items.filter((s) => s.status === 'invited' && !isInviteExpired(s as any)).length;
  const active = items.filter((s) => s.status === 'active').length;
  const suspended = items.filter((s) => s.status === 'suspended').length;
  const fmtDate = (v: any) => (v ? new Date(v).toLocaleDateString() : '—');
  const rows = plain.map((s: any) => ({ ...s,
    inviteExpiresAt: s.status === 'invited' ? fmtDate(s.inviteExpiresAt) : '—',
    lastActiveAt: fmtDate(s.lastActiveAt) }));

  return (
    <div>
      <h1>Staff</h1>
      
      <p className="muted">Invite by email (expires in 48 hours). Owner &gt; admin &gt; staff.</p>
      {items.length > 0 && (
        <p className="muted" aria-live="polite">
          {active} active · {invited} invited{suspended ? ` · ${suspended} suspended` : ''}{expired ? ` · ${expired} expired` : ''}
        </p>
      )}
      <StaffGuardrails slug={storeSlug} myRole={ctx.role} rows={plain.map((s: any) => ({ id: s.id, email: s.email, role: s.role, status: s.status, inviteExpiresAt: s.inviteExpiresAt }))} />
      <Crud
        slug={storeSlug}
        resource="staff"
        items={rows}
        columns={[
          { key: 'email', label: 'Email' },
          { key: 'role', label: 'Role' },
          { key: 'status', label: 'Status' },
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
        addLabel="Invite staff"
        hideDelete
      />
    </div>
  );
}
