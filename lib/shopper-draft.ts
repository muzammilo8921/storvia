// dec30-next93: checkout draft save hota tha, lekin lamba review /
// return tafseel likhne ke baad call aa jaye, WhatsApp switch ho ya
// browser tab reload kar de to likha hua gum ho jata tha — shopper
// dobara nahi likhta, review/request hi reh jati thi. Ye helper un
// lambay forms ka draft is phone par rakhta hai: 7 din had (shared
// phone par purana na rahe), corrupt/expired khamoshi se saaf, email
// kabhi save nahi hota (caller email field draft mein daalta hi nahi).
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

export function loadShopperDraft<T extends Record<string, unknown>>(
  key: string,
  clean: (raw: any) => T | null,
): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw);
    const at = Number(d?.at);
    if (!d || typeof d !== 'object' || !Number.isFinite(at) || at <= 0
      || Date.now() - at > MAX_AGE_MS || at - Date.now() > 5 * 60 * 1000) {
      try { localStorage.removeItem(key); } catch {}
      return null;
    }
    const form = clean(d.form);
    if (!form || !Object.values(form).some(v =>
      (typeof v === 'string' && v.trim())
      || (v && typeof v === 'object' && Object.keys(v as object).length))) {
      try { localStorage.removeItem(key); } catch {}
      return null;
    }
    return form;
  } catch {
    try { localStorage.removeItem(key); } catch {}
    return null;
  }
}

/** true = draft is phone par save ho gaya (verify karke). */
export function saveShopperDraft(key: string, form: Record<string, unknown>): boolean {
  try {
    const v = JSON.stringify({ at: Date.now(), form });
    localStorage.setItem(key, v);
    return localStorage.getItem(key) === v;
  } catch { return false; }
}

/** true = draft saaf ho gaya (ya tha hi nahi). */
export function clearShopperDraft(key: string): boolean {
  try {
    localStorage.removeItem(key);
    return !localStorage.getItem(key);
  } catch { return false; }
}

export const draftText = (v: unknown, cap: number): string =>
  typeof v === 'string' ? v.slice(0, cap) : '';

/** dec30-next102: sign out / account delete ke baad is phone par naam,
 *  number, address wala draft reh jata tha — shared phone par agla banda
 *  checkout kholta to purane bande ki details wapas aa jati thi, delete
 *  ke "personal details mit gayi" ke baad bhi. Sirf personal drafts
 *  saaf karein: checkout draft, cart note, review/return drafts,
 *  back-in-stock nishan. Cart ki cheezein, wishlist, recently-viewed
 *  aur pending-order guard (duplicate rokta hai) mehfooz rehte hain.
 *  true = sab saaf ho gaya (verify karke). */
export function clearShopperPersonalDrafts(slug: string): boolean {
  try {
    const exact = [
      `storvia-checkout-draft-${slug}`,
      `storvia-cart-note-${slug}`,
    ];
    const prefixes = [
      `storvia-review-draft-${slug}-`,
      `storvia-return-draft-${slug}-`,
      `storvia-bis-${slug}-`,
    ];
    const keys: string[] = [...exact];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && prefixes.some(p => k.startsWith(p))) keys.push(k);
    }
    keys.forEach(k => localStorage.removeItem(k));
    // Khula checkout tab apni purani form state pagehide par dobara
    // save kar deta tha — usay bhi khabar dein ke details saaf hui hain
    // (doosri tab ko storage event milta hai, ye wali tab ko ye).
    try {
      window.dispatchEvent(new CustomEvent('storvia-personal-cleared', { detail: { slug } }));
    } catch {}
    return keys.every(k => !localStorage.getItem(k));
  } catch { return false; }
}
