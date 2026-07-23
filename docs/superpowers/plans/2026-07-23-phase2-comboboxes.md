# เฟส 2 — Combobox dropdown + parity (06/09) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทำช่อง ประเภท/ยี่ห้อ/รุ่น/ผู้ขาย ในฟอร์มเพิ่ม/แก้อุปกรณ์ + ตัวกรองตาราง ให้เป็น Combobox (เลือก/พิมพ์ใหม่, ค่าดึงจากของจริงในหมวด) และเติมช่องที่ขาดของหมวด 06 (เบอร์โต๊ะ) และ 09 (IMEI/เบอร์/SIM) ให้ add==edit

**Architecture:** reuse `Combobox` เดิม + server action ใหม่ `getAssetFieldOptions` (Prisma distinct) โหลดตอนเปิด dialog; parity 06/09 เขียน detail table inline ใน `createAsset` (เลียนแบบ network detail ที่มีอยู่) + action ใหม่ `updatePhoneDetail`

**Tech Stack:** Next.js 14 App Router, TS, Prisma + Supabase Postgres, server actions

## Global Constraints

- **DB workflow prod-only:** ไม่มี schema change ในเฟสนี้ (ตาราง `asset_phone_details`/`asset_mobile_details` มีอยู่แล้ว) → ไม่ต้องสร้าง migration
- **Date invariant:** ทุก write path วันที่ใช้ `parseDateInput` (createAsset ทำแล้ว) — เฟสนี้ไม่เพิ่มช่องวันที่ใหม่
- **Combobox props:** `value: string`, `onChange: (v:string)=>void`, `options: string[]`, `allowCreate?: boolean` (default true), `clearable?: boolean` (default true), `placeholder?`, `className?`
- **ประเภทคอมพิวเตอร์ (หมวด 01)** ยังใช้ `Select` เดิม (enum ตายตัว PC/Notebook/AIO/Mini PC/SERVER) — Combobox ใช้กับ itemType เฉพาะหมวดที่ไม่ใช่ 01
- **Test:** ไม่มี React/DB test harness → gate = `npx tsc --noEmit` + manual verify. ไม่มี unit test ใหม่ในเฟสนี้ (ไม่มี pure logic ที่คุ้ม)
- **Vendor find-or-create:** พิมพ์ผู้ขายใหม่ใน Combobox → `createAsset`/`updateAsset` ทำ find-or-create `Vendor` ให้อยู่แล้ว (ไม่ต้องทำเพิ่ม)
- ทำบน branch `feat/phase2-comboboxes` (สร้างแล้ว); commit ทีละ task

---

### Task 1: Backend — `getAssetFieldOptions` + `updatePhoneDetail` + ขยาย `createAsset` (parity detail writes)

**Files:**
- Modify: `src/lib/actions/assets.ts` (เพิ่ม 2 action ใหม่ + ขยาย `createAsset`)

**Interfaces:**
- Produces:
  - `getAssetFieldOptions(categoryCode: string): Promise<{ types: string[]; brands: string[]; series: string[]; vendors: string[] }>`
  - `updatePhoneDetail(input: { assetId: number; phoneNumber: string | null }): Promise<ActionResult>`
  - `createAsset` `data` ขยายรับ (optional): `deskPhone?: string | null` และ mobile `phoneNumber?, imei?, simPackage?, simPackagePrice?, simBillingCycle?`

- [ ] **Step 1: เพิ่ม `getAssetFieldOptions`**

เพิ่มใน `src/lib/actions/assets.ts` (ท้ายไฟล์ หรือใกล้ lookup actions อื่น):
```ts
/** ค่าที่มีอยู่จริงต่อหมวด สำหรับ Combobox (ประเภท/ยี่ห้อ/รุ่น) + รายชื่อผู้ขายทั้งหมด */
export async function getAssetFieldOptions(categoryCode: string): Promise<{
  types: string[]; brands: string[]; series: string[]; vendors: string[];
}> {
  const where = { category: { code: categoryCode } };
  const [types, brands, series, vendors] = await Promise.all([
    prisma.asset.findMany({ where: { ...where, itemType: { not: null } }, distinct: ["itemType"], select: { itemType: true }, orderBy: { itemType: "asc" } }),
    prisma.asset.findMany({ where: { ...where, brand: { not: null } }, distinct: ["brand"], select: { brand: true }, orderBy: { brand: "asc" } }),
    prisma.asset.findMany({ where: { ...where, series: { not: null } }, distinct: ["series"], select: { series: true }, orderBy: { series: "asc" } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  const clean = (arr: (string | null)[]) => arr.map((v) => (v ?? "").trim()).filter(Boolean);
  return {
    types: clean(types.map((t) => t.itemType)),
    brands: clean(brands.map((b) => b.brand)),
    series: clean(series.map((s) => s.series)),
    vendors: clean(vendors.map((v) => v.name)),
  };
}
```

- [ ] **Step 2: เพิ่ม `updatePhoneDetail`**

เพิ่มใกล้ `updateMobileDetail` ใน `assets.ts`:
```ts
/** แก้เบอร์โทรศัพท์ตั้งโต๊ะ (หมวด 06) */
export async function updatePhoneDetail(input: { assetId: number; phoneNumber: string | null }): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const phoneNumber = input.phoneNumber?.trim() || null;
    await prisma.assetPhoneDetail.upsert({
      where: { assetId: input.assetId },
      create: { assetId: input.assetId, phoneNumber },
      update: { phoneNumber },
    });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 3: ขยาย `createAsset` data type + เขียน detail inline**

ในนิยาม `input.data` ของ `createAsset` (หลัง `deviceType?`) เพิ่ม:
```ts
    deskPhone?: string | null; // เบอร์โต๊ะ (หมวด 06)
    phoneNumber?: string | null; imei?: string | null; // มือถือ (หมวด 09)
    simPackage?: string | null; simPackagePrice?: number | null; simBillingCycle?: string | null;
```
หลังบล็อก `if (hasNet) { ... }` (และก่อน `assetMovement.create`) เพิ่ม:
```ts
    // หมวด 06 — เบอร์โต๊ะ
    if (input.categoryCode === "06" && d.deskPhone?.trim()) {
      await prisma.assetPhoneDetail.create({ data: { assetId: created.id, phoneNumber: d.deskPhone.trim() } });
    }
    // หมวด 09 — ซิม/เบอร์/IMEI
    if (input.categoryCode === "09" && (d.phoneNumber?.trim() || d.imei?.trim() || d.simPackage?.trim() || d.simPackagePrice != null || d.simBillingCycle?.trim())) {
      await prisma.assetMobileDetail.create({
        data: {
          assetId: created.id,
          phoneNumber: d.phoneNumber?.trim() || null,
          imei: d.imei?.trim() || null,
          simPackage: d.simPackage?.trim() || null,
          simPackagePrice: d.simPackagePrice ?? null,
          simBillingCycle: d.simBillingCycle?.trim() || null,
        },
      });
    }
```

- [ ] **Step 4: typecheck**

Run: `npx tsc --noEmit`
Expected: clean (ยืนยัน field ทั้งหมดตรงกับ schema — `AssetMobileDetail` มี phoneNumber/imei/simPackage/simPackagePrice/simBillingCycle; `AssetPhoneDetail` มี phoneNumber)

- [ ] **Step 5: commit**

```bash
git add src/lib/actions/assets.ts
git commit -m "feat: getAssetFieldOptions + updatePhoneDetail + createAsset writes 06/09 detail"
```

---

### Task 2: Add dialog — Combobox + parity 06/09

**Files:**
- Modify: `src/components/assets/add-asset-dialog.tsx`

**Interfaces:**
- Consumes: `getAssetFieldOptions` (Task 1), `Combobox`, extended `createAsset` data (Task 1)

- [ ] **Step 1: import + state options + fetch on open**

เพิ่ม import:
```ts
import { Combobox } from "@/components/ui/combobox";
import { createAsset, nextAssetId, getAssetFieldOptions } from "@/lib/actions/assets";
```
เพิ่ม state + ขยาย BLANK:
```ts
const [opts, setOpts] = useState<{ types: string[]; brands: string[]; series: string[]; vendors: string[] }>({ types: [], brands: [], series: [], vendors: [] });
```
ใน `BLANK` เพิ่ม fields parity:
```ts
  deskPhone: "", phoneNumber: "", imei: "", simPackage: "", simPackagePrice: "", simBillingCycle: "",
```
ใน useEffect ที่เปิด dialog (ที่เรียก `nextAssetId`) เพิ่มโหลด options:
```ts
    getAssetFieldOptions(categoryCode).then((o) => { if (active) setOpts(o); });
```

- [ ] **Step 2: helper `combo` + แทนช่อง brand/series/itemType/vendor**

เพิ่ม helper ใกล้ `field`:
```ts
  const combo = (label: string, k: keyof typeof f, options: string[]) => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Combobox value={f[k] as string} onChange={(v) => set(k, v)} options={options} />
    </div>
  );
```
แทนที่:
- ประเภท (non-computer branch `field("ประเภท", "itemType")`) → `combo("ประเภท", "itemType", opts.types)`
- `field("ยี่ห้อ", "brand")` → `combo("ยี่ห้อ", "brand", opts.brands)`
- `field("รุ่น / Series", "series")` → `combo("รุ่น / Series", "series", opts.series)`
- `field("ผู้ขาย/Vendor", "vendorName")` → `combo("ผู้ขาย/Vendor", "vendorName", opts.vendors)`
(คอมพิวเตอร์ branch ที่เป็น `Select` ของ itemType คงเดิม)

- [ ] **Step 3: เพิ่มช่อง parity 06/09 ใน JSX**

หลังช่อง Serial No. (หรือในตำแหน่งเหมาะสมในกริด) เพิ่ม:
```tsx
            {categoryCode === "06" && field("เบอร์โต๊ะ", "deskPhone")}
            {categoryCode === "09" && (
              <>
                {field("เบอร์โทรศัพท์", "phoneNumber")}
                {field("IMEI", "imei")}
                {field("แพ็คเกจซิม", "simPackage")}
                {field("ราคาแพ็คเกจ", "simPackagePrice", "number")}
                <div className="grid gap-1.5">
                  <Label>รอบบิล</Label>
                  <Select value={f.simBillingCycle} onChange={(e) => set("simBillingCycle", e.target.value)}>
                    <option value="">-</option>
                    <option value="monthly">รายเดือน</option>
                    <option value="yearly">รายปี</option>
                  </Select>
                </div>
              </>
            )}
```
> IMEI เป็นช่องแยกจาก Serial No. (ซึ่งมีอยู่แล้ว) ตามที่ผู้ใช้ขอ

- [ ] **Step 4: ส่ง parity fields เข้า `createAsset`**

ในอ็อบเจกต์ `data` ของ `createAsset(...)` เพิ่ม:
```ts
          deskPhone: f.deskPhone || null,
          phoneNumber: f.phoneNumber || null, imei: f.imei || null,
          simPackage: f.simPackage || null,
          simPackagePrice: f.simPackagePrice ? Number(f.simPackagePrice) : null,
          simBillingCycle: f.simBillingCycle || null,
```

- [ ] **Step 5: typecheck + commit**

Run: `npx tsc --noEmit` → clean
```bash
git add src/components/assets/add-asset-dialog.tsx
git commit -m "feat: comboboxes + 06/09 fields in add-asset dialog"
```

---

### Task 3: Edit dialog — Combobox + desk phone (06)

**Files:**
- Modify: `src/components/assets/asset-edit-dialog.tsx`
- Modify: `src/app/(main)/assets/item/[assetId]/page.tsx` (plumb `deskPhoneNumber` เข้า `init`)

**Interfaces:**
- Consumes: `getAssetFieldOptions`, `updatePhoneDetail` (Task 1), `Combobox`

- [ ] **Step 1: plumb deskPhone เข้า init (item page)**

ใน `src/app/(main)/assets/item/[assetId]/page.tsx` ที่ render `<AssetEditDialog init={{ ... }}>` (บรรทัด ~211) เพิ่มฟิลด์:
```ts
              deskPhoneNumber: asset.phoneDetails?.phoneNumber ?? null,
```
(query include `phoneDetails: true` มีอยู่แล้ว บรรทัด 81)

- [ ] **Step 2: เพิ่ม deskPhoneNumber ใน Init type + state**

ใน `asset-edit-dialog.tsx` `Init` type เพิ่ม:
```ts
  deskPhoneNumber?: string | null;   // เบอร์โต๊ะ (06)
```
ใน `useState` initializer เพิ่ม normalize (ให้เป็น string):
```ts
    deskPhoneNumber: init.deskPhoneNumber ?? "",
```

- [ ] **Step 3: import Combobox + getAssetFieldOptions + updatePhoneDetail + fetch options**

```ts
import { Combobox } from "@/components/ui/combobox";
import { updateAsset, updateComputerSpec, updateMobileDetail, updateNetworkDetail, updatePhoneDetail, getAssetFieldOptions } from "@/lib/actions/assets";
```
เพิ่ม state + effect โหลด options ตอนเปิด:
```ts
const [opts, setOpts] = useState<{ types: string[]; brands: string[]; series: string[]; vendors: string[] }>({ types: [], brands: [], series: [], vendors: [] });
useEffect(() => { if (open) getAssetFieldOptions(init.categoryCode).then(setOpts); }, [open, init.categoryCode]);
```
(เพิ่ม `useEffect` เข้า import จาก react)

- [ ] **Step 4: helper `combo` + แทนช่อง brand/series/itemType/vendor**

เพิ่ม helper (เหมือน add):
```ts
  const combo = (label: string, k: keyof typeof f, options: string[]) => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Combobox value={(f[k] as string) ?? ""} onChange={(v) => set(k, v)} options={options} />
    </div>
  );
```
แทนที่ในกริดบนสุด:
- `field("ประเภท", "itemType")` → `{isComputer ? field("ประเภท", "itemType") : combo("ประเภท", "itemType", opts.types)}`
  (คอม: itemType ไม่ใช่ช่องหลัก—คง field เดิม; สเปคคอมใช้ deviceType Select แยกอยู่แล้ว)
- `field("ยี่ห้อ", "brand")` → `combo("ยี่ห้อ", "brand", opts.brands)`
- `field("รุ่น / Series", "series")` → `combo("รุ่น / Series", "series", opts.series)`
- `field("ผู้ขาย/Vendor", "vendorName")` → `combo("ผู้ขาย/Vendor", "vendorName", opts.vendors)`

- [ ] **Step 5: เพิ่มช่องเบอร์โต๊ะ (06) + save**

เพิ่มช่องในกริดบนสุด (หลัง location หรือใกล้เคียง):
```tsx
            {init.categoryCode === "06" && field("เบอร์โต๊ะ", "deskPhoneNumber")}
```
ใน `submit()` หลัง `updateAsset` สำเร็จ (ใกล้บล็อก isMobile/hasNetSection) เพิ่ม:
```ts
      if (init.categoryCode === "06") {
        await updatePhoneDetail({ assetId: init.id, phoneNumber: f.deskPhoneNumber || null });
      }
```

- [ ] **Step 6: typecheck + commit**

Run: `npx tsc --noEmit` → clean
```bash
git add src/components/assets/asset-edit-dialog.tsx src/app/\(main\)/assets/item/\[assetId\]/page.tsx
git commit -m "feat: comboboxes + desk phone (06) edit in asset-edit dialog"
```

---

### Task 4: ตัวกรองตาราง — Combobox แทน datalist

**Files:**
- Modify: `src/components/ui/data-table.tsx` (บล็อก per-column filters ~296-315)

**Interfaces:**
- Consumes: `Combobox`

- [ ] **Step 1: import Combobox**

```ts
import { Combobox } from "@/components/ui/combobox";
```

- [ ] **Step 2: แทน input+datalist ด้วย Combobox**

แทนบล็อกภายใน `filterableColumns.filter(...).map((c) => ( ... ))`:
```tsx
            <div key={c.key} className="flex flex-col gap-1">
              <span className="px-1 text-xs text-muted-foreground">{c.label}</span>
              <div className="w-40">
                <Combobox
                  value={colFilters[c.key] ?? ""}
                  onChange={(v) => { setColFilters((s) => ({ ...s, [c.key]: v })); setPage(1); }}
                  options={colOptions[c.key] ?? []}
                  allowCreate={false}
                  placeholder="เลือกหรือพิมพ์..."
                />
              </div>
            </div>
```
ลบ `<datalist>` element ที่เกี่ยวข้องออก (ไม่ใช้แล้ว)
> allowCreate=false เพราะตัวกรองไม่ควรสร้างค่าใหม่ (แต่ยังพิมพ์เพื่อค้นได้ — Combobox กรอง options ตามที่พิมพ์). clearable (default true) ให้ล้างค่าได้ทีละช่อง
> **การเปลี่ยนพฤติกรรมที่ตั้งใจ (ไม่ใช่ regression):** เดิม `<input>` ให้พิมพ์ substring อะไรก็ได้แล้ว match แบบ `contains` (data-table.tsx:159). Combobox allowCreate=false จะให้ **เลือกค่าจาก distinct list** (พิมพ์เพื่อค้นในลิสต์ได้ แต่ค่าที่ตั้งเป็น full option) — ยัง match แบบ contains เหมือนเดิม แค่จำกัดให้เลือกค่าที่มีจริง (กันพิมพ์ผิด). ตรงตามเจตนาข้อ 2 (หน้าตา dropdown เหมือนทั้งเว็บ) — reviewer อย่าถือเป็น bug

- [ ] **Step 3: typecheck**

Run: `npx tsc --noEmit`
Expected: clean (ยืนยันว่าไม่มี reference `datalist`/`list=` ค้าง; `tableId` ที่เคยใช้ทำ datalist id ถ้าไม่ถูกใช้ที่อื่นแล้วให้ปล่อยไว้—ไม่ลบถ้ายังถูกใช้)

- [ ] **Step 4: commit**

```bash
git add src/components/ui/data-table.tsx
git commit -m "feat: use Combobox for per-column table filters (consistent UI)"
```

---

## Self-Review Notes
- **Spec coverage:** 4A → Task 1; 4B → Task 2,3; 4C → Task 4; 4D(06/09) → Task 1(backend)+2(add)+3(edit). ครบ
- **Type consistency:** `getAssetFieldOptions` return shape `{types,brands,series,vendors}` เหมือนกันทุก consumer; `updatePhoneDetail({assetId, phoneNumber})` ใช้ตรงกันใน edit + parity; createAsset data fields ตรงกับ schema (AssetMobileDetail/AssetPhoneDetail)
- **No placeholders:** โค้ดครบทุก step
- **Manual verify (หลังทำครบ):** เพิ่มอุปกรณ์หมวด 06 (กรอกเบอร์โต๊ะ) + 09 (IMEI+เบอร์+SIM) → เปิดดู/แก้ ค่าครบ; dropdown ยี่ห้อ/รุ่น/ประเภท/ผู้ขาย ดึงค่าจริง + พิมพ์ใหม่ได้; ตัวกรองทุกตารางเป็น Combobox หน้าตาเหมือนกัน; หมวดอื่นบันทึกปกติ
