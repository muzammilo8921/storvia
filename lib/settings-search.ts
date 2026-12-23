// Settings search (FEATURE-PARITY #17 F14): every whitespace-separated
// token must appear somewhere in the label/keywords, in any order —
// "bank account", "account bank" and "free shipping" all match, where a
// single substring check missed reordered words.
export function matchesSettingsQuery(haystack: string, query: string): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const hay = haystack.toLowerCase();
  return tokens.every((t) => hay.includes(t));
}
