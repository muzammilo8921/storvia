import { SettingsLoading } from '../../../../components/loading';
// Inside the settings layout (real tab rail already on screen):
// content-only skeleton, exact card shape, 200ms crossfade.
export default function Loading() { return <SettingsLoading rail={false} />; }
