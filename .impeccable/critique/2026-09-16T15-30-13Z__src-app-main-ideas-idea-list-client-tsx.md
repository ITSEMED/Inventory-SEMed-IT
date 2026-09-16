---
target: /ideas admin idea board (list + detail)
total_score: 18
max_score: 36
na_heuristics: 10
p0_count: 0
p1_count: 3
target_identity: "file:C:\\Users\\IT\\Documents\\GitHub\\Inventory-SEMed-IT\\src\\app\\(main)\\ideas\\idea-list-client.tsx"
target_fingerprint: "sha256:d9074f3826e54199c357a933c24db24053660b1740d29e19ae3edb72733614ce"
target_path: "C:\\Users\\IT\\Documents\\GitHub\\Inventory-SEMed-IT\\src\\app\\(main)\\ideas\\idea-list-client.tsx"
timestamp: 2026-09-16T15-30-13Z
slug: src-app-main-ideas-idea-list-client-tsx
---
Method: dual-agent (A: general-purpose design review · B: general-purpose detector+browser evidence)

⚠️ Browser evidence unavailable this run: both saved Playwright sessions are unusable (`.auth/state.json` is an empty placeholder, `.auth/state.local.json` holds a cookie that expired before this run). Both agents independently confirmed the dev server itself is healthy and the app's login page renders cleanly — the blocker is specifically the missing authenticated session, not the app. Assessment A fell back to a thorough line-by-line source review (cross-checked against DESIGN.md/PRODUCT.md); Assessment B's deterministic scanner still ran and returned clean. Re-run with a fresh `.auth/state.json` (`npx playwright open --save-storage=.auth/state.json`, log in as admin) to add real screenshots/axe/contrast/keyboard evidence to this report.

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|---|---|---|
| 1 | Visibility of System Status | 1 | Every mutating action (`toggleIdeaPublished`, `setIdeaStatus`, `promoteIdeaToProject`, `deleteIdea`) passes `disabled={pending}` but never `loading={pending}` — house convention (`button.tsx:49`) exists precisely to show a spinner during requests; here a pending action just looks 50% faded, indistinguishable from "not allowed" |
| 2 | Match System / Real World | 2 | Thai status labels are well-chosen, but the *visual* language borrowed for them contradicts their real meaning (see #4) |
| 3 | User Control & Freedom | 3 | Irreversible action (promote) correctly gets a heavy confirm with "ย้อนกลับไม่ได้"; reversible ones don't over-friction |
| 4 | Consistency & Standards | 1 | Same `promoted` status is green (`emerald`) on the stat tile but flat grey (`"default"` badge) in the table/detail hero on the same page; both error-result paths render an ad-hoc inline `<span>` instead of the house `toast.error(...)` convention |
| 5 | Error Prevention | 3 | Server guards are solid — `promoteIdeaToProject` blocks a duplicate project before the transaction; `assessIdeaStatusTransition` makes "promoted" reachable only through the one path that also creates the project |
| 6 | Recognition Rather Than Recall | 3 | Free `DataTable` search/sort/status-chips mean nothing needs memorizing; docked for zero mobile "card view" on a 7-column table |
| 7 | Flexibility and Efficiency | 1 | No bulk actions wired despite `DataTable` supporting them "for free" per DESIGN.md §5 — triaging a backlog of new ideas is strictly one-at-a-time |
| 8 | Aesthetic and Minimalist Design | 3 | Commit-vs-destructive action groups are deliberately separated by a divider (commented as an explicit misclick fix); minor clutter in how department/system-tag/date subtext is placed inconsistently across columns |
| 9 | Error Recovery | 1 | Same evidence as #1/#4 — failure text has no `role="alert"`/`aria-live`, and in the list it can land in the "เผยแพร่" column which scrolls off-screen on any viewport under ~760px |
| 10 | Help and Documentation | n/a | Internal daily-ops admin board — no in-app help exists anywhere comparable in this codebase's other admin boards (`/design`, `/repairs`); not the right yardstick for this surface |
| **Total** | | **18/36** | **Acceptable (50%)** — functionally solid, but the feedback layer and status-color semantics need real work |

## Design Specificity Verdict

**Design review**: Structurally this page is well-integrated with the house system — `PageShell`, `SectionCard`, `StatTile`, `DataTable`, `StepTracker`, `useConfirm`/`usePrompt` are all used correctly, and a few choices show genuine domain thought (StepTracker deliberately hidden for `parked`/`rejected` with a comment explaining why; the promote confirm dialog correctly weighted heavier than the publish toggle). But the *meaning-carrying* layer — status colors, icons, error-feedback tone — is borrowed wholesale from the hardware/asset-repair lifecycle vocabulary this codebase built for a completely different domain, rather than authored for what this page actually is: an internal suggestion box where an admin's decision carries real morale weight for a hospital employee. The clearest tell: `parked`'s own code comment says "not terminal, comes back" (`status.ts:11`), yet it renders with the exact dashed-grey treatment this codebase uses for decommissioned hardware. The result reads as "the CRUD-table template pointed at a new Prisma model," not as a page authored for what it is.

**Deterministic scan**: `impeccable detect --json` on all four surface files (`page.tsx`, `idea-list-client.tsx`, `[id]/page.tsx`, `idea-detail-client.tsx`) returned `[]` — 0 findings, exit 0. Expected: the detector reads markup/CSS for the kind of slop patterns (gradient text, generic gray palettes) that don't apply here; it's structurally clean, which is consistent with — not in tension with — the design-review verdict that the *code hygiene* is good even where the *semantic* choices are borrowed.

**Visual overlays**: Not available this run — no reliable authenticated browser session (see banner above). No overlay claim is made.

## Overall Impression

The engineering is genuinely careful (server-side transaction guards, a state machine that can't be bypassed from the client, `truncate`/`min-w-0` handled correctly everywhere long Thai text could break layout) — but the page borrows its entire meaning-layer (status colors, icons, error-feedback pattern) from this same codebase's hardware/repair-ticket vocabulary instead of being authored for what it actually is. The single biggest opportunity: fix the feedback loop (spinners + toast + aria-live) and the status-color mapping (`parked` → amber, `promoted` → a color that isn't visually a no-op) — both are small, mechanical fixes that would move most of the low heuristic scores (1, 4, 9) up together, because they share one root cause.

## What's Working

1. **Server-side promotion guard prevents a real duplicate-project bug** (`src/lib/actions/improvement-ideas.ts:109`) — checked *before* the transaction, not just relying on the client's disabled button.
2. **`assessIdeaStatusTransition` makes `promoted` reachable only through the code path that also creates the linked `BudgetProject`** (`improvement-ideas.ts:44`, `:116-131`) — a deep-module boundary that closes off an entire class of future "someone adds a status button and forgets the side-effect" bugs.
3. **Destructive/commit action separation on the detail page** (`idea-detail-client.tsx:151-178`), explicitly commented as a deliberate misclick fix ("เดิมวางปนกันแถวเดียวหมด เสี่ยงกดพลาด") — a small layout decision with a real, stated reason.

## Priority Issues

**[P1] `parked` renders with the exact visual language of a discontinued asset, contradicting its own code comment.**
Why it matters: `status.ts:16` maps `parked → badge:"cancelled"`, and `badge.tsx:31` defines `cancelled` as a dashed, faded-grey treatment this codebase uses for retired hardware — but `status.ts:11` explicitly says parked "ไม่ใช่สถานะจบ...ยังกลับมา reviewing ได้อีก" (not terminal, can return). An admin scanning the board will read every parked row as dead and stop revisiting them — the opposite of the stated intent.
Fix: give `parked` its own amber/`--warm` badge variant, matching `STAT_TILE_ACCENTS.amber` already used for the same status on the stat tile one screen-height above (`page.tsx:53`), so both surfaces agree.
Suggested command: /impeccable colorize

**[P1] Action-result errors bypass the house `toast.error` convention, and the failure text can land off-screen with no `aria-live`.**
Why it matters: `idea-list-client.tsx:109-134` and `idea-detail-client.tsx:56-64` both render local `<span className="text-destructive">` instead of `toast.error(res.error ?? "...")` (the documented DESIGN.md §11 pattern). In the list specifically, the publish-toggle lives in column 7 of 7 of a table that goes horizontally scrollable under ~760px — a user who toggles publish and scrolls before the response lands may never see a failure at all, and no `role="alert"`/`aria-live` announces it either way.
Fix: route both failure paths through `toast.error`, matching the rest of the app.
Suggested command: /impeccable harden

**[P1] No spinner or label change during pending mutations, on every action button.**
Why it matters: `button.tsx` documents `loading` as the MUST convention for exactly this case (spinner + kept label + re-click guard), but every action here (`idea-list-client.tsx:125`, all seven buttons in `idea-detail-client.tsx:155-177`) passes only `disabled={pending}`, which just yields `opacity-50` — visually identical to "not allowed right now," not "in progress."
Fix: swap `disabled={pending}` → `loading={pending}` everywhere; `<Button>` already renders the rest.
Suggested command: /impeccable polish

**[P2] No keyboard path into a row's detail page.**
Why it matters: `data-table.tsx`'s `<tr onClick>` used for `onRowClick` (the *only* way into an idea's detail page for non-promoted rows — there's no `<Link>` cell) has no `tabIndex`/`role="button"`/`onKeyDown`. A keyboard-only user cannot open a "new" or "reviewing" idea at all without a mouse. Shared `DataTable` root cause, but it fully blocks this page's sole navigation path for that persona.
Fix: make `DataTable`'s clickable row keyboard-activatable (tabIndex + Enter/Space), or add an explicit "เปิด" link/icon-button per row on pages where the row click is the only entry point.
Suggested command: /impeccable audit

**[P2] Same status renders in two unrelated colors on the same page.**
Why it matters: `page.tsx:54` gives "ยกเป็นโครงการเดือนนี้" the green `emerald` stat-tile accent, while `status.ts:18` renders the same `promoted` status's badge as flat grey `"default"` — a user glancing from the stat tile to the table sees the "same thing" in two unrelated colors, and the peak moment of the whole workflow (an idea becoming a funded project) gets the *least* visually distinct badge in the entire status vocabulary.
Fix: give `promoted` its own green-family badge variant, or intentionally desaturate the stat tile to match — one meaning, one color, used everywhere.
Suggested command: /impeccable colorize

## Persona Red Flags

**Sam (Accessibility-Dependent User)**: Cannot Tab into a table row and press Enter to open an idea (P2 above) — mouse is mandatory for the page's primary navigation. Action-failure messages have no `aria-live`/`role="alert"` (P1 above) — a screen-reader user who fails a publish toggle gets total silence.

**Riley (Deliberate Stress Tester)**: The double-click race on "ยกเป็นโครงการ" is protected server-side (a real strength), but the *visible* state during the race (opacity-50, no spinner) doesn't clearly say "processing" — a stressed user sees a stuck-looking button and is likely to click again. Long Thai names/departments and 50+ supporter lists are both handled correctly (`truncate`/`min-w-0`/`overflow-y-auto`) — genuinely no failure found there.

**Alex (Impatient Power User)**: No bulk park/reject despite `DataTable` supporting it "for free" (DESIGN.md §5) — triaging a backlog after time away means opening every "new" idea individually. No keyboard shortcuts for the 2-6 most common actions on a board explicitly described (PRODUCT.md) as routine daily IT-staff ops.

## Minor Observations

- `page.tsx:49` hardcodes the literal route `/improvement-ideas` into a user-facing subtitle — leaks an implementation detail as copy; describing the concept instead would survive a future URL change.
- The supporter-count highlight tooltip only appears on rows *above* the threshold (`idea-list-client.tsx:62`) — a non-highlighted count has no way to discover what the number means or what the threshold is.
- Department is shown in three places (table column, detail sidebar, supporters list) with three independent silent-fallback conditionals; consider one explicit "ไม่ระบุแผนก" string instead of a layout gap in all three.
- The track token on the detail page (`idea-detail-client.tsx:234`) renders in `font-mono` without `translate="no"`, which DESIGN.md §6 requires for codes to survive browser auto-translate.
- `Ban` (a "no entry" icon) for "ปฏิเสธ" reads more alarming than the actual action (a considered, worded decision with a reason field) — ties into the P1/P2 tone-mismatch findings above; a softer icon like `XCircle` may fit better.
- No bulk actions (P3, folded in here rather than the priority list since current idea volume is near-zero per the repo's own handoff notes) — worth revisiting before it becomes painful.

## Questions to Consider

- What if the whole status palette were redesigned around this page's actual emotional stakes (encouraging vs. discouraging an employee) instead of reused from the asset-lifecycle states it was borrowed from?
- What if the supporter count showed organizational reach ("12 people across 4 departments") instead of a single integer that treats 12 people in one department the same as 12 spread hospital-wide?
- What if promoting an idea notified its supporters too, not just the original reporter via `/track-idea` — would that change how much the moment feels earned?
