# ทะเบียนซอฟต์แวร์ — Controlled Document Redesign — Design Spec

วันที่: 2026-08-17
ที่มา: หน้าตาต้นแบบ 2a/3a/3b จาก Claude Design project "โปรแกรมทะเบียนหน้าใหม่"
(`design_handoff_software_register/ทะเบียนซอฟต์แวร์.dc.html` + README) — ปรับใช้กับหน้า
`/software/register` ที่มีอยู่แล้ว (สร้างไว้ตาม `2026-08-17-software-iso-register-design.md`)

## 1. เป้าหมาย

ยกระดับหน้าตาของโมดูลทะเบียนซอฟต์แวร์ที่มีอยู่แล้ว ให้ดูเป็น "เอกสารควบคุม ISO 9001" ชัดเจนขึ้น
(document band, สรุปสถิติ, สถานะแบบละเอียด) โดย**ไม่รื้อโครงสร้างเดิม** — ยังคงใช้ `PageShell` +
`DataTable` + `generateFormPdf` ตามกฎ semed-ui ข้อ 1/9 ทุกจุด งานนี้เป็นการ "แต่งหน้า" และ "เติม
สถานะที่ละเอียดขึ้น" ไม่ใช่การเขียนใหม่

ไม่ใช่เป้าหมาย: ไม่รื้อ layout การ์ดของหน้า detail เป็นสองคอลัมน์ตามดีไซน์ต้นแบบ, ไม่เพิ่ม
ประวัติการต่ออายุแบบ timeline ใหม่ (ใช้ audit log เดิม), ไม่เพิ่มระบบแนบไฟล์

## 2. ขอบเขต

รวม: derived/extended status (5 ระดับ), schema migration เพิ่ม `renewalRequested`, document band
+ summary strip บนหน้า list, status pill ใหม่ (dot+สี) ในตารางและหน้า detail, expiry countdown
card ในหน้า detail, ปรับข้อความสถานะในหน้าพิมพ์ให้ตรงกับ pill ใหม่

ไม่รวม: renewal-history timeline ใหม่, attachment, workflow อนุมัติ, การรื้อ print sheet เป็น
custom A4 layout (คง `generateFormPdf` เดิม), การรื้อ detail page เป็น two-column layout

## 3. Data Model — ส่วนเพิ่ม

```prisma
model SoftwareRegisterEntry {
  // ...เดิมทั้งหมดคงอยู่...
  renewalRequested Boolean @default(false) @map("renewal_requested")
    // แจ้งขอต่ออายุแล้ว (มนุษย์ติ๊กเอง ไม่ auto) — ใช้แยกสถานะ "รอต่ออายุ" ออกจาก "ใกล้หมดอายุ"
}
```

Migration ใช้ workflow ที่โปรเจกต์นี้ใช้จริง (`prisma migrate dev` เจอปัญหา shadow-db replay กับ
ประวัติ migration เดิม): `prisma migrate diff --from-url ... --to-schema-datamodel ...` สร้างไฟล์
migration ด้วยมือ แล้ว apply ด้วย `prisma migrate deploy` — ห้ามรัน `migrate dev`/`migrate reset`
ใส่ DB ที่มีข้อมูลจริง

## 4. Derived status

ไฟล์ใหม่ `src/lib/software-register-status.ts` (ตามรูปแบบ `src/lib/asset-status.ts`):

```ts
export type DerivedRegisterStatus = "active" | "nearExpiry" | "pendingRenewal" | "expired" | "cancelled";

export function deriveRegisterStatus(
  entry: { status: "active" | "cancelled"; expiryDate: Date | null; isPerpetual: boolean; renewalRequested: boolean },
  now: Date
): DerivedRegisterStatus {
  if (entry.status === "cancelled") return "cancelled";
  if (entry.isPerpetual || !entry.expiryDate) return "active";
  const daysLeft = Math.floor((entry.expiryDate.getTime() - now.getTime()) / 86_400_000);
  if (daysLeft < 0) return "expired";
  if (entry.renewalRequested) return "pendingRenewal";
  if (daysLeft <= 90) return "nearExpiry";
  return "active";
}

export const REGISTER_STATUS_LABEL: Record<DerivedRegisterStatus, string> = {
  active: "ใช้งานอยู่",
  nearExpiry: "ใกล้หมดอายุ",
  pendingRenewal: "รอต่ออายุ",
  expired: "หมดอายุแล้ว",
  cancelled: "ยกเลิกใช้งาน",
};
```

ลำดับความสำคัญ (สูง→ต่ำ): `cancelled` > `expired` > `pendingRenewal` (ไม่สนว่าเหลือกี่วัน) >
`nearExpiry` (≤90 วัน) > `active`. เกณฑ์ 90 วันเป็นค่าเฉพาะของหน้านี้ (ไม่ใช่ `ESCALATION_DAYS`
กลางของระบบ ซึ่งใช้กับ `warranty_end`/แจ้งเตือนอุปกรณ์ทั่วไป — คนละโดเมนกัน)

`now` คำนวณใน server component (`page.tsx`/`[registrationNo]/page.tsx`) แล้วส่งเป็น prop ลงไป —
ไม่เรียก `Date.now()`/`new Date()` ใน client component (กฎ semed-ui ข้อ 7)

## 5. Status pill (UI)

เพิ่ม 3 variant ใหม่ใน `badge.tsx` (`nearExpiry`, `pendingRenewal`, `expired`) โดยรียูสโทนสีที่มี
อยู่แล้วในไฟล์ (ไม่เขียน hex ใหม่):
- `active` → คงโทน emerald เดิม
- `nearExpiry` → โทน amber (คล้าย `repair` variant)
- `pendingRenewal` → โทน sky (คล้าย `spare` variant)
- `expired` → โทน red (คล้าย `lost` variant)
- `cancelled` → โทน zinc (คล้าย `retired` variant)

คอมโพเนนต์ใหม่เล็ก ๆ `<RegisterStatusBadge status={DerivedRegisterStatus} />` (ใน
`software-register-status.ts` หรือไฟล์ companion `.tsx`) ห่อ `Badge` + จุดกลม 6px นำหน้า label —
ข้อความสถานะยังอยู่เสมอ (กฎ semed-ui ข้อ 4 ห้ามสื่อด้วยสีอย่างเดียว)

## 6. หน้า List (2a) — `page.tsx` + `register-table.tsx`

**Document band** (JSX ใหม่ใน `page.tsx`, เหนือ `RegisterTable`): `Card` มี `border-l-4
border-primary`, eyebrow "CONTROLLED DOCUMENT · ISO 9001" + ชื่อเรื่อง, และ metadata 3 คู่
(DOCUMENT NO./REVISION/ประกาศใช้) มาจาก constants ใหม่ที่ export จากไฟล์กลาง (ดู §8) —
ไฟล์เดียวกับที่ print sheet ใช้ กันไม่ให้เลขเอกสารเพี้ยนกันคนละที่

**Summary strip**: กริด `StatTile` ตามแพทเทิร์นที่ `loans/history/page.tsx` ใช้อยู่แล้ว
(`grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`) — 4 ช่อง: ทั้งหมด (primary) / ใช้งานอยู่ (emerald) /
ใกล้หมดอายุ+รอต่ออายุ รวมกัน (amber) / ยกเลิก (zinc) คำนวณจาก `rows` ฝั่ง server ด้วย
`deriveRegisterStatus`

**ตาราง**: คอลัมน์ "สถานะ" เปลี่ยนจาก `Badge` 2 ค่าเป็น `<RegisterStatusBadge>` 5 ค่า;
`statusFilters` ของ `DataTable` ขยายจาก 2 เป็น 5 ตัวเลือก (สร้างจาก `deriveRegisterStatus` แทน
`r.status` ตรง ๆ) — ผู้ใช้กรอง "ใกล้หมดอายุ" ได้จริงเป็นครั้งแรก

## 7. หน้า Detail (3b) — `[registrationNo]/page.tsx`

คง layout การ์ดเรียงแนวตั้งเดิม (ไม่ทำ two-column rail ตามดีไซน์ต้นแบบ — นอกสโคป) เพิ่ม:
- Badge สถานะในแถวหัวเรื่องเปลี่ยนเป็น `<RegisterStatusBadge>`
- **Expiry countdown card** ใหม่ (แสดงเฉพาะเมื่อ derived status เป็น `nearExpiry`/`pendingRenewal`/
  `expired`): กรอบสีตามสถานะ (amber/sky/red) ข้อความ "⚫ {label} — {N} วัน — ครบกำหนด {วันที่}"
  (expired แสดงเป็นจำนวนวันที่เกินมาแล้ว แทนวันที่เหลือ)
- ประวัติการต่ออายุ: **ไม่เพิ่มใหม่** — การ์ด "ประวัติการเปลี่ยนแปลง" (audit log) ที่มีอยู่แล้วทำ
  หน้าที่นี้อยู่แล้วด้วยข้อมูลจริง
- ฟอร์มแก้ไข (`register-form-dialog.tsx`) เพิ่ม checkbox "แจ้งขอต่ออายุแล้ว" ผูกกับ
  `renewalRequested`

## 8. หน้า Print (3a) — `register-print.tsx`

ไม่เปลี่ยนโครงสร้าง (คง `generateFormPdf(spec)`) สองจุดที่แก้:
- คอลัมน์ "สถานะ" ใช้ `REGISTER_STATUS_LABEL[deriveRegisterStatus(...)]` แทน 2-state text เดิม
- ค่า `formCode`/revision/ประกาศใช้ ย้ายไปเป็น constants ในไฟล์ใหม่ (เช่น
  `software-register-status.ts` หรือไฟล์เล็ก ๆ แยก `software-register-doc-meta.ts`) แล้วให้ทั้ง
  document band (§6) และ print spec import ค่าเดียวกัน — กันเลข/วันที่เพี้ยนกันระหว่างจอกับกระดาษ

## 9. Testing

- `npx tsc --noEmit`, `npm run lint`, `npm test` (`ui-conventions.test.ts` ต้องผ่านกับ Badge
  variant ใหม่ — ไม่ควรมี hex ใหม่ให้จับ)
- เพิ่ม unit test ให้ `deriveRegisterStatus` ครอบคลุมลำดับความสำคัญทั้ง 5 กรณี + edge case
  `expiryDate` เท่ากับวันนี้พอดี (0 วัน)
- ตรวจด้วยตาที่ 375/768/1024/1440px ทั้ง list/detail (กฎ semed-ui) โดยเฉพาะ document band กับ
  summary strip ที่จอแคบ (ต้องไม่ล้น ไม่ทับ)
- ทดสอบ empty state (0 รายการ), รายการที่ `isPerpetual=true` (ต้องไม่ขึ้น countdown card),
  รายการที่ `expiryDate` เป็น null แต่ยัง `active`
