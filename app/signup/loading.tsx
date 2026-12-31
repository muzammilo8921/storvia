import '../auth-glass.css';
import './signup-white.css';
import { Logo } from '@/components/ui';

// Instant shell while the session check runs. next142 skeleton
// handoff: blocks mirror the real signup card block-for-block
// (heights/margins measured at 390/1440, email channel), so the
// card keeps its exact shape and crossfades (200ms, next142 CSS)
// into the form instead of growing from a "Loading…" stub.
export default function Loading() {
  return (
    <div className="auth-glass signup-white">
      <div className="auth-wrap">
        <div className="card auth-card" role="status" aria-busy="true" aria-label="Loading sign up">
          <Logo />
          <div className="sv-auth-skel" aria-hidden="true">
            <i style={{ marginTop: 15, height: 31, width: '72%' }} />
            <i style={{ marginTop: 14, height: 26, width: '88%' }} />
            <i style={{ marginTop: 16, height: 20, width: '18%' }} />
            <i style={{ marginTop: 7, height: 56 }} />
            <i className="sk-tabs" style={{ marginTop: 16, height: 56 }}><i /><i /></i>
            <i className="sk-signup-hint" style={{ marginTop: 8, width: '92%' }} />
            <i style={{ marginTop: 16, height: 20, width: '18%' }} />
            <i style={{ marginTop: 7, height: 56 }} />
            <i style={{ marginTop: 16, height: 84 }} />
            <i style={{ marginTop: 6, height: 20, width: '56%' }} />
            <i style={{ marginTop: 15, height: 56 }} />
            <i className="sk-pill" style={{ marginTop: 32, height: 56 }} />
            <i style={{ marginTop: 6, height: 39, width: '94%', marginInline: 'auto' }} />
            <i className="sk-pill" style={{ marginTop: 14, height: 34, width: '62%', marginInline: 'auto' }} />
          </div>
          <noscript><p className="muted" style={{ textAlign: 'center' }}>JavaScript is off — turn it on to create your account, or <a href="/support" style={{textDecoration:'underline'}}>open Support</a>.</p></noscript>
        </div>
      </div>
    </div>
  );
}
