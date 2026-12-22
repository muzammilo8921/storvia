# Owner — mobile (agent 80/100)

Scope: `/owner-login` (`app/owner-login/page.tsx`, `components/owner-login-form.tsx`,
`app/owner-login/owner-login.css`) + `/owner/*` (`app/owner/layout.tsx` →
`.dash > OwnerSidebar + main.main`, `components/owner-sidebar.tsx` inline `<style>`).
Light white glass stays. **No bottom pill menu** — keep the existing ≤820px pattern:
sticky glass top bar (`.osb`) + horizontally scrollable nav row. Global help already in
`app/responsive.css` (imported after `globals.css`): overflow-x clip, table scroll,
16px inputs ≤640px, `.main{padding:18px 14px 40px}` ≤820px. Viewport already correct
in `app/layout.tsx`: `width=device-width, viewportFit:'cover',
interactiveWidget:'resizes-content'` — do not add `maximumScale` (a11y/zoom ban).

## 1. Owner login on phones (`owner-login.css`, currently only one ≤480px rule)
Already good: `.ol-wrap{min-height:100dvh}` (keyboard-safe), `.ol-input{font-size:16px}`
(no iOS focus-zoom), `inputMode="numeric" autoComplete="one-time-code"` on `#ol-code`,
`autoComplete=email/new-password/current-password`. Add:
```css
.ol-wrap{padding:max(16px,env(safe-area-inset-top)) 14px
  max(16px,env(safe-area-inset-bottom))}
@media(max-width:480px){
 .ol-card{padding:26px 20px 22px}
 .ol-btn,.ol-ghost{min-height:52px}            /* thumb target, setup/verify too */
 .ol-alt a{display:inline-block;padding:10px 4px} /* "Normal login" tap area */
 .ol-code{font-size:24px;letter-spacing:.32em;text-indent:.32em} /* 6 digits fit 320px;
   text-indent re-centres despite trailing letter-spacing */
 .ol-orb-a{width:240px;height:240px}.ol-orb-b{width:210px;height:210px} /* less blur cost */
}
@media(max-height:560px){ /* landscape / keyboard open: card must scroll, not clip */
 .ol-wrap{place-items:start center;overflow-y:auto}
 .ol-logo{width:40px;height:40px}.ol-card h1{font-size:24px;margin-bottom:12px}
}
```
Form tweaks in `owner-login-form.tsx`: drop `autoFocus` on touch (keyboard covers the
card + jumps layout on load) — `autoFocus={typeof matchMedia!=='undefined' &&
matchMedia('(pointer:fine)').matches}` or just remove it; add
`enterKeyHint="next"` (email/password in setup) / `"go"` (verify code) and
`autoCapitalize="none" spellCheck={false}` on `#ol-email`. On mode switch
(login→setup→verify) move focus to first field of the new step and `scrollIntoView({block:'center'})`
so the OTP field is never hidden behind the keyboard. Error `.ol-err` is `role="alert"` —
also scroll it into view on submit failure. Keep non-owner rejection message generic.

## 2. Owner shell ≤820px (`owner-sidebar.tsx` inline style, lines ~139–154)
Current: `.dash{grid-template-columns:1fr}`, `.osb{position:sticky;top:8px;margin:8px}`,
badge/search/toggle/headings hidden, `nav` = swipe row, `.osb-foot` wraps. Polish:
```css
@media(max-width:820px){
 .osb{top:max(8px,env(safe-area-inset-top));z-index:40;
   box-shadow:0 12px 32px rgba(101,163,13,.16)} /* sticky bar floats over glass cards */
 .osb nav{scroll-snap-type:x proximity;padding:2px 2px 6px;
   -webkit-mask-image:linear-gradient(90deg,transparent,#000 18px,#000 calc(100% - 18px),transparent);
           mask-image:linear-gradient(90deg,transparent,#000 18px,#000 calc(100% - 18px),transparent)}
 .osb nav a{scroll-snap-align:start;min-height:44px;padding:10px 14px} /* was ~38px tall */
 .osb-logo{min-height:44px}.osb-foot a,.osb-foot>button{min-height:44px}
 .dash .main{padding:6px 14px calc(40px + env(safe-area-inset-bottom))}
}
@media(max-width:380px){.osb-logo span{display:none} /* logo mark only, nav gets room */
 .main h1{font-size:23px}.kpis{grid-template-columns:repeat(2,1fr)}}
```
Keep the existing `useEffect` that scrolls `.osb-active` into view ≤820px, but add
`behavior:'instant'` on first mount (smooth scroll on load looks like a glitch) and
`inline:'center'`. Nav order matters on mobile since only ~3 items show: put
Overview, Users, Stores, Orders, Revenue first; rare pages (campaigns/apps/themes)
last. `.osb-count` badges must stay `flex:none` so counts never squeeze labels.

## 3. Owner pages content (`app/owner/*/page.tsx`, via `app/responsive.css`)
- Tables (users/stores/orders/products/subscribers): already `display:block;
  overflow-x:auto` ≤640px — add a right-edge fade + `th{position:sticky;top:0}` is
  impossible in block tables, so instead cap cell width: `td{max-width:180px;
  overflow:hidden;text-overflow:ellipsis}` except action cells; keep row action
  buttons `min-height:40px;white-space:nowrap` (plan-assign select in users page
  needs `min-width:150px;font-size:16px` or iOS zooms on focus).
- KPI/stat grids: force 2-up ≤640px (`repeat(2,1fr)`), never 1-up (endless scroll)
  or 3-up (crushed numbers); `.kpi b{font-size:22px}` ≤380px.
- Charts: `.bars` already 150px tall ≤820px; add `overflow-x:auto` wrapper behaviour
  via `.card:has(.bars){overflow-x:auto}` and `.bar{min-width:10px}` so 30-day
  revenue/analytics bars swipe instead of vanishing. Same for
  `app/owner/revenue/revenue.css` and `components/analytics-cohorts.tsx` grids:
  `[style*="grid-template-columns"]` 1fr rule already covers inline grids ≤640px —
  verify cohort heatmap keeps `min-width` + card-level scroll, not page scroll.
- Forms (settings/announcements/campaigns): `.form-grid` 1fr ≤640px already; make
  submit `.btn` full-width sticky-bottom inside the card on ≤640px
  (`position:sticky;bottom:12px`) so long settings forms are saveable one-handed.
- Long emails/store names: `.osb-badge-owner` hidden on mobile already; in tables
  add `td{overflow-wrap:anywhere}` for email columns only.

## 4. Verify (360×740, 390×844, 320×568, landscape 740×360)
No horizontal page scroll on `/owner-login`, `/owner`, `/owner/users`,
`/owner/revenue`; keyboard open on login keeps CTA reachable; OTP code centred and
fully visible; sticky `.osb` never covers `.main h1` anchor jumps (add
`.main [id]{scroll-margin-top:120px}` ≤820px); tap targets ≥44px; reduced-motion
already disables `.osb`/`.ol-*` animation — keep it.
