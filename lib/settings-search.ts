// Settings search (FEATURE-PARITY #17 F14): every whitespace-separated
// token must appear somewhere in the label/keywords, in any order —
// "bank account", "account bank" and "free shipping" all match, where a
// single substring check missed reordered words.
// dec29-next53: first-time sellers type whole Roman sentences ("bank
// account wala", "otp code nahi aa raha", "paisa kab milega") — every
// filler word used to veto the match and the tab list went empty.
// Filler words are dropped (unless the whole query is filler) and a few
// Roman words expand to the English keywords the tabs actually carry.
const FILLER = new Set(('wala wali wale ka ki ke ko hai hain nahi na aa raha rahi gaya gayi kab kitne kitna kaise kahan ' +
  'mera meri mujhe chahiye karein karo karna please the a an to for my i me how do does is are can not no ' +
  'mujhay bhai yar zara thoda').split(' '));
const SYNONYMS: Record<string, string[]> = {
  bhool: ['bhool', 'forgot', 'reset'],
  milega: ['milega', 'payout', 'refund'],
  charges: ['charges', 'fee', 'rates'],
  code: ['code', 'otp'],
  paisa: ['paisa', 'money', 'payment'],
  bhejna: ['bhejna', 'sender', 'mail'],
  band: ['band', 'pause', 'close'],
};
export function matchesSettingsQuery(haystack: string, query: string): boolean {
  const all = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const tokens = all.filter((t) => !FILLER.has(t));
  const use = tokens.length ? tokens : all;
  if (!use.length) return true;
  const hay = haystack.toLowerCase();
  return use.every((t) => (SYNONYMS[t] || [t]).some((alt) => hay.includes(alt)));
}
