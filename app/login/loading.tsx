import '../auth-glass.css';
import './login-white.css';
import { Logo } from '@/components/ui';

// Instant shell while the session check runs: wordmark + card shape on
// first paint, never a blank screen.
export default function Loading() {
  return (
    <div className="auth-glass login-white">
      <div className="auth-wrap">
        <div className="card auth-card" role="status" aria-busy="true" aria-label="Loading login">
          <Logo />
          <h1>Welcome back</h1>
          <p className="muted" style={{ textAlign: 'center' }}>Loading…</p>
        </div>
      </div>
    </div>
  );
}
