'use client';
/** FAQ section (agent 55): searchable, category-filtered accordion.
 * Used on the homepage (compact, first 6) and /faq (full). Accessible:
 * real buttons, aria-expanded/controls, keyboard friendly. No deps. */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FAQS, FAQ_CATEGORIES, type FaqCategory } from '@/lib/faq';
import styles from './faq-section.module.css';

/** Stable per-question anchor, e.g. #faq-how-do-i-create-my-store-on-storvia-
 * so a single answer can be linked/shared (support replies, docs). */
const faqId = (q: string) => `faq-${q.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

export function FaqSection({ limit, showSearch = true, heading = 'Frequently asked questions', headingAs: Heading = 'h2', signedIn = false }:
  { limit?: number; showSearch?: boolean; heading?: string; headingAs?: 'h1' | 'h2'; signedIn?: boolean }) {
  // /support redirects anonymous visitors to plain /login, losing the
  // destination; send them via login?next= so they land on support after.
  const supportHref = '/support'; // public pre-sales page; tickets after login
  // Compact (homepage, limit set): 4 questions only — no search, no
  // category pills, no per-question category/copy-link clutter.
  const compact = !!limit;
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<FaqCategory | 'All'>('All');
  const [open, setOpen] = useState<string | null>(FAQS[0]?.q ?? null);
  const [showAll, setShowAll] = useState(false); // deep link past `limit`
  const [copied, setCopied] = useState<string | null>(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = FAQS.filter(f =>
      (cat === 'All' || f.category === cat) &&
      (!q || f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q)));
    return limit && !showAll && !q && cat === 'All' ? filtered.slice(0, limit) : filtered;
  }, [query, cat, limit, showAll]);

  // Open + scroll to the question named in the URL hash, on load and on
  // hash change. "#faq" itself is the section anchor, not a question.
  useEffect(() => {
    const fromHash = () => {
      let hash = location.hash.slice(1);
      try { hash = decodeURIComponent(hash); } catch { return; }
      const target = FAQS.find(f => faqId(f.q) === hash);
      if (!target) return;
      setQuery(''); setCat('All'); setShowAll(true); setOpen(target.q);
      requestAnimationFrame(() =>
        document.getElementById(`${hash}-btn`)?.scrollIntoView({ block: 'center' }));
    };
    fromHash();
    addEventListener('hashchange', fromHash);
    return () => removeEventListener('hashchange', fromHash);
  }, []);

  const toggle = (q: string, isOpen: boolean) => {
    setOpen(isOpen ? null : q);
    // Reflect the open question in the URL without jumping the page.
    history.replaceState(null, '', isOpen
      ? location.pathname + location.search
      : `#${faqId(q)}`);
  };

  const copyLink = async (q: string) => {
    const url = `${location.origin}${location.pathname}#${faqId(q)}`;
    try { await navigator.clipboard.writeText(url); setCopied(q); }
    catch { history.replaceState(null, '', `#${faqId(q)}`); setCopied(`!${q}`); }
    setTimeout(() => setCopied(c => (c === q || c === `!${q}` ? null : c)), 2500);
  };

  return (
    <section className={`section ${styles.section}`} id="faq">
      <div className="container" style={{ maxWidth: 820 }}>
        <Heading className={styles.heading}>{heading}</Heading>
        {!compact && <p className="sub">Everything about starting, running and growing your Storvia store.</p>}
        {showSearch && !compact && (
          <>
            <input className={`input ${styles.search}`} type="search" value={query} onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape' && query) setQuery(''); }}
              placeholder="Search questions…" aria-label="Search frequently asked questions"
              style={{ marginBottom: 16 }} />
            <div role="group" aria-label="Filter questions by category"
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
              {(['All', ...FAQ_CATEGORIES] as const).map(c => (
                <button key={c} type="button" aria-pressed={cat === c}
                  style={{ flex: '1 1 110px', minHeight: 44, whiteSpace: 'nowrap' }}
                  className={`btn small ${styles.filter}${cat === c ? '' : ' secondary'}`} onClick={() => setCat(c)}>{c}</button>
              ))}
            </div>
            {(query.trim() || cat !== 'All') && (
              <p className={`muted ${styles.count}`} role="status" aria-live="polite">
                {items.length} {items.length === 1 ? 'question' : 'questions'} found
                {cat !== 'All' ? ` in ${cat}` : ''}{query.trim() ? ` matching “${query.trim()}”` : ''}.
              </p>
            )}
          </>
        )}
        {items.length === 0
          ? <p className="muted" style={{ textAlign: 'center', padding: 24 }}>
              No questions match “{query}”. <Link href={supportHref} style={{ color: '#65a30d', fontWeight: 600 }}>Ask support instead →</Link></p>
          : items.map(f => {
              const isOpen = open === f.q, id = faqId(f.q);
              return (
                <div key={f.q} className={`card ${styles.item}`} style={{ padding: 0, marginBottom: 12, overflow: 'hidden' }}>
                  <button type="button" id={`${id}-btn`} className={styles.question}
                    aria-expanded={isOpen} aria-controls={id}
                    onClick={() => toggle(f.q, isOpen)}
                    style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center',
                      background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', padding: '18px 22px',
                      font: 'inherit', fontWeight: 700, fontSize: 16, color: '#111827' }}>
                    <span>{f.q}{!compact && <span className="pill" style={{ marginLeft: 8 }}>{f.category}</span>}</span>
                    <span aria-hidden style={{ color: '#65a30d', fontSize: 22, lineHeight: 1, transform: isOpen ? 'rotate(45deg)' : 'none', transition: 'transform .2s' }}>+</span>
                  </button>
                  <div id={id} role="region" aria-labelledby={`${id}-btn`}
                    className={`${styles.panel}${isOpen ? ` ${styles.panelOpen}` : ''}`}>
                    <div className={styles.panelInner}>
                      <div className="muted" style={{ padding: '0 22px 20px', lineHeight: 1.75 }}>{f.a}
                        {!compact && <div style={{ marginTop: 12 }}>
                          <button type="button" className={styles.copyLink} onClick={() => copyLink(f.q)}
                            aria-label={`Copy link to: ${f.q}`}>
                            {copied === f.q ? 'Link copied ✓'
                              : copied === `!${f.q}` ? 'Link is in the address bar'
                              : 'Copy link to this answer'}
                          </button>
                        </div>}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
        {limit && !showAll && !query && cat === 'All' && (
          <p style={{ textAlign: 'center', marginTop: 24 }}>
            <Link className="btn secondary" href="/faq">See all {FAQS.length} questions</Link></p>
        )}
        {!compact && <p className="muted" style={{ textAlign: 'center', marginTop: 16 }}>
          Still stuck? <Link href={supportHref} style={{ color: '#65a30d', fontWeight: 600 }}>Open a support ticket</Link> and we will reply there.</p>}
      </div>
    </section>
  );
}
