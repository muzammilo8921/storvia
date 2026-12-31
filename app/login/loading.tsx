import '../auth-glass.css';
import './login-white.css';
import { Logo } from '@/components/ui';

// Instant shell while the session check runs. next142 skeleton
// handoff: blocks mirror the real login card block-for-block
// (heights/margins measured at 390/1440, password mode), so the
// card keeps its exact shape and crossfades (200ms, next142 CSS)
// into the form instead of growing from a "Loading…" stub.
export default function Loading() {
  return (
    <div className="auth-glass login-white">
      <div className="auth-wrap">
        <div className="card auth-card" role="status" aria-busy="true" aria-label="Loading login">
          <Logo />
          <div className="sv-auth-skel" aria-hidden="true">
            <i className="sk-login-h1" style={{ marginTop: 15, width: '78%' }} />
            <i style={{ marginTop: 14, height: 51 }} />
            <i className="sk-tabs" style={{ marginTop: 16, height: 56 }}><i /><i /><i /></i>
            <i style={{ marginTop: 16, height: 20, width: '52%' }} />
            <i style={{ marginTop: 7, height: 58 }} />
            <i style={{ marginTop: 16, height: 85 }} />
            <i className="sk-pill" style={{ marginTop: 24, height: 56 }} />
            <i className="sk-pill" style={{ marginTop: 14, height: 34, width: '58%', marginInline: 'auto' }} />
            <i className="sk-pill sk-login-foot2" style={{ marginTop: 8, width: '82%', marginInline: 'auto' }} />
          </div>
          <noscript><p className="muted" style={{ textAlign: 'center' }}>JavaScript is off — turn it on to log in, or <a href="/support" style={{textDecoration:'underline'}}>open Support</a>.</p></noscript>
        </div>
      </div>
    </div>
  );
}
