# เฟส 3a — รวม add/edit เป็น `<AssetForm>` — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** ดึงช่องฟอร์มอุปกรณ์ทั้งหมดมาไว้ใน component เดียว `<AssetForm>` ที่ทั้ง add และ edit dialog ใช้ร่วมกัน → drift หายถาวร + Add ได้ field parity เต็ม

**Architecture:** `<AssetForm>` เป็น presentational/controlled (รับ `value`+`set`+`mode`+`opts`). แต่ละ dialog ถือ state + lifecycle + submit เอง แต่ submit converge บน action ชุดเดียวกัน (createAsset + updateComputerSpec/updateMobileDetail/updateNetworkDetail/updatePhoneDetail). ไม่มี schema change

**Tech Stack:** Next.js 14 App Router, TS, server actions

## Global Constraints
- **ไม่มี schema change / ไม่มี migration** ในเฟสนี้
- **reuse action เดิม** — ห้ามเปลี่ยน logic เข้ารหัสความลับ หรือ signature ของ updateComputerSpec/updateMobileDetail/updateNetworkDetail/updatePhoneDetail
- **`createAsset` เรียกจาก AddAssetDialog ที่เดียว** (ยืนยันแล้ว) → เปลี่ยน contract ได้
- ช่อง state ใช้ key เดียวกันทั้ง add/edit; desk phone ใช้ key **`deskPhone`** (เดิม edit ใช้ `deskPhoneNumber` → map เข้ามาเป็น `deskPhone`)
- computer "ประเภท" ตอน add ใช้ Select DEVICE_TYPES เดิม (itemType); computer spec section ใช้ `deviceType` Select แยก — คง behavior ทั้งสอง mode
- **Test:** ไม่มี harness → gate = `npx tsc --noEmit` + manual verify ทุกหมวด. ไม่มี unit test ใหม่
- branch `feat/phase3a-unify-asset-form` (สร้างแล้ว); commit ทีละ task
- DEVICE_TYPES = `["PC","Notebook","AIO","Mini PC","SERVER"]`; OS_LICENSE list + STATUS list ตามที่มีใน `asset-edit-dialog.tsx`

---

### Task 1: สร้าง `asset-form.tsx` (presentational component + shared types)

**Files:**
- Create: `src/components/assets/asset-form.tsx`

**Interfaces (Produces):**
- `type AssetFormState` — superset ของทุกช่อง (ดู Step 1)
- `type FieldOptions = { types: string[]; brands: string[]; series: string[]; vendors: string[] }`
- `type SecretFlags = { hasOsProductKey?: boolean; hasMsProductKey?: boolean; hasAnyDeskPass?: boolean; hasUbuntuPass?: boolean; hasOmId?: boolean; hasOmPass?: boolean; hasLoginPass?: boolean; hasHikconnectPass?: boolean }`
- `function AssetForm(props: { mode: "add" | "edit"; categoryCode: string; value: AssetFormState; set: <K extends keyof AssetFormState>(k: K, v: AssetFormState[K]) => void; opts: FieldOptions; departments?: { id: number; name: string }[]; secretFlags?: SecretFlags }): JSX.Element`

- [ ] **Step 1: กำหนด `AssetFormState` + constants**

สร้าง `src/components/assets/asset-form.tsx` (client component). วางบนสุด:
```tsx
"use client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { assetFieldFlags } from "./asset-field-flags";

export const DEVICE_TYPES = ["PC", "Notebook", "AIO", "Mini PC", "SERVER"];
export const OS_LICENSE: { v: string; l: string }[] = [
  { v: "", l: "— ไม่ระบุ —" }, { v: "OEM", l: "OEM (ติดมากับเครื่อง)" }, { v: "FPP", l: "FPP (กล่อง)" },
  { v: "HOME", l: "Home" }, { v: "HOME_OEM", l: "Home OEM" }, { v: "PRO", l: "Pro" },
  { v: "VOLUME", l: "Volume License" }, { v: "LINUX", l: "Linux" }, { v: "NONE", l: "ไม่มีลิขสิทธิ์" },
];
export const STATUS = [
  { v: "active", l: "ใช้งาน" }, { v: "spare", l: "สำรอง" }, { v: "repair", l: "ส่งซ่อม" },
  { v: "retired", l: "ยกเลิก" }, { v: "lost", l: "สูญหาย" },
];
const SCREEN_CATS = ["02", "08"];

export type FieldOptions = { types: string[]; brands: string[]; series: string[]; vendors: string[] };
export type SecretFlags = {
  hasOsProductKey?: boolean; hasMsProductKey?: boolean; hasAnyDeskPass?: boolean;
  hasUbuntuPass?: boolean; hasOmId?: boolean; hasOmPass?: boolean;
  hasLoginPass?: boolean; hasHikconnectPass?: boolean;
};

/** superset ของทุกช่องในฟอร์มอุปกรณ์ — ค่าทั้งหมดเก็บเป็น string (ตัวเลขแปลงตอน submit) ยกเว้น edrInstalled */
export type AssetFormState = {
  // base
  assetId: string; itemType: string; deviceName: string; brand: string; series: string; serialNo: string;
  location: string; departmentId: string; dateAdded: string; warrantyEnd: string; purchasePrice: string;
  vendorName: string; status: string; remark: string; screenSize: string;
  // network / credentials (top-level ที่ dialog ใช้)
  ipAddress: string; loginUser: string; loginPass: string; hikconnectPass: string;
  macAddress: string; firmwareVersion: string; port: string; deviceNumber: string;
  // desk phone (06)
  deskPhone: string;
  // mobile (07/09)
  phoneNumber: string; imei: string; simPackage: string; simPackagePrice: string; simBillingCycle: string;
  // computer spec
  cpu: string; ram: string; vga: string; deviceType: string; monitorInfo: string; osLicenseType: string;
  anyDeskId: string; edrInstalled: boolean;
  // computer secrets (write-only)
  osProductKey: string; msProductKey: string; anyDeskPass: string; ubuntuPass: string; omId: string; omPass: string;
  // ISP (router)
  publicIp: string; dhcpRange: string; ispProvider: string; ispPackage: string; ispMonthlyPrice: string;
  ispContractMonths: string; ispContractEnd: string; ispSpeedDown: string; ispSpeedUp: string;
};

/** ค่าเริ่มต้นว่าง — ใช้เป็นฐานทั้ง add (ทั้งก้อน) และ edit (map ทับด้วย init) */
export const BLANK_ASSET_FORM: AssetFormState = {
  assetId: "", itemType: "", deviceName: "", brand: "", series: "", serialNo: "",
  location: "", departmentId: "", dateAdded: "", warrantyEnd: "", purchasePrice: "",
  vendorName: "", status: "spare", remark: "", screenSize: "",
  ipAddress: "", loginUser: "", loginPass: "", hikconnectPass: "",
  macAddress: "", firmwareVersion: "", port: "", deviceNumber: "",
  deskPhone: "",
  phoneNumber: "", imei: "", simPackage: "", simPackagePrice: "", simBillingCycle: "",
  cpu: "", ram: "", vga: "", deviceType: "", monitorInfo: "", osLicenseType: "",
  anyDeskId: "", edrInstalled: false,
  osProductKey: "", msProductKey: "", anyDeskPass: "", ubuntuPass: "", omId: "", omPass: "",
  publicIp: "", dhcpRange: "", ispProvider: "", ispPackage: "", ispMonthlyPrice: "",
  ispContractMonths: "", ispContractEnd: "", ispSpeedDown: "", ispSpeedUp: "",
};
```

- [ ] **Step 2: เขียน `AssetForm` component**

เพิ่มต่อในไฟล์เดียวกัน. โครง: อ่าน flags แล้ว render sections. **ที่มาของ JSX แต่ละ section = ย้ายจาก `asset-edit-dialog.tsx` ปัจจุบัน** (base grid + computer spec + secrets + mobile + network + ISP + remark) โดยแก้ให้:
- ใช้ `value`/`set` แทน `f`/`set` ภายใน
- เพิ่มช่อง **add-only** ใน base grid: เมื่อ `mode==="add"` แสดง **Asset ID** (input) เป็นช่องแรก และ **แผนก** (Select จาก `departments`); เมื่อ `mode==="edit"` ไม่แสดงสองช่องนี้
- **ประเภท (itemType):** `isComputer && mode==="add"` → Select DEVICE_TYPES; อื่นๆ → `combo("ประเภท","itemType",opts.types)` (edit computer ก็ใช้ field ประเภทได้ตามเดิม—คง behavior: `isComputer ? field("ประเภท","itemType") : combo(...)` สำหรับ edit, และ Select สำหรับ add computer)
- ยี่ห้อ/รุ่น/ผู้ขาย → `combo(...)` ด้วย opts.brands/series/vendors
- **mobile section:** gate ด้วย `isMobile` (ครอบ 07 และ 09) — **ไม่ใช่** `categoryCode==="09"` เท่านั้น (แก้ Tablet 07)
- **desk phone (06):** `categoryCode==="06"` → `field("เบอร์โต๊ะ","deskPhone")`
- **secrets:** `secretField(label, key, secretFlags?.hasXxx)` — placeholder "มีค่าอยู่แล้ว" แสดงเฉพาะเมื่อ `mode==="edit" && has`
- computer spec / network / ISP / remark: เหมือน edit ปัจจุบันทุกประการ

helper ภายใน component:
```tsx
  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(categoryCode);
  const isRouter = ["10", "11", "13"].includes(categoryCode);
  const showScreen = SCREEN_CATS.includes(categoryCode);
  const hasNetSection = showIp || showLogin || showHik;

  const field = (label: string, k: keyof AssetFormState, type = "text") => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Input type={type} value={(value[k] as string) ?? ""} onChange={(e) => set(k, e.target.value as AssetFormState[typeof k])} />
    </div>
  );
  const combo = (label: string, k: keyof AssetFormState, options: string[]) => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Combobox value={(value[k] as string) ?? ""} onChange={(v) => set(k, v as AssetFormState[typeof k])} options={options} />
    </div>
  );
  const secretField = (label: string, k: keyof AssetFormState, has?: boolean) => (
    <div className="grid gap-1.5">
      <Label>{label}{mode === "edit" && has ? <span className="ml-1 text-2xs font-normal text-muted-foreground">· เว้นว่าง = ไม่เปลี่ยน</span> : ""}</Label>
      <Input type="text" value={(value[k] as string) ?? ""} placeholder={mode === "edit" && has ? "●●●●●● (มีค่าอยู่แล้ว)" : "กรอกค่า"} onChange={(e) => set(k, e.target.value as AssetFormState[typeof k])} />
    </div>
  );
```
> อ้างอิง JSX section ตัวเต็มจาก `asset-edit-dialog.tsx` (บรรทัด base grid 179-197, computer spec 199-242, mobile 244-260, network 262-284, ISP 286-299, remark 301-304) — ย้ายมา ปรับ `f`→`value`, เพิ่ม add-only + isMobile gate + desk phone ตามข้างบน

- [ ] **Step 3: typecheck (standalone)**

Run: `npx tsc --noEmit`
Expected: clean (component ยังไม่ถูกใช้ที่ไหน แต่ต้อง compile ได้)

- [ ] **Step 4: commit**
```bash
git add src/components/assets/asset-form.tsx
git commit -m "feat: shared AssetForm presentational component (add/edit sections)"
```

---

### Task 2: Edit dialog ใช้ `<AssetForm mode="edit">`

**Files:**
- Modify: `src/components/assets/asset-edit-dialog.tsx`

**Interfaces (Consumes):** `AssetForm`, `AssetFormState`, `BLANK_ASSET_FORM`, `FieldOptions`, `SecretFlags` จาก `./asset-form`

- [ ] **Step 1: แทน state ด้วย `AssetFormState` + map จาก init**

- import: `import { AssetForm, BLANK_ASSET_FORM, type AssetFormState, type FieldOptions } from "./asset-form";`
- แปลง `useState` initializer ให้สร้าง `AssetFormState`: เริ่มจาก `{ ...BLANK_ASSET_FORM }` แล้วทับด้วยค่าจาก `init` (ทุก field ที่ init มี), แปลง number → string (เช่น `purchasePrice: init.purchasePrice != null ? String(init.purchasePrice) : ""`), `dateAdded/warrantyEnd/ispContractEnd` ผ่าน `toDateInput`, `deskPhone: init.deskPhoneNumber ?? ""`, `edrInstalled: !!init.edrInstalled`, secrets = "" (write-only), `loginPass/hikconnectPass = ""`
- `set` helper: `const set = <K extends keyof AssetFormState>(k: K, v: AssetFormState[K]) => setF((s) => ({ ...s, [k]: v }));`
- คง `opts` state + effect โหลด `getAssetFieldOptions` (จากเฟส 2)
- ลบ helper `field`/`combo`/`secretField` เดิมในไฟล์นี้ (ย้ายไป AssetForm แล้ว) และลบ constants DEVICE_TYPES/OS_LICENSE/STATUS/SCREEN_CATS ที่ย้ายไปแล้ว (import จาก asset-form ถ้าจำเป็น)

- [ ] **Step 2: แทน JSX ฟอร์มด้วย `<AssetForm>`**

แทนบล็อก `<div className="grid grid-cols-2 gap-3">...` (ทุก section จนถึง remark) ด้วย:
```tsx
          <AssetForm
            mode="edit"
            categoryCode={init.categoryCode}
            value={f}
            set={set}
            opts={opts}
            secretFlags={{
              hasOsProductKey: init.hasOsProductKey, hasMsProductKey: init.hasMsProductKey,
              hasAnyDeskPass: init.hasAnyDeskPass, hasUbuntuPass: init.hasUbuntuPass,
              hasOmId: init.hasOmId, hasOmPass: init.hasOmPass,
              hasLoginPass: init.hasLoginPass, hasHikconnectPass: init.hasHikconnectPass,
            }}
          />
```

- [ ] **Step 3: ปรับ `submit()` ให้อ่านจาก `f` (AssetFormState) + แปลง number**

`submit()` เดิมอ่าน `f.brand` ฯลฯ อยู่แล้ว — คง action calls เดิมทั้งหมด (updateAsset, updateComputerSpec, updateMobileDetail, updateNetworkDetail) แต่ค่า number ที่ตอนนี้เป็น string ต้องแปลง: `purchasePrice`, `simPackagePrice`, `ispMonthlyPrice`, `ispContractMonths`, `port`, `deviceNumber` ใช้ helper `const num = (v: string) => (v.trim() !== "" ? Number(v) : null);`. `deskPhone` (06): เพิ่ม `updatePhoneDetail` call ที่มีอยู่แล้วให้ใช้ `f.deskPhone`

- [ ] **Step 4: typecheck + commit**
Run: `npx tsc --noEmit` → clean
```bash
git add src/components/assets/asset-edit-dialog.tsx
git commit -m "refactor: asset-edit-dialog uses shared AssetForm"
```
> **Manual check (ทำในรีวิว/หลัง task):** เปิด edit ของ อุปกรณ์ 01/06/07/09/13 → ช่องครบเหมือนเดิม บันทึกได้

---

### Task 3: Add dialog ใช้ `<AssetForm mode="add">` + parity submit + createAsset คืน id

**Files:**
- Modify: `src/lib/actions/assets.ts` (`createAsset`: คืน `id`, ตัด inline detail writes)
- Modify: `src/components/assets/add-asset-dialog.tsx`

**Interfaces (Consumes):** `AssetForm`, `BLANK_ASSET_FORM`, detail actions

- [ ] **Step 1: `createAsset` คืน numeric id + ตัด inline detail writes**

ใน `src/lib/actions/assets.ts` `createAsset`:
- เปลี่ยน return type เป็น `Promise<ActionResult & { assetId?: string; id?: number }>`; ตอนสำเร็จ `return { ok: true, assetId, id: created.id }`
- **ลบ** บล็อก inline: `if (hasNet) { assetNetworkDetail.create ... }`, บล็อก cat 06 (`assetPhoneDetail.create`), บล็อก cat 09 (`assetMobileDetail.create`) — (AddDialog จะเรียก detail actions เอง)
- **คงไว้:** การสร้าง `assetComputerSpec.create({ data: { assetId: created.id, deviceType: d.deviceType || null } })` สำหรับ cat 01 (จำเป็นเพราะ `updateComputerSpec` เป็น `.update`), + `assetMovement.create` + `logAudit`
- data type ของ createAsset: เอา field parity ที่เฟส 2 เพิ่ม (deskPhone, phoneNumber, imei, sim*) **ออกได้** (ไม่ใช้แล้ว) เหลือ base + deviceType + ip/login (ip/login จะไม่เขียนแล้ว—เอา ipAddress/loginUser/loginPass/hikconnectPass ออกจาก data type ด้วย เพราะย้ายไป updateNetworkDetail)
  > ระวัง: ยืนยันว่าไม่มี caller อื่นส่ง field เหล่านี้ (createAsset ถูกเรียกจาก AddAssetDialog ที่เดียว — แก้พร้อมกันใน Step 2)

- [ ] **Step 2: Add dialog — state เป็น AssetFormState + render AssetForm + submit parity**

ใน `add-asset-dialog.tsx`:
- import `{ AssetForm, BLANK_ASSET_FORM, type AssetFormState }` จาก `./asset-form`; import detail actions: `updateComputerSpec, updateMobileDetail, updateNetworkDetail, updatePhoneDetail`
- `useState<AssetFormState>({ ...BLANK_ASSET_FORM })`; `set` แบบ generic เหมือน edit; คง effect `nextAssetId` (set `assetId`) + `getAssetFieldOptions` (set opts)
- ลบ helper `field`/`combo` เดิม + BLANK เดิม + DEVICE_TYPES เดิม (ใช้จาก asset-form)
- แทน JSX ฟอร์ม (grid + fields) ด้วย:
```tsx
          <AssetForm mode="add" categoryCode={categoryCode} value={f} set={set} opts={opts} departments={departments} />
```
- `submit()`: 
```ts
  const num = (v: string) => (v.trim() !== "" ? Number(v) : null);
  const res = await createAsset({ assetId: f.assetId.trim(), categoryCode, data: {
    itemType: f.itemType || null, deviceName: f.deviceName || null, brand: f.brand || null,
    series: f.series || null, serialNo: f.serialNo || null, location: f.location || null,
    departmentId: f.departmentId ? Number(f.departmentId) : null,
    dateAdded: f.dateAdded || null, warrantyEnd: f.warrantyEnd || null,
    purchasePrice: num(f.purchasePrice), vendorName: f.vendorName || null,
    status: f.status as "active"|"spare"|"repair"|"retired"|"lost", remark: f.remark || null,
    screenSize: f.screenSize || null, deviceType: isComputer ? (f.deviceType || f.itemType || null) : null,
  }});
  if (!res.ok || res.id == null) { toast.error(res.error ?? "เพิ่มไม่สำเร็จ"); return; }
  const id = res.id;
  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(categoryCode);
  const hasNetSection = showIp || showLogin || showHik;
  const isRouter = ["10","11","13"].includes(categoryCode);
  if (isComputer) await updateComputerSpec({ assetId: id, data: { deviceType: f.deviceType || null, cpu: f.cpu||null, ram: f.ram||null, vga: f.vga||null, monitorInfo: f.monitorInfo||null, osLicenseType: (f.osLicenseType||null) as any, edrInstalled: f.edrInstalled, anyDeskId: f.anyDeskId||null, ...(f.osProductKey?{osProductKey:f.osProductKey}:{}) , ...(f.msProductKey?{msProductKey:f.msProductKey}:{}), ...(f.anyDeskPass?{anyDeskPass:f.anyDeskPass}:{}), ...(f.ubuntuPass?{ubuntuPass:f.ubuntuPass}:{}), ...(f.omId?{omId:f.omId}:{}), ...(f.omPass?{omPass:f.omPass}:{}) } });
  if (isMobile) await updateMobileDetail({ assetId: id, data: { phoneNumber: f.phoneNumber||null, imei: f.imei||null, simPackage: f.simPackage||null, simPackagePrice: num(f.simPackagePrice), simBillingCycle: f.simBillingCycle||null } });
  if (hasNetSection) await updateNetworkDetail({ assetId: id, data: { ipAddress: f.ipAddress||null, macAddress: f.macAddress||null, firmwareVersion: f.firmwareVersion||null, port: num(f.port), deviceNumber: num(f.deviceNumber), loginUser: f.loginUser||null, ...(f.loginPass?{loginPass:f.loginPass}:{}), ...(f.hikconnectPass?{hikconnectPass:f.hikconnectPass}:{}), ...(isRouter?{ publicIp:f.publicIp||null, dhcpRange:f.dhcpRange||null, ispProvider:f.ispProvider||null, ispPackage:f.ispPackage||null, ispMonthlyPrice:num(f.ispMonthlyPrice), ispContractMonths:num(f.ispContractMonths), ispContractEnd:f.ispContractEnd||null, ispSpeedDown:f.ispSpeedDown||null, ispSpeedUp:f.ispSpeedUp||null }:{}) } });
  if (categoryCode === "06") await updatePhoneDetail({ assetId: id, phoneNumber: f.deskPhone || null });
```
(คง flow success เดิม: toast, setOpen(false), setCreatedAssetId, router.refresh, reset form)
> import `assetFieldFlags` ถ้ายังไม่ได้ import

- [ ] **Step 3: typecheck + commit**
Run: `npx tsc --noEmit` → clean
```bash
git add src/lib/actions/assets.ts src/components/assets/add-asset-dialog.tsx
git commit -m "refactor: add-asset-dialog uses AssetForm + full parity submit via detail actions"
```
> **Manual check:** เพิ่มอุปกรณ์ 01 (สเปค+ความลับ), 06 (เบอร์โต๊ะ), 07 (ซิม), 09 (imei/ซิม), 13 (network+ISP) → เปิดดู/แก้ ค่าครบทุก detail table

---

## Self-Review Notes
- **Spec coverage:** AssetForm (4.1) → Task 1; edit ใช้ (4.2) → Task 2; add ใช้ + createAsset + parity submit (4.2/4.3) → Task 3; Tablet 07 + isMobile gate → Task 1(render)+Task 3(submit). ครบ
- **Type consistency:** `AssetFormState` ตัวเดียวใช้ทั้ง add/edit; `set` generic signature เหมือนกัน; detail action calls ตรงกับ signature เดิม (updateComputerSpec/Mobile/Network/Phone)
- **ความเสี่ยงหลัก:** ช่อง/behavior หายตอนย้าย JSX → Task 2/3 review ต้องเทียบ section-by-section กับ dialog เดิม (diff base = ก่อน refactor) + manual verify ทุกหมวด
- **Intermediate state:** Task 2 (edit) ไม่แตะ createAsset; Task 3 แก้ createAsset + add พร้อมกัน → ไม่มีสถานะ add พังคาระหว่าง task
