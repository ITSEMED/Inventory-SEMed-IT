---
target: src/app/(main)/vendors/[vendorId]/page.tsx
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
timestamp: 2026-08-21T08-14-28Z
slug: src-app-main-vendors-vendorid-page-tsx
---
Method: dual-agent (A: general-purpose design-review agent · B: general-purpose detector/evidence agent)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | `setRating` has no success toast, unlike every other mutation on the page |
| 2 | Match System / Real World | 4 | Thai domain language, countdown-style contract/warranty phrasing |
| 3 | User Control and Freedom | 2 | Vendor status change (incl. "blacklist") fires with zero confirmation; contact delete requires one — inverted risk |
| 4 | Consistency and Standards | 2 | Three competing card-header idioms on one page (SectionCard vs raw Card vs CardHeader+badge), directly reproducing the duplication SectionCard was built to eliminate |
| 5 | Error Prevention | 2 | Form validation is toast-only, no `aria-invalid`/inline error tied to the Field |
| 6 | Recognition Rather Than Recall | 4 | Combobox for service type, badge+text for every status |
| 7 | Flexibility and Efficiency | 1 | No search/filter/sort on purchased assets, contracts, or claims; contracts/claims queries fully unbounded |
| 8 | Aesthetic and Minimalist Design | 3 | Clean nested-row convention, diluted by header inconsistency |
| 9 | Error Recovery | 3 | Consistent `error ?? fallback` toast pattern, no retry affordance |
| 10 | Help and Documentation | 1 | Best design reasoning (why spend totals don't sum, why no fake score) lives only in source comments, invisible on screen |
| **Total** | | **25/40** | **Acceptable — significant improvements needed** |

## Design Specificity Verdict

**LLM assessment:** Mostly authored, with generic-admin-panel patches showing through. Strongest evidence of genuine domain thinking is in code comments: `vendor-scorecard-card.tsx` explicitly refuses to invent a fake "/100" score because the system can't back it with real data; `vendor-spend-card.tsx` deliberately keeps three spend totals separate to avoid double-counting Asset vs Expense rows. This domain honesty never reaches the UI — it lives entirely in comments invisible to the user. Visually the page is built almost entirely from generic primitives (Card, SectionCard, boxed rows, badge chips) with no vendor-specific visual signature.

**Deterministic scan:** `detect.mjs --json` against all 9 target files → exit 0, `[]` (zero mechanical findings). Manual pass (Assessment B) found: `vendor-detail-view.tsx:40` calls `new Date()` directly in a client-component render path (`daysTo()`), inconsistent with the project's own stated convention of threading `nowMs` down as a prop to avoid hydration mismatch — the component receives `nowMs` as a prop but doesn't use it here. Also two `truncate` elements missing their own `min-w-0` (`vendor-contacts-card.tsx:148,157` — email/LINE spans as flex-item children without `min-w-0`; `vendor-purchased-assets-card.tsx:100-105` has `min-w-0` on the wrong element). No missing aria-labels, no raw `window.confirm`, no hardcoded colors, no raw `<table>` in scope.

**False positives:** none noted by either assessment.

## Overall Impression

The engineering discipline is real (data-honesty in the scorecard/spend cards, consistent action-feedback loop) but it doesn't survive contact with the actual screen: three different card-header patterns sit side by side, the contract-add form is separated from the contract list it feeds by a whole column, and the page's best design decisions (refusing to fabricate scores) read as missing functionality because nothing explains them to the user.

## What's Working

1. **Data-honesty discipline** — `vendor-scorecard-card.tsx` and `vendor-spend-card.tsx` refuse to synthesize numbers the system can't back up, documented directly in code.
2. **Non-color-reliant status communication** — WarrantyChip, contract pills, recurrence-rate bar all pair icon/text with color, matching DESIGN.md's rule.
3. **Consistent action feedback loop** — every mutation follows the same pending → toast → refresh shape.

## Priority Issues

**[P1] Three competing card-header idioms on one page** — `vendor-detail-view.tsx` mixes SectionCard, raw Card+CardTitle, and CardHeader+badge as siblings in the same layout, directly reproducing the duplication SectionCard's own doc comment says it exists to eliminate.
Why it matters: makes the two-column layout look inconsistent — some cards have icons+count badges, some have neither.
Fix: convert "ข้อมูลบริษัท", "เพิ่มสัญญา", "สัญญา", "ทรัพย์สินที่ดูแล" to SectionCard, passing count via its existing `actions` prop.
Suggested command: /impeccable polish

**[P1] Contract-add form separated from the contract list it feeds** — "เพิ่มสัญญา" sits at the bottom of the left column; "สัญญา" list is in the right column.
Why it matters: breaks basic proximity — no line-of-sight to where the new contract will appear, can't check for duplicates while filling the form.
Fix: co-locate the quick-add form with the contract list, or collapse it into a "+ เพิ่ม" action on that SectionCard (matching VendorContactsCard's own pattern).
Suggested command: /impeccable layout

**[P1] Spend totals shown without reconciliation** — three spend figures (asset purchases, stock receipts, per-fiscal-year net expense) render side by side with no note that they intentionally don't sum.
Why it matters: a finance-adjacent user will either add them and get a wrong total, or assume the page is broken. The correct explanation already exists — trapped in a source comment.
Fix: add a small info affordance near the spend section explaining the three figures are separate, non-additive.
Suggested command: /impeccable clarify

**[P2] Vendor status change has no confirmation, contact delete does** — selecting "บัญชีดำ" (blacklist) fires immediately with zero confirmation; deleting a phone number requires one.
Why it matters: friction is inverted relative to consequence — blacklist affects procurement/repair routing system-wide.
Fix: route status changes (at least "blacklist") through the existing `useConfirm()` hook already used on this page.
Suggested command: /impeccable harden

**[P2] Three unbounded list sections, no search/sort/filter** — contracts query has no `take`, claims derived from unbounded repairTickets, purchased assets capped at 200 server-side but no client affordance.
Why it matters: a long-tenured vendor (frequent repair shop) becomes an un-navigable wall of cards.
Fix: add lightweight client-side filter/search to purchased assets and contracts at minimum.
Suggested command: /impeccable optimize

## Persona Red Flags

**Alex (Power User):** No search/sort/filter on purchased assets, contracts, or claims. No export button despite the app having an established CSV/Excel/PDF export system elsewhere. Rating/status controls in the header row are unlabeled visually (aria-label only) — a keyboard user has to tab through one control at a time with nothing on screen confirming what each does.

**Sam (Accessibility-Dependent):** The editable `StarRating` has 5 separate `aria-label="ให้คะแนน N ดาว"` buttons with no indication of the currently-selected value to assistive tech (`aria-pressed`/`aria-current` absent) — a regression relative to the same component's own read-only variant, which correctly announces "คะแนน 3 จาก 5". Form validation errors are toast-only with no `aria-invalid`/inline message tied to the field.

## Minor Observations

- `new Date()` called directly in `vendor-detail-view.tsx:40`'s `daysTo()` inside a client-component render path — inconsistent with the project's own `nowMs`-as-prop convention used elsewhere on the same page.
- `truncate` without its own `min-w-0` in `vendor-contacts-card.tsx:148,157` (email/LINE chips) and `vendor-purchased-assets-card.tsx:100-105` (min-w-0 on the wrong element).
- `setRating` has no success toast, unlike every other mutation on the page.
- VendorAdminActions (merge/delete) is intentionally absent from this detail page (per its own comment — "cross-vendor" action belongs on the list page) but there's no link/hint pointing a user here back to the list page.
- LINE contact chip renders as a non-interactive span while phone/email are real tel:/mailto: links — subtle inconsistency in a row of otherwise-clickable chips.

## Questions to Consider

- If the team was disciplined enough to refuse a fake vendor score, why does the UI never explain that refusal to the person looking for one?
- Was the two-column card placement (contract form vs. contract list) actually planned, or did each card get placed by whichever developer built it that day?
- Was the relative risk of "blacklist a vendor" vs. "delete a phone number" actually compared before deciding which gets a confirm dialog?
