> **สถานะ: implemented** — หน้าจริงอยู่ที่ `src/app/(main)/procurement/page.tsx`
> เอกสารนี้เป็น design spec ตอนส่งมอบงาน เก็บไว้เป็นข้อมูลอ้างอิงดีไซน์ ไม่ใช่ backlog ที่รอทำ
> (ยังไม่ได้ไล่เทียบทีละ field ว่าตรง spec 100% หรือไม่ — ถ้าจะแก้/ต่อยอดหน้านี้ เปิดโค้ดจริงเทียบก่อน)

# Handoff: IT Equipment Requisition — List Page (คำขอเบิกอุปกรณ์)

## Overview
Redesign of the SEMed IT Inventory System **"คำขอเบิกอุปกรณ์"** page — the list of
equipment requisition requests submitted by staff (via an employee form) or keyed in by IT.
This is an **approval + fulfillment** workflow: IT reviews a request, approves or rejects it,
then issues (จ่าย) the equipment. Goal: make the queue fast to scan, make status /
urgency / needed-by obvious, show requested items inline, and let IT approve / reject / issue
directly from the list.

This is the "compact rows" direction (called **1a** in the design conversation), built as a
full working page. It is designed to be **visually consistent with the Ticket Support list
page** (same theme, tabs, chips, dropdown/pill patterns).

## About the Design Files
The file in this bundle (`Requisition List Full.dc.html`) is a **design reference created in
HTML** — a prototype of the intended look and behavior. It is **not production code to copy
directly**. The task is to **recreate this design in the target codebase's existing
environment** (React, Vue, etc.) using its established components, styling approach, and data
layer. If no frontend environment exists yet, pick the most appropriate framework. The
prototype uses a small in-house templating runtime (`.dc.html`) with inline styles for rapid
prototyping — do not reproduce that runtime; translate the markup + logic into idiomatic
components.

The UI is in **Thai**. Keep all Thai copy exactly as written (listed below).

## Fidelity
**High-fidelity.** Final colors, typography, spacing, and interactions are specified.
Recreate the UI closely using the codebase's existing libraries/patterns. Sample data is
illustrative — wire to real API data.

## Screens / Views

### Requisition List (single view)
- **Purpose**: IT triages incoming equipment requests — scans, filters, approves/rejects,
  and issues equipment.
- **Layout**: Full-height flex column, dark theme.
  1. **Header** (`padding:16px 26px`, bottom border `1px solid rgba(148,163,214,.1)`):
     page title "คำขอเบิกอุปกรณ์ · {N} คำขอ" on the left; spacer; a search input (width
     300px); a secondary "เปิดฟอร์มพนักงาน" button (opens the employee-facing form,
     external-link icon); a primary "สร้างคำขอ (IT คีย์เอง)" button (plus icon). Controls
     40px tall, `border-radius:10px`.
  2. **Toolbar** (`padding:15px 26px 0`): wrapping row of **filter tab pills** on the left,
     spacer, **sort** button on the right.
  3. **Bulk action bar** (visible only when ≥1 row selected): cyan-tinted panel, "เลือก N
     คำขอ" + "อนุมัติที่เลือก" (green) + "ส่งออก Excel" + "ยกเลิก".
  4. **Table** (scrollable, fills remaining height, `padding:14px 26px 30px`): column header
     row + one row per request.

- **Column grid** (header and rows share the template):
  `grid-template-columns: 32px 2.5fr 1.7fr 2.3fr 1.5fr 2fr; gap:18px`
  Columns, in order:
  1. **Checkbox** (32px) — 16×16, `border-radius:4px`. Unchecked: transparent +
     `1.5px solid rgba(148,163,214,.3)`; checked: solid cyan `#22d3ee` + dark check. Header
     cell = select all (visible rows).
  2. **เลขที่ / สถานะ** — a 3px status-color bar (left, glow `0 0 8px <status>`), then a
     block: line 1 = request id (JetBrains Mono, 13px, `#f1f3fb`, no-wrap) + optional
     "เร่งด่วน" (urgent) badge; line 2 = **status pill** (tinted with status color); line 3 =
     source label (11px `#7a819e`) — "IT คีย์เอง" or "ฟอร์มพนักงาน".
  3. **ผู้ขอ / แผนก** — avatar circle (30px, initials on a per-person color) + requester
     name (13.5px/600 `#f1f3fb`) over department (11.5px `#8b91b0`).
  4. **อุปกรณ์** — wrapping list of **item chips**: box icon + item name + "×{qty}" (qty in
     `#8b91b0`). Chip: 12px text `#dfe3f2`, bg `rgba(148,163,214,.1)`, border
     `rgba(148,163,214,.16)`, `border-radius:7px`, `padding:4px 10px`, `gap:6px`.
  5. **ยื่น / ต้องการ** — line 1 "ยื่น {submitted}" (12px `#9aa1c0`); line 2 calendar icon +
     "ต้องการ {needed}" (12.5px/600, no-wrap). Needed color: amber `#fbbf24` if due-soon,
     muted `#6b7196` if done/closed, else `#a9b0cf`.
  6. **ดำเนินการ** (actions, right-aligned) — buttons depend on status (see below), then a
     chevron "detail" button (32×32).

- **Row**: `padding:18px 14px`, `gap:18px`, `border-radius:12px`, `border-bottom:1px solid
  rgba(148,163,214,.07)`. Selected: `background:rgba(34,211,238,.05)`. Hover:
  `background:rgba(148,163,214,.04)`.

## Statuses & the workflow
Status values, labels, colors, and the actions shown per status:
- **pending** — "รอดำเนินการ", amber `#fbbf24`. Actions: **อนุมัติ** (green button, check
  icon) + **ปฏิเสธ** (red icon-only X button).
- **approved** — "อนุมัติแล้ว", cyan `#22d3ee`. Action: **จ่ายของ** (cyan gradient button,
  upload/out icon).
- **preparing** — "กำลังจัดของ", purple `#a78bfa`. Action: **จ่ายของ**.
- **issued** — "จ่ายแล้ว", green `#34d399`. No action — shows a green "จ่ายแล้ว" done pill.
- **rejected** — "ปฏิเสธ", slate `#94a3b8`. No action — shows a muted "ปฏิเสธแล้ว" done pill.

**Transitions** (as prototyped): อนุมัติ → sets status `approved`; ปฏิเสธ → `rejected`;
จ่ายของ → `issued`. In production these should PATCH the request and optimistically update;
"กำลังจัดของ" (preparing) is an intermediate stage that may be set elsewhere (e.g. when
picking stock). All tab counts recompute from current status.

## Interactions & Behavior
- **Filter tabs**: ทั้งหมด (all) / รอดำเนินการ / อนุมัติแล้ว / กำลังจัดของ / จ่ายแล้ว /
  ปฏิเสธ. Each shows a live count. Active tab = solid cyan bg + dark text; inactive =
  translucent bg + a colored status dot.
- **Sort**: toggles "วันที่ต้องการ" (needed date — urgent first, then soonest-needed) and
  "ล่าสุด" (recent — id descending).
- **Row actions** (อนุมัติ / ปฏิเสธ / จ่ายของ): update that request's status live; the row's
  status pill, color bar, action set, and tab counts all update.
- **Selection**: per-row checkbox; header checkbox selects/clears all visible rows; bulk bar
  appears when count>0; "ยกเลิก" clears.
- **Empty state**: centered "ไม่มีคำขอในหมวดนี้".

## State Management
- `tab`: active filter key (default `'all'`).
- `sort`: `'needed'` | `'recent'` (default `'needed'`).
- `selected`: map of requestId → true.
- `statusById`: map of requestId → overridden status (edits over base data).
- Derived per render: filtered+sorted list, tab counts, selection count, allSelected.

## Design Tokens

### Colors
- App background: `#0a0d17` with two radial glows:
  `radial-gradient(130% 80% at 90% -8%, rgba(120,90,60,.15), transparent 44%)` (warm, top-right)
  and `radial-gradient(80% 60% at 6% -6%, rgba(56,189,248,.08), transparent 46%)` (cyan, top-left).
- Primary accent (cyan): `#22d3ee`; primary button gradient
  `linear-gradient(180deg,#26d3e6,#12b8cf)` on dark text `#052027`.
- Text: primary `#f1f3fb`; body `#dfe3f2` / `#e6e9f5`; secondary `#a9b0cf` / `#9aa1c0` /
  `#8b91b0`; muted `#7a819e` / `#6b7196`; faint labels `#5f668a`.
- Borders / surfaces: line `rgba(148,163,214,.1)`; control bg `rgba(148,163,214,.06–.1)`;
  control border `rgba(148,163,214,.14–.16)`.
- **Status colors**: pending = amber `#fbbf24`; approved = cyan `#22d3ee`; preparing =
  purple `#a78bfa`; issued = green `#34d399`; rejected = slate `#94a3b8`.
- Urgent badge: text `#fca5a5`, bg `rgba(248,113,113,.14)`, border `rgba(248,113,113,.32)`.
- Approve button: text `#6ee7b7`, bg `rgba(52,211,153,.14)`, border `rgba(52,211,153,.34)`.
- Reject button: red `#f87171` on `rgba(248,113,113,.1)` / border `rgba(248,113,113,.28)`.
- Status pill / done pill / needed badge derive from status color via `rgba(color, .12–.3)`.
- Avatar bg colors keyed by person: slate / purple / cyan / green / orange / blue.

### Typography
- Body/UI font: **IBM Plex Sans Thai** (400/500/600/700).
- Monospace (request ids): **JetBrains Mono** (500/600).
- Scale: page title 20px/700; request id 13px; requester 13.5px/600; item chip / needed 12–12.5px;
  dept / submitted 11.5–12px; status pill 11.5px/600; source 11px; column labels 11px/600
  (`letter-spacing:.04em`).

### Spacing / radius / shadow
- Container padding 26px horizontal; row `padding:18px 14px`; column `gap:18px`.
- Radius: controls 9–10px; rows 12px; chips/pills 6–8px; avatars/dots full.
- Control heights: pills/actions 32–34px; header controls 40px.
- Primary button shadow `0 6px 16px -6px rgba(34,211,238,.6)`; status bar glow `0 0 8px rgba(status,.5)`.

## Sample Content (exact Thai copy)
Header: title "คำขอเบิกอุปกรณ์", search placeholder "ค้นหา เลขที่ / ผู้ขอ / แผนก / อุปกรณ์",
buttons "เปิดฟอร์มพนักงาน", "สร้างคำขอ (IT คีย์เอง)". Bulk: "อนุมัติที่เลือก", "ส่งออก Excel",
"ยกเลิก". Row actions: "อนุมัติ", "ปฏิเสธ", "จ่ายของ". Done pills: "จ่ายแล้ว", "ปฏิเสธแล้ว".

Sample requests (id · requester · dept · items · submitted · needed · status · urgent · source):
1. PR-20260723-0001 · aa · ประมวลผลและวิเคราะห์ข้อมูล · [Flashdrive ×1] · 23 ก.ค. · 24 ก.ค. (soon) · pending · — · IT คีย์เอง
2. PR-20260723-0004 · ณิชา วงศ์ทอง · ฝ่ายขาย · [เมาส์ไร้สาย ×2, แผ่นรองเมาส์ ×2] · 23 ก.ค. · 25 ก.ค. (soon) · pending · urgent · ฟอร์มพนักงาน
3. PR-20260722-0011 · ธนกร แซ่ตั้ง · เทคโนโลยีสารสนเทศ · [โน้ตบุ๊ก Dell ×1] · 22 ก.ค. · 28 ก.ค. · approved · — · ฟอร์มพนักงาน
4. PR-20260722-0007 · อารยา สุขใจ · ทรัพยากรบุคคล · [จอมอนิเตอร์ 24" ×1, สาย HDMI ×1] · 22 ก.ค. · 26 ก.ค. · preparing · — · ฟอร์มพนักงาน
5. PR-20260721-0019 · กิตติพงษ์ ศรีสุข · การตลาด · [คีย์บอร์ด ×1, หูฟัง ×1] · 21 ก.ค. · 23 ก.ค. · issued · — · ฟอร์มพนักงาน
6. PR-20260721-0003 · สมชาย ใจดี · บัญชี · [หมึกพิมพ์ ×3] · 21 ก.ค. · — · rejected · — · ฟอร์มพนักงาน

## Assets
- Icons are inline SVG (search, external-link, plus, calendar, box, check, X, upload/out,
  chevron, sort). Replace with the codebase's icon library (Lucide/Heroicons equivalents fine).
- Fonts: IBM Plex Sans Thai + JetBrains Mono (Google Fonts). Use the codebase's font system
  if it already ships a Thai font.
- No raster images; avatars are initials on colored circles.

## Files
- `Requisition List Full.dc.html` — the full working prototype (this direction, "1a").

## Related
This page pairs with the **Ticket Support list** redesign (separate handoff,
`design_handoff_ticket_list`). They share the same theme, tab pattern, chips, status pills,
and dropdown/pill styling — build shared UI primitives (StatusPill, FilterTab, ItemChip,
Avatar, tinted action buttons) once and reuse across both.
