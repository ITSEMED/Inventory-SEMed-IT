---
target: access-form-layout-editor.tsx (PDF placement editor)
total_score: 20
max_score: 40
na_heuristics: 
p0_count: 1
p1_count: 2
timestamp: 2026-08-23T15-30-49Z
slug: components-settings-access-form-layout-editor-tsx
---
### Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | No live coordinate readout while dragging |
| 2 | Match System / Real World | 3 | Domain-accurate Thai labels, real PDF render |
| 3 | User Control and Freedom | 1 | No undo/redo anywhere — only manual re-typing to fix a bad drag |
| 4 | Consistency and Standards | 2 | NumInput uses border-border (1.92:1) not border-input (3.06:1) — violates project's own contrast rule |
| 5 | Error Prevention | 2 | Single-field delete has no confirm; width/height accept negative values unclamped |
| 6 | Recognition Rather Than Recall | 3 | Field labels and current values stay visible |
| 7 | Flexibility and Efficiency | 1 | No snap/align guides; no copy-position across the 3 form tabs despite sharing identical field keys |
| 8 | Aesthetic and Minimalist Design | 2 | Hardcoded text-[9px] breaks the documented type scale |
| 9 | Error Recovery | 2 | Upload failures toast; no field-level bounds validation feedback |
| 10 | Help and Documentation | 1 | One paragraph of hint text; no in-tool print preview |
| **Total** | | **20/40** | **Poor — major UX gaps, but foundation is sound** |

### Design Specificity Verdict

LLM assessment: Reads as generic drag-and-drop scaffolding wearing SEMed's tokens, not authored for this exact workflow. Correct pt/px unit discipline shows real domain thought, but nothing reflects that these are official archived HR/IT forms — no print preview, no alignment aids for the four visually-repeating approval-signature blocks.

Deterministic scan: detect.mjs clean (zero hardcoded colors). Manual read found one accessible-name gap (resize handle, aria-hidden + pointer-only) and one hit-target gap (property-panel close button, ~14px).

Visual overlays: unavailable this session (no browser automation tool exposed).

### Priority Issues

[P0] No undo/redo or position-value validation — positions data on an official document; a bad drag has no recovery path. Fix: undo stack + clamp NumInput bounds. → /impeccable harden

[P1] Editor assumes single-page PDFs — PdfPageImage hardcodes getPage(1); real forms may have page 2. Fix: page selector or verify originals. → /impeccable clarify

[P1] Cognitive overload — 4 simultaneous zones, ungrouped 6-control property panel, unfiltered unplaced-field chip list. Fix: filter/search + subgroup panel. → /impeccable distill

[P2] NumInput border token violates project's contrast rule — border-border (1.92:1) vs border-input (3.06:1). Fix: swap class. → /impeccable harden

[P2] New fields stack exactly on top of each other at fixed (40,40). Fix: offset each new field. → /impeccable polish

### Persona Red Flags

Alex (Power User): no snap/alignment guides for the four repeating approval-step boxes; flat 1px keyboard nudge; no copy-position across FM-IT-01/09/10 despite identical field keys.

Sam (Accessibility-Dependent): static aria-label never announces live x/y during move; dirty-state indicator has no aria-live; (40,40) stacking bug undetectable without checking each field's panel individually.

### Minor Observations

- formLabel prop unused in editor body except empty state.
- Resize handle fully aria-hidden; keyboard equivalent works but handle itself has no discoverability cue.

### Provocative Questions

- Has anyone confirmed FM-IT-01/09/10 originals are genuinely one page each?
- What happens when a long Thai name overflows the box width at render time?
