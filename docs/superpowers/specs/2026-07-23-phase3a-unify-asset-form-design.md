# เฟส 3a — รวม add/edit เป็น `<AssetForm>` เดียว — Design Spec

วันที่: 2026-07-23
สถานะ: อนุมัติแล้ว (design)
ขอบเขต: เฟส 3a จาก 3 เฟสย่อยของเฟส 3 (A/hybrid) — ดู [[inventory-improvement-phases]]

---

## 1. ปัญหา
`add-asset-dialog.tsx` และ `asset-edit-dialog.tsx` เป็นคนละไฟล์ render ช่องแยกกัน → drift. Add เก็บช่องน้อยกว่า Edit มาก (Add ไม่มีสเปคคอม/ความลับ/ISP/network detail แบบเต็ม/remark) → เพิ่มช่องที่เดียวไม่โผล่อีกที่

## 2. เป้าหมาย
- add กับ edit render ช่องจาก **component เดียว** → เพิ่ม/แก้ช่องที่เดียว โผล่ทั้งสอง = drift หายถาวร
- Add ได้ **field parity เต็ม** กับ edit (กรอกสเปคคอม/ความลับ/ISP/network/mobile/desk phone ได้ตั้งแต่เพิ่ม)
- แก้ Tablet(07): Add แสดง section ซิม/IMEI (gate `isMobile` แทน `"09"`)
- ไม่มี schema change; reuse action ที่มีอยู่

## 3. Non-goals
- ไม่ทำ custom fields (3b) / ไม่ทำ config จัดช่อง (3c)
- ไม่เปลี่ยน logic การเข้ารหัสความลับ / detail actions (reuse ตามเดิม)

## 4. การออกแบบ

### 4.1 `<AssetForm>` — presentational, controlled (ไฟล์ใหม่ `src/components/assets/asset-form.tsx`)
- **State type กลาง** `AssetFormState` = superset ของทุกช่อง (base + computer spec + secrets + mobile + deskPhone + network + ISP + remark + add-only assetId/departmentId). export ให้ dialog ใช้ร่วม
- Props: `{ mode: "add" | "edit"; categoryCode: string; value: AssetFormState; set: (k, v)=>void; opts: FieldOptions; departments?: Dept[]; secretFlags?: {...has*}; }`
- Render section ตาม flags (`assetFieldFlags` + `isRouter` + `showScreen` + `isMobile` + `isComputer` + `categoryCode==="06"`) — **เหมือน asset-edit-dialog ปัจจุบัน** (base grid, computer spec, secrets, mobile, network, ISP, remark) **บวก** add-only (Asset ID, แผนก select) ที่แสดงเมื่อ `mode==="add"`
- ย้าย helper `field` / `combo` / `secretField` มาไว้ที่นี่ (เลิกซ้ำใน 2 dialog)
- โหมดต่าง: `secretField` โชว์ placeholder "มีค่าอยู่แล้ว" เฉพาะ `mode==="edit"` (add ไม่มีค่าเดิม); computer type: add ใช้ Select DEVICE_TYPES, edit ใช้ deviceType Select ในสเปค — คง behavior เดิมของแต่ละ mode

### 4.2 Submit — แต่ละ dialog ถือเอง (converge บน action เดียวกัน)
- **`createAsset` เปลี่ยน:** คืน `{ ok, assetId, id }` (เพิ่ม numeric `id`); **ตัด inline detail writes** (network ip/login + 06/09 ที่เพิ่มในเฟส 2) ออก — เพราะ AddDialog จะเรียก detail actions เอง. คงการสร้างแถว `assetComputerSpec` เปล่าสำหรับ cat 01 (เพื่อให้ `updateComputerSpec` ซึ่งเป็น `.update` มีแถว) + movement + audit
  - (ปลอดภัย: `createAsset` ถูกเรียกจาก AddAssetDialog ที่เดียว)
- **Add submit:** `createAsset(base)` → ใช้ `id` เรียก detail actions **ชุดเดียวกับ edit**: `updateComputerSpec` (ถ้า isComputer), `updateMobileDetail` (isMobile), `updateNetworkDetail` (hasNetSection), `updatePhoneDetail` (cat 06)
- **Edit submit:** คงเดิม (เรียก updateAsset + detail actions อยู่แล้ว) — แค่เปลี่ยนมา render `<AssetForm>`

### 4.3 การแมป state
ทั้งสอง dialog ใช้ `AssetFormState` เดียวกัน:
- Add เริ่มจาก BLANK (+ prefill assetId ผ่าน `nextAssetId`, departments)
- Edit เริ่มจาก `init` (map เดิม + toDateInput + secret ว่าง)

## 5. เกณฑ์สำเร็จ
- [ ] `<AssetForm>` เดียว render ครบทุก section; add + edit ใช้ร่วมกัน
- [ ] Add กรอกได้ครบเท่า edit (สเปคคอม/ความลับ/ISP/network/mobile/desk phone) — บันทึกลง DB ถูกทุก detail table
- [ ] Tablet(07): Add มี section ซิม/IMEI
- [ ] Edit ยังทำงานครบทุกหมวดเหมือนเดิม (ไม่มี regression — ไล่เช็คทุกหมวด)
- [ ] typecheck ผ่าน; ไม่มี schema change

## 6. การทดสอบ
ไม่มี React/DB test harness → gate = `npx tsc --noEmit` + **manual verify ทุกหมวด** (เพิ่ม+แก้ อุปกรณ์ในหมวดตัวแทน: 01 คอม, 06 โทรศัพท์, 07 tablet, 09 mobile, 13 network/router — เช็คช่องครบ + บันทึกเข้า detail table ถูก). Review เข้มเรื่อง "ช่อง/behavior หายไหม"

## 7. ความเสี่ยง
Refactor ฟอร์มหลักที่ใช้บ่อย บน prod — เสี่ยงช่อง/behavior หายรายหมวด. คุมด้วย: (ก) 3 task แยก (สร้าง AssetForm → edit ใช้ → add ใช้) ให้ review เทียบทีละขั้น, (ข) manual verify ทุกหมวด, (ค) เป็น branch แยก merge เมื่อ final review ผ่าน
