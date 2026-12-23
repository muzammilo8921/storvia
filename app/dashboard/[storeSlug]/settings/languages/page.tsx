import Link from 'next/link';
import { requireStore } from '@/lib/auth';
import { parseJSON, defaultTheme } from '@/lib/utils';
import { storeLanguageSettings } from '@/lib/i18n';
import { contrastRatio, meetsAA } from '@/lib/accessibility';
import { sanitizeColorsFonts } from '@/lib/theme-editor';
import { SettingsNav } from '@/components/settings-nav';
import { LanguageSettings } from '@/components/language-settings';
export const dynamic = 'force-dynamic';

/* Settings → Languages & accessibility (parity 09-D, 22-E, 24-C13).
   Languages: seller-published EN/Urdu + default, free on all plans.
   Accessibility check: theme colour pairs against WCAG 2.2 AA 4.5:1,
   pass/fail in text (never colour alone), fix link to the theme editor
   where contrast warnings + palettes already live. */
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params; const ctx = await requireStore(storeSlug); if (!ctx) return null;
  if (!['owner', 'admin'].includes(ctx.role))
    return <div><h1>Languages</h1><p className="muted">Owner/admin only.</p></div>;
  const theme: any = sanitizeColorsFonts({ ...defaultTheme, ...parseJSON<any>(ctx.store.theme, {}) });
  const pairs: [string, string, string][] = [
    ['Body text on background', theme.text, theme.background],
    ['Muted text on background', theme.muted, theme.background],
    ['Button text on accent', theme.buttonText, theme.accent],
    ['White on primary (header/footer)', '#ffffff', theme.primary],
  ];
  const checks = pairs.map(([label, fg, bg]) => ({
    label, ratio: contrastRatio(fg, bg), pass: meetsAA(fg, bg),
  }));
  const failing = checks.filter(c => !c.pass).length;
  return <div><h1>Languages</h1><SettingsNav slug={storeSlug} />
    <LanguageSettings slug={storeSlug}
      initial={storeLanguageSettings(parseJSON<any>(ctx.store.settings, {}))} />
    <section className="card" style={{ marginTop: 20, maxWidth: 860 }} aria-labelledby="a11y-check">
      <h2 id="a11y-check" style={{ marginTop: 0 }}>Accessibility check</h2>
      <p className="muted" role="status">
        {failing === 0
          ? '✓ All theme colours pass the 4.5:1 readability minimum.'
          : `⚠ ${failing} colour pair${failing === 1 ? '' : 's'} below the 4.5:1 readability minimum.`}
      </p>
      <ul style={{ display: 'grid', gap: 8, paddingInlineStart: 20 }}>
        {checks.map(c => <li key={c.label}>
          {c.pass ? '✓ Pass' : '⚠ Fix'} — {c.label}: {c.ratio.toFixed(2)}:1
        </li>)}
      </ul>
      {failing > 0 && <Link className="btn secondary small" href={`/dashboard/${storeSlug}/theme`}>
        Fix in theme editor</Link>}
      <p className="muted" style={{ marginBottom: 0 }}>
        Keyboard focus, skip link, reduced motion and Urdu right-to-left layout are built in.
        See the <Link href="/accessibility">accessibility statement</Link>.
      </p>
    </section>
  </div>;
}
