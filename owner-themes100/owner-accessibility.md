# Owner accessibility — /owner-login + /owner (WCAG 2.2 AA)

Scope: `app/owner-login/{page.tsx,owner-login.css}`,
`components/owner-login-form.tsx`, `app/owner/layout.tsx`,
`components/owner-sidebar.tsx`. Reuse, don't duplicate:
`app/accessibility.css` (imported last in `app/layout.tsx`) +
`components/accessibility.tsx` (`SkipLink,Field,LiveRegion,announce,useReducedMotion`).
Light white-glass/premium-light stays; no bottom pill menu.

## Already good — keep
- Labels wired (`htmlFor=ol-email|ol-password|ol-code`), `autoComplete`
  `email|current-password|new-password|one-time-code`, `inputMode=numeric`,
  16px inputs (no iOS zoom), `.ol-err[role=alert]`, `.ol-msg[role=status]`,
  decorative `.ol-orb[aria-hidden]`, `prefers-reduced-motion` in both CSS files.
- Sidebar: `aside[aria-label="Owner portal"]`, `nav[aria-label=<group>]`,
  `aria-current=page`, badge count folded into link `aria-label` + badge
  `aria-hidden`, toggle `aria-expanded`+label, search `role=status` hints.

## Gaps to fix (in priority order)

1. **Landmark + skip target.** `owner-login-form.tsx` renders only
   `.ol-wrap>form.ol-card` (no `<main>`), and `app/owner/layout.tsx` has
   `<main className="main">` without `id`. Root `SkipLink` targets
   `#main-content`, so it dead-ends on both. Fix:
   ```tsx
   // owner-login-form.tsx
   <main className="ol-wrap" id="main-content" tabIndex={-1}>…</main>
   // app/owner/layout.tsx
   <main className="main" id="main-content" tabIndex={-1}>{children}</main>
   ```
   One `<h1>` per owner page (login already has it; subpages must not
   repeat sidebar/logo as heading).

2. **Focus ring on glass.** `.ol-input{outline:none}` + faint
   `rgba(163,214,53,.22)` halo fails 1.4.11/2.4.7; global
   `input:focus-visible` in `accessibility.css` rescues keyboard only.
   Add in `owner-login.css` (mouse + keyboard, ≥3:1 on white glass):
   ```css
   .ol-input:focus-visible,.ol-btn:focus-visible,.ol-ghost:focus-visible,
   .ol-alt a:focus-visible{outline:3px solid #4d7c0f;outline-offset:2px}
   .ol-input[aria-invalid="true"]{border-color:#dc2626}
   .ol-input[aria-invalid="true"]:focus-visible{outline-color:#b91c1c}
   ```
   Same check `.osb a/button:focus-visible` (currently 2px `#65a30d`):
   bump to `3px solid #4d7c0f` to match global ring.

3. **Mode switch = focus + announcement.** `login→setup→verify` swaps
   fields silently; focus is lost to `<body>`, SR users hear nothing
   (`.ol-msg` mounts with text — unreliable). In `owner-login-form.tsx`:
   ```tsx
   const headRef=useRef<HTMLHeadingElement>(null);
   useEffect(()=>{headRef.current?.focus()},[mode]); // h1 tabIndex={-1}
   // on setMsg/setErr also: announce(msg) / announce(err,{assertive:true})
   ```
   Don't `autoFocus` email on load (jumps past heading/skip link);
   keep `autoFocus` only on `#ol-code` after explicit verify step.

4. **Errors tied to fields (3.3.1/3.3.3).** API errors from
   `POST /api/auth/owner-login` (non-owner rejected, wrong password,
   bad/expired OTP) show only in `.ol-err`. Map to field:
   `aria-invalid` + `aria-describedby="ol-err"` on the offending input,
   keep `role=alert`, never colour-only (prefix `⚠`, as `.error::before`
   does). Password hint in setup: visible `<p className="field-hint"
   id="ol-pw-hint">8+ characters</p>` + `aria-describedby`, not
   placeholder-only. OTP: hint `6-digit code sent to your owner email`,
   `aria-describedby`; resend cooldown announced via `announce()` and
   button gets `aria-disabled` reason, not silent `disabled` while busy
   (use `aria-busy={busy}` on form; keep submit focusable, guard in handler).

5. **Contrast on light glass (1.4.3).** Verify, darken if needed:
   `.ol-kicker #65a30d` 11px bold on `#f7fbe9` ≈3.4:1 ✗ → `#4d7c0f`;
   `.ol-alt #6b7a52` 14px ≈4.0:1 ✗ → `#55663f`; `.ol-alt a #4d7c0f` ok
   but add `text-decoration:underline` (not colour-only, cf. global
   `p a` rule it overrides). `.ol-btn` text `#213a02` on lime gradient:
   check lightest stop `#d8f79a` (passes); disabled `opacity:.6` must
   not be sole busy cue — label already changes to `Please wait…`.
   Sidebar muted/badge text on white glass: ≥4.5:1, alert badge not
   red-only (count already in `aria-label`).

6. **Targets + reflow.** `.ol-btn/.ol-ghost` ≥44px ✓; `.ol-alt a`
   inline ≈20px ✗ → `display:inline-flex;min-height:44px;align-items:center`.
   Sidebar links/toggle/search ≥40px (global floor is 24px). Test
   320px/400% zoom: `.ol-card{max-width:400px}` + `100dvh` must scroll,
   no clipped card; `.ol-code` letter-spacing `.45em` must not overflow
   at 320px (`font-size:clamp(20px,7vw,26px)`).

7. **Motion/transparency/forced-colors.** Extend reduced-motion:
   `.ol-btn:hover{transform:none}`, kill `transition` too. Add:
   ```css
   @media(prefers-reduced-transparency:reduce){
     .ol-card{background:#fff;backdrop-filter:none}.ol-orb{display:none}}
   @media(forced-colors:active){
     .ol-card,.ol-input,.ol-btn,.ol-ghost{border:1px solid ButtonText}
     .ol-orb{display:none}}
   ```
   (Global sheet covers `.card/.sidebar`, not `.ol-*`/`.osb` glass.)

8. **Sidebar keyboard.** Collapsed rail: links keep accessible names
   (icon-only must retain `aria-label`, tooltip ≠ name); `[` shortcut
   must ignore typing in inputs/`contenteditable` and be documented in
   toggle `title`+`aria-keyshortcuts="["`. Mobile drawer (if any):
   `Esc` closes + returns focus to toggle, focus not trapped behind
   overlay, `aria-expanded` on the opener. Search filter: results count
   via existing `role=status`; `Esc` clears query.

## Verify (no build needed to spec; run when integrating)
Keyboard-only: skip link → heading → fields → submit → resend, visible
ring throughout, mode change lands focus on `<h1>`. SR (NVDA/VoiceOver):
setup/verify/error/resend announced once. axe on `/owner-login` +
`/owner`: 0 critical/serious; contrast-check kicker/alt/btn stops.
