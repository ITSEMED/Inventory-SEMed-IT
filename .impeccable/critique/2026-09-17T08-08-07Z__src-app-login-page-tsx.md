---
target: login page (/login) desktop+mobile
total_score: 26
max_score: 36
na_heuristics: 7
p0_count: 1
p1_count: 2
target_identity: "file:C:\\Users\\IT\\Documents\\GitHub\\Inventory-SEMed-IT\\src\\app\\login\\page.tsx"
target_fingerprint: "sha256:60612c07f2604da1da2a2857a5a4fea83364d86af4f9fab475f394ae2cf20a36"
target_path: "C:\\Users\\IT\\Documents\\GitHub\\Inventory-SEMed-IT\\src\\app\\login\\page.tsx"
timestamp: 2026-09-17T08-08-07Z
slug: src-app-login-page-tsx
---
# Design Critique: Login Page (`/login`) — SEMed Nexus

Method: dual-agent (A: design review · B: detector/browser evidence), plus source-level verification of two disputed claims (`src/app/login/login-client.tsx`, `login-circuit.css`, `src/app/auth/sso/route.ts`).

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|---|---|---|
| 1 | Visibility of System Status | 2/4 | Two silent-failure modes: dead MS365 button, and mobile taps on input padding do nothing |
| 2 | Match Between System & Real World | 4/4 | Natural Thai copy, correct domain terms |
| 3 | User Control & Freedom | 3/4 | Back link + show/hide password work; no cancel on in-flight login |
| 4 | Consistency & Standards | 3/4 | Standard conventions; one small internal inconsistency (forgot-password hit-area) |
| 5 | Error Prevention | 2/4 | noValidate + empty/malformed submit both return generic "wrong credentials" |
| 6 | Recognition Rather Than Recall | 4/4 | Placeholder format hint, autocomplete wired |
| 7 | Flexibility & Efficiency | n/a | Login form, Enter-to-submit covers what matters |
| 8 | Aesthetic & Minimalist Design | 2/4 | Duplicated brand/tagline + micro-typography noise (10-11px text, uppercase, tight leading) |
| 9 | Error Recovery | 3/4 | Clear error alert; doesn't clear on retype |
| 10 | Help & Documentation | 3/4 | Forgot-password flow proactively reassures at the friction point |

Total: 26/36 (Heuristic 7 n/a) — 72%, "Good" band.

## Design Specificity Verdict

Bespoke, iterated design system (documented WCAG fixes with dated measurements, reduced-motion-aware canvas animation, deliberate 44px touch-target hacks on .lgc-back/.lgc-eye/.lgc-tgl). Correction to Assessment A: the MS365 route (`src/app/auth/sso/route.ts`) DOES exist and is real Supabase OAuth code — it almost certainly fails because the Azure provider isn't configured, and the failure redirect's `?error=sso_failed` param is read by nothing in the client. Detector found 39/38 live findings (desktop/mobile), all warning severity; the 14x "ai-color-palette / cyan" findings are a labeling false positive (actual color is brand emerald #10b981, not cyan) but the micro-typography findings (tiny-text, wide-tracking, all-caps-body, tight-leading) are independently confirmed via getComputedStyle.

## What's Working

- .lgc-back/.lgc-eye/.lgc-tgl all use a documented invisible ::before hit-area expansion to hit ~44x44px touch targets without shifting layout.
- prefers-reduced-motion freezes the canvas animation to a still frame, not just disabling a transition.
- Forgot-password flow is anti-enumeration and ends on genuine reassurance ("check spam").

## Priority Issues

[P0] "Login with Microsoft 365" fails silently every time in production — real OAuth call, likely unconfigured Azure provider, failure param never read by the client. Fix: configure or hide the button; handle `?error=sso_failed`.

[P1] Empty and malformed-email submissions return the identical "wrong credentials" message as a real bad password (noValidate + no client-side pre-check). Fix: add a pre-flight check before calling signIn().

[P1] Email/password inputs visually promise a ~52px tappable box; only ~24px is real (`.lgc-inp{align-items:center}` doesn't stretch the input to fill the row) — verified clicking the visible padding does not focus the input. Fix: `.lgc-inp input{align-self:stretch}`.

[P2] Brand name + tagline duplicated on one screen (pinned corner + hero, both simultaneously visible on desktop, stacked on mobile), pushing the task ~1 screen down on mobile. Fix: drop the redundant hero repeat.

[P2] Dark-mode contrast on subtitle/footer text sits at/below 4.5:1 against the animated canvas background (flat-color math says pass; two independent pixel-sampling passes disagree and vary with the animation). Fix: bump glass-panel opacity behind these two text elements in dark mode.

[P3] Auto-focus on email field skips keyboard users past the theme toggle and back-link (Shift+Tab only). Fix: reconsider or accept explicitly.

[P3] "ลืมรหัสผ่าน?" hit-area (`::before{inset:-9px -8px}` on an 18px link) reaches ~36px, short of the 44px its sibling controls hit exactly. Fix: `inset:-13px -8px`.

## Persona Red Flags

Jordan (confused first-timer, non-IT staff with a one-time login): told the page is "IT staff only" despite genuinely holding an account; tries MS365 SSO and gets silently bounced.

Casey (distracted mobile user): scrolls past duplicated brand block, taps the padding of an input expecting it to focus, nothing happens, no feedback.

Sam (accessibility-dependent): tab order/focus rings are solid, but never discovers the theme toggle/back-link without Shift+Tab, and dark-mode subtitle/footer text sits right at the contrast floor.

## Minor Observations

Eye-toggle aria pattern is good and reusable; error banner doesn't clear/re-announce on retype; no horizontal overflow at 375px; two detector findings (layout-transition, cramped-padding) lack selector detail so magnitude unconfirmed.

## Provocative Questions

1. If non-IT staff genuinely hold logins, is "for IT staff only" copy that never caught up with who actually has an account?
2. The MS365 button is fully built and never got its failure path wired to anything visible — shipped ahead of config on purpose, or forgotten?
3. Was the gap between the input's visual weight (52px pill) and its real hitbox (24px) ever intentional, or did they just drift apart across separate CSS passes?
