# เฟส 3c — จัดการช่อง built-in (base grid) ต่อหมวด — Design Spec

วันที่: 2026-07-23 · สถานะ: อนุมัติแล้ว (design) · ดู [[inventory-improvement-phases]]

## 1. เป้าหมาย
ให้ผู้ดูแล **ซ่อน / เปลี่ยนชื่อ / เรียงลำดับ / บังคับกรอก** ช่อง built-in ใน base grid ของฟอร์มเพิ่ม/แก้อุปกรณ์ ต่อหมวด (ผ่าน `<AssetForm>` เดียวจาก 3a)

## 2. ขอบเขต
- **เฉพาะ base grid** (ช่องพื้นฐาน): deviceName, itemType, brand, series, serialNo, location, dateAdded, warrantyEnd, purchasePrice, vendorName, screenSize (เฉพาะ 02/08), status, deskPhone (เฉพาะ 06)
- **มีผลกับฟอร์ม add/edit เท่านั้น** — หน้า detail ยังใช้ label มาตรฐาน (sync label/ซ่อนที่ detail = follow-up)
- **ไม่แตะ** section พิเศษ (สเปคคอม/ความลับ/network/ISP/mobile) และ **ไม่แตะ widget/คอลัมน์** — config คุมแค่ ซ่อน/ชื่อ/ลำดับ/บังคับ
- `assetId` + `department` เป็นช่องโครงสร้าง (add-only) → ไม่อยู่ในระบบ config, แสดงเสมอตอน add
- แถม: รวม dropdown "ประเภท/ชนิด" ของคอมพิวเตอร์ให้ไม่ซ้ำ (3a follow-up)

## 3. Data model
```prisma
model CategoryFieldDef {
  id            Int           @id @default(autoincrement())
  categoryId    Int           @map("category_id")
  fieldKey      String        @map("field_key") @db.VarChar(40)  // 1 ในชุด base keys ที่รู้จัก
  labelOverride String?       @map("label_override") @db.VarChar(150)
  visible       Boolean       @default(true)
  required      Boolean       @default(false)
  sortOrder     Int           @default(0) @map("sort_order")
  createdAt     DateTime      @default(now()) @map("created_at")
  updatedAt     DateTime      @updatedAt @map("updated_at")
  category      AssetCategory @relation(fields: [categoryId], references: [id], onDelete: Cascade)
  @@unique([categoryId, fieldKey])
  @@index([categoryId])
  @@map("category_field_defs")
}
```
- `AssetCategory` เพิ่ม `fieldDefs CategoryFieldDef[]`
- Migration: CREATE TABLE + FK cascade + unique(category_id, field_key) + index. ไม่ seed (ไม่มีแถว = ใช้ default)

## 4. Backend (`src/lib/actions/field-defs.ts` ใหม่)
- `BASE_FIELD_KEYS` = ลิสต์ key ที่จัดการได้ + default label (canonical order)
- `listFieldDefs(categoryCode): Promise<FieldDefRow[]>` (cap `asset:write` — form ใช้อ่าน)
- `upsertFieldDef(input: { categoryCode; fieldKey; labelOverride?; visible?; required?; sortOrder? })` (cap `masterdata:manage`) — unique upsert by (categoryId, fieldKey)
- `reorderFieldDefs(input: { categoryCode; orderedKeys: string[] })` (cap `masterdata:manage`) — upsert sortOrder ตามลำดับ (ต้องมีแถวก่อน → upsert)
- `resolveBaseFieldConfig(categoryCode)`: merge default (ทุก key: visible=true, label=default, required=false, sortOrder=index) ทับด้วย defs → คืน `Record<fieldKey, { label; visible; required; sortOrder }>` (ใช้ทั้ง form ผ่าน prop และ validate)
- `validateBaseRequired(categoryCode, data)`: สำหรับ key ที่ `required && visible` → ต้องมีค่าใน `data` (ไม่ว่าง) ไม่งั้น error. เรียกใน createAsset/updateAsset

## 5. UI
- **`<AssetForm>` base grid → data-driven:** เปลี่ยน hardcoded JSX เป็น descriptor list `BASE_FIELDS: { key; defaultLabel; gate?; render(label, ctx) }[]` (widget เดิมต่อ key). AssetForm รับ prop `fieldConfig?: Record<fieldKey, {label; visible; required; sortOrder}>`:
  - render `assetId` (add) ก่อน + `department` (add)
  - แล้ว render descriptor ที่ `visible !== false` และผ่าน gate (screenSize→showScreen, deskPhone→cat06, itemType/status→เสมอ) เรียงตาม `sortOrder`; label = override ?? default; ต่อท้าย ` *` ถ้า required
  - **computer itemType:** เปลี่ยนเป็น combo(opts.types) ทั้ง add/edit (เลิกใช้ DEVICE_TYPES Select ซ้ำกับ deviceType ในสเปค) → แก้ 3a follow-up
- **Settings** — ต่อยอดแท็บ "ช่องเพิ่มเติม" เพิ่มส่วน "ช่องพื้นฐาน" ต่อหมวด: ลิสต์ base fields (จาก resolve) + toggle ซ่อน, toggle บังคับ, ช่องเปลี่ยนชื่อ, ปุ่มขึ้น/ลง → `upsertFieldDef`/`reorderFieldDefs`
- **dialog:** โหลด `resolveBaseFieldConfig`/`listFieldDefs` ตอนเปิด → ส่ง `fieldConfig` เข้า `<AssetForm>` (แบบเดียวกับ customFields)

## 6. เกณฑ์สำเร็จ
- [ ] admin ซ่อน/เปลี่ยนชื่อ/เรียง/บังคับ base field ต่อหมวดได้
- [ ] ฟอร์ม add+edit สะท้อน config (ซ่อน/ชื่อ/ลำดับ/*); required ว่าง → บันทึกไม่ได้
- [ ] หมวดที่ไม่มี def → ฟอร์มเหมือนเดิมเป๊ะ (default)
- [ ] computer itemType ไม่มี dropdown ซ้ำแล้ว
- [ ] ไม่กระทบ section พิเศษ/detail/หมวดอื่น; typecheck ผ่าน

## 7. Non-goals / ความเสี่ยง
- ไม่ sync label/visibility ไป detail page (follow-up); ไม่จัด section พิเศษ; ไม่ลบ/เพิ่มคอลัมน์
- **เสี่ยง:** refactor base grid ของ core form → คุมด้วย review เข้ม (เทียบช่อง/widget ครบ) + manual ทุกหมวด. gate = typecheck + manual (ไม่มี harness)
