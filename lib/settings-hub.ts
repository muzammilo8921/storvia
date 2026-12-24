// Removed Dec 24: the integrations key hub no longer stores settings.
// Features live in lib/features-catalog.ts; real settings stay in their
// own modules (owner-settings, platform-mail, billing, store-settings).
export async function getHubSetting(){return undefined;}
export const hubOn=async()=>false;
