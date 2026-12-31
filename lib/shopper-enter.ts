// dec30-next88: checkout/return/review form mein kisi bhi input par
// Enter (mobile keyboard ka return/go) poora form bhej deta tha —
// tip ya landmark likh kar Enter dabate hi COD order ban jata tha,
// return quantity par request chali jati thi. Ye form sirf apne
// button se bhejein; textarea mein Enter nayi line hi rahe, button
// par Enter button hi dabaye. Code/loyalty box apna Enter khud
// sambhalte hain (apply), ye guard unhein nahi rokta.
// dec30-next97: IME (Urdu/Japanese/Chinese keyboard) par lafz pakka
// karne wala Enter/Arrow/Escape candidate ke liye hota hai, page ke
// liye nahi — search usi Enter par navigate kar jati, code/loyalty/
// gift aadha code apply kar dete, checkout/review/return mein
// preventDefault candidate confirmation kha jata tha. Panels mein
// ye guard next85 se tha, shopper side reh gaya tha.
export function isImeKey(e: {
  nativeEvent?: { isComposing?: boolean } | null;
  keyCode?: number;
}): boolean {
  return !!e.nativeEvent?.isComposing || e.keyCode === 229;
}
export function blockEnterSubmit(e: {
  key: string;
  target: EventTarget | null;
  preventDefault: () => void;
  nativeEvent?: { isComposing?: boolean } | null;
  keyCode?: number;
}) {
  if (isImeKey(e)) return; // candidate pakka ho, form nahi bhejta
  if (e.key !== 'Enter') return;
  const t = e.target as (HTMLElement & { type?: string }) | null;
  if (!t || t.tagName !== 'INPUT') return;
  if (['submit', 'button', 'reset', 'image'].includes(String(t.type || ''))) return;
  e.preventDefault();
}
