/** FAQ section: server-rendered searchable accordion (native
 * details/summary, works without JS). Q&A copy renders once — the
 * client enhancer (faq-tools) reads the DOM and imports no copy, so
 * there is no duplicate text layer. Used on the homepage (compact,
 * first 4, no search) and /faq (full, search + category). */
import Link from 'next/link';
import { FAQS, FAQ_CATEGORIES, faqCategoryLabel } from '@/lib/faq';
import { FaqTools } from './faq-tools';
import styles from './faq-section.module.css';

/** Stable per-question anchor, e.g. #faq-how-do-i-create-my-store-on-storvia-
 * so a single answer can be linked/shared (support replies, docs). */
const faqId = (q: string) => `faq-${q.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

export function FaqSection({ limit, showSearch = true, heading = 'Frequently asked questions', headingAs: Heading = 'h2', signedIn = false }:
  { limit?: number; showSearch?: boolean; heading?: string; headingAs?: 'h1' | 'h2'; signedIn?: boolean }) {
  void signedIn;
  const supportHref = '/support'; // public pre-sales page; tickets after login
  const compact = !!limit;
  // Dedupe by question (first wins) so a repeated entry can never
  // render twice, whatever the source list contains.
  const seen = new Set<string>();
  const all = FAQS.filter(f => {
    const key = f.q.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const compactQs=['Is Storvia free?','What happens after the free month?','How do my customers pay me?','Can I use my own domain?'];
  const items = compact ? compactQs.map(q=>all.find(f=>f.q===q)).filter(Boolean).slice(0,limit) as typeof all : all;
  const rootId = compact ? 'faq-compact' : 'faq-full';

  return (
    <section className={`section ${styles.section}`} id="faq">
      <div className="container" id={rootId} style={{ maxWidth: 820 }}>
        <Heading className={styles.heading}>{heading}</Heading>
        {showSearch && !compact && (
          <>
            <div className={styles.tools}>
              <input className={`input ${styles.search}`} type="search" data-faq-search
                placeholder="Search…" aria-label="Search frequently asked questions" />
              <select className={styles.select} data-faq-cat defaultValue="All"
                aria-label="Filter questions by category">
                {['All', ...FAQ_CATEGORIES].map(c => <option key={c} value={c}>{faqCategoryLabel(c)}</option>)}
              </select>
            </div>
            <p className={`muted ${styles.count}`} role="status" aria-live="polite" data-faq-count hidden />
          </>
        )}
        <p className="muted" data-faq-empty hidden style={{ textAlign: 'center', padding: 24 }}>
          No questions match. <Link href={supportHref} style={{ color: '#3f6212', fontWeight: 600, display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 4px' }}>Ask support instead →</Link>
        </p>
        {items.map((f, i) => {
          const id = faqId(f.q);
          return (
            <div key={f.q} data-faq-item data-cat={f.category} data-search={f.keywords??''}
              className={`card ${styles.item}`} style={{ padding: 0, marginBottom: 12, overflow: 'hidden' }}>
              <details id={id} open={i === 0} className={styles.details}>
                <summary className={styles.question}>
                  {!compact && <span className="pill" style={{ flex: 'none', marginTop: 2 }}>{faqCategoryLabel(f.category)}</span>}<span className={styles.qtext}>{f.q}</span>
                  <span aria-hidden className={styles.plus}>+</span>
                </summary>
                <div className="muted" style={{ padding: '0 22px 20px', lineHeight: 1.75 }}>{f.a}
                  {!compact && <div style={{ marginTop: 12 }}>
                    <button type="button" className={styles.copyLink} data-faq-copy={id}
                      aria-live="polite"
                      aria-label={`Copy link to: ${f.q}`}>Copy link</button>
                  </div>}
                </div>
              </details>
            </div>
          );
        })}
        {compact && (
          <p style={{ textAlign: 'center', marginTop: 24 }}>
            <Link className="btn secondary" href="/faq">See all {all.length} questions</Link></p>
        )}
        {!compact && <p className="muted" data-faq-still style={{ textAlign: 'center', marginTop: 16 }}>
          Still stuck? <Link href={supportHref} className={styles.supportLink}>Open a support ticket</Link>.</p>}
        <FaqTools rootId={rootId} />
      </div>
    </section>
  );
}
