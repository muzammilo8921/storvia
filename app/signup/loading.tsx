import '../auth-glass.css';
import './signup-white.css';
import { Logo } from '@/components/ui';

// Instant shell while the session check runs (mirrors /login): wordmark
// + card shape on first paint, never a blank screen.
export default function Loading() {
  return (
    <div className="auth-glass signup-white">
      <div className="auth-wrap">
        <div className="card auth-card" role="status" aria-busy="true" aria-label="Loading sign up">
          <Logo />
          <h1>Create account</h1>
          <p className="muted" style={{ textAlign: 'center' }}>Loading…</p>
          <noscript><p className="muted" style={{ textAlign: 'center' }}>JavaScript is off — turn it on to create your account, or <a href="/support" style={{textDecoration:'underline'}}>open Support</a>.</p></noscript>
        </div>
      </div>
    </div>
  );
}
