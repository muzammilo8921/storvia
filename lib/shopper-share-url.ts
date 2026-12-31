/* dec31-next129: share/chat link mein poora page URL jata tha.
   Confirmation (?order=&proof=), recover/unsubscribe/
   confirm-subscription (?t=/token=), checkout (?discount=),
   track (?order=) par WhatsApp "Chat shuru karein" ka prefilled
   message seller ko wohi khaas link bhej deta tha jis par page
   par likha hai "ye link kisi aur ko na bhejein" — proof/token
   replay ho sakta tha. Product share par bhi fbclid/utm aur koi
   bhi query saath jati thi. Ab sirf origin + pathname jata hai
   (discount code path mein hota hai, woh hissa bhi hata diya);
   product share par sirf saaf variant id reh sakta hai. */
export function shopperShareUrl(href: unknown, keepVariant = false): string {
  try {
    const u = new URL(String(href ?? ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const segs = u.pathname.split('/');
    const di = segs.findIndex((s) => s.toLowerCase() === 'discount');
    if (di >= 0 && segs[di + 1]) segs.length = di + 1; // code path se aagay kuch nahi
    const path = segs.join('/').replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';
    let out = u.origin + path;
    if (keepVariant) {
      const v = u.searchParams.get('variant') || '';
      if (/^[A-Za-z0-9_-]{1,64}$/.test(v)) out += `?variant=${v}`;
    }
    return out;
  } catch { return ''; }
}
