# Owner login — page design (agent 75, aspect: page-design)

Scope: visual design only for `/owner-login`. Logic already exists — do not touch it:
`app/owner-login/page.tsx` (redirects signed-in owner → `/owner`), `components/owner-login-form.tsx`
(modes `setup|login|verify`, classes `.ol-*`), `app/api/auth/owner-login/route.ts`
(OWNER_EMAIL gate, setup+OTP, non-owner rejected). All design work = rewrite
`app/owner-login/owner-login.css` (currently 34 lines, plain) + tiny additive markup
hooks in the form component. No password ever in code/markup; email field stays
editable input (server enforces owner), never prefilled with a hardcoded secret.

## Design intent: premium, but light
Seller auth (`app/auth-glass.css`, `.auth-glass`) = warm white + lime orbs + gold CTA.
Owner must feel *distinct and higher-tier* while staying light white glass:
- Cooler, quieter palette: porcelain white, deep ink-green text, **champagne-gold**
  as the single accent (drop lime almost entirely — lime = seller brand).
- One centered glass card on a soft architectural backdrop; generous whitespace,
  fine hairlines, small caps kicker, serif display heading. Restraint = premium.
- NO bottom pill menu, no nav, no marketing copy. One card, one job.

## Layout (desktop ≥900px / mobile)
- `.ol-wrap`: `min-height:100dvh; display:grid; place-items:center; padding:32px 20px`.
- Desktop: split card `max-width:920px`, grid `1.05fr 1fr` — left brand panel,
  right form. Mobile (<900px): single column, brand panel collapses to a slim
  top strip (logo + kicker only), form full width, `padding:20px 16px`.
- Card: `background:rgba(255,255,255,.72); backdrop-filter:blur(22px) saturate(1.2);
  border:1px solid rgba(255,255,255,.85); border-radius:32px;
  box-shadow:0 40px 90px rgba(60,50,10,.14), inset 0 1px 0 #fff`.

## Backdrop (CSS only, no new images)
```css
.ol-wrap{background:
  radial-gradient(900px 560px at 8% -12%, rgba(212,175,55,.16), transparent 65%),
  radial-gradient(760px 520px at 96% 110%, rgba(163,230,53,.10), transparent 65%),
  linear-gradient(180deg,#fffef9,#fbf8ef 55%,#fffdf6)}
.ol-orb{filter:blur(70px);opacity:.5} /* keep existing .ol-orb-a/b, recolor gold/pale-lime, 26s drift */
```
Optional fine grid: `background-image:linear-gradient(rgba(28,36,23,.035) 1px,transparent 1px),…;background-size:56px 56px` masked radially — subtle "control room" feel.

## Brand panel (new `.ol-brand`, additive markup)
- `/logo.webp` 56px, radius 16, gold ring: `box-shadow:0 0 0 1px rgba(201,162,39,.45),0 14px 30px rgba(120,100,40,.25)`.
- Kicker `.ol-kicker`: `letter-spacing:.28em; font-size:11px; color:#a8842a` — "STORVIA · OWNER CONSOLE".
- Heading (serif stack `Georgia,'Times New Roman',serif`, 40px, ink `#1c2417`):
  mode-aware copy already in form — keep, style only. Sub-line 15px `#5b6650`, max 2 lines.
- Three quiet trust rows (`.ol-points`, 13px, gold dot markers): "Owner-only access",
  "Email code verification", "Full platform control". Minimal text, no paragraphs.
- Hairline divider `border-right:1px solid rgba(28,36,23,.08)` between panels.

## Form side (existing selectors, restyle)
- Labels `.ol-card label`: 12px, uppercase, `letter-spacing:.12em`, `#6b7256`.
- `.ol-input`: `padding:15px 17px; border-radius:16px; font-size:16px` (≥16px stops
  iOS zoom); `background:rgba(255,255,255,.85); border:1px solid rgba(28,36,23,.14)`;
  focus: `border-color:#c9a227; box-shadow:0 0 0 4px rgba(201,162,39,.18); outline:none`.
- Password: add show/hide eye toggle button (`.ol-eye`, absolute right, 40px hit area,
  `type="button"`, aria-label) — markup addition only, no logic change.
- `.ol-code` (OTP): 6-box feel without splitting input — `font-size:28px; letter-spacing:.5em;
  text-align:center; font-variant-numeric:tabular-nums; padding-left:calc(17px + .5em)` to optically center.
- `.ol-btn` CTA: full-width pill, gold gradient
  `linear-gradient(135deg,#e7c65a,#c9a227 55%,#a8842a)`, ink text `#2b2006`, 700;
  hover `translateY(-2px)` + deeper shadow; active `translateY(0)`; disabled 60% + wait.
  Busy state: spinner ring via `::after` when `disabled` (CSS only).
- `.ol-ghost` (Resend): transparent, hairline border, ink text; hover gold tint bg.
- `.ol-err/.ol-msg`: keep red/lime tints, radius 14, add left accent bar 3px.
- `.ol-alt` footer links: 13px muted; "Seller? Normal login" stays — separation cue.
- Step indicator for setup→verify: two dots (`.ol-steps`) above heading, gold filled = current.

## Motion (respect `prefers-reduced-motion`)
- Card entrance: `opacity/translateY(14px)→0`, .7s `cubic-bezier(.22,1,.36,1)`;
  children stagger via `animation-delay` on `.ol-card>*:nth-child(n)` (60ms steps).
- Mode switch (setup→verify): form key change replays a soft fade/slide — add
  `key={mode}` on `<form>` if not present; CSS animation does the rest.
- Orbs drift 26–32s alternate (reuse auth-glass keyframe pattern, own names `ol-drift-*`).
- `@media (prefers-reduced-motion:reduce){.ol-wrap *{animation:none!important;transition:none!important}}`

## Mobile perfection checklist
- 360–430px: card radius 26, padding 26px 22px; heading 28px; inputs 16px; CTA 54px tall.
- `100dvh` + safe padding; keyboard open must not clip CTA — grid centering + page scroll allowed.
- Tap targets ≥44px (eye, ghost, links padded). No horizontal scroll: orbs `overflow:hidden` on wrap.

## Don'ts
- No dark theme, no lime-dominant look (seller identity), no pill nav, no stock photos,
  no extra routes/links, no hardcoded email/password in markup, no logic edits in
  `route.ts`/`lib/auth.ts`. Verify visually at 390px + 1280px; success = owner lands
  directly on `/owner` sidebar, non-owner sees rejection in `.ol-err`.
