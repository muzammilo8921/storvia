import '../auth-glass.css';
import './support.css';
import { Logo } from '@/components/ui';

// Support is force-dynamic (session + settings): show the help-center
// shell on first paint instead of a blank screen.
export default function Loading() {
  return (
    <div className="auth-glass inner-shell">
      <header className="inner-header"><div className="inner-container inner-header-in"><Logo /></div></header>
      <main className="inner-container inner-main">
        <section className="inner-panel" role="status" aria-busy="true" aria-label="Loading support">
          <p className="inner-eyebrow">Help center</p>
          <h1 className="inner-title">How can we help?</h1>
          <div className="help-skel" aria-hidden="true"><i/><i/><i/></div>
          <noscript><p className="inner-sub">JavaScript is off — turn it on to search help or open a ticket.</p></noscript>
        </section>
      </main>
    </div>
  );
}
