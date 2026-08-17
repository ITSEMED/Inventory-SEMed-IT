# Handoff: ทะเบียนซอฟต์แวร์ ISO 9001 (Software Register)

## Overview
Redesign of an internal ISO 9001 controlled-document **software register**. Users look up software daily, reference it during ISO audits, add/edit entries, and print the register as a formal document. This handoff covers three screens:

- **2a — Registry list page** (main table view)
- **3a — Audit print sheet** (A4 controlled document with signature block)
- **3b — Software detail page** (full-page record view)

## About the Design Files
The bundled file `ทะเบียนซอฟต์แวร์.dc.html` is a **design reference created in HTML** — a prototype showing the intended look and behavior, **not production code to ship directly**. The task is to **recreate these designs in the target codebase** using its existing environment and patterns (React, Vue, etc.). If no environment exists yet, pick the most appropriate framework and implement there. The `.dc.html` uses a lightweight streaming runtime; open it in a browser to view, or read this README — it is self-sufficient.

## Fidelity
**High-fidelity (hifi).** Final colors, typography, spacing, and states are specified below. Recreate pixel-accurately using the codebase's component library, then wire real data.

---

## Design Tokens

### Colors
| Role | Hex |
|---|---|
| Ink / primary text | `#16202c` |
| Body text | `#3c4655` |
| Muted text | `#6b7684` |
| Faint text / disabled | `#8a95a3`, `#a4adba` |
| Header/column label | `#7c8698` |
| Primary (brand blue) | `#2563a6` |
| Canvas background | `#e9ebef` |
| Card background | `#ffffff` |
| Subtle fill / zebra | `#fbfcfd`, `#f4f6f9` |
| Border (card/table) | `#d9dee5`, `#e4e8ee`; hairline `#eef1f5` |
| Status — active (green) | text `#16794d`, dot `#1f9d5b`, fill `#e6f4ec`, border `#bfe3ce` |
| Status — near expiry (amber) | text `#b06a12`, dot `#e08a1e`, fill `#fbf0df`/`#fdf7ec`, border `#f0d9ac` |
| Status — pending renewal (blue) | text `#3763c4`, dot `#3763c4`, fill `#e8eefb`, border `#c3d3f2` |
| Status — cancelled (grey) | text `#7c8698`, dot `#a4adba`, fill `#f0f2f5`, border `#dde2e9` |
| Notification badge (red) | `#d64545` |

### Typography
- **Thai UI:** `IBM Plex Sans Thai` (400/500/600/700)
- **Latin / numerals:** `IBM Plex Sans` (used for stat numbers, license counts)
- **Codes / IDs:** `IBM Plex Mono` (registration numbers, doc metadata)
- Column headers on list: `IBM Plex Mono` 10.5px, weight 600, letter-spacing `.09em`
- Section eyebrow (`CONTROLLED DOCUMENT · ISO 9001`): Mono 11px/600, letter-spacing `.14em`, color `#2563a6`
- Page title: `IBM Plex Sans Thai` 22px/700 (27px on detail page)
- Table cell — program name: 13.5px/500; codes 12.5px/500 Mono; secondary 12.5px/400

### Spacing / Radius / Shadow
- Card radius `12px`; buttons/inputs/badges radius `8px`; status pill radius `6px`
- Table cell padding: `14px 16px` (edge cells `14px 26px`)
- Card shadow: `0 6px 28px -8px rgba(16,32,44,.22), 0 1px 3px rgba(16,32,44,.1)`
- Primary button: bg `#2563a6`, text `#fff`, padding `9px 16px`
- Secondary button: `1px solid #d9dee5`, text `#3c4655`, bg `#fff`

### Status vocabulary (5 states)
`ใช้งานอยู่` (active) · `ใกล้หมดอายุ` (near expiry) · `รอต่ออายุ` (pending renewal) · `หมดอายุแล้ว` (expired) · `ยกเลิกใช้งาน` (cancelled). Cancelled rows render program name with `line-through` and muted colors. "Near expiry" threshold = **90 days** before expiry date.

---

## Screen 2a — Registry List Page

**Purpose:** Primary daily view; search, filter, scan the register, jump to detail, add entries, print.

**Layout (top → bottom), card width 1320px:**
1. **App top bar** — dark `#16202c`, 12px 24px padding. Left: 30px rounded logo tile (`#2563a6`, "IT") + app name "ระบบทะเบียนเอกสาร ISO". Right: search field (280px, translucent white `rgba(255,255,255,.08)`), bell icon with red `18` badge, 30px round avatar.
2. **Controlled-document band** — bg `#fbfcfd`, bottom border, with a 6px `#2563a6` vertical accent bar on the far left. Left: eyebrow "CONTROLLED DOCUMENT · ISO 9001" + title "ทะเบียนซอฟต์แวร์". Right: three metadata pairs — `DOCUMENT NO.` FM-IT-14, `REVISION` 03, `ประกาศใช้` 01 ต.ค. 2567 (labels Mono 10px/500 `#8a95a3`, values 13px/600).
3. **Summary strip** — 4 equal columns divided by `#eef1f5`: ทั้งหมด 78 (`#16202c`), ใช้งานอยู่ 77 (`#16794d`), ใกล้หมดอายุ 90 วัน 3 (`#b06a12`), ยกเลิกใช้งาน 1 (`#8a95a3`). Numbers 24px/600 IBM Plex Sans.
4. **Filter row** — search input (flex 1) + three 190px dropdowns: ทุกประเภท, ทุกหมวด, ทุกแผนก (white, 1px `#d9dee5`, chevron right).
5. **Action row** — left: "พบ 78 รายการ". Right: secondary buttons ตัวกรอง, Export, พิมพ์ทะเบียน + primary "＋ เพิ่มรายการ".
6. **Table** — header row bg `#f4f6f9`; columns: เลขทะเบียน · ชื่อโปรแกรม · ประเภท · LICENSE (center) · แผนก (center) · ลงทะเบียน · หมดอายุ · สถานะ. Zebra alternate rows `#fbfcfd`. Status column uses pill badges (dot + label). Sample rows include all 5 statuses.
7. **Footer** — "แสดง 1–8 จาก 78 รายการ" + pagination pills (active pill bg `#2563a6`).

**Behavior:** row click → detail (3b); ＋เพิ่มรายการ → add modal; column headers sortable (sort chevrons); search filters by name/reg number; filter dropdowns narrow list; พิมพ์ทะเบียน → print sheet (3a).

---

## Screen 3a — Audit Print Sheet (A4)

**Purpose:** Formal printable register for ISO audits. Design at **A4 width (~794px @96dpi)**, white background, print margins ~40–44px.

**Layout:**
1. **Print header block** — full-width box, `1px solid #16202c`, three cells divided by vertical `#16202c` borders:
   - Left (min 210px): 42px square bordered logo "IT" + "บริษัท ตัวอย่าง จำกัด / ฝ่ายเทคโนโลยีสารสนเทศ".
   - Center: "ทะเบียนซอฟต์แวร์" 16px/700 + "Software Register · ISO 9001".
   - Right: metadata table — เลขที่เอกสาร FM-IT-14, แก้ไขครั้งที่ 03, ประกาศใช้ 01 ต.ค. 2567, หน้า 1/6.
2. **Meta line** — "วันที่พิมพ์: …" (left) + "จำนวนทั้งหมด 78 · ใช้งานอยู่ 77" (right).
3. **Bordered table** — outer + inner borders `1px solid #16202c` / `#c3cad4`; header bg `#eef1f5`. Columns: ที่ (26px) · เลขทะเบียน · ชื่อโปรแกรม · License · แผนก · หมดอายุ · สถานะ. Compact: 10–11px fonts, 7–8px padding. Status shown as short coloured text (no pill).
4. **Signature block** — 3 equal cells (`1px solid #16202c`, no top border, joins table): จัดทำโดย (เจ้าหน้าที่ IT) · ทบทวนโดย (หัวหน้าแผนก IT) · อนุมัติโดย (ผู้จัดการ QMR); each with a dotted signature line.

**Behavior:** implement with the codebase's print/PDF path; ensure page-break-inside avoids splitting rows; repeat the header block per page; footer page numbers.

---

## Screen 3b — Software Detail Page (full page)

**Purpose:** Full record view for one software entry with renewal history.

**Layout, card width 1320px:**
1. **App top bar** — same dark bar as 2a (logo + name + avatar).
2. **Breadcrumb + title band** — bg `#fbfcfd`, 6px `#2563a6` accent bar. Breadcrumb: "‹ กลับไปทะเบียนซอฟต์แวร์ / EXT-APP-2562-0002". Title block: reg code (Mono 13px `#2563a6`) + name "VMware Cloud Director" 27px/700 + subline "ภายนอก · APP · หมวด Virtualization". Right: secondary "แก้ไข" + primary "ต่ออายุ".
3. **Two-column body** — grid `1fr 340px`, divider border between.
   - **Left (padding 26px 30px):**
     - "ข้อมูลทะเบียน" heading + 3-col info grid (gap 20px 28px): จำนวน License 1 สิทธิ์ · แผนกที่ใช้งาน IT Infrastructure · ผู้รับผิดชอบ สมชาย ก. · วันที่ลงทะเบียน 15 ก.พ. 2562 · วันหมดอายุ 31 ม.ค. 2568 (amber) · รูปแบบ License รายปี. Labels 11px `#8a95a3`; values 14px/600.
     - "ประวัติการต่ออายุ" vertical timeline: dots (`#e08a1e` latest, `#c3cad4` older) connected by 2px `#e4e8ee` line; each node = title + "date → date · โดย name".
   - **Right rail (bg `#fbfcfd`, padding 26px):**
     - **Expiry countdown card** — border `#f0d9ac`, bg `#fdf7ec`: "● ใกล้หมดอายุ" + big "62 วัน" (30px/700 `#b06a12`) + "ครบกำหนด 31 ม.ค. 2568". Countdown = 90-day window logic.
     - **แผนกที่ใช้งาน (1)** list — white chip rows with 26px dept tile.
     - **เอกสารแนบ** — file row with red PDF icon "license-2567.pdf".

**Behavior:** แก้ไข → edit modal (see 2c in the prototype); ต่ออายุ → renewal modal; back breadcrumb → 2a; attachment opens file; countdown colour follows status (amber ≤90d, red if expired, green otherwise).

---

## State Management
- **List (2a):** `query` (search), `filters` {type, category, department}, `sort` {column, dir}, `page`, `pageSize`; derived `filteredRows`, `counts` {total, active, nearExpiry, cancelled}.
- **Detail (3b):** `record` (fetched by reg number), `renewalHistory[]`, `departments[]`, `attachments[]`; derived `daysToExpiry`, `status`.
- **Status is derived**, not stored: from `expiryDate` vs today (≤90 days → near expiry) plus an explicit `cancelled`/`pendingRenewal` flag.

## Assets
All icons are inline SVG (search, filter, download/export, printer, plus, bell, pencil/edit, refresh/renew, chevrons, file). Replace with the codebase's icon set. Logo is a placeholder "IT" tile — swap for the real org logo. No raster images.

## Files
- `ทะเบียนซอฟต์แวร์.dc.html` — full prototype (contains options 1a–1c, 2a–2c, 3a–3b). For this handoff implement **2a, 3a, 3b**. Chosen visual direction is **1a (Controlled Document)**.
