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

    const apply = () => {
      const q = (search?.value ?? '').trim().toLowerCase();
      // Word-by-word, not exact phrase: "free month" / "pay plan" must
      // match answers that never contain that exact phrase.
      const words = q.split(/[^a-z0-9]+/).filter(w => w.length > 2);
      const cat = select?.value ?? 'All';
      let shown = 0;
      for (const item of items) {
        const hit = (cat === 'All' || item.dataset.cat === cat) &&
          (!words.length || words.every(w => (item.textContent ?? '').toLowerCase().includes(w)));
        item.hidden = !hit;
        if (hit) shown++;
      }
      if (count) {
        count.hidden = !(q || cat !== 'All');
        count.textContent = `${shown} ${shown === 1 ? 'question' : 'questions'} found` +
          (cat !== 'All' ? ` in ${cat}` : '') + (q ? ` matching “${search!.value.trim()}”` : '') + '.';
      }
      if (empty) empty.hidden = shown !== 0;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && search?.value) { search.value = ''; apply(); }
    };
    search?.addEventListener('input', apply);
    search?.addEventListener('keydown', onKey);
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
      setTimeout(() => { btn.textContent = 'Copy link to this answer'; }, 2500);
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
