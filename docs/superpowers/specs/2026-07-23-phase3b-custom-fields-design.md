# เฟส 3b — Custom fields ต่อหมวด (asset.customData) — Design Spec

วันที่: 2026-07-23 · สถานะ: อนุมัติแล้ว (design) · ดู [[inventory-improvement-phases]]

## 1. เป้าหมาย
ให้ผู้ดูแลนิยาม "ช่องเพิ่มเติม" เองต่อหมวดอุปกรณ์ (label, ชนิด, บังคับกรอก) แล้วช่องนั้นโผล่ในฟอร์ม add/edit + หน้า detail. ครอบคลุมเฟสนี้: **กรอก/แก้ + แสดงหน้า detail** (ตาราง/ตัวกรอง/export = เฟสหลัง)

## 2. แนวทาง — mirror `TicketField`/`extraData` ที่มีอยู่
ระบบมี precedent เกือบ 1:1: ฟอร์มแจ้งปัญหาใช้ config table `TicketField` + `RepairRequest.extraData Json?` + CRUD ใน `ticket-fields.ts` + tab แบบ `vendor-tab.tsx`. 3b จะ mirror ทั้งหมดสำหรับ asset

## 3. Data model (schema ใหม่)
```prisma
enum CustomFieldType { text  number  date  select }

model CategoryCustomField {
  id         Int             @id @default(autoincrement())
  categoryId Int             @map("category_id")
  key        String          @unique @db.VarChar(40)   // opaque key เก็บใน asset.custom_data (rename label ไม่พัง)
  label      String          @db.VarChar(150)
  type       CustomFieldType
  options    String[]        @default([])              // สำหรับ select
  required   Boolean         @default(false)
  active     Boolean         @default(true)
  sortOrder  Int             @default(0) @map("sort_order")
  createdAt  DateTime        @default(now()) @map("created_at")
  updatedAt  DateTime        @updatedAt @map("updated_at")
  category   AssetCategory   @relation(fields: [categoryId], references: [id], onDelete: Cascade)
  @@index([categoryId])
  @@map("category_custom_fields")
}
```
- `AssetCategory` เพิ่ม `customFields CategoryCustomField[]`
- `Asset` เพิ่ม `customData Json? @map("custom_data")` (jsonb) — เก็บ `{ [key]: value }`
- **Migration:** author `migration.sql` (CREATE TYPE + CREATE TABLE + ALTER TABLE assets ADD custom_data jsonb) → `migrate deploy` (prod, ไม่ใช้ migrate dev). ไม่มี data cleanup

## 4. Backend (`src/lib/actions/custom-fields.ts` ใหม่ — mirror ticket-fields.ts)
- `listCustomFields(categoryCode: string): Promise<CustomFieldRow[]>` — filter `category: { code }`, `orderBy sortOrder`
- `upsertCustomField(input: { id?; categoryCode; label; type; options?; required?; active? })` — key gen `cf_${Date.now().toString(36)}${rand}` (ตอน create), validate label + options(ถ้า select)
- `deleteCustomField(id)`, `reorderCustomFields(ids: number[])` (transaction set sortOrder)
- cap: `masterdata:manage` (admin); `revalidatePath("/settings")` + `revalidatePath("/assets/item/[assetId]","page")`
- **`validateAndCleanCustomData(categoryCode, customData)`** helper: เทียบกับ active defs — required ต้องมีค่า (ไม่ว่าง) ไม่งั้น error; เก็บเฉพาะ key ที่มี def จริง (กัน key ขยะ)
- `createAsset`/`updateAsset` รับ `customData?: Record<string, string> | null` → ผ่าน validate → เขียนคอลัมน์ `customData`

## 5. UI
- **Settings tab "ช่องเพิ่มเติม"** (`src/components/settings/custom-fields-tab.tsx`, mirror vendor-tab): เลือกหมวด (dropdown) → ลิสต์ช่อง + ปุ่มเพิ่ม/แก้/ลบ/เรียง (label, ชนิด text/number/date/select, options ถ้า select, required). wire เข้า `settings-client.tsx` (VALID + tabs + body, admin-gated) + server page ส่ง categories list
- **`<AssetForm>`** — เพิ่ม section "ข้อมูลเพิ่มเติม" ท้ายฟอร์ม: รับ prop `customFields: CustomFieldDef[]`; render ต่อ def (text/number/date → Input, select → Select) bind กับ `value.customData[def.key]`; เพิ่ม `customData: Record<string,string>` ใน `AssetFormState` + helper `setCustom(key,v)`
  - dialog (add/edit) โหลด `listCustomFields(categoryCode)` ตอนเปิด → ส่ง prop; edit init `customData` จาก `asset.customData`; submit ส่ง `customData: f.customData`
- **หน้า detail** — Card "ข้อมูลเพิ่มเติม" (แสดงเมื่อมี defs): `category.customFields` (active) map → `<Field label value={customData[key]} />`. เพิ่ม `category: { include: { customFields: ... } }` ใน query include

## 6. เกณฑ์สำเร็จ
- [ ] admin เพิ่ม/แก้/ลบ/เรียง custom field ต่อหมวดได้ใน settings
- [ ] ช่องโผล่ในฟอร์ม add + edit (หมวดที่มี def) กรอกแล้วบันทึกลง `custom_data`
- [ ] required custom field ว่าง → บันทึกไม่ได้ (error)
- [ ] หน้า detail แสดงค่า custom fields พร้อม label
- [ ] rename label ไม่ทำค่าที่เก็บไว้หาย (key คงที่); ลบหมวด → cascade ลบ defs
- [ ] typecheck ผ่าน; หมวดที่ไม่มี def ฟอร์ม/detail เหมือนเดิม (ไม่มี section เปล่า)

## 7. Non-goals
- ไม่ทำคอลัมน์ตาราง/ตัวกรอง/export ของ custom field (เฟสหลัง)
- ไม่ทำ field type ซับซ้อน (checkbox/multi/relation) — แค่ text/number/date/select
- ไม่แตะ built-in fields (นั่นคือ 3c)

## 8. การทดสอบ
ไม่มี harness → gate = `npx tsc --noEmit` + manual: เพิ่ม def ใน settings, เพิ่ม/แก้ asset กรอก custom, เช็ค detail, ลอง required ว่าง. **แนะนำ snapshot Supabase ก่อน deploy migration**
