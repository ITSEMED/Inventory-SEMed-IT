---
name: semed-ui
description: Use when building, changing, or reviewing ANY user interface in this repo — pages, tables, forms, cards, dashboards, layout, styling, responsive behaviour, or accessibility. Encodes the project's design system so UI work stays consistent without the user re-explaining it. Trigger on requests like "add a page", "fix the layout", "make this look better", "add a table/filter/chart", or any complaint about spacing, alignment, colour, or things overlapping.
---

# UI ของ Inventory SEMed IT

อ่าน **[DESIGN.md](../../../DESIGN.md)** ที่ราก repo ก่อนเขียนโค้ด UI ใด ๆ — เป็นแหล่งอ้างอิงเดียว
(ถ้าเจอ `UXUI.md` แปลว่ามีคนกู้ไฟล์เก่ากลับมา ไฟล์นั้นอธิบายคนละระบบ อย่าใช้)

## กติกาที่พลาดบ่อยที่สุด

1. **ตาราง → ใช้ `DataTable`** (`src/components/ui/data-table.tsx`) ห้ามเขียนตารางเอง
   เว้นแต่มีเหตุผลเขียนกำกับไว้เป็นคอมเมนต์ มันให้ค้นหา/เรียง/แบ่งหน้า/ซ่อนคอลัมน์/ชิปกรอง/
   เลือกหลายแถว/ส่งออก Excel/สถานะว่าง มาครบแล้ว
2. **CSS grid ที่เขียนเอง: ทุก track ต้อง `minmax(0, …)`** ห้าม `1fr` เปล่า
   (`1fr` = `minmax(auto,1fr)` พื้นล่างเป็น min-content → คอลัมน์ล้นไปทับกัน)
   และแถวต้องมี `overflow-hidden`
3. **`min-w-0` คู่กับ `truncate` เสมอ** — flex/grid item มี `min-width:auto` โดยปริยาย
   ไม่ใส่แล้ว `truncate` ไม่ทำงาน
4. **ห้ามสื่อสถานะด้วยสีอย่างเดียว** ต้องมีข้อความกำกับ
5. **ปุ่มไอคอนล้วนต้องมี `aria-label` เจาะจง** (ระบุว่าทำกับอะไร ไม่ใช่แค่ชื่อกริยา)
6. **ป้ายที่แอดมินตั้งเองได้** (`useTicketLabels()`, ชื่อแผนก, ชื่อหมวด) ยาวได้ไม่จำกัด
   ห้ามทำกล่องความกว้างตายตัวรอบมัน ห้าม hardcode คำ
7. **ห้ามเรียก `Date.now()` ตอน render** — รับ `nowMs` เข้ามาหรือเซ็ตหลัง mount (hydration)
8. **สีสถานะมาจากแหล่งกลาง** (`asset-status.ts`, `repair-status.ts`, `ACCENT`, `STAT_TILE_ACCENTS`)

9. **หน้าใหม่ใน `(main)` ต้องขึ้นด้วย `<PageShell>`** ห้ามประกอบ `<TopBar>` + กรอบเนื้อหาเอง
   (ยกเว้น 6 หน้าสำหรับพิมพ์) — `(main)/layout.tsx` ไม่มี header ให้ ลืมแล้วหน้านั้นจะไม่มีค้นหา/สแกน/สลับธีม

10. ~~ห้ามใส่ `overflow-x-auto` ใน `.print-root`~~ — **แก้แล้ว (2026-08-06): ใส่ได้ ปลอดภัย**
    `globals.css` มี `.print-root [class*="overflow-"] { overflow: visible !important }` คลาย
    overflow ทุกจุดกลับเป็น visible ตอนสั่งพิมพ์ให้เองอยู่แล้ว (ยืนยันด้วยการอ่านโค้ดจริง ไม่ใช่
    ทฤษฎี) ตารางในหน้า `.print-root` ที่จอแคบต้องมี `overflow-x-auto` เหมือนตารางทั่วไปเพื่อกัน
    ล้นจอตอนดูบนหน้าจอ — ดูตัวอย่างที่ใช้อยู่แล้วใน `stock/report/by-department/page.tsx`

11. **สีกราฟมาจาก `chart-palette.ts`** ห้ามเขียน hex ตรง ๆ (ค่าโหมดสว่างจะค้างอยู่ในโหมดมืด)
    · กราฟที่ตัวเลขมีผลต่อการตัดสินใจต้องมี `<ChartDataToggle>` ให้ดูเป็นตารางได้

12. **ยืนยันการกระทำใช้ `useConfirm()` · ขอข้อความใช้ `usePrompt()`**
    ห้าม `window.confirm` / `alert` / `prompt` เด็ดขาด

13. **route ที่ query หนักต้องมี `loading.tsx`** ใช้ `<TableSkeleton>` และใส่หัวเรื่องจริงไว้ด้วย

14. **ตารางที่คนกรองแล้วอยากแชร์ลิงก์ ใส่ `urlState`** · หน้าที่มีสองตารางต้องมี `tableId` ต่างกัน

15. **ห้ามลบแถว `assetMovement` จริง** ใช้ void เสมอ และทุก query ต้องมี `voidedAt: null`
    (ระบบนี้เป็นหลักฐาน ISO)
    ข้อยกเว้นเดียว: `deleteMovementHard()` สำหรับล้างข้อมูล**ทดสอบระบบ** — `asset:delete`
    (admin) เท่านั้น บังคับกรอกเหตุผล + audit log ก่อนลบ · คีย์ผิดของงานจริงใช้ `correctMovement`

> กฎ 9–15 มาจากบั๊กจริงที่เพิ่งแก้ไปทั้งหมด — ข้อ 11, 12, 15 มีเทสต์ใน
> `src/lib/ui-conventions.test.ts` และ `src/lib/client-boundary.test.ts` คอยจับให้แล้ว
   ห้ามหยิบสี Tailwind ใหม่มาใช้เอง

## ใช้ของที่มีอยู่แล้ว

`PageShell` (เปลือกหน้า) · `SectionCard` (การ์ดหัวข้อ) · `EmptyState` · `DataTable` · `StatTile` ·
`Field` (ครอบ input ทุกตัว) · `.neb-pill` (ชิปกรอง) · `.surface` (การ์ดเด่น) · `.section-title`

ก่อนสร้างคอมโพเนนต์ใหม่ — เช็ก `src/components/ui/` กับ `src/components/layout/` ก่อนเสมอ

## ก่อนบอกว่าเสร็จ

- `npx tsc --noEmit` ผ่าน · `npm run lint` ผ่าน · `npm test` ผ่าน
- ดูของจริงที่ **375 / 768 / 1024 / 1440px ทุกหน้า ไม่มีข้อยกเว้น** (อัปเดต 2026-08-06 — เลิก
  กติกา desktop-only แล้ว ดู DESIGN.md §4) — ไม่มี horizontal scroll ไม่มีเซลล์ทับกัน
- ทดสอบด้วยข้อความยาวผิดปกติ และกรณีข้อมูลว่าง
- **ห้ามรัน `npm run build` ขณะ `next dev` ทำงานอยู่** (`.next` พังจน 404 ทั้งแอป)

หน้าที่ต้องล็อกอินตรวจเองไม่ได้ เว้นแต่มี `.auth/state.json` — วิธีตั้งอยู่ท้าย DESIGN.md §13
ถ้าไม่มี ให้บอกผู้ใช้ตรง ๆ ว่าตรวจส่วนไหนเองไม่ได้ อย่าอ้างว่าตรวจแล้ว

**สวีปอัตโนมัติทุกหน้าทุกขนาดจอ:** `AUDIT_BASE_URL=<url> npx tsx audit/run.ts` (ต้องมี
`.auth/state.json` ก่อน) — ตรวจ overflow/ปุ่มเล็ก/console error/axe ให้อัตโนมัติ ดู `audit/README.md`
