# เฟส 4d — หน้าอุปกรณ์ชำรุด/สูญหาย ลบ+แก้ได้ — Design Spec

วันที่: 2026-07-23 · สถานะ: อนุมัติแล้ว (design) · ดู [[inventory-improvement-phases]]

## 1. เป้าหมาย (ข้อเพิ่ม-5)
หน้า "อุปกรณ์ชำรุด/สูญหาย" (`defects/page.tsx`) ตอนนี้ **read-only** — เพิ่ม **ลบ** และ **แก้ไข** รายการต่อแถว

## 2. ของเดิม
- หน้า list `AssetMovement` (movementType `retire`/`lost`) ในช่วงเวลา; server component; ตาราง read-only (คอลัมน์: วันที่/assetId/อุปกรณ์/ประเภท/สถานะ/แผนก-ผู้ใช้/สาเหตุ) key = `e.id`
- 1 แถว = 1 `AssetMovement` + สถานะ `Asset` (retired/lost) ที่ตั้งตอนสร้าง event
- สร้างผ่าน `report-defect-dialog.tsx` → `retireAsset`/`markLost` → `simpleStatusMove` (create movement + set asset status)
- **ยังไม่มี** action ลบ/แก้ movement เดี่ยว. มี `changeStatus` (set status + สร้าง movement)

## 3. การออกแบบ

### 3.1 Backend (`src/lib/actions/defects.ts` ใหม่)
- **`deleteDefectEntry(movementId: number)`**: `requireCap("asset:write")`; โหลด movement (assetId, movementType) — ต้องเป็น retire/lost; ในทรานแซกชัน → ลบ movement + set `asset.status = "spare"` (คืนเข้าคลัง; assignedTo เป็น null อยู่แล้วสำหรับ retired/lost); `logAudit(action:"delete")`; revalidate `/defects` + asset item
- **`updateDefectEntry(input: { movementId: number; notes?: string|null; movementDate?: string|null; movementType?: "retire"|"lost" })`**: `requireCap`; โหลด movement เดิม; ในทรานแซกชัน → update movement `{ notes, movementDate: parseDateInput(...), movementType }`; ถ้า `movementType` เปลี่ยน → update `asset.status` ให้ตรง (`retire`→`"retired"`, `lost`→`"lost"`); `logAudit`; revalidate
- ค่า enum: movementType `"retire"|"lost"`; AssetStatus `"retired"|"lost"|"spare"` (ยืนยันจาก schema)

### 3.2 UI
- **`<DefectRowActions>`** (client, ใหม่): props `{ id, assetTag, notes, movementDate (ISO), movementType }`. ปุ่ม **แก้ไข** → dialog (สาเหตุ Textarea, วันที่ date input, ประเภท Select retire/lost) → `updateDefectEntry`. ปุ่ม **ลบ** → confirm "ลบรายการนี้? อุปกรณ์ {assetTag} จะกลับเป็นสถานะ สำรอง" → `deleteDefectEntry`. ใช้ useTransition + toast + router.refresh
- **`defects/page.tsx`**: เพิ่มคอลัมน์ "จัดการ" (`no-print`) — `<th className="no-print">` + `<td className="no-print"><DefectRowActions .../></td>` ต่อแถว (ส่ง e.id, e.asset.assetId, e.notes, e.movementDate.toISOString(), e.movementType). `colSpan` ของแถวว่างปรับเป็น 8

## 4. เกณฑ์สำเร็จ
- [ ] ลบรายการชำรุด/หาย → movement หาย + asset กลับเป็น "สำรอง"
- [ ] แก้ไข สาเหตุ/วันที่ ได้; สลับ ชำรุด↔หาย → asset.status ตามด้วย
- [ ] คอลัมน์จัดการไม่โผล่ตอนพิมพ์ (no-print)
- [ ] typecheck ผ่าน; ต้องมีสิทธิ์ asset:write

## 5. Non-goals / การทดสอบ
- ไม่มี schema change; ไม่แตะ report/PDF, การสร้าง (report-defect-dialog เดิม)
- ไม่มี harness → gate = `npx tsc --noEmit` + manual (ลบ 1 รายการ→asset spare; แก้สาเหตุ/สลับประเภท; พิมพ์ไม่เห็นปุ่ม)
