'use client';
import { useEffect, useRef, useState } from 'react';
import { overLongSearch, overLongSearchMsg } from '@/lib/shopper-blank';
// dec31-next148: shop/catalog aur search page ke talash khane par
// maxLength=100 tha — WhatsApp se lambi product tafseel paste karte hi
// aakhir khamoshi se kat jata tha aur talash kate alfaaz par chalti
// thi. Ab pura likha rehta hai, had se lamba ho to naam se Roman
// warning aur form submit ruk jata hai (koi GET nahi jata).
export function SearchQueryField({ defaultValue = '', ariaLabel, placeholder, autoFocus, style }: {
  defaultValue?: string; ariaLabel: string; placeholder: string;
  autoFocus?: boolean; style?: React.CSSProperties;
}) {
  const [v, setV] = useState(defaultValue);
  const ref = useRef<HTMLInputElement>(null);
  const over = overLongSearch(v);
  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const onSubmit = (e: Event) => {
      if (overLongSearch(ref.current?.value || '')) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    form.addEventListener('submit', onSubmit);
    return () => form.removeEventListener('submit', onSubmit);
  }, []);
  return <>
    <input ref={ref} className="input" type="search" name="q" aria-label={ariaLabel}
      placeholder={placeholder} value={v} autoFocus={autoFocus} enterKeyHint="search"
      autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
      aria-invalid={over ? true : undefined}
      style={{ fontSize: 16, minHeight: 52, ...style }}
      onChange={e => setV(e.target.value)} />
    {over && <div role="alert" style={{ flexBasis: '100%', color: '#92400e', fontWeight: 600, overflowWrap: 'anywhere' }}>
      {overLongSearchMsg(over.len)}</div>}
  </>;
}
