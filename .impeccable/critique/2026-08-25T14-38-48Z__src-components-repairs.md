---
target: repair/claim module (src/components/repairs, component-bom.tsx, repairs actions)
total_score: 31
max_score: 40
na_heuristics: 
p0_count: 1
p1_count: 1
timestamp: 2026-08-25T14-38-48Z
slug: src-components-repairs
---
**Method: dual-agent (A: design/UX review agent · B: detector + call-graph evidence agent)**

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | "แจ้งรออะไหล่" toggle never renders from the active-tickets list (missing `status` prop) — forces a detour to the detail page for the highest-frequency secondary action |
| 2 | Match System / Real World | 4 | Vocabulary and consequences match how IT staff actually talk about this (ส่งซ่อมภายนอก/ภายใน/เคลม, "เครื่องไปด้วยไหม") |
| 3 | User Control and Freedom | 3 | Unsaved-changes guards and cancel confirmations everywhere; cancelling a ticket that already mutated BOM isn't verified to reconcile |
| 4 | Consistency and Standards | 3 | `ReturnComponentDialog` consolidation confirmed byte-identical at both call sites — but `claimOutcome` still has two different, disagreeing option lists across two dialogs |
| 5 | Error Prevention | 4 | Solid guardrails: duplicate-ticket blocks, closed-ticket blocks, already-claimed-component blocks, disabled submit until required fields filled |
| 6 | Recognition Rather Than Recall | 3 | Good inline consequence previews per option, but the 4 component-linking entry points aren't recognizable as a set — pure discovery-by-poking |
| 7 | Flexibility and Efficiency | 3 | Bulk-cancel and quick filters exist; no bulk return, no field-collapse for the long whole-asset return form |
| 8 | Aesthetic and Minimalist Design | 3 | Nothing decorative; whole-asset return dialog is a dense 9+ field single scroll |
| 9 | Error Recovery | 3 | Server errors are specific and actionable in Thai; post-close partial failures (battery/toner/attachment) leave no retry affordance |
| 10 | Help and Documentation | 2 | No on-screen explanation of Repair Ticket vs Repair Request, or of "ผลเคลม" vs "ผลการซ่อม" — that knowledge lives only in `CONTEXT.md` |
| **Total** | | **31/40** | **Good** |

## Design Specificity Verdict

**LLM assessment**: Strongly authored for this hospital-IT workflow, not a generic ticketing skin — UPS-battery/printer-toner sub-forms appear only for the matching asset categories, component-level BOM lineage tracking (S/N old→new) is a level of granularity most asset tools don't bother with, and copy is written for what actually happens on a hospital floor (PDPA-aware soft-link to retire instead of auto-retiring; "ISO evidence fields are optional so they don't block urgent work").

**Deterministic scan**: `detect.mjs` returned 2 warning-level findings, both the `side-tab` rule (thick one-side border) — `repair-timeline.tsx:50` (`border-l-2`) and `repairs/calendar/page.tsx:10` (`border-l-4`). Both are almost certainly intentional status-accent borders on a timeline/calendar, not the "decorative slop" the rule targets; low-confidence flags, not elevated to a Priority Issue.

**Visual overlays**: Not available — no browser automation tool in this session and no dev server/Playwright storage configured. Reported as fallback signal per Assessment B, not silently skipped.

## Overall Impression

The functional core is genuinely well-built — the two consolidations done earlier today (shared `ReturnComponentDialog`, single-point outcome-setting) are confirmed clean by an independent reader with no memory of doing that work. What's holding this back from "Excellent" is that the module explains almost nothing about itself on-screen: the split between "ผลเคลม" and "ผลการซ่อม" that CONTEXT.md carefully documents is invisible to the person actually filling the form, and the newest fix has a live gap — the ticket-creation dialog still offers the exact legacy claim values the edit dialog was just trimmed of.

## What's Working

1. **`ReturnComponentDialog` consolidation holds up under independent re-read** — confirmed identical usage at `component-bom.tsx:468-478` and `repair-actions.tsx:223-233`, and each Resolution option gets a plain-language consequence preview before commit — unusually good error prevention for a BOM-mutating action.
2. **The outcome-editing fix is enforced at both layers** — `repair-edit-dialog.tsx` has no residual UI path to re-set `outcome` pre-return, and `repairs.ts:187-193` independently rejects server-side attempts to change it post-return. Not just hidden client-side.
3. **The "claim on an already-removed component" edge case is coherent end-to-end** — `machineGoesToo` forced false, the dialog's copy honestly says it won't touch BOM, and the actual transaction is verified to be a true no-op for that branch. Docs, code comments, and UI copy all agree.

## Priority Issues

**[P0] Claim-outcome legacy values are still writable from the ticket-creation dialog — reopens the exact confusion the earlier fix targeted**
- **Why it matters**: `open-repair-dialog.tsx:379-386` still offers `replaced`/`repaired` as selectable `claimOutcome` values when opening a *new* claim ticket, even though `repair-edit-dialog.tsx:35-40` trimmed those out citing ADR 0006, and CONTEXT.md says the overload "is retired going forward." A ticket created today can still get this collision baked in. Independently, Assessment B found `claimOutcome` has no shared TypeScript type anywhere — it's bare `string | null` in `repairs.ts:182`, so the two dialogs' option lists can (and did) silently diverge.
- **Fix**: Trim `open-repair-dialog.tsx`'s claim-outcome options to match `CLAIM_OUTCOMES` in `repair-edit-dialog.tsx:35-40` (pending/approved/rejected/unset only). Consider giving `claimOutcome` a real shared type so the two option lists can't diverge again.
- **Suggested command**: `/impeccable harden`

**[P1] "ผลเคลม" and "ผลการซ่อม" are never explained as two different questions anywhere the user can see**
- **Why it matters**: Both show up as similarly-worded Thai labels on the same ticket. The distinction ("did the vendor approve" vs "what physically happened to the unit") exists only in `CONTEXT.md`, invisible to the person filling the form — exactly the ambiguity that caused the data-corruption incident fixed earlier today, just one layer up.
- **Fix**: One inline caption near "ผลเคลม" in both the intake dialog and the ticket detail Fact, e.g. "สถานะอนุมัติจากผู้ขาย ไม่ใช่ผลลัพธ์ทางกายภาพ (ดู 'ผลการซ่อม')".
- **Suggested command**: `/impeccable clarify`

**[P2] "แจ้งรออะไหล่" toggle is missing from the primary daily-use surface**
- **Why it matters**: `RepairActiveTable` renders `<RepairActions>` without a `status` prop (`repair-active-table.tsx:142-145`), so the toggle's guard never fires there — only on the per-ticket detail page. For a tech triaging a dozen active tickets from the list, this is the highest-frequency status action after return/cancel, and it forces a full navigation away from the scan-and-act list view.
- **Fix**: Pass `status={r.status as "open" | "in_progress" | "waiting_parts"}` at that call site.
- **Suggested command**: `/impeccable polish`

**[P3] No signposting that 4 different entry points can link a ticket to a BOM component**
- **Why it matters**: Each of the 4 paths (BOM row send, edit-dialog link-existing, edit-dialog add-new+link, BOM add-new+link) is locally well-labeled, but nothing tells a first-timer who already opened a whole-machine ticket by mistake that they can still fix it after the fact — beyond a hint buried inside the Edit dialog they'd have to already think to open.
- **Fix**: A persistent hint on the ticket detail page itself when the asset is a computer and no component is linked yet: "ใบนี้เป็นใบทั้งเครื่อง — ผูกกับชิ้นส่วนได้ที่ปุ่มแก้ไข".
- **Suggested command**: `/impeccable clarify`

## Persona Red Flags

**Alex (impatient power user, daily use)**: Can't toggle waiting_parts from the list (P2) — extra navigation on a high-frequency action. The whole-asset return dialog is one long 9+-field scroll with no shortcut to "just outcome + cost + done" for the common case.

**Jordan (confused first-timer)**: Nothing on `/repairs` explains Repair Ticket vs Repair Request as different objects. The claim/repair outcome terminology collision (P1) is exactly the kind of thing that trips up someone new. Would likely always open whole-machine tickets, missing the more precise component-linked flow except when the proactive `hasComponents` warning happens to fire.

## Minor Observations

- `repair-edit-dialog.tsx:277-279`'s claim-outcome `<Select>` has no `<option>` matching legacy `replaced`/`repaired` values that old tickets may still carry — the dropdown silently shows blank for those tickets rather than a labeled legacy value.
- `component-bom.tsx:472` uses a non-null assertion (`returnTarget.openTicketId!`) — safe today under the current invariant, but a silent trust boundary.
- Several files hand-type `RepairStatus`'s literal union inline (`repairs.ts:182`, `repair-actions.tsx:71`) instead of importing the Prisma enum — works today, but the two can drift.
- `repair-parts-card.tsx` reuses the string `"pending"` for an unrelated `mode` discriminator — harmless naming coincidence, not a bug, but worth knowing before grepping for `"pending"` in this codebase.

## Questions to Consider

1. If `claimOutcome`'s only remaining job is "did the vendor approve," should it be renamed at the schema level (e.g. `claimApprovalStatus`) so the split from `RepairOutcome` is unmistakable at the type level, rather than relying on a glossary entry?
2. The repair-approval-threshold gate lets work continue with just a passive badge — is a badge enough for a hospital, where "quietly over budget for two weeks" is a plausible failure mode?
3. Now that a Component Ticket can legitimately target an already-removed part purely for RMA/refund tracking, is `RepairTicket` still the right table for that, or has this quietly become a different concept wearing a Repair Ticket's clothes?
