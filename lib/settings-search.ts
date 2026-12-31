// Settings search (FEATURE-PARITY #17 F14): every whitespace-separated
// token must appear somewhere in the label/keywords, in any order —
// "bank account", "account bank" and "free shipping" all match, where a
// single substring check missed reordered words.
// dec29-next53: first-time sellers type whole Roman sentences ("bank
// account wala", "otp code nahi aa raha", "paisa kab milega") — every
// filler word used to veto the match and the tab list went empty.
// Filler words are dropped (unless the whole query is filler) and a few
// Roman words expand to the English keywords the tabs actually carry.
// dec29-next68: more whole sentences still emptied the list —
// "bank account mein paisa kab milega" (mein), "cash on delivery"
// (on; cash+delivery live on different tabs), "mera phone number
// change karna hai" (change), "paisa wapis chahiye" (wapis),
// "password bhool gaya hoon" (hoon), and any trailing punctuation
// ("bank,"). Verbs/fillers drop; Roman nouns expand to tab keywords.
const FILLER = new Set(('wala wali wale ka ki ke ko hai hain nahi na aa raha rahi gaya gayi kab kitne kitna kaise kahan ' +
  'mera meri mujhe chahiye karein karo karna please the a an to for my i me how do does is are can not no ' +
  'mujhay bhai yar zara thoda mein par se bhi aur on in at of with from hoon hun tha thi ja jata jati ' +
  'change badalna badlo update set lagana lagao dalna daalo add kar dein dena lena walaa chahye').split(' '));
const SYNONYMS: Record<string, string[]> = {
  bhool: ['bhool', 'forgot', 'reset'],
  milega: ['milega', 'milegi', 'payout', 'refund'],
  milegi: ['milegi', 'payout', 'refund'],
  charges: ['charges', 'fee', 'rates'],
  code: ['code', 'otp'],
  paisa: ['paisa', 'money', 'payment'],
  paisay: ['paisay', 'paisa', 'money', 'payment'],
  paise: ['paise', 'paisa', 'money', 'payment'],
  bhejna: ['bhejna', 'sender', 'mail'],
  band: ['band', 'pause', 'close'],
  wapis: ['wapis', 'wapsi', 'refund', 'return'],
  wapsi: ['wapsi', 'wapis', 'refund', 'return'],
  // cash stays literal: cash->cod landed "cash on delivery" on Markets
  // (its keywords carry cod) before Payments, where COD is set.
  delivery: ['delivery', 'cod', 'shipping', 'courier'],
  dukaan: ['dukaan', 'store', 'general'],
  website: ['website', 'domain'],
  muft: ['muft', 'free'],
  qeemat: ['qeemat', 'price'],
  number: ['number', 'phone'],
};
export function matchesSettingsQuery(haystack: string, query: string): boolean {
  const all = query.trim().toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const tokens = all.filter((t) => !FILLER.has(t));
  const use = tokens.length ? tokens : all;
  if (!use.length) return true;
  const hay = haystack.toLowerCase();
  // dec30-next78: SYNONYMS['constructor'] is a function; .some crashed
  // settings search on that token. Own synonyms only.
  return use.every((t) => (Object.prototype.hasOwnProperty.call(SYNONYMS, t) ? SYNONYMS[t] : [t]).some((alt) => hay.includes(alt)));
}

// Ranking for "first match" (Enter target): a tab whose LABEL carries
// the word beats one that only mentions it in keywords — owner
// "password" landed on Email / OTP (keyword "app password") instead of
// My password. Exact keyword token beats a substring inside another
// word ("pay" in payfast). Ties keep the nav order.
export function settingsQueryScore(label: string, keywords: string, query: string): number {
  const all = query.trim().toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const tokens = all.filter((t) => !FILLER.has(t));
  const use = tokens.length ? tokens : all;
  if (!use.length) return 0;
  const labelWords = label.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const keyWords = keywords.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let score = 0;
  for (const t of use) {
    const alts = Object.prototype.hasOwnProperty.call(SYNONYMS, t) ? SYNONYMS[t] : [t];
    if (alts.some((a) => labelWords.includes(a))) score += 4;
    else if (alts.some((a) => label.toLowerCase().includes(a))) score += 3;
    else if (alts.some((a) => keyWords.includes(a))) score += 2;
    else if (alts.some((a) => keywords.toLowerCase().includes(a))) score += 1;
  }
  return score;
}
