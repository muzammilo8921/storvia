# Owner — Animations (agent 81)

Scope: `/owner-login` → `/owner` only. Premium but light white-glass; motion is
feedback, never decoration that delays entry. No bottom pill menu, no new lib.
Reuse tokens in `app/animations.css`: `--sv-ease:cubic-bezier(.22,1,.36,1)`,
`--sv-ease-spring:cubic-bezier(.34,1.4,.64,1)`, `--sv-dur-fast/dur/slow`.
Rule everywhere: animate `transform`/`opacity` only (never width/height/top,
never `transition:all`); hover effects gated `@media(hover:hover) and
(pointer:fine)`; every animation killed under `prefers-reduced-motion:reduce`.

## 1. Owner login — `app/owner-login/owner-login.css` + `components/owner-login-form.tsx`
Existing: `.ol-orb` float, `.ol-card` `ol-in`, `.ol-btn` hover lift. Add:
- Stagger card children on mount (logo→kicker→h1→fields→CTA), 60ms steps,
  cap total ≤520ms so the form is usable instantly (animation `both`, inputs
  never `pointer-events:none`).
- Mode switch `login|setup|verify` (state in form): key the inner block by
  `mode` (`<div key={mode} className="ol-step">`) so it replays a 320ms
  slide-fade; direction via `data-dir` (forward to verify = from right).
- Error (`.ol-err`, incl. non-owner rejection): one 360ms shake + fade-in;
  success/info `.ol-msg`: rise + lime check pop. Never shake on every render —
  key by error text so identical repeats don't retrigger.
- Busy CTA (`.ol-btn:disabled`): shimmer sweep + label swap already exists
  ("Please wait…"); add spinner ring, keep width fixed (no layout jump).
- OTP `.ol-code`: letter-spacing settle-in; on complete code, border pulses
  lime once. Resend `.ol-ghost` fades in, disabled state dims (no lift).
- Success exit: before `router.push('/owner')` add `.ol-leaving` to `.ol-card`
  (scale .985, fade 220ms) — but never await it if navigation is ready;
  hard cap 250ms so login→sidebar feels direct, no intermediate page.

```css
.ol-step{animation:ol-step .32s var(--sv-ease) both}
@keyframes ol-step{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
.ol-err{animation:ol-shake .36s var(--sv-ease) both}
@keyframes ol-shake{0%,100%{transform:none}25%{transform:translateX(-6px)}55%{transform:translateX(5px)}80%{transform:translateX(-2px)}}
.ol-card>*{animation:ol-in .55s var(--sv-ease) both}
.ol-card>*:nth-child(2){animation-delay:.05s}.ol-card>*:nth-child(3){animation-delay:.1s}
.ol-card>*:nth-child(n+4){animation-delay:.16s}
.ol-leaving{transition:opacity .22s ease,transform .22s var(--sv-ease);opacity:0;transform:scale(.985)}
```

## 2. Sidebar — `components/owner-sidebar.tsx` (`.osb*`), shell `app/owner/layout.tsx` (`.dash>.main`)
- First paint only: `.osb` slides from left 420ms; nav links stagger 24ms
  (cap ~14 items, rest no delay) via inline `style={{animationDelay}}` like
  `app/owner/page.tsx` KPIs already do. Do NOT replay on route change —
  layout persists, so CSS mount animation naturally runs once.
- Active link `.osb-active`: lime pill background transitions
  `background-color/box-shadow .24s`; icon nudges `translateX(2px)` on hover
  (existing `.sidebar a:hover` pattern in `animations.css`).
- Collapse `.osb-collapsed`: animate labels `opacity` + sidebar `transform`
  only; width change stays instant (animating width thrashes glass blur).
  Tooltip fade 140ms. Mobile drawer: `translateX(-100%)→0` 300ms + backdrop
  fade; close on route tap; `overscroll-behavior:contain`.
- Badges `.osb-count`: pop (`scale .6→1`, spring) only when count changes —
  key badge by count value; `.osb-count-alert` gentle pulse max 3 iterations,
  never infinite (distracting + battery).
- Search `.osb-search`: focus ring grows (box-shadow transition); filtered
  list items fade 160ms, no stagger (typing must feel instant).

## 3. Dashboard pages — `app/owner/**` (overview `.ov-rise`, users `.ou-*`, stores `.owner-store-*`)
- Keep existing pattern, standardise: head rise 0ms, KPI/stat cards stagger
  55–70ms, chart card ~300ms, tables last; total ≤800ms (overview currently
  reaches 820ms — trim delays, content must not feel "already placed" late).
- Bars `.ov .bar`: `scaleY` grow from bottom (existing `ov-grow`), 70ms
  stagger; KPI numbers count up only on overview, ≤600ms, `tabular-nums`,
  skip if value is money-formatted string (avoid wrong intermediate values).
- Table rows: fade-in first 12 rows, 25ms stagger; row hover background
  160ms; no transform on `<tr>` (breaks borders in some browsers).
- Route change: `.main` children fade 200ms via `app/template.tsx` `.sv-page`
  (opacity only — already the rule in `animations.css`); sidebar stays put.
- Loading `app/owner/loading.tsx` (`DashboardLoading`): skeleton shimmer
  (background-position on gradient, 1.2s) matching KPI+table shapes so the
  real content swap has zero layout shift; `aria-busy` on `.main`.
- Toasts/banners (announcements, pending states): slide-down 280ms, auto
  actions (plan assign, suspend) get button busy shimmer like `.ol-btn`.

```css
/* app/owner/owner-animations.css — import once in app/owner/layout.tsx */
.dash .main .card{transition:transform .24s var(--sv-ease),box-shadow .24s var(--sv-ease)}
@media(hover:hover) and (pointer:fine){.dash .kpi:hover{transform:translateY(-3px)}}
.osb-count{animation:osb-pop .35s var(--sv-ease-spring) both}
@keyframes osb-pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
@media(prefers-reduced-motion:reduce){
 .ol-step,.ol-err,.ol-card>*,.osb,.osb-count,.ov-rise,.ov .bar{animation:none!important}
 .ol-leaving,.dash .main .card{transition:none!important}}
```

## 4. Guards / acceptance
- Mobile (≤480px, `.ol-card` already tightens): orbs smaller/blur cheaper
  (`filter:blur(40px)`), no hover lifts, drawer transform only, tap targets
  unchanged by animation; test 360×740 + 412×915, no horizontal scroll.
- Perf: `will-change` only on `.ol-card`/drawer during animation, remove
  after; glass `backdrop-filter` elements never animate blur radius.
- A11y: focus ring never animated away; shake paired with `role="alert"`
  text (already on `.ol-err`); reduced-motion = instant, fully usable.
- Verify: login wrong/non-owner → shake once; setup→verify slides; success
  lands directly on `/owner` sidebar; sidebar animates once, not per page;
  badges pop on change; reduced-motion + mobile show no stuck-hidden content.
