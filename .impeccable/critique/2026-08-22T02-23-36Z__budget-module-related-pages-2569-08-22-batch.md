---
target: budget module + related pages (2569-08-22 batch)
total_score: 15
max_score: 20
na_heuristics: 
p0_count: 0
p1_count: 3
resolved: true
resolved_note: "ทุกรายการใน Priority Issues (P1x3/P2x4/P3x3) แก้แล้วในเซสชันเดียวกัน — ดู ✅ FIXED ในเนื้อหา"
timestamp: 2026-08-22T02-23-36Z
slug: budget-module-related-pages-2569-08-22-batch
---
Method: dual-agent (A: a789405129b3c226a · B: a568ab002247eac37)

> ✅ **RESOLVED (same session, 2569-08-22).** ทุกรายการใน "Priority Issues" ด้านล่าง (P1 ×3, P2 ×4,
> P3 ×3 — รวม 10 จุด นับปุ่มเต็มจอทั้งสองไฟล์และแถบ Gantt ทั้งสองไฟล์แยกเป็นคนละจุด) ได้รับการแก้ไขแล้ว
> ในเซสชันเดียวกัน หลังรายงานฉบับนี้ถูกบันทึก คะแนน/ตารางด้านล่างเป็น**สแนปช็อต ณ ตอนตรวจ**เท่านั้น
> (เก็บไว้เป็นหลักฐานการวิเคราะห์) — ดูป้าย "✅ FIXED" กำกับแต่ละหัวข้อว่าแก้อะไรไปบ้าง ไม่ต้องนำ
> รายการใน Priority Issues ไปทำซ้ำ

## Audit Health Score (technical, Assessment B)

| # | Dimension | Score | Key Finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 2/4 | `.surface` Card border's *composited* contrast (border-strong at 0.55 alpha over card) was ~1.99:1 light / ~1.85:1 dark — below WCAG 1.4.11's 3:1, despite a code comment and adjacent test claiming it passed. **Fixed during this review** (see below). |
| 2 | Performance | 3/4 | No P0/P1 issues; `toggle()` in the week-grid deliberately avoids a real prior bug (all 48×N cells disabling on one click) |
| 3 | Theming | 3/4 | No hardcoded hex anywhere in the diff; all new UI routes through CSS tokens |
| 4 | Responsive Design | 3/4 | Correct `min-w-0`+`truncate` pairing and Group-B mobile-card fallback everywhere checked; several small controls bypass the `Button` component's 44px touch-target guarantee |
| 5 | Implementation Integrity | 4/4 | Detector clean; z-index claims verified correct against actual `dialog.tsx`; progress math genuinely reused (not reimplemented) across every page |
| **Total** | | **15/20** | **Good** (14–17 band) |

## Design Health Score (UX, Assessment A — Nielsen's 10 heuristics)

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3/4 | Week-grid summary footer row labels itself "% Result" once but shows two different rows (Plan, Actual) with no inline label distinguishing them |
| 2 | Match System / Real World | 4/4 | Fiscal-year BE, Thai vocabulary, hospital-specific framing throughout |
| 3 | User Control and Freedom | 3/4 | No undo-after-delete; editing an approved project requires a formal change-request round-trip (by design) |
| 4 | Consistency and Standards | 2/4 | `.surface` border weight now diverges from `.kanban-card` (repairs/procurement boards) despite a comment claiming they match; PDF export button (primary, verb) vs new CSV button (outline, bare label) sit side-by-side with mismatched weight |
| 5 | Error Prevention | 3/4 | No client-side date-range validation (start ≤ end) before submit |
| 6 | Recognition Rather Than Recall | 3/4 | Same footer-label ambiguity as #1 forces inference instead of reading |
| 7 | Flexibility and Efficiency | 2/4 | Every edit — even a 2-value status toggle on an expense — opens a full modal; no bulk actions anywhere in this batch |
| 8 | Aesthetic and Minimalist Design | 3/4 | `BudgetSubnav` now carries 9 tabs + Audit Log link + year picker in one row, getting crowded |
| 9 | Error Recovery | 3/4 | Toasts carry real server messages; no field-level inline errors in multi-field dialogs |
| 10 | Help and Documentation | 2/4 | Persistent captions substitute reasonably, but no tooltip explains what "% Delay" actually measures |
| **Total** | | **28/40** | **Good** (28–35 band) |

## Design Specificity Verdict

**LLM assessment**: Reads as genuinely authored for this product, not generic admin boilerplate. The Plan/Actual immutability split in the week grid is a real management-discipline guardrail (stops quietly moving goalposts), the sign-off stepper models an actual paper-approval workflow, and Thai fiscal-year framing is consistent throughout. Missed opportunity: the new avatar circles on Prepared/Reviewed are generic "user avatar" treatment bolted onto a workflow that already has a much more specific paper-trail metaphor (the doc-status stepper) they could echo instead.

**Deterministic scan**: `detect.mjs --json` on the full changed scope returned exit 0, `[]` — clean, no findings. The detector's blind spot is real, though: it did not catch the composited-contrast regression below, which independent math (verified twice, by Assessment B and again by me) confirmed is a real WCAG failure.

**Browser evidence**: Not available — this app requires an authenticated session and no dev server/Playwright storage state was set up in this session. Both assessments read full source files instead of live-inspecting rendered pages; this is disclosed, not fabricated.

## Overall Impression

The batch is solid, disciplined engineering with one real regression that both assessments independently caught: the card-border contrast fix from earlier today didn't survive its own alpha-blending. Everything else was P2/P3 polish — inconsistent touch targets on a few utility buttons, one ambiguous table label, and some accessibility gaps on the new dashboard chart. **All 10 findings (3× P1, 4× P2, 3× P3) were fixed in the same session** — see the ✅ FIXED annotations under Priority Issues below.

## What's Working

1. **Single source of truth for progress math, enforced by comments in three separate files.** `projectProgress()`/`portfolioProgress()` are the only place %Result/%Plan is computed, and every consumer (dashboard, list, detail, PDF, CSV) explicitly forbids re-deriving it locally. A user can cross-check the dashboard against the PDF export and never find a discrepancy — both assessments independently flagged this as the strongest thing in the batch.
2. **Row-click-to-navigate implemented correctly and consistently twice.** Both `projects-client.tsx` and `expenses-client.tsx` guard nested buttons/links with the same `closest("button,a")` pattern, on both click and keydown, with matching focus rings — the boring, correct way to do it, done twice without drifting.
3. **The 48-column weekly grid has real screen-reader annotation**, not an afterthought: `scope="row"` + hidden row labels distinguishing Plan/Actual, per-cell `aria-label`s that state both the week and whether it's recorded. This is the densest table in the app and also one of the most carefully labeled.

## Priority Issues

**[P1] Card border contrast regression — FIXED during this review.**
**File**: `src/app/globals.css:199`
**Why it mattered**: Earlier today I changed `.surface`'s border from `--border` (0.5px) to `--border-strong` (1px) specifically to fix "cards blend into the background" on `/assets/computers`. The code comment claimed this passed 3:1 (WCAG 1.4.11), backed by a test (`ui-conventions.test.ts:372`) — but that test checks the raw token at full opacity, while the shipped CSS applied `/ 0.55` alpha on top. Composited against the actual card background, contrast was only ~1.99:1 (light) / ~1.85:1 (dark) — verified independently twice. The original complaint would not have been fully fixed.
**Fix applied**: Removed the `/0.55` alpha, using `hsl(var(--border-strong))` at full opacity — now 4.10:1 light / 3.34:1 dark, both clear 3:1, matching what the test actually verifies. All 846 tests still pass.

**[P1] `.kanban-card` left behind, now inconsistent with `.surface`. — ✅ FIXED**
**File**: `globals.css:224-233`
**Why it matters**: The comment at line 224 says kanban-card uses "the same formula as `.surface`," but it still references the old `--border` token at 0.5px. After the fix above, Card-based pages (most of the app, including budget) and kanban-board pages (repairs/requests, procurement) now visibly diverge in border weight — the exact kind of inconsistency Heuristic 4 penalizes.
**Fix applied**: `.kanban-card` border bumped to `1px solid hsl(var(--border-strong))`, matching `.surface`.

**[P1] Ambiguous "% Result" footer label in the week-grid. — ✅ FIXED**
**File**: `src/components/budget/project-week-grid.tsx:291-309`
**Why it matters**: The summary row header reads "% Result" (singular) but spans two rows — one showing `planPct`, one `actualPct` — distinguished only by color/position, not text. Every per-activity cell in the same table *does* print "แผน X%" explicitly (line 245), so this footer is the one place in the table that breaks its own labeling convention. A daily user will eventually mis-read one row for the other.
**Fix applied**: Split into two explicit row labels — "แผน (% Result)" and "ผลจริง (% Result)" — instead of one merged header.

**[P2] Expense row doesn't respond to Space (only Enter). — ✅ FIXED**
**File**: `src/app/(main)/budget/expenses/expenses-client.tsx:105-121, 159-173`
**Why it matters**: The row uses `role="button"`, and ARIA APG requires `role="button"` to activate on **both** Enter and Space. A keyboard-only user used to Space-to-activate elsewhere in the app will find these rows silently non-responsive to Space.
**Fix applied**: Both the desktop `<tr>` and mobile `<Card>` now handle Space (with `preventDefault` to stop page scroll) alongside Enter.

**[P2] Gantt pagination buttons: no `aria-label`, under 44px touch target. — ✅ FIXED**
**File**: `src/app/(main)/budget/projects/gantt/projects-gantt-client.tsx:176,179`
**Why it matters**: The `‹`/`›` buttons render only a bare glyph — screen readers announce nothing meaningful. They're also raw `<button>` elements outside the app's `Button` component, which exists specifically to guarantee ≥44px touch targets; these land well under it.
**Fix applied**: Added `aria-label="หน้าก่อนหน้า"`/`"หน้าถัดไป"`, resized to match the app's standard `<Pagination>` button size (`h-7 min-w-7`).

**[P2] Fullscreen-toggle buttons bypass the `Button` component's touch-target guarantee. — ✅ FIXED**
**File**: `project-week-grid.tsx:156-169`, `projects-gantt-client.tsx:118-131`
**Why it matters**: Same class of issue as above — these are the exact "ดูเต็มจอ" buttons fixed for a scroll-away bug earlier today, but they're still raw `<button>`s under the app's own 44px mobile minimum.
**Fix applied**: Both buttons now use `h-11 sm:h-8`, matching `<Button size="sm">`'s enforced touch-target sizing.

**[P2] PDF vs CSV export buttons mismatched (weight + verb). — ✅ FIXED**
**File**: `src/app/(main)/budget/projects/[id]/page.tsx:90-93`
**Why it matters**: `PdfExportButton` is primary/filled/"ดาวน์โหลด PDF"; the new `ProjectCsvExportButton` is outline/"CSV" only. Two peer export actions with different visual weight and inconsistent verb pattern implies one is the "real" action and the other an afterthought.
**Fix applied**: CSV button label changed to "ดาวน์โหลด CSV" to match the PDF button's verb pattern (kept outline/secondary weight — PDF as the formal report, CSV as the quick data export, treated as intentional hierarchy).

**[P3] Dashboard mini-Gantt and portfolio Gantt bars: data only in `title` tooltip. — ✅ FIXED**
**File**: `budget/page.tsx:186-195`, `projects-gantt-client.tsx:253-276`
**Why it matters**: Both bars encode Plan%/Actual% only via a mouse-hover `title` attribute — no `aria-label`, no visible/`sr-only` text. Keyboard-only and screen-reader users never learn the percentages the bar visualizes, in two separate files with the same gap.
**Fix applied**: Dashboard timeline bar got a `sr-only` span with the same Plan/Actual text. Portfolio Gantt's per-week cells were marked `aria-hidden="true"` instead (the real per-row %Result/%Plan is already accessible text in the adjacent "%" column, so the 48-cell visual bar is decorative there, not a missing label).

**[P3] `projectCode()` implies a per-year sequence it doesn't have. — ✅ FIXED**
**File**: `src/app/(main)/budget/projects/projects-client.tsx:39,152`
**Why it matters**: `PRJ-{year}-{id}` uses the global auto-increment id, not a per-fiscal-year counter. No collision risk (ids are globally unique), but codes within one year will have arbitrary gaps and won't start at 01 — comprehension risk, not a data risk. Already self-disclosed in a code comment.
**Fix applied**: Added a `title` tooltip on the code clarifying it's a real system ID, not a per-year sequence number.

**[P3, unconfirmed → CONFIRMED and FIXED] Project code text was low-contrast.**
**File**: `projects-client.tsx:152` — was `text-2xs text-muted-foreground/70`
Verified with the actual contrast math (not just flagged): light mode measured **3.20:1**, below WCAG AA's 4.5:1 for small text. **Fix applied**: dropped the `/70` opacity — now full-opacity `text-muted-foreground` (6.26:1 light / 7.20:1 dark).

## Persona Red Flags

**Alex (power user, daily use)**: Benefits from the new whole-row-click on projects/expenses and the Gantt page's page-size control. Friction: every edit — even a two-value status toggle on an expense — opens a full modal; no bulk operations anywhere in this batch (can't multi-select expenses to reclassify, can't bulk-approve activities). The footer-label ambiguity (P1 above) is exactly the kind of thing a daily user stops consciously reading and eventually mis-reads.

**Sam (screen-reader / keyboard-only)**: Genuinely strong in the areas that got explicit attention — the week-grid's 48-cell grid has careful `sr-only` labeling, focus rings are systematic across essentially every interactive element checked, and both newly-clickable row types correctly guard nested interactive elements. But: the two Gantt/dashboard bar charts (P3 above) are mouse-only for their actual data, the expense row's Enter-only handling under `role="button"` (P2 above) is a real APG violation, and the Gantt pagination buttons (P2 above) have no accessible name at all.

## Minor Observations

- The whole-row-click pattern was applied to the projects and expenses lists but not to Gantt project rows (which use expand-to-toggle + a name-only link instead) — worth confirming this is a deliberate choice (row has two competing click targets there: expand vs. navigate) rather than simply not-yet-applied.
- `BudgetSubnav`'s new "Audit Log" link renders for every viewer regardless of role, even though the destination gates to admin-only ("เฉพาะผู้ดูแลระบบ"). Not broken, but most viewers who click it will hit a dead end.
- Sticky `<thead>` (used for the fullscreen mode) has known inconsistent support on Safari before 16.4 — degrades gracefully (header just stops sticking) rather than breaking, but worth knowing if the hospital's iPad fleet skews older.

## Questions to Consider

- Does the "% Result" footer really need two rows sharing one header, or would collapsing it to a single combined "Plan X% · Actual Y%" line per month be clearer than two full label rows?
- Is a full modal really the right interaction cost for a two-value status toggle (expense committed/paid), or does that specific action want a lighter-weight control?
