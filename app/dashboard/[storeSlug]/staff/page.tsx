import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { Crud } from '@/components/crud';
import { redirect } from 'next/navigation';
import { SettingsNav } from '@/components/settings-nav';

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
  const invited = items.filter((s) => s.status === 'invited').length;
  const active = items.filter((s) => s.status === 'active').length;
  const suspended = items.filter((s) => s.status === 'suspended').length;
  const expired = items.filter((s) => s.status === 'expired').length;
  const fmtDate = (v: any) => (v ? new Date(v).toLocaleDateString() : '—');
  const rows = plain.map((s: any) => ({ ...s,
    inviteExpiresAt: s.status === 'invited' ? fmtDate(s.inviteExpiresAt) : '—',
    lastActiveAt: fmtDate(s.lastActiveAt) }));

  // The staff API only lets the owner/admin invite, edit or remove staff
  // (plain 'staff' gets 403), so don't show those controls to plain staff.
  const canManage = ctx.role === 'owner' || ctx.role === 'admin';

  return (
    <div>
      <h1>Staff</h1>
      <SettingsNav slug={storeSlug} />
      <p className="muted" style={{ maxWidth: 640 }}>
        Invite teammates by email — invites expire after 7 days; invite again
        to resend. They join by signing up or logging in with that same email.
        Owner &gt; <span className="pill">admin</span> &gt;{' '}
        <span className="pill">staff</span>: admins manage staff, settings,
        theme, gift cards and apps; only the owner manages admins; staff
        fulfil orders and draft content.
      </p>
      {items.length > 0 && (
        <p className="muted" aria-live="polite">
          {active} active · {invited} invited{suspended ? ` · ${suspended} suspended` : ''}{expired ? ` · ${expired} expired` : ''}
        </p>
      )}
      {!canManage && (
        <p className="muted">
          You can view the team here. Only the store owner or an admin can
          invite, change roles, or remove staff.
        </p>
      )}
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
        fields={
          canManage
            ? [
                { key: 'email', label: 'Email', type: 'email', placeholder: 'teammate@example.com' },
                { key: 'role', label: 'Role', type: 'select',
                  options: ctx.role === 'owner' ? ['admin', 'staff'] : ['staff'] },
                { key: 'status', label: 'Status', type: 'select',
                  options: ['invited', 'active', 'suspended'] },
              ]
            : []
        }
        addLabel="Invite staff"
        readOnly={!canManage}
      />
    </div>
  );
}
