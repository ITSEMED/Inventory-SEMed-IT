> **สถานะ: implemented** — หน้าจริงอยู่ที่ `src/app/(main)/repairs/requests/page.tsx`
> เอกสารนี้เป็น design spec ตอนส่งมอบงาน เก็บไว้เป็นข้อมูลอ้างอิงดีไซน์ ไม่ใช่ backlog ที่รอทำ
> (ยังไม่ได้ไล่เทียบทีละ field ว่าตรง spec 100% หรือไม่ — ถ้าจะแก้/ต่อยอดหน้านี้ เปิดโค้ดจริงเทียบก่อน)

# Handoff: IT Ticket Support — List Page (คำร้องแจ้งปัญหา)

## Overview
Redesign of the SEMed IT Inventory System "คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)" page — the
list of IT support tickets submitted by staff through a form. Goal: make a long list of
tickets fast to **scan**, make **status / priority / overdue** obvious at a glance, cut
wasted vertical space, and let an IT officer **change status, reassign, and act on many
tickets** without leaving the list.

This is the "compact rows" direction (referred to as **1a** in the design conversation),
built as a full working page **without** the app sidebar.

## About the Design Files
The file in this bundle (`Ticket List Full.dc.html`) is a **design reference created in
HTML** — a prototype showing the intended look and behavior. It is **not production code to
copy directly**. The task is to **recreate this design in the target codebase's existing
environment** (React, Vue, etc.) using its established components, styling approach, and data
layer. If no frontend environment exists yet, pick the most appropriate framework and
implement there. The prototype uses a small in-house templating runtime (`.dc.html`) and
inline styles purely to prototype quickly — do not reproduce that runtime; translate the
markup + logic into idiomatic components.

The UI is in **Thai**. Keep all Thai copy exactly as written (listed below).

## Fidelity
**High-fidelity.** Final colors, typography, spacing, and interactions are all specified.
Recreate the UI pixel-closely using the codebase's existing libraries/patterns. Sample
ticket data is illustrative — wire to real API data.

## Screens / Views

### Ticket List (single view)
- **Purpose**: IT officer triages incoming tickets — scans, filters, changes status,
  reassigns, and bulk-acts.
- **Layout**: Full-height flex column, dark theme.
  1. **Header** (fixed, `padding:16px 26px`, bottom border `1px solid rgba(148,163,214,.1)`):
     title block on the left, spacer, then a search input (width 340px), a "สแกน" (Scan)
     primary button, a notification bell button (40×40) with a red unread dot, and a 40×40
     "IT" avatar badge. All controls 40px tall, `border-radius:10px`.
  2. **Toolbar** (`padding:15px 26px 0`): a wrapping row of **filter tab pills** on the left,
     spacer, and a **sort** button on the right.
  3. **Bulk action bar** (only visible when ≥1 row selected): `margin:12px 26px 0`,
     cyan-tinted panel, shows "เลือก N รายการ" + action buttons (มอบหมาย / เปลี่ยนสถานะ /
     ส่งออก Excel) + a "ยกเลิก" clear button.
  4. **Table** (scrollable, fills remaining height, `padding:14px 26px 30px`): a column
     header row, then one row per ticket.

- **Column grid** (both header and rows use the same template):
  `grid-template-columns: 34px 3.1fr 1.05fr 1.55fr 1.5fr 1.6fr 1.1fr; gap:12px`
  Columns, in order:
  1. **Checkbox** (34px) — 16×16, `border-radius:4px`. Unchecked: transparent w/
     `1.5px solid rgba(148,163,214,.3)`. Checked: solid cyan `#22d3ee` with a dark check icon.
     Header cell is "select all".
  2. **คำร้อง / รายละเอียด** — a 3px priority color bar (left, `border-radius:3px`, glow
     `0 0 8px <prio>`) + a text block: top line = ticket id (JetBrains Mono, 11px, `#6f9adf`)
     + priority pill + optional "เกินกำหนด" (overdue) badge; second line = title (13px,
     weight 500, `#e8ebf6`, single-line ellipsis, `max-width:360px`).
  3. **ประเภท** (type) — chip: 11px, `#a9b0cf` text, bg `rgba(148,163,214,.1)`, border
     `rgba(148,163,214,.16)`, `border-radius:6px`, `padding:3px 9px`.
  4. **ผู้แจ้ง** (reporter) — line 1 reporter name (12px `#cdd3ea`), line 2
     "{dept} · {date}" (10.5px `#6b7196`).
  5. **สถานะ** (status) — a select-style pill (dropdown trigger), tinted with the status
     color: `background: rgba(<status>,.1)`, `border:1px solid rgba(<status>,.28)`, height
     34px. Contains a glowing status dot + label + chevron. Opens a status menu.
  6. **ผู้รับผิดชอบ** (assignee) — select-style pill (neutral bg): avatar circle (22px) +
     name (ellipsis) + chevron. Opens an assignee menu. When unassigned, avatar is a dashed
     circle with "+" and label is "มอบหมาย".
  7. **กำหนด** (SLA / due) — clock icon + text. Color = red `#f87171` if overdue, muted
     `#6b7196` if closed, else `#a9b0cf`.

- **Row**: `padding:13px 12px`, `border-radius:10px`, `border-bottom:1px solid
  rgba(148,163,214,.06)`. Selected rows get `background:rgba(34,211,238,.05)`. Hover:
  `background:rgba(148,163,214,.04)`.

## Interactions & Behavior
- **Filter tabs**: clicking a tab filters the list. Tabs: ทั้งหมด (all), เกินกำหนด
  (overdue), ยังไม่มอบหมาย (unassigned), ใหม่ (new), กำลังตรวจสอบ (investigating), รอข้อมูล
  (waiting), ส่งซ่อม (repair), ปิดแล้ว (closed). Each shows a live count badge. Active tab =
  solid cyan bg, dark text; inactive = translucent bg with a colored status dot.
  Counts recompute from current (edited) data. "เกินกำหนด" counts tickets where
  `overdue && status!=='closed'`.
- **Sort**: toggles between "ความเร่งด่วน" (priority — overdue first, then urgent→high→
  medium→low) and "ล่าสุด" (recent — by id descending).
- **Status dropdown**: click the status pill → menu of the 5 statuses, current one
  check-marked; selecting one updates that ticket's status (and its color, and tab counts).
- **Assignee dropdown**: click the assignee pill → menu of people + "ยังไม่มอบหมาย";
  selecting updates assignee (and avatar color).
- **Selection**: per-row checkbox toggles selection; header checkbox selects/clears all
  currently-visible rows; bulk bar appears when count>0; "ยกเลิก" clears.
- **Only one dropdown open at a time**; clicking anywhere else on the page closes any open
  menu. (Trigger clicks stop propagation so they don't immediately re-close.)
- Empty filter result shows centered "ไม่มีคำร้องในหมวดนี้".
- Setting a ticket to "ปิดแล้ว" (closed) clears its overdue state.

## State Management
- `tab`: active filter key (default `'all'`).
- `sort`: `'prio'` | `'recent'` (default `'prio'`).
- `selected`: map of ticketId → true.
- `statusById`: map of ticketId → overridden status (edits over base data).
- `assigneeById`: map of ticketId → assignee (null = unassigned).
- `menu`: which dropdown is open, encoded `'s:'+id` (status) or `'a:'+id` (assignee), or null.
- Derived per render: filtered+sorted ticket list, tab counts, selection count, allSelected.
- In production, status/assignee changes should PATCH the ticket and optimistically update.

## Design Tokens

### Colors
- App background: `#0a0d19` with two radial glows:
  `radial-gradient(120% 70% at 6% -8%, rgba(56,189,248,.10), transparent 42%)` and
  `radial-gradient(70% 55% at 100% 0%, rgba(167,139,250,.07), transparent 46%)`.
- Primary accent (cyan): `#22d3ee`; button gradient `linear-gradient(180deg,#26d3e6,#12b8cf)`
  on dark text `#052027`.
- Text: primary `#f1f3fb` / `#e8ebf6` / `#e6e9f5`; secondary `#cdd3ea` / `#a9b0cf`;
  muted `#7a819e` / `#6b7196`; faint labels `#5f668a`; id text `#6f9adf`.
- Borders / surfaces: line `rgba(148,163,214,.1)`; control bg `rgba(148,163,214,.06–.1)`;
  control border `rgba(148,163,214,.14–.16)`; dropdown panel bg `#141a2e`.
- **Status colors**: new = cyan `#22d3ee`; investigating = amber `#fbbf24`;
  waiting = purple `#a78bfa`; repair = orange `#fb923c`; closed = slate `#94a3b8`.
- **Priority colors**: urgent = red `#f87171`; high = orange `#fb923c`;
  medium = blue `#60a5fa`; low = slate `#94a3b8`.
- Chips/tints derive from these via `rgba(color, .1–.32)`. Overdue badge: text `#fca5a5`,
  bg `rgba(248,113,113,.14)`, border `rgba(248,113,113,.32)`.
- Avatar bg colors keyed by person: cyan / purple / green `#34d399` / orange.

### Typography
- Body/UI font: **IBM Plex Sans Thai** (weights 400/500/600/700).
- Monospace (ticket ids): **JetBrains Mono** (500/600).
- Scale: page title 20px/700; section title 13px/500; body 12–13px; meta 10.5–11.5px;
  uppercase column labels 10.5px/600, `letter-spacing:.04em`.

### Spacing / radius / shadow
- Container padding 26px horizontal; header 16px vertical; rows `13px 12px`.
- Radius: controls/pills 8–10px; rows/cards 10px; chips 5–6px; avatars/dots full (20px+).
- Control height 34px (pills) / 40px (header controls).
- Dropdown shadow: `0 16px 40px -8px rgba(0,0,0,.6)`. Scan button shadow:
  `0 6px 16px -6px rgba(34,211,238,.6)`. Status dot glow: `0 0 8px rgba(color,.8)`.

## Sample Content (exact Thai copy)
Header title: "คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)"; subtitle "รายการที่พนักงานแจ้งผ่านฟอร์ม ·
Ticket Support"; search placeholder "ค้นหาเลขคำร้อง / ชื่อ / แผนก / รายละเอียด";
buttons "สแกน", "มอบหมาย", "เปลี่ยนสถานะ", "ส่งออก Excel", "ยกเลิก".

Sample tickets (id · title · type · priority · status · dept · reporter · date · assignee ·
overdue · sla):
1. RQ-20260721-0001 · เครื่องพิมพ์ Xerox ชั้น 3 พิมพ์งานไม่ออก · Hardware · urgent ·
   investigating · บัญชี · สมชาย ใจดี · 21 ก.ค. 69 · ปรเมศวร์ พันธ์เรืองฤทธิ์ · overdue · เกิน 4 ชม.
2. RQ-20260721-0007 · อีเมลบริษัทส่งออกไม่ได้ทั้งแผนก · Software · urgent · new · ขาย ·
   ณิชา วงศ์ทอง · 21 ก.ค. 69 · (unassigned) · — · เหลือ 2 ชม.
3. RQ-20260720-9113 · โน้ตบุ๊ก Dell เปิดไม่ติด หน้าจอดำ · Hardware · high · investigating ·
   เทคโนโลยีสารสนเทศ · ธนกร แซ่ตั้ง · 20 ก.ค. 69 · ณภัทร แข็มบุ๋ · overdue · เกิน 1 วัน
4. RQ-20260720-4520 · ขอสิทธิ์เข้าใช้งานระบบ ERP โมดูลคลัง · Access · medium · waiting ·
   ทรัพยากรบุคคล · อารยา สุขใจ · 20 ก.ค. 69 · ปรเมศวร์ พันธ์เรืองฤทธิ์ · — · เหลือ 1 วัน
5. RQ-20260719-2210 · Wi-Fi ชั้น 5 หลุดบ่อยช่วงบ่าย · Network · medium · repair · การตลาด ·
   กิตติพงษ์ ศรีสุข · 19 ก.ค. 69 · วิทวัส คงมั่น · — · เหลือ 3 วัน
6. RQ-20260719-4273 · จอมอนิเตอร์ไม่แสดงภาพหลังย้ายโต๊ะ · Hardware · low · closed ·
   เทคโนโลยีสารสนเทศ · รัชชานนท์ เสือสิงห์ · 19 ก.ค. 69 · รัชชานนท์ เสือสิงห์ · — · ปิดแล้ว

People pool for assignee menu: ปรเมศวร์ พันธ์เรืองฤทธิ์, ณภัทร แข็มบุ๋, วิทวัส คงมั่น,
รัชชานนท์ เสือสิงห์, ยังไม่มอบหมาย.

## Assets
- Icons are inline SVG (search, scan/frame, bell, clock, chevron, check, sort). Replace with
  the codebase's icon library (equivalents in Lucide/Heroicons are fine).
- Fonts from Google Fonts: IBM Plex Sans Thai, JetBrains Mono. Use the codebase's font system
  if it already ships a Thai font.
- No raster images; avatars are initials on colored circles.

## Files
- `Ticket List Full.dc.html` — the full working prototype (this direction, no sidebar).
