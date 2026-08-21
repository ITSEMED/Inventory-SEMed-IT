---
target: src/app/(main)/stock/[id]/page.tsx
total_score: 25
max_score: 36
na_heuristics: 10
p0_count: 0
p1_count: 2
timestamp: 2026-08-21T08-15-07Z
slug: src-app-main-stock-id-page-tsx
---
Method: dual-agent (A: general-purpose design-review agent · B: general-purpose detector/evidence agent)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Scanner has a clear starting/scanning/error state machine; a successful scan just closes the dialog with no "captured: XXXX" confirmation |
| 2 | Match System / Real World | 3 | Precise Thai labels ("สี/ตัวเลือกอื่นของสินค้านี้", "บาร์โค้ด") |
| 3 | User Control and Freedom | 3 | Dialogs have cancel/close paths; scanner error state has no in-dialog retry, requires full close+reopen |
| 4 | Consistency and Standards | 3 | `variantLabel` is a bare Input while brand/unit/location are all Combobox with historical suggestions — the one new field breaks the pattern every sibling field follows |
| 5 | Error Prevention | 2 | No duplicate-guard on variantLabel+barcode combos — two siblings can share an identical label and look indistinguishable |
| 6 | Recognition Rather Than Recall | 3 | Combobox pattern good where used; variantLabel should be the same and isn't |
| 7 | Flexibility and Efficiency | 3 | Barcode camera capture is a real efficiency win for the receiving workflow |
| 8 | Aesthetic and Minimalist Design | 3 | Spec-chip grid, badge row, card rhythm match Lumen Console vocabulary cleanly |
| 9 | Error Recovery | 2 | Camera error text is decent but gives no actionable retry control, only a workaround |
| 10 | Help and Documentation | n/a | Internal tool, no onboarding expected — not a meaningful gap |
| **Total** | | **25/36** | **Good — address weak areas** |

## Design Specificity Verdict

**LLM assessment:** The page follows the app's existing card/chip/pill vocabulary faithfully rather than inventing new visual language for the two new fields (variantLabel, barcode) — internally consistent with DESIGN.md §0/§3. Careful, documented engineering for field-use conditions: 44px touch targets on mobile buttons, safe-area-aware bottom action bar with an explicit comment avoiding a double-bottom-bar collision. The scanner's explicit state machine with an actionable Thai fallback ("พิมพ์รหัสเอง") avoids a silent dead end.

**Deterministic scan:** `detect.mjs --json` against all 5 target files → exit 0, `[]` (zero mechanical findings). Manual pass (Assessment B) found: no hardcoded colors, no window.confirm/alert/prompt, no Date.now() in render, no raw `<table>` in the target files (stock-ledger.tsx's table is correctly wrapped in overflow-x-auto), all truncate usages correctly paired with min-w-0, all icon-only buttons carry aria-label. Touch targets on the barcode-capture-field dialog trigger button are correctly 44px on mobile. One unverifiable item: the shared Dialog component's default close button's touch-target size couldn't be confirmed from this file alone (not a defect, just out of this file's control).

**False positives:** none noted by either assessment.

## Overall Impression

The new fields are well-integrated visually but the headline feature of this session — the sibling-variant list that lets staff see "this is the black one, there's also white in stock" — is invisible on mobile, which is exactly where the field-work persona this project explicitly prioritizes (per PRODUCT.md) would need it most.

## What's Working

1. Reuses existing design-system components faithfully rather than inventing new visual language for the two new fields.
2. Careful, documented mobile-field-use engineering: 44px touch targets, safe-area-aware bottom bar, explicit comment avoiding a double-bar collision.
3. Barcode scanner's explicit state machine with an actionable Thai fallback message avoids a silent dead end even without a retry button.

## Priority Issues

**[P1] The entire new "sibling variant" feature is invisible on mobile** — `page.tsx` wraps the whole right rail (including the new "สี/ตัวเลือกอื่นของสินค้านี้" card) in `hidden lg:block`. Mobile gets hero, spec chips, stock card, KPIs, ledger, and the bottom action bar — no sibling-variant list at all.
Why it matters: IT staff doing field stocktaking on phones is a named primary use case for this project, and they're exactly the persona standing in front of a shelf of color variants who'd need this list.
Fix: add a mobile-visible sibling-variant card inserted into the left column stack near the spec-details card, same collapse-if-empty guard.
Suggested command: /impeccable adapt

**[P1] variantLabel is free-text Input while every structurally similar field is a Combobox with historical suggestions** — brand/unit/location all use Combobox fed by lookup helpers; variantLabel doesn't.
Why it matters: sibling-grouping logic hinges on exact match of name+brand+model, and variantLabel is the only field visually distinguishing sibling rows — typo drift ("ดำ" vs "สีดำ" vs "Black") silently breaks the feature this field exists for.
Fix: add getStockVariantLabels() alongside existing lookup helpers, switch the field to Combobox.
Suggested command: /impeccable harden

**[P2] Barcode scanner has no in-dialog retry after an error** — once the scanner hits its error state, the only recovery is fully closing and reopening the dialog, with no indication that's the fix.
Fix: add a retry button in the error branch that re-keys/remounts the scanner body without closing the dialog.
Suggested command: /impeccable clarify

**[P2] Sibling-variant list has no cap or scroll container** — the query has no `take` and the card has no max-height/scroll, so a product family with many variants grows the rail card unbounded.
Fix: cap the query (e.g. take: 12) and/or wrap in a scrollable container with a "ดูทั้งหมด" link if truncated.
Suggested command: /impeccable optimize

**[P3] Barcode value inconsistent typography vs. SKU** — SKU is font-mono in the hero; the barcode value in the spec-chip grid isn't, despite being the same category of identifier directly below it.
Suggested command: /impeccable typeset

## Persona Red Flags

**Casey (Distracted Mobile User):** Hit hardest by the mobile-invisibility issue — the entire reason the sibling-variant feature exists never reaches her screen. A failed camera permission with no retry button is exactly the kind of friction that causes mid-stocktake abandonment.

**Riley (Stress Tester):** Two identical variantLabel values across siblings render as visually indistinguishable rows, differentiated only by tiny secondary SKU text — easy to grab the wrong sibling. No apparent uniqueness signal on barcode either.

## Minor Observations

- The variantLabel badge in the hero pill row uses the exact same gray pill classes as the category badge next to it — hard to tell "หมวดหมู่" from "สี/ตัวเลือก" apart by style alone.
- Sibling-variant rows are text-only despite the feature's purpose being to distinguish colors — no swatch/thumbnail, only a text label (understandable given no color-hex field exists, worth flagging as a natural next iteration).

## Questions to Consider

- Should "color/variant" be a free-text label at all, or a proper color value so the UI can render an actual swatch?
- Why does the session's headline feature not appear anywhere on mobile, when the field-work persona is the one most likely to need it?
- Is barcode uniqueness enforced anywhere below the UI?
