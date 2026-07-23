# เฟส 3c — จัดการช่อง built-in (base grid) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** ให้ผู้ดูแลซ่อน/เปลี่ยนชื่อ/เรียง/บังคับกรอก ช่อง built-in ใน base grid ของฟอร์ม add/edit ต่อหมวด (widget/คอลัมน์คงเดิม)

**Architecture:** config table `CategoryFieldDef` (per category, per base-field-key) + `resolveBaseFieldConfig` merge default. `<AssetForm>` base grid เปลี่ยนเป็น descriptor list render จาก config. mirror pattern ของ 3b (custom-fields)

**Tech Stack:** Next.js 14, TS, Prisma + Supabase Postgres, server actions

## Global Constraints
- **มี migration** — author migration.sql, `migrate deploy` เท่านั้น (prod). Timestamp หลัง `20260724000000_custom_fields`
- config คุมแค่ visible/label/required/sortOrder — **ไม่เปลี่ยน widget/คอลัมน์**; ไม่แตะ section พิเศษ (คอมสเปค/ความลับ/network/ISP/mobile)
- มีผลกับฟอร์ม add/edit เท่านั้น (detail = follow-up)
- `assetId`/`department` = add-only โครงสร้าง ไม่อยู่ใน config
- BASE_FIELD_KEYS (canonical order): `deviceName, itemType, brand, series, serialNo, location, dateAdded, warrantyEnd, purchasePrice, vendorName, screenSize, deskPhone, status`
- cap: listFieldDefs/resolveBaseFieldConfig = `asset:write`; upsert/reorder = `masterdata:manage`
- **Test:** ไม่มี harness → gate = `npx tsc --noEmit` + manual. ไม่มี unit test ใหม่
- branch `feat/phase3c-builtin-fields`; commit ทีละ task

---

### Task 1: Schema + migration + backend (field-defs.ts + validate)

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260725000000_field_defs/migration.sql`
- Create: `src/lib/actions/field-defs.ts`
- Modify: `src/lib/actions/assets.ts`

**Interfaces (Produces):**
- `BASE_FIELD_KEYS: { key: string; label: string }[]` (exported canonical list)
- `type FieldDefRow = { fieldKey: string; labelOverride: string | null; visible: boolean; required: boolean; sortOrder: number }`
- `type ResolvedFieldConfig = Record<string, { label: string; visible: boolean; required: boolean; sortOrder: number }>`
- `listFieldDefs(categoryCode: string): Promise<FieldDefRow[]>`
- `resolveBaseFieldConfig(categoryCode: string): Promise<ResolvedFieldConfig>`
- `upsertFieldDef(input: { categoryCode: string; fieldKey: string; labelOverride?: string | null; visible?: boolean; required?: boolean; sortOrder?: number }): Promise<ActionResult>`
- `reorderFieldDefs(input: { categoryCode: string; orderedKeys: string[] }): Promise<ActionResult>`
- `validateBaseRequired(categoryCode: string, data: Record<string, unknown>): Promise<{ ok: true } | { ok: false; error: string }>`

- [ ] **Step 1: schema — model + relation**

ใน `prisma/schema.prisma` เพิ่ม model `CategoryFieldDef` (ตาม spec §3, `@@unique([categoryId, fieldKey])`, `@@map("category_field_defs")`, FK cascade) + ใน `AssetCategory` เพิ่ม `fieldDefs CategoryFieldDef[]`. รัน `npx prisma generate` (ห้าม migrate dev)

- [ ] **Step 2: migration.sql**

สร้าง `prisma/migrations/20260725000000_field_defs/migration.sql`:
```sql
CREATE TABLE "category_field_defs" (
  "id" SERIAL PRIMARY KEY,
  "category_id" INTEGER NOT NULL,
  "field_key" VARCHAR(40) NOT NULL,
  "label_override" VARCHAR(150),
  "visible" BOOLEAN NOT NULL DEFAULT true,
  "required" BOOLEAN NOT NULL DEFAULT false,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "category_field_defs_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "category_field_defs_category_id_field_key_key" ON "category_field_defs"("category_id", "field_key");
CREATE INDEX "category_field_defs_category_id_idx" ON "category_field_defs"("category_id");
```

- [ ] **Step 3: `field-defs.ts`**

สร้าง `src/lib/actions/field-defs.ts`:
```ts
"use server";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { revalidatePath } from "next/cache";

type ActionResult = { ok: boolean; error?: string };

/** ช่อง built-in ที่จัดการได้ (base grid) — ลำดับ canonical */
export const BASE_FIELD_KEYS: { key: string; label: string }[] = [
  { key: "deviceName", label: "ชื่ออุปกรณ์" },
  { key: "itemType", label: "ประเภท" },
  { key: "brand", label: "ยี่ห้อ" },
  { key: "series", label: "รุ่น / Series" },
  { key: "serialNo", label: "Serial No." },
  { key: "location", label: "สถานที่" },
  { key: "dateAdded", label: "วันที่เพิ่ม" },
  { key: "warrantyEnd", label: "ประกันหมด" },
  { key: "purchasePrice", label: "ราคา" },
  { key: "vendorName", label: "ผู้ขาย/Vendor" },
  { key: "screenSize", label: "ขนาดหน้าจอ (นิ้ว)" },
  { key: "deskPhone", label: "เบอร์โต๊ะ" },
  { key: "status", label: "สถานะ" },
];
const KEY_SET = new Set(BASE_FIELD_KEYS.map((f) => f.key));

export type FieldDefRow = { fieldKey: string; labelOverride: string | null; visible: boolean; required: boolean; sortOrder: number };
export type ResolvedFieldConfig = Record<string, { label: string; visible: boolean; required: boolean; sortOrder: number }>;

async function catId(categoryCode: string): Promise<number | null> {
  const c = await prisma.assetCategory.findUnique({ where: { code: categoryCode }, select: { id: true } });
  return c?.id ?? null;
}

export async function listFieldDefs(categoryCode: string): Promise<FieldDefRow[]> {
  await requireCap("asset:write");
  const rows = await prisma.categoryFieldDef.findMany({ where: { category: { code: categoryCode } } });
  return rows.map((r) => ({ fieldKey: r.fieldKey, labelOverride: r.labelOverride, visible: r.visible, required: r.required, sortOrder: r.sortOrder }));
}

export async function resolveBaseFieldConfig(categoryCode: string): Promise<ResolvedFieldConfig> {
  await requireCap("asset:write");
  const defs = await prisma.categoryFieldDef.findMany({ where: { category: { code: categoryCode } } });
  const byKey = new Map(defs.map((d) => [d.fieldKey, d]));
  const out: ResolvedFieldConfig = {};
  BASE_FIELD_KEYS.forEach((f, i) => {
    const d = byKey.get(f.key);
    out[f.key] = {
      label: d?.labelOverride?.trim() || f.label,
      visible: d?.visible ?? true,
      required: d?.required ?? false,
      sortOrder: d?.sortOrder ?? i,
    };
  });
  return out;
}

export async function upsertFieldDef(input: { categoryCode: string; fieldKey: string; labelOverride?: string | null; visible?: boolean; required?: boolean; sortOrder?: number }): Promise<ActionResult> {
  try {
    await requireCap("masterdata:manage");
    if (!KEY_SET.has(input.fieldKey)) return { ok: false, error: "ช่องไม่ถูกต้อง" };
    const id = await catId(input.categoryCode);
    if (id == null) return { ok: false, error: "ไม่พบหมวด" };
    const data = {
      labelOverride: input.labelOverride?.trim() || null,
      ...(input.visible !== undefined ? { visible: input.visible } : {}),
      ...(input.required !== undefined ? { required: input.required } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    };
    await prisma.categoryFieldDef.upsert({
      where: { categoryId_fieldKey: { categoryId: id, fieldKey: input.fieldKey } },
      create: { categoryId: id, fieldKey: input.fieldKey, ...data, visible: input.visible ?? true, required: input.required ?? false, sortOrder: input.sortOrder ?? 0 },
      update: data,
    });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function reorderFieldDefs(input: { categoryCode: string; orderedKeys: string[] }): Promise<ActionResult> {
  try {
    await requireCap("masterdata:manage");
    const id = await catId(input.categoryCode);
    if (id == null) return { ok: false, error: "ไม่พบหมวด" };
    await prisma.$transaction(input.orderedKeys.filter((k) => KEY_SET.has(k)).map((k, i) =>
      prisma.categoryFieldDef.upsert({
        where: { categoryId_fieldKey: { categoryId: id, fieldKey: k } },
        create: { categoryId: id, fieldKey: k, sortOrder: i },
        update: { sortOrder: i },
      })
    ));
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function validateBaseRequired(categoryCode: string, data: Record<string, unknown>): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = await resolveBaseFieldConfig(categoryCode);
  for (const f of BASE_FIELD_KEYS) {
    const c = cfg[f.key];
    if (c.required && c.visible) {
      const v = data[f.key];
      if (v == null || String(v).trim() === "") return { ok: false, error: `กรุณากรอก "${c.label}"` };
    }
  }
  return { ok: true };
}
```
> unique compound key ใน Prisma = `categoryId_fieldKey` (จาก `@@unique([categoryId, fieldKey])`)

- [ ] **Step 4: thread validateBaseRequired เข้า create/update**

ใน `assets.ts`:
- import `validateBaseRequired` จาก `./field-defs`
- `createAsset`: หลัง customData validate → `const rb = await validateBaseRequired(input.categoryCode, d as Record<string, unknown>); if (!rb.ok) return { ok: false, error: rb.error };`
  - หมายเหตุ: `d` มี key deviceName/itemType/brand/... ตรงกับ BASE_FIELD_KEYS; deskPhone อยู่ใน d ด้วย (createAsset รับแล้ว). status มี default "spare" → ไม่ค่อยว่าง
- `updateAsset`: ใช้ `before.category.code` (มีอยู่แล้วจาก 3b) → `validateBaseRequired(before.category.code, d as Record<string, unknown>)` ก่อน update

- [ ] **Step 5: typecheck + commit**
```bash
npx prisma generate && npx tsc --noEmit
grep -c "CREATE TABLE\|CREATE UNIQUE INDEX\|CREATE INDEX" prisma/migrations/20260725000000_field_defs/migration.sql   # expect 3
git add prisma/schema.prisma prisma/migrations/20260725000000_field_defs/migration.sql src/lib/actions/field-defs.ts src/lib/actions/assets.ts
git commit -m "feat: CategoryFieldDef model + field-defs CRUD + base-required validation"
```

---

### Task 2: AssetForm base grid → data-driven (+ computer itemType fix) + dialogs pass config

**Files:**
- Modify: `src/components/assets/asset-form.tsx`
- Modify: `src/components/assets/add-asset-dialog.tsx`
- Modify: `src/components/assets/asset-edit-dialog.tsx`

**Interfaces (Consumes):** `resolveBaseFieldConfig`, `ResolvedFieldConfig`

- [ ] **Step 1: AssetForm — descriptor list + config-driven render**

ใน `asset-form.tsx`:
- เพิ่ม prop `fieldConfig?: import("@/lib/actions/field-defs").ResolvedFieldConfig`
- หลังนิยาม `field`/`combo` (ในฟังก์ชัน) เพิ่ม descriptor array (widget เดิมต่อ key):
```tsx
  const descriptors: { key: string; defaultLabel: string; gate: boolean; node: (label: string) => React.ReactNode }[] = [
    { key: "deviceName", defaultLabel: "ชื่ออุปกรณ์", gate: true, node: (l) => field(l, "deviceName") },
    { key: "itemType", defaultLabel: "ประเภท", gate: true, node: (l) => combo(l, "itemType", opts.types) },
    { key: "brand", defaultLabel: "ยี่ห้อ", gate: true, node: (l) => combo(l, "brand", opts.brands) },
    { key: "series", defaultLabel: "รุ่น / Series", gate: true, node: (l) => combo(l, "series", opts.series) },
    { key: "serialNo", defaultLabel: "Serial No.", gate: true, node: (l) => field(l, "serialNo") },
    { key: "location", defaultLabel: "สถานที่", gate: true, node: (l) => field(l, "location") },
    { key: "dateAdded", defaultLabel: "วันที่เพิ่ม", gate: true, node: (l) => field(l, "dateAdded", "date") },
    { key: "warrantyEnd", defaultLabel: "ประกันหมด", gate: true, node: (l) => field(l, "warrantyEnd", "date") },
    { key: "purchasePrice", defaultLabel: "ราคา", gate: true, node: (l) => field(l, "purchasePrice", "number") },
    { key: "vendorName", defaultLabel: "ผู้ขาย/Vendor", gate: true, node: (l) => combo(l, "vendorName", opts.vendors) },
    { key: "screenSize", defaultLabel: "ขนาดหน้าจอ (นิ้ว)", gate: showScreen, node: (l) => field(l, "screenSize") },
    { key: "deskPhone", defaultLabel: "เบอร์โต๊ะ", gate: categoryCode === "06", node: (l) => (
      <div className="grid gap-1.5"><Label>{l}</Label><Input value={value.deskPhone ?? ""} onChange={(e) => set("deskPhone", e.target.value)} /></div>
    ) },
    { key: "status", defaultLabel: "สถานะ", gate: true, node: (l) => (
      <div className="grid gap-1.5"><Label>{l}</Label>
        <Select value={value.status} onChange={(e) => set("status", e.target.value)}>{STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</Select>
      </div>
    ) },
  ];
  const cfg = fieldConfig;
  const orderedBase = descriptors
    .filter((d) => d.gate && (cfg?.[d.key]?.visible !== false))
    .map((d, i) => { const c = cfg?.[d.key]; return { d, order: c?.sortOrder ?? i, label: (c?.label || d.defaultLabel) + (c?.required ? " *" : "") }; })
    .sort((a, b) => a.order - b.order);
```
- แทนที่ base grid เดิม (ตั้งแต่ `{mode==="add" && assetId}` จนถึง status) ด้วย:
```tsx
      <div className="grid grid-cols-2 gap-3">
        {mode === "add" && (
          <div className="grid gap-1.5"><Label>Asset ID *</Label>
            <Input value={value.assetId} onChange={(e) => set("assetId", e.target.value)} placeholder="เช่น 11001234" /></div>
        )}
        {mode === "add" && (
          <div className="grid gap-1.5"><Label>แผนก</Label>
            <Select value={value.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
              <option value="">— เลือกแผนก —</option>
              {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select></div>
        )}
        {orderedBase.map(({ d, label }) => <React.Fragment key={d.key}>{d.node(label)}</React.Fragment>)}
      </div>
```
- **ลบ** 3-way itemType เดิม + hardcoded base fields (ย้ายเป็น descriptor แล้ว). itemType เป็น combo(opts.types) เสมอ → เลิก DEVICE_TYPES Select ซ้ำ (แก้ 3a follow-up). ตรวจว่า `React` ถูก import (เพิ่ม `import * as React from "react"` หรือใช้ key บน element โดยตรงแทน Fragment ถ้าเลี่ยง React namespace)
- **ไม่แตะ** section คอมสเปค/ความลับ/mobile/network/ISP/custom fields/remark (คงเดิมใต้ base grid)
- department ย้ายมาบนสุด (add) — ยอมรับได้

- [ ] **Step 2: dialogs โหลด + ส่ง fieldConfig**

ใน add + edit dialog: เพิ่ม state `fieldConfig` + effect โหลด `resolveBaseFieldConfig(categoryCode)` ตอนเปิด (แบบเดียวกับ customFields) → ส่ง `fieldConfig={fieldConfig}` เข้า `<AssetForm>`. (edit ใช้ `init.categoryCode`)

- [ ] **Step 3: typecheck + commit**
```bash
npx tsc --noEmit
git add src/components/assets/asset-form.tsx src/components/assets/add-asset-dialog.tsx src/components/assets/asset-edit-dialog.tsx
git commit -m "refactor: data-driven base grid in AssetForm (config-driven) + drop dup computer type"
```
> **Manual check:** ทุกหมวด (01/02/06/07/09/13) ฟอร์ม add+edit ช่อง base ครบ/เรียงถูก; computer ไม่มี dropdown ประเภทซ้ำ

---

### Task 3: Settings — จัดการ base fields ต่อหมวด

**Files:**
- Modify: `src/components/settings/custom-fields-tab.tsx`

**Interfaces (Consumes):** `listFieldDefs`, `resolveBaseFieldConfig`, `upsertFieldDef`, `reorderFieldDefs`, `BASE_FIELD_KEYS`

- [ ] **Step 1: เพิ่มส่วน "ช่องพื้นฐาน" ในแท็บ**

ใน `custom-fields-tab.tsx` (มี category dropdown อยู่แล้ว) เพิ่ม section เหนือ/ใต้ custom fields:
- โหลด `resolveBaseFieldConfig(categoryCode)` เมื่อเลือกหมวด → state `baseConfig`
- แสดง base fields เรียงตาม sortOrder: แต่ละแถวมี — ชื่อ (input แก้ label, blur/save → `upsertFieldDef({categoryCode, fieldKey, labelOverride})`), toggle "แสดง" (`visible` → upsertFieldDef), toggle "บังคับ" (`required` → upsertFieldDef), ปุ่มขึ้น/ลง → คำนวณ orderedKeys ใหม่ → `reorderFieldDefs({categoryCode, orderedKeys})`
- หลัง action → reload `resolveBaseFieldConfig` + toast
- ปุ่ม "รีเซ็ตเป็นค่าเริ่มต้น" (ออปชัน): ข้ามได้ในเฟสนี้

- [ ] **Step 2: typecheck + commit**
```bash
npx tsc --noEmit
git add src/components/settings/custom-fields-tab.tsx
git commit -m "feat: manage built-in base fields (hide/rename/reorder/require) per category"
```

---

## Self-Review Notes
- **Spec coverage:** schema/backend (§3,4) → Task 1; AssetForm data-driven + itemType fix (§5) → Task 2; settings (§5) → Task 3. ครบ
- **Type consistency:** `ResolvedFieldConfig` ใช้ตรงกันทั้ง resolve/form/settings; `BASE_FIELD_KEYS` เป็น single source of order/labels; compound unique `categoryId_fieldKey`
- **ความเสี่ยงหลัก:** base grid refactor → Task 2 review ต้องเทียบทุก descriptor กับ base grid เดิม (ครบ 13 key, widget เดิม, gate ถูก) + ไม่แตะ section อื่น. computer itemType เปลี่ยน Select→combo (ตั้งใจ, แก้ dup)
- **Manual verify:** ซ่อน/rename/reorder/require 1 หมวด → ฟอร์มสะท้อน; required ว่าง→บันทึกไม่ได้; หมวดไม่มี def → เหมือนเดิม
