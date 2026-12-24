import {requireOwner} from '@/lib/auth';
import {SettingsHub} from '@/components/settings-hub';

export const dynamic = 'force-dynamic';

export default async function Page() {
  await requireOwner(); // layout already redirects non-owners
  return (
    <div>
      <h1>Settings</h1>
      <p className="muted">Har integration yahin se set karein.</p>
      <SettingsHub />
    </div>
  );
}
