# เฟส 3b — Custom fields ต่อหมวด — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement task-by-task. Steps use `- [ ]`.

**Goal:** ให้ผู้ดูแลนิยาม custom field ต่อหมวด แล้วช่องโผล่ในฟอร์ม add/edit + หน้า detail; ค่าเก็บใน `asset.custom_data` (jsonb) keyed by `CategoryCustomField.key`

**Architecture:** mirror ระบบที่มีอยู่ — `TicketField`/`extraData` + `ticket-fields.ts` CRUD + `vendor-tab.tsx` settings tab. Config table `CategoryCustomField` (per category) + `Asset.customData Json?`. AssetForm (จาก 3a) render section เพิ่มเติมให้ทั้ง add/edit ฟรี

**Tech Stack:** Next.js 14, TS, Prisma + Supabase Postgres, server actions

## Global Constraints
- **มี schema change + migration** — author `migration.sql` เอง, `migrate deploy` เท่านั้น (prod; ห้าม migrate dev/db push). Timestamp folder หลัง `20260723000000_fix_be_year_dates`
- key เป็น opaque `cf_...` (ไม่ derive จาก label) — rename label ต้องไม่ทำค่าหาย
- field types: `text | number | date | select` เท่านั้น
- cap สำหรับจัดการ def = `masterdata:manage`; เขียน asset ยังใช้ `asset:write`
- **Test:** ไม่มี harness → gate = `npx tsc --noEmit` + manual verify. ไม่มี unit test ใหม่
- ไม่แตะ built-in fields (3c); ไม่ทำ column/filter/export (เฟสหลัง)
- branch `feat/phase3b-custom-fields`; commit ทีละ task

---

### Task 1: Schema + migration + backend (custom-fields.ts + createAsset/updateAsset)

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260724000000_custom_fields/migration.sql`
- Create: `src/lib/actions/custom-fields.ts`
- Modify: `src/lib/actions/assets.ts` (thread customData + validate)

**Interfaces (Produces):**
- `type CustomFieldRow = { id: number; categoryId: number; key: string; label: string; type: "text"|"number"|"date"|"select"; options: string[]; required: boolean; active: boolean; sortOrder: number }`
- `listCustomFields(categoryCode: string): Promise<CustomFieldRow[]>`
- `upsertCustomField(input: { id?: number; categoryCode: string; label: string; type: "text"|"number"|"date"|"select"; options?: string[]; required?: boolean; active?: boolean }): Promise<ActionResult & { id?: number }>`
- `deleteCustomField(id: number): Promise<ActionResult>`
- `reorderCustomFields(ids: number[]): Promise<ActionResult>`
- `validateAndCleanCustomData(categoryCode: string, customData: Record<string, unknown> | null | undefined): Promise<{ ok: true; data: Record<string, string> } | { ok: false; error: string }>`

- [ ] **Step 1: schema — enum + model + Asset column + relation**

ใน `prisma/schema.prisma`:
- เพิ่ม enum + model (ตาม spec §3):
```prisma
enum CustomFieldType { text  number  date  select }

model CategoryCustomField {
  id         Int             @id @default(autoincrement())
  categoryId Int             @map("category_id")
  key        String          @unique @db.VarChar(40)
  label      String          @db.VarChar(150)
  type       CustomFieldType
  options    String[]        @default([])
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
- ใน `model Asset` เพิ่ม scalar: `customData Json? @map("custom_data")`
- ใน `model AssetCategory` เพิ่ม relation: `customFields CategoryCustomField[]`
- รัน `npx prisma generate` (อัปเดต client types) — **ห้าม** `migrate dev`

- [ ] **Step 2: migration.sql**

สร้าง `prisma/migrations/20260724000000_custom_fields/migration.sql`:
```sql
-- Custom fields per asset category
CREATE TYPE "CustomFieldType" AS ENUM ('text', 'number', 'date', 'select');

CREATE TABLE "category_custom_fields" (
  "id" SERIAL PRIMARY KEY,
  "category_id" INTEGER NOT NULL,
  "key" VARCHAR(40) NOT NULL,
  "label" VARCHAR(150) NOT NULL,
  "type" "CustomFieldType" NOT NULL,
  "options" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "required" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "category_custom_fields_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "category_custom_fields_key_key" ON "category_custom_fields"("key");
CREATE INDEX "category_custom_fields_category_id_idx" ON "category_custom_fields"("category_id");

ALTER TABLE "assets" ADD COLUMN "custom_data" JSONB;
```
> ยืนยันชื่อ PK ตาราง `asset_categories` ตรงกับ `@@map` ของ `AssetCategory` (เป็น `asset_categories`)

- [ ] **Step 3: `custom-fields.ts` CRUD (mirror `ticket-fields.ts`)**

สร้าง `src/lib/actions/custom-fields.ts` — mirror โครง `src/lib/actions/ticket-fields.ts` (list/upsert/delete/reorder) โดย:
- `requireCap("masterdata:manage")` แทน `"repair:write"`
- filter/สร้างผูกกับหมวด: `upsertCustomField` หา category จาก `categoryCode` (`prisma.assetCategory.findUnique({ where: { code } })` → categoryId); `listCustomFields` ใช้ `where: { category: { code: categoryCode } }`
- `type` เป็น `CustomFieldType`; options ใช้เมื่อ `type === "select"` (validate ต้องมี ≥1)
- key gen ตอน create: `const key = \`cf_${Date.now().toString(36)}${Math.floor(Math.random()*1000)}\`;`
- sortOrder: `(max sortOrder ของหมวดนั้น)+1`
- `revalidatePath("/settings")`
- export `CustomFieldRow` type ตาม Interfaces ข้างบน

เพิ่ม `validateAndCleanCustomData(categoryCode, customData)`:
```ts
export async function validateAndCleanCustomData(categoryCode: string, customData: Record<string, unknown> | null | undefined) {
  const defs = await prisma.categoryCustomField.findMany({ where: { category: { code: categoryCode }, active: true } });
  const clean: Record<string, string> = {};
  for (const def of defs) {
    const raw = customData?.[def.key];
    const v = raw == null ? "" : String(raw).trim();
    if (def.required && !v) return { ok: false as const, error: `กรุณากรอก "${def.label}"` };
    if (v) clean[def.key] = v;
  }
  return { ok: true as const, data: clean };
}
```

- [ ] **Step 4: thread customData เข้า createAsset/updateAsset**

ใน `assets.ts`:
- import `validateAndCleanCustomData` จาก `./custom-fields`
- `createAsset`: เพิ่ม `customData?: Record<string, string> | null` ใน `input.data` type; หลังเช็ค category ก่อน `asset.create` → `const cf = await validateAndCleanCustomData(input.categoryCode, d.customData); if (!cf.ok) return { ok: false, error: cf.error };` แล้วใส่ `customData: cf.data` ใน `asset.create` data
- `updateAsset`: เพิ่ม `customData?: Record<string, string> | null` ใน type; ต้องรู้ categoryCode — โหลด asset เดิม (`updateAsset` มี asset id; query `category.code`) หรือรับ `categoryCode` เพิ่มใน input. ใช้ approach: query `const cur = await prisma.asset.findUnique({ where: { id: input.assetId }, select: { category: { select: { code: true } } } })` → validate → set `customData: cf.data` ในบล็อก `asset.update` data (เฉพาะเมื่อ `d.customData !== undefined`)

- [ ] **Step 5: typecheck + commit** (ยังไม่ deploy migration)
```bash
npx prisma generate && npx tsc --noEmit
grep -c "CREATE TABLE\|ADD COLUMN\|CREATE TYPE" prisma/migrations/20260724000000_custom_fields/migration.sql   # expect 3
git add prisma/schema.prisma prisma/migrations/20260724000000_custom_fields/migration.sql src/lib/actions/custom-fields.ts src/lib/actions/assets.ts
git commit -m "feat: CategoryCustomField model + custom-fields CRUD + customData on asset"
```
> migration apply ตอน deploy; snapshot prod ก่อน

---

### Task 2: Settings tab "ช่องเพิ่มเติม"

**Files:**
- Create: `src/components/settings/custom-fields-tab.tsx`
- Modify: `src/components/settings/settings-client.tsx`
- Modify: `src/app/(main)/settings/page.tsx` (ส่ง categories list)

**Interfaces (Consumes):** `listCustomFields/upsertCustomField/deleteCustomField/reorderCustomFields`, `CustomFieldRow`

- [ ] **Step 1: `CustomFieldsTab` (mirror vendor-tab.tsx)**

สร้าง `src/components/settings/custom-fields-tab.tsx` (client) — mirror `vendor-tab.tsx`:
- prop: `categories: { code: string; nameTh: string }[]`
- state: หมวดที่เลือก (`categoryCode`), `fields: CustomFieldRow[]`, dialog เพิ่ม/แก้
- เลือกหมวด → `listCustomFields(categoryCode)` (useTransition) โหลดลิสต์
- แสดงลิสต์ (label, ชนิด, required badge, active) + ปุ่มขึ้น/ลง (reorder) + แก้ + ลบ
- dialog เพิ่ม/แก้: label (input), ชนิด (Select: text/number/date/select), ถ้า select → ช่อง options (textarea บรรทัดละตัวเลือก), required (checkbox) → `upsertCustomField`
- ทุก action สำเร็จ → reload ลิสต์ + `toast`

- [ ] **Step 2: wire เข้า settings-client.tsx**

- เพิ่ม `"customfields"` ใน `VALID` (บรรทัด ~189)
- เพิ่ม `{ k: "customfields", l: "ช่องเพิ่มเติม" }` ใน `tabs={[...]}` (admin-gated เหมือน system: `...(isAdmin ? [...] : [])`)
- เพิ่ม body: `{tab === "customfields" && isAdmin && <CustomFieldsTab categories={categories} />}`
- เพิ่ม `categories` เข้า props ของ SettingsClient

- [ ] **Step 3: ส่ง categories จาก server page**

ใน `src/app/(main)/settings/page.tsx` query `prisma.assetCategory.findMany({ select: { code: true, nameTh: true }, orderBy: { code: "asc" } })` แล้วส่ง `categories={...}` เข้า `<SettingsClient>`

- [ ] **Step 4: typecheck + commit**
```bash
npx tsc --noEmit
git add src/components/settings/custom-fields-tab.tsx src/components/settings/settings-client.tsx src/app/\(main\)/settings/page.tsx
git commit -m "feat: settings tab to manage per-category custom fields"
```

---

### Task 3: AssetForm custom section + wire add/edit dialogs

**Files:**
- Modify: `src/components/assets/asset-form.tsx`
- Modify: `src/components/assets/add-asset-dialog.tsx`
- Modify: `src/components/assets/asset-edit-dialog.tsx`
- Modify: `src/app/(main)/assets/item/[assetId]/page.tsx` (ส่ง `customData` เข้า edit init)

**Interfaces (Consumes):** `listCustomFields`, `CustomFieldRow`, `AssetFormState`

- [ ] **Step 1: AssetForm — `customData` ใน state + section "ข้อมูลเพิ่มเติม"**

ใน `asset-form.tsx`:
- เพิ่ม `customData: Record<string, string>` ใน `AssetFormState`; ใน `BLANK_ASSET_FORM` ตั้ง `customData: {}`
- เพิ่ม type `CustomFieldDef = { key: string; label: string; type: "text"|"number"|"date"|"select"; options: string[]; required: boolean }`
- prop ใหม่ `customFields?: CustomFieldDef[]`
- render section ท้ายฟอร์ม (ก่อน/หลัง remark) เมื่อ `customFields?.length`:
```tsx
{customFields && customFields.length > 0 && (
  <div className="mt-1 grid grid-cols-2 gap-3 border-t border-border pt-3">
    <p className="col-span-2 text-xs font-semibold text-muted-foreground">ข้อมูลเพิ่มเติม</p>
    {customFields.map((cf) => {
      const v = value.customData?.[cf.key] ?? "";
      const setV = (nv: string) => set("customData", { ...value.customData, [cf.key]: nv });
      return (
        <div key={cf.key} className="grid gap-1.5">
          <Label>{cf.label}{cf.required ? " *" : ""}</Label>
          {cf.type === "select" ? (
            <Select value={v} onChange={(e) => setV(e.target.value)}>
              <option value="">-</option>
              {cf.options.map((o) => <option key={o} value={o}>{o}</option>)}
            </Select>
          ) : (
            <Input type={cf.type === "number" ? "number" : cf.type === "date" ? "date" : "text"} value={v} onChange={(e) => setV(e.target.value)} />
          )}
        </div>
      );
    })}
  </div>
)}
```

- [ ] **Step 2: add dialog — โหลด defs + ส่ง customData**

ใน `add-asset-dialog.tsx`:
- state `const [customFields, setCustomFields] = useState<CustomFieldDef[]>([]);`
- ใน effect เปิด dialog: `listCustomFields(categoryCode).then((r) => { if (active) setCustomFields(r.map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options, required: f.required }))); });`
- ส่ง `customFields={customFields}` เข้า `<AssetForm>`
- ใน `createAsset({ data: { ... } })` เพิ่ม `customData: f.customData`

- [ ] **Step 3: edit dialog — init customData + โหลด defs + ส่ง**

ใน `asset-edit-dialog.tsx`:
- `Init` เพิ่ม `customData?: Record<string, string> | null`; state init `customData: init.customData ?? {}`
- state + effect โหลด `listCustomFields(init.categoryCode)` เหมือน add → ส่ง `customFields` เข้า `<AssetForm>`
- ใน `updateAsset({ data: { ... } })` เพิ่ม `customData: f.customData`
- ใน `src/app/(main)/assets/item/[assetId]/page.tsx` ที่สร้าง `init={{...}}` เพิ่ม `customData: (asset.customData as Record<string, string> | null) ?? {}`

- [ ] **Step 4: typecheck + commit**
```bash
npx tsc --noEmit
git add src/components/assets/asset-form.tsx src/components/assets/add-asset-dialog.tsx src/components/assets/asset-edit-dialog.tsx src/app/\(main\)/assets/item/\[assetId\]/page.tsx
git commit -m "feat: render + persist custom fields in add/edit asset forms"
```

---

### Task 4: หน้า detail แสดง custom fields

**Files:**
- Modify: `src/app/(main)/assets/item/[assetId]/page.tsx`

- [ ] **Step 1: include customFields defs + render Card**

- ใน `prisma.asset.findUnique` include: เปลี่ยน `category: true` (หรือที่มีอยู่) เป็น `category: { include: { customFields: { where: { active: true }, orderBy: { sortOrder: "asc" } } } }`
- เพิ่ม Card ใหม่หลัง main-info Card (ก่อน computer-spec Card) แสดงเมื่อมี defs:
```tsx
{asset.category.customFields.length > 0 && (
  <Card className="p-5">
    <h2 className="mb-3 text-sm font-semibold">ข้อมูลเพิ่มเติม</h2>
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
      {asset.category.customFields.map((def) => (
        <Field key={def.key} label={def.label} value={(asset.customData as Record<string, unknown> | null)?.[def.key] as React.ReactNode ?? "-"} />
      ))}
    </div>
  </Card>
)}
```
> ยืนยันชื่อ Card/หัวข้อ pattern ให้ตรงกับ section อื่นในไฟล์

- [ ] **Step 2: typecheck + commit**
```bash
npx tsc --noEmit
git add src/app/\(main\)/assets/item/\[assetId\]/page.tsx
git commit -m "feat: show custom fields on asset detail page"
```

---

## Self-Review Notes
- **Spec coverage:** schema/migration/backend (§3,4) → Task 1; settings (§5) → Task 2; AssetForm+dialogs (§5) → Task 3; detail (§5) → Task 4. ครบ
- **Type consistency:** `CustomFieldRow` (actions) → `CustomFieldDef` (form) map ใน dialogs; `customData: Record<string,string>` ใช้ทั้ง form state / createAsset / updateAsset / init
- **key คงที่:** `cf_...` opaque — rename label ไม่กระทบ; ลบหมวด cascade ลบ defs
- **ความเสี่ยง:** migration prod (snapshot ก่อน); updateAsset ต้องรู้ categoryCode เพื่อ validate (query จาก asset id); required validation ฝั่ง server เป็น gate
- **Manual verify:** เพิ่ม def 4 ชนิด, กรอก add/edit, required ว่าง→error, detail แสดง, rename label ค่าคงอยู่
