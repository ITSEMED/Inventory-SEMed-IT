# เฟส 2 — Combobox dropdown + parity (06/09) — Design Spec

วันที่: 2026-07-23
สถานะ: อนุมัติแล้ว (design) — พร้อมทำ plan
ขอบเขต: เฟส 2 จากแผนรวม 5 เฟส (ดู [[inventory-improvement-phases]])

---

## 1. ปัญหา / เป้าหมาย

ผู้ใช้ต้องการ (ข้อ 1,2,3,4-เร่งด่วน):
1. ช่อง **ประเภท/ยี่ห้อ/รุ่น/ผู้ขาย** ในฟอร์มเพิ่ม/แก้อุปกรณ์ ควรเป็น dropdown ที่ **เลือกจากค่าที่มีอยู่ในหมวดนั้น หรือพิมพ์ใหม่ได้** (ลดพิมพ์ผิด/ซ้ำ)
2. **ตัวกรอง** ในตารางแต่ละหมวดหน้าตาไม่เหมือนกันทั้งเว็บ (เป็น native `<datalist>`)
3. **เบอร์โต๊ะ (หมวด 06)** โชว์ในลิสต์ แต่แก้ไข/กรอกไม่ได้ (ไม่มีช่อง, ไม่มี action เขียน)
4. **มือถือ (หมวด 09)** ต้องกรอก **IMEI แยกจาก Serial No.** + เบอร์ + SIM ได้ตั้งแต่ตอนเพิ่ม (ตอนนี้ Add ไม่มี)

## 2. Non-goals
- ไม่ทำระบบ config field เอง (เฟส 3) — เฟส 2 แก้ parity เฉพาะ 06/09 ที่ผู้ใช้แจ้ง
- ไม่รวม add/edit เป็นฟอร์มเดียว (เฟส 3)
- ไม่แตะหมวดอื่นนอกจาก 06/09 สำหรับ parity

## 3. ของที่มีอยู่แล้ว (reuse)
- **`Combobox`** (`src/components/ui/combobox.tsx`) — เลือก/พิมพ์ใหม่, dialog-safe, props: `value, onChange, options: string[], allowCreate, clearable, placeholder`
- **`updateMobileDetail`** (`assets.ts`) — upsert รองรับแถวใหม่อยู่แล้ว (มือถือ edit ครบแล้ว)
- **`createAsset`** เขียน `assetNetworkDetail` inline อยู่แล้ว (แพทเทิร์นให้เลียนแบบสำหรับ phone/mobile detail)
- **Vendor list pattern** — `prisma.vendor.findMany({ select:{name}, orderBy:{name} })` ใช้ใน procurement/stock

## 4. การออกแบบ

### 4A. Backend
**`getAssetFieldOptions(categoryCode)` → `{ types, brands, series, vendors }`** (server action ใหม่)
- `types/brands/series`: `prisma.asset.findMany({ where:{ category:{code}, <col>:{not:null} }, distinct:["<col>"], select:{<col>:true}, orderBy:{<col>:"asc"} })` แล้ว map เป็น string[] (กรอง "" ออก)
- `vendors`: `prisma.vendor.findMany({ select:{name:true}, orderBy:{name:"asc"} })` (global)

**`updatePhoneDetail(assetId, phoneNumber)`** (server action ใหม่, จิ๋ว) — upsert `assetPhoneDetail` (mirror `updateMobileDetail`, ฟิลด์เดียว `phoneNumber`)

**ขยาย `createAsset` data** ให้รับ:
- `deskPhone?: string | null` (06) → หลังสร้าง asset ถ้ามีค่า → `prisma.assetPhoneDetail.create`
- mobile: `phoneNumber?, imei?, simPackage?, simPackagePrice?, simBillingCycle?` (09) → ถ้ามีค่าใด → `prisma.assetMobileDetail.create`
- เขียน inline แบบเดียวกับ network detail block ที่มีอยู่

### 4B. Combobox ในฟอร์ม (add + edit)
- **ยี่ห้อ (brand), รุ่น (series)** → `Combobox options={opts.brands/series} allowCreate`
- **ประเภท (itemType)** → หมวด **ไม่ใช่คอมพิวเตอร์**: `Combobox options={opts.types} allowCreate`. คอมพิวเตอร์: คง `Select` เดิม (DEVICE_TYPES enum ตายตัว)
- **ผู้ขาย (vendorName)** → `Combobox options={opts.vendors} allowCreate` (พิมพ์ใหม่ → createAsset/updateAsset ทำ find-or-create Vendor อยู่แล้ว)
- โหลด options ตอนเปิด dialog ด้วย `getAssetFieldOptions(categoryCode)` (แพทเทิร์นเดียวกับ `nextAssetId` ใน add dialog)

### 4C. ตัวกรองในตาราง (`data-table.tsx`)
- แทน `<input list=datalist>` + `<datalist>` (บรรทัด ~301-312) ด้วย `<Combobox value={colFilters[c.key] ?? ""} onChange={v => {setColFilters(...); setPage(1)}} options={colOptions[c.key] ?? []} allowCreate={false} clearable placeholder="เลือกหรือพิมพ์..." />`
- ครอบด้วย container กว้างเท่าเดิม (`w-40`) ให้ layout ไม่เพี้ยน
- ผลลัพธ์: ตัวกรองทุกตารางใช้ dropdown ตัวเดียวกับในฟอร์ม → หน้าตาเหมือนทั้งเว็บ

### 4D. Parity 06/09
- **06 desk phone:**
  - Add: เพิ่มช่อง "เบอร์โต๊ะ" (state `deskPhone`) เมื่อ `categoryCode === "06"` → ส่งใน createAsset
  - Edit: plumb `deskPhoneNumber` เข้า `Init` จาก item page (`asset.phoneDetails?.phoneNumber`), เพิ่มช่อง, save ด้วย `updatePhoneDetail`
- **09 mobile:**
  - Add: เพิ่ม section "ซิม/เบอร์" (phoneNumber, **IMEI แยกจาก Serial No.**, simPackage, simPackagePrice, simBillingCycle) เมื่อ `isMobile && categoryCode==="09"` → ส่งใน createAsset
  - Edit: มีครบแล้ว (ไม่แตะ)

## 5. เกณฑ์สำเร็จ
- [ ] ยี่ห้อ/รุ่น/ประเภท(ไม่ใช่คอม)/ผู้ขาย ใน add+edit เป็น Combobox เลือก/พิมพ์ใหม่ได้ options มาจากค่าจริงในหมวด
- [ ] ตัวกรองทุกตารางเป็น Combobox เดียวกัน หน้าตาเหมือนทั้งเว็บ
- [ ] หมวด 06 กรอก/แก้เบอร์โต๊ะได้ (add+edit) และบันทึกลง DB
- [ ] หมวด 09 กรอก IMEI (แยกจาก Serial), เบอร์, SIM ได้ตั้งแต่ Add
- [ ] ไม่มี regression: บันทึกอุปกรณ์หมวดอื่นยังปกติ; typecheck ผ่าน

## 6. การทดสอบ
โปรเจกต์ไม่มี React/DB test harness → gate = `npx tsc --noEmit` + manual verification (เพิ่ม/แก้อุปกรณ์ 06/09 จริง, เช็ค dropdown ดึงค่า, filter ทำงาน). ไม่มี pure logic ใหม่ที่ unit test คุ้ม
