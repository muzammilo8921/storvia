import {redirect} from 'next/navigation';
// Old integrations hub removed: features live in Settings > Features.
export default function Page(){redirect('/owner/settings?tab=features');}
