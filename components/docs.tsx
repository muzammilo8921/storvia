'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect, useRef} from 'react';
import {Logo} from './ui';

const LINKS: [string, string][] = [
  ['/docs', 'Overview'],
  ['/docs/themes', 'Themes'],
  ['/docs/sections', 'Sections'],
  ['/docs/api', 'API'],
  ['/blog', 'Theme guide'],
];

// Footer-only site links (legal/pricing/support). Kept out of LINKS so the
// header nav and prev/next pager stay docs-only. Pricing is the homepage
// anchor — there is no /pricing route.
const FOOTER_LINKS: [string, string][] = [
  ['/#pricing', 'Pricing'],
  ['/support', 'Support'],
  ['/faq', 'FAQ'],
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
  ['/accessibility', 'Accessibility'],
];

export function DocsShell({children}: {children: React.ReactNode}) {
  const pathname = usePathname() || '/docs';
  const mainRef = useRef<HTMLElement>(null);

  // Enhance server-rendered docs content in place: copy buttons on code
  // blocks and shareable anchor links on headings. No page edits needed.
  useEffect(() => {
    const root = mainRef.current;
    if (!root) return;
    const added: HTMLElement[] = [];

    root.querySelectorAll('pre').forEach((pre) => {
      if (pre.querySelector('.sv-docs-copy')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sv-docs-copy';
      btn.textContent = 'Copy';
      btn.setAttribute('aria-label', 'Copy code block');
      let timer = 0;
      btn.addEventListener('click', async () => {
        const text = (pre.textContent || '').replace(/(Copy|Copied ✓)$/, '').trimEnd();
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        btn.textContent = 'Copied ✓';
        btn.classList.add('is-done');
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          btn.textContent = 'Copy';
          btn.classList.remove('is-done');
        }, 1600);
      });
      pre.appendChild(btn);
      added.push(btn);
    });

    const seen = new Set<string>();
    root.querySelectorAll('h2, h3').forEach((h) => {
      if (h.closest('.sv-docs-pager')) return;
      if (!h.id) {
        const base =
          (h.textContent || '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'section';
        let id = base;
        let n = 2;
        while (seen.has(id) || document.getElementById(id)) id = `${base}-${n++}`;
        h.id = id;
      }
      seen.add(h.id);
      if (h.querySelector('.sv-docs-anchor')) return;
      const a = document.createElement('a');
      a.className = 'sv-docs-anchor';
      a.href = `#${h.id}`;
      a.textContent = '#';
      a.setAttribute('aria-label', `Link to “${(h.textContent || '').trim()}”`);
      h.appendChild(a);
      added.push(a);
    });

    // Heading ids only exist after this effect, so honour an incoming
    // #hash (shared anchor link) by scrolling once they are assigned.
    if (window.location.hash) {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target && root.contains(target)) target.scrollIntoView();
    }

    return () => added.forEach((el) => el.remove());
  }, [pathname]);
  const current = LINKS.findIndex(([href]) => href === pathname);
  // Pager is docs reading order only: /blog ended with "← Previous
  // API" under its Ready card, which reads as a blog sequence.
  const inDocs = pathname.startsWith('/docs');
  const prev = inDocs && current > 0 ? LINKS[current - 1] : null;
  const next = inDocs && current >= 0 && current < LINKS.length - 1 ? LINKS[current + 1] : null;

  const navLink = ([href, label]: [string, string]) => {
    // Blog articles (/blog/<slug>) still sit under Theme guide.
    const active = href === pathname || (href === '/blog' && pathname.startsWith('/blog/'));
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? 'page' : undefined}
        className={active ? 'sv-docs-link is-active' : 'sv-docs-link'}
      >
        {label}
      </Link>
    );
  };

  return (
    <div>
      <style>{`
        .sv-docs-header{background:rgba(255,255,255,.72);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);border-bottom:1px solid rgba(17,24,39,.08)}
        .sv-docs-nav{display:flex;gap:4px;overflow-x:visible;scrollbar-width:none;-webkit-overflow-scrolling:touch}
        .sv-docs-nav::-webkit-scrollbar{display:none}
        .sv-docs-link{display:inline-flex;align-items:center;min-height:44px;white-space:nowrap;padding:7px 13px;border-radius:999px;color:#374151;transition:background .18s ease,color .18s ease,transform .18s ease}
        /* global .header/.footer nav rules outrank the single class */
        .header.sv-docs-header .sv-docs-nav .sv-docs-link,.footer.sv-docs-footer .sv-docs-nav .sv-docs-link{display:inline-flex;align-items:center;min-height:44px}
        .sv-docs-header .logo,.sv-docs-footer .logo{display:inline-flex;align-items:center;min-height:44px}
        .sv-docs-header .btn.small{min-height:44px}
        .sv-docs-link:hover{background:rgba(132,204,22,.14);color:#1a2e05;transform:translateY(-1px)}
        .sv-docs-header .sv-docs-link:hover,.sv-docs-footer .sv-docs-link:hover{color:#1a2e05}
        .sv-docs-link.is-active{background:linear-gradient(135deg,rgba(190,242,100,.85),rgba(132,204,22,.75));color:#1a2e05;font-weight:700;box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 4px 14px rgba(101,163,13,.25)}
        .sv-docs-link:focus-visible,.sv-docs-pager a:focus-visible,.sv-docs-skip:focus-visible{outline:2px solid #65a30d;outline-offset:2px}
        .sv-docs-skip{position:absolute;left:-9999px;top:0;z-index:60;background:#fff;color:#1a2e05;padding:12px 16px;min-height:44px;border-radius:0 0 12px 0;font-weight:700}
        .sv-docs-skip:focus{left:0}
        .sv-docs-footer{background:rgba(255,255,255,.66);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);border-top:1px solid rgba(17,24,39,.08);color:#4b5563}
        .sv-docs-pager{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:56px}
        .sv-docs-pager a{display:block;padding:16px 18px;border-radius:16px;background:rgba(255,255,255,.66);border:1px solid rgba(17,24,39,.08);box-shadow:inset 0 1px 0 rgba(255,255,255,.8);transition:transform .18s ease,box-shadow .18s ease}
        .sv-docs-pager a:hover{transform:translateY(-2px);box-shadow:0 10px 26px rgba(17,24,39,.10)}
        .sv-docs-pager .dir{display:block;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#65a30d}
        .sv-docs-pager .lbl{display:block;margin-top:4px;font-weight:700;color:#111827}
        .sv-docs-pager .next{text-align:right}
        @media (max-width:640px){
          .docs h1{font-size:32px!important;line-height:1.15}
          /* dec27-silent zohaib4: no side-scroll anywhere — tables fit
             the phone (fixed 40/60, endpoint code wraps) instead of an
             inner scroll strip; code blocks wrap, never clip. */
          .docs table{display:table;width:100%;table-layout:fixed;max-width:100%}
          .docs th:first-child,.docs td:first-child{width:48%}
          .docs td,.docs th{overflow-wrap:anywhere;vertical-align:top;padding-left:6px;padding-right:6px}
          .docs td code{padding-left:4px;padding-right:4px}
          .docs td code{font-size:11px;letter-spacing:-.2px;overflow-wrap:anywhere}
          /* Copy pill sits above the code, never over its first line. */
          .sv-docs-main pre{overflow-x:visible;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;padding-right:16px!important;padding-top:56px!important}
          .sv-docs-pager{grid-template-columns:1fr}
          .sv-docs-pager .next{text-align:left}
          /* dec27-human7: docs chips one row at 360 (was wrapping 3+2),
             40px tap height, no page side-scroll. */
          .sv-docs-header .header-in{gap:8px;flex-wrap:wrap;height:auto;padding-top:10px;padding-bottom:10px}
          .sv-docs-header .logo span{display:none}
          .sv-docs-auth{margin-left:auto}
          .sv-docs-header .sv-docs-nav{order:3}
          .sv-docs-header .btn.small{padding:10px 14px;white-space:nowrap}
          /* next1: 361-640 the wordmark fits beside Login/Start with
             tighter auth pills — docs/blog were the only public pages
             showing a bare "S" with no Storvia name on phones. */
          @media(min-width:361px){
            .sv-docs-header .logo span{display:inline}
            .sv-docs-header .btn.small{padding:10px 10px;font-size:13.5px}
            .sv-docs-auth{gap:6px!important}
          }
          /* dec27-next15: 360 (the common phone width) still showed a
             bare "S" — wordmark fits there with tighter auth pills;
             only <=344 keeps the bare mark. */
          @media(min-width:345px) and (max-width:360px){
            .sv-docs-header .logo span{display:inline}
            .sv-docs-header .header-in{gap:6px}
            .sv-docs-header .btn.small{padding:10px 8px;font-size:13px}
            .sv-docs-auth{gap:5px!important}
          }
          .header .sv-docs-nav{flex-wrap:nowrap;gap:2px;justify-content:space-between}
          /* held5: 13px/6px still cut "Theme guide" at 360 (global nav
             styles won); header-scoped compact chips fit one row. */
          .sv-docs-header .sv-docs-nav{flex-wrap:nowrap;gap:2px;justify-content:space-between;width:100%}
          .header.sv-docs-header .nav .sv-docs-link{padding:10px 5px;font-size:12.5px;min-height:44px;display:inline-flex;align-items:center}
          .sv-docs-link{padding:10px 6px;font-size:13px;min-height:44px;display:inline-flex;align-items:center}
          .sv-docs-footer .sv-docs-nav{flex-wrap:wrap;gap:2px}
          /* dec27-silent12: at 320 the last chip ("Theme guide") ran
             8px past the edge and looked cut; tighter chips fit. */
          @media(max-width:350px){
            .sv-docs-header .sv-docs-nav{gap:1px}
            .header.sv-docs-header .nav .sv-docs-link{padding:10px 3px;font-size:11.5px}
          }
          /* dec27-silent13: 280px fold — auth wrapped under the logo
             and the last chip ran 4px past the edge; tighten both. */
          @media(max-width:300px){
            .sv-docs-header .header-in{gap:4px}
            .sv-docs-auth{gap:4px!important}
            .sv-docs-header .btn.small{padding:10px 8px;font-size:12.5px}
            .header.sv-docs-header .nav .sv-docs-link{padding:10px 2px;font-size:10.5px}
          }
          /* next32: 195px extreme — auth pills ran 5px past the edge
             on docs/blog; tighten only there. */
          @media(max-width:220px){
            .sv-docs-auth{gap:3px!important}
            .sv-docs-header .btn.small{padding:10px 6px;font-size:11.5px}
          }
          .sv-docs-main{padding-top:24px!important}
        }
        .sv-docs-main pre{position:relative;background:rgba(255,255,255,.68);backdrop-filter:blur(12px) saturate(1.3);-webkit-backdrop-filter:blur(12px) saturate(1.3);color:#1f2937;border:1px solid rgba(17,24,39,.09);box-shadow:inset 0 1px 0 rgba(255,255,255,.85),0 6px 20px rgba(17,24,39,.05);padding-right:76px}
        .sv-docs-main code{background:rgba(132,204,22,.16);color:#365314}
        .sv-docs-main pre code{background:none;color:inherit}
        .sv-docs-copy{position:absolute;top:10px;right:10px;min-height:44px;padding:5px 14px;border-radius:999px;border:1px solid rgba(101,163,13,.35);background:linear-gradient(135deg,rgba(190,242,100,.9),rgba(132,204,22,.8));color:#1a2e05;font:inherit;font-size:12px;font-weight:700;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.7);transition:transform .15s ease,box-shadow .15s ease}
        .sv-docs-copy:hover{transform:translateY(-1px);box-shadow:0 5px 14px rgba(101,163,13,.3)}
        .sv-docs-copy:focus-visible,.sv-docs-anchor:focus-visible{outline:2px solid #65a30d;outline-offset:2px}
        .sv-docs-main h2,.sv-docs-main h3{scroll-margin-top:88px}
        .sv-docs-anchor{display:inline-block;margin:-10px -8px -10px 0;padding:10px 8px 10px 16px;color:#65a30d;text-decoration:none;font-weight:700;opacity:0;transition:opacity .15s ease}
        .sv-docs-main h2:hover .sv-docs-anchor,.sv-docs-main h3:hover .sv-docs-anchor,.sv-docs-anchor:focus-visible{opacity:1}
        /* dec27-silent13: 641-1080 (landscape phone / small laptop)
           docs header wrapped "Theme guide" to a second row; one row. */
        @media (min-width:641px) and (max-width:1080px){
          .sv-docs-header .header-in{gap:10px;flex-wrap:nowrap}
          .sv-docs-header .logo span{display:none}
          .header.sv-docs-header .sv-docs-nav{flex-wrap:nowrap;gap:2px}
          .header.sv-docs-header .nav .sv-docs-link{padding:7px 8px;font-size:14px;white-space:nowrap}
          .sv-docs-auth{gap:6px!important}
          .sv-docs-header .btn.small{padding:10px 12px;white-space:nowrap}
        }
        @media (hover:none){.sv-docs-anchor{opacity:.45}}
        @media (prefers-reduced-motion:reduce){
          .sv-docs-link,.sv-docs-pager a,.sv-docs-copy,.sv-docs-anchor{transition:none}
          .sv-docs-link:hover,.sv-docs-pager a:hover,.sv-docs-copy:hover{transform:none}
        }
      `}</style>
      {/* next123 zohaib: no second skip link — the global one now
          lands on this shell's <main id="docs-content">. */}
      <header className="header sv-docs-header">
        <div className="container header-in">
          <Logo />
          <nav className="nav sv-docs-nav" aria-label="Developer docs">{LINKS.map(navLink)}</nav>
          <span className="row sv-docs-auth" style={{gap:8,flexWrap:'nowrap'}}><Link className="btn secondary small" href="/login">Login</Link><Link className="btn small" href="/signup">Start free month</Link></span>
        </div>
      </header>
      <main ref={mainRef} id="docs-content" className="container docs sv-docs-main" style={{maxWidth: 1280, paddingTop: 36, paddingBottom: 70}}>
        {children}
        {(prev || next) && (
          <nav className="sv-docs-pager" aria-label="More docs">
            {prev ? (
              <Link href={prev[0]}><span className="dir">← Previous</span><span className="lbl">{prev[1]}</span></Link>
            ) : <span />}
            {next && (
              <Link className="next" href={next[0]}><span className="dir">Next →</span><span className="lbl">{next[1]}</span></Link>
            )}
          </nav>
        )}
      </main>
      <footer className="footer sv-docs-footer">
        <div className="container">
          {/* No repeat of the header docs nav here — footer keeps only
              the site links the header does not carry. */}
          <div className="row between" style={{flexWrap: 'wrap', gap: 12}}>
            <Logo />
            <nav className="row sv-docs-nav" aria-label="Storvia">{FOOTER_LINKS.map(navLink)}</nav>
            {/* Shell also wraps /blog, so plain "Storvia", not "Developer Docs". */}
            <p style={{margin: 0}}>© {new Date().getFullYear()} Storvia</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
