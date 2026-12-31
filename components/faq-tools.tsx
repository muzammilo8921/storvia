'use client';
/** FAQ enhancer island: wires search/filter/copy-link/hash-open onto the
 * server-rendered FAQ list by reading the DOM. It imports no Q&A copy,
 * so questions/answers exist once in the page (no duplicate text layer
 * in a client bundle), and the list works before/without JS. */
import { useEffect } from 'react';

export function FaqTools({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>('[data-faq-item]')];
    const search = root.querySelector<HTMLInputElement>('[data-faq-search]');
    const select = root.querySelector<HTMLSelectElement>('[data-faq-cat]');
    const count = root.querySelector<HTMLElement>('[data-faq-count]');
    const empty = root.querySelector<HTMLElement>('[data-faq-empty]');
    const still = root.querySelector<HTMLElement>('[data-faq-still]');

    const apply = () => {
      // Typed "1499" must match printed "1,499" (and vice versa).
      const q = (search?.value ?? '').trim().toLowerCase().replace(/(\d),(\d)/g, '$1$2');
      // Word-by-word, not exact phrase: "free month" / "pay plan" must
      // match answers that never contain that exact phrase. Stopwords
      // dropped and a trailing s stemmed, like support search:
      // "prices" / "how do I pay" must not return zero questions.
      const stop = new Set(['how', 'do', 'does', 'i', 'my', 'the', 'a', 'an', 'to', 'can', 'is', 'what', 'why', 'me', 'for', 'on', 'in', 'of',
        // Roman Urdu glue words: "band karna hai" / "sasta wala plan" must match on the content word.
        'hai', 'ho', 'gaya', 'gayi', 'karna', 'karo', 'kar', 'ki', 'ka', 'ke', 'ko', 'se', 'mein', 'par', 'bhi', 'wala', 'wali', 'me', 'kya', 'kaise', 'mujhe', 'mera', 'meri', 'chahiye', 'hain', 'hoga', 'hogi', 'hua', 'hui', 'raha', 'rahi', 'lena', 'leni', 'dena', 'deni', 'pas', 'paas', 'aur', 'ya', 'nahi', 'nahin', 'abhi', 'phir', 'sirf', 'koi', 'kuch', 'sab', 'banana', 'banani', 'lagana', 'lagani', 'lagao', 'chalani', 'chalana', 'karni', 'karne', 'de', 'le', 'lo', 'ga', 'gi', 'ge', 'tha', 'thi', 'ne', 'liye', 'sath','ha','hun',
        // Urdu-script glue words, same job as the Roman list above:
        // "دکان کیسے بناؤں" must match on دکان/بناؤں, not dead-end.
        'کیسے', 'ہے', 'کیا', 'میں', 'کو', 'سے', 'کا', 'کی', 'کے', 'ہوں', 'چاہیے', 'ملے', 'گا', 'گی', 'ہیں', 'ہو', 'کر', 'پر', 'بھی', 'اور', 'یا', 'نہیں', 'ابھی', 'پھر', 'صرف', 'کوئی', 'کچھ', 'سب', 'لیے', 'نے', 'تو']);
      // Urdu script (قیمت) is a word, not punctuation.
      const words = q.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1 && !stop.has(w))
        .map(w => w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
      const cat = select?.value ?? 'All';
      // dec27-next17: natural queries ("code not received") matched no
      // single answer word-for-word and dead-ended at "No questions
      // match", while support search found them. All-word hits win;
      // otherwise fall back to best partial matches (like support).
      // Short words match whole-word (optional plural s): "pro" must
      // not hit "products", "rate" must not hit "separate".
      const hit = (text: string, w: string) => w.length <= 4 && /^[a-z0-9]+$/.test(w)
        ? new RegExp(`(?<![a-z0-9])${w}s?(?![a-z0-9])`).test(text) : text.includes(w);
      const scored = items.map(item => {
        const text = `${item.textContent ?? ''} ${item.dataset.search ?? ''}`.toLowerCase().replace(/(\d),(\d)/g, '$1$2');
        return { item, n: words.filter(w => hit(text, w)).length };
      });
      const inCat = scored.filter(s => cat === 'All' || s.item.dataset.cat === cat);
      const full = inCat.filter(s => !words.length || s.n === words.length);
      const need = words.length > 2 ? 2 : 1;
      // No full match: best score only, like support/apps search.
      // Every >=need hit buried the answer ("raseed bhejni" showed
      // 13 questions, invoice among them; "suspended band khata"
      // listed billing first).
      const best = inCat.reduce((m, s) => Math.max(m, s.n), 0);
      const hits = new Set((full.length ? full : best >= need ? inCat.filter(s => s.n === best) : []).map(s => s.item));
      let shown = 0;
      for (const item of items) {
        item.hidden = !hits.has(item);
        if (!item.hidden) shown++;
      }
      if (count) {
        // Zero results: the empty line below already says it once —
        // don't stack "0 questions found…" on "No questions match."
        count.hidden = !(q || cat !== 'All') || shown === 0;
        // Count uses the visitor-facing label (select says "Basics",
        // raw category is "Start" — was "3 questions found in Start").
        const catLabel = select?.selectedOptions[0]?.textContent ?? cat;
        // next128 (Zohaib): a topic-less query ("how do i", "kya hai",
        // "a") drops every word as a stopword, so all questions stay
        // shown — but the count claimed "48 questions found matching
        // “how do i”", a match that never happened. Plain count plus
        // the same hint support search gives (next127); ranking and
        // which questions show are unchanged.
        // next129 (Zohaib): partial fallback (no question contains every
        // word, best-score shown) claimed "4 questions found matching
        // “password xyzzyplugh”" — none contains the second word.
        // Say closest; full matches and ranking/shown are unchanged.
        const partial = !!words.length && !full.length && shown > 0;
        count.textContent = q && !words.length
          ? `${shown} ${shown === 1 ? 'question' : 'questions'}` +
            (cat !== 'All' ? ` in ${catLabel}` : '') + '. Type a topic — refund, domain, password.'
          : partial
            ? `${shown} closest ${shown === 1 ? 'question' : 'questions'}` +
              (cat !== 'All' ? ` in ${catLabel}` : '') + ` for “${search!.value.trim()}”.`
            : `${shown} ${shown === 1 ? 'question' : 'questions'} found` +
              (cat !== 'All' ? ` in ${catLabel}` : '') + (q ? ` matching “${search!.value.trim()}”` : '') + '.';
      }
      if (empty) empty.hidden = shown !== 0;
      // Empty state already links to support — don't repeat it below.
      if (still) still.hidden = shown === 0;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && search?.value) { search.value = ''; apply(); }
    };
    search?.addEventListener('input', apply);
    search?.addEventListener('keydown', onKey);
    // First paint: honour a query typed before hydration.
    if (search?.value) apply();
    select?.addEventListener('change', apply);

    // One open at a time (accordion), and reflect it in the URL hash.
    const onToggle = (e: Event) => {
      const d = e.target as HTMLDetailsElement;
      if (!d.open) return;
      for (const item of items) {
        const other = item.querySelector('details');
        if (other && other !== d) other.open = false;
      }
      if (d.id) history.replaceState(null, '', `#${d.id}`);
    };
    items.forEach(i => i.querySelector('details')?.addEventListener('toggle', onToggle));

    // Copy-link buttons inside answers.
    const onClick = async (e: MouseEvent) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-faq-copy]');
      if (!btn) return;
      const id = btn.dataset.faqCopy!;
      const url = `${location.origin}${location.pathname}#${id}`;
      try { await navigator.clipboard.writeText(url); btn.textContent = 'Link copied ✓'; }
      catch { history.replaceState(null, '', `#${id}`); btn.textContent = 'Link is in the address bar'; }
      setTimeout(() => { btn.textContent = 'Copy link'; }, 2500);
    };
    root.addEventListener('click', onClick);

    // Deep link: open + scroll to the named question ("#faq" is the section).
    const fromHash = () => {
      let hash = location.hash.slice(1);
      try { hash = decodeURIComponent(hash); } catch { return; }
      const target = root.querySelector<HTMLDetailsElement>(`details[id="${CSS.escape(hash)}"]`);
      if (!target) return;
      if (search) search.value = '';
      if (select) select.value = 'All';
      apply();
      target.open = true;
      requestAnimationFrame(() => target.scrollIntoView({ block: 'center' }));
    };
    fromHash();
    addEventListener('hashchange', fromHash);
    return () => {
      search?.removeEventListener('input', apply);
      search?.removeEventListener('keydown', onKey);
      select?.removeEventListener('change', apply);
      root.removeEventListener('click', onClick);
      removeEventListener('hashchange', fromHash);
      items.forEach(i => i.querySelector('details')?.removeEventListener('toggle', onToggle));
    };
  }, [rootId]);
  return null;
}
