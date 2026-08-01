# `/today` — จาก "บอร์ดแจ้งเตือน" เป็น "คิวงานที่ทำ action ได้ในหน้าเดียว" — Design

## บริบท

`/today` ปัจจุบัน (`src/app/(main)/today/page.tsx` + `src/components/today/today-board.tsx`) เป็นบอร์ด
แจ้งเตือนที่ออกแบบภาพสวยแล้ว (hero strip สรุปยอดรวม, จัดกลุ่มตามความเร่งด่วน overdue/today/backlog,
stagger animation) แสดง 8 หมวดจาก `getCachedAlerts()`: `overdueRepair`, `dueTodayRepair`,
`pendingRequests`, `pmOverdue`, `pmDueToday`, `outOfStock`, `lowStock`, `noOwner`

**ปัญหา:** ทุกแถวเป็นแค่ลิงก์ — คลิกแล้วต้องออกจากหน้านี้ไปจัดการต่อที่หน้ารายละเอียดเสมอ ไม่มี action
ใดทำได้ในหน้านี้เลย ทั้งที่บางหมวดงานจริงสั้นมาก (มอบหมายเจ้าของ, เพิ่มสต๊อก) ไม่จำเป็นต้องออกจากหน้า

## ขอบเขต (ยืนยันแล้ว)

**ทำ inline action ได้จริงแค่ 2 หมวด** — หมวดอื่นตรวจโค้ดแล้วพบว่างานจริงซับซ้อนกว่าจะย่อในหน้าเดียวได้
(เช่น "ใบแจ้งซ่อมรอรับเข้า" ต้องเลือกเครื่องที่เกี่ยวข้อง+กรอกอาการ ไม่ใช่กดปุ่มเดียวจบ — ดู
`convertRequestToTicket` ใน `src/lib/actions/repair-requests.ts` ที่ต้องการ `assetId` เป็น input บังคับ):

1. **"เครื่องไม่มีผู้ถือครอง" (`noOwner`)** — เลือกพนักงาน (`EmployeeCombobox` ที่มีอยู่แล้ว) + กดปุ่ม
   → เรียก `issueAsset({ assetId, toEmployeeId })` (`src/lib/actions/assets.ts`) บันทึก `AssetMovement`
   ตาม Business Rule ที่มีอยู่แล้วในระบบ (ไม่ได้ทำ shortcut ข้าม movement history)
2. **"ของสิ้นเปลืองหมด/ใกล้หมด" (`outOfStock`, `lowStock`)** — กรอกจำนวน + กดปุ่ม → เรียก
   `receiveStock({ stockItemId, quantity })` (`src/lib/actions/stock.ts`)

**ตัวชี้วัดค้างนาน (aging) — เฉพาะ "ใบแจ้งซ่อมรอรับเข้า" เท่านั้น** เพราะเป็นหมวดเดียวที่มีวันที่ยื่นจริง
เก็บไว้แม่นยำ (`RepairRequest.createdAt`) หมวดอื่นในกลุ่ม backlog (`noOwner`, `outOfStock`, `lowStock`)
ไม่มีวันที่ที่เชื่อถือได้ว่า "ตั้งแต่เมื่อไหร่" (ไม่มีการเก็บ timestamp ตอนอุปกรณ์กลายเป็นไม่มีเจ้าของ หรือ
ตอนของหมด) — ตัดสินใจแล้วว่าจะไม่ใช้ `Asset.updatedAt` ประมาณเอาเพราะไม่แม่นยำและอาจทำให้เข้าใจผิด
**เกณฑ์: ค้างเกิน 2 วัน → เน้นสีแดง/เตือนพิเศษ**

**หมวดที่ไม่แตะ (ยังคลิกไปหน้ารายละเอียดเหมือนเดิม):** `overdueRepair`, `dueTodayRepair`, `pmOverdue`,
`pmDueToday` — งานจริงซับซ้อนเกินจะย่อในหน้าเดียว (ซ่อมต้องดูรายละเอียด/ประวัติ, PM ต้องกรอกแบบตรวจ)

## สถาปัตยกรรม

**ไม่แตะ `Alerts`/`getAlerts()` โดยรวม** — type นี้ใช้ร่วมกับ `alert-bell.tsx` (กระดิ่งแจ้งเตือน),
`/alerts` (หน้ารวมแจ้งเตือนทั้งหมด), `/dashboard`, `/api/cron/notify` (แจ้งเตือน Discord รายวัน) — ต้อง
ไม่กระทบผู้ใช้เดิมเหล่านี้

แก้เฉพาะ 3 field ที่ต้องการข้อมูลเพิ่ม โดยเปลี่ยนชนิดจาก `AlertItem[]` เป็น type ที่ **extend** `AlertItem`
เดิม (มีฟิลด์เดิมครบ + เพิ่มฟิลด์ใหม่) — เพราะ TypeScript structural typing ยอมให้ array ของ subtype
ถูกส่งไปที่จุดที่รับ `AlertItem[]` ได้เสมอ (มีฟิลด์เกินไม่ใช่ปัญหาตอนอ่าน) จึงไม่กระทบ 4 หน้าที่ import
`Alerts` อยู่แล้วแม้แต่บรรทัดเดียว — ยืนยันแล้วว่า `alert-bell.tsx`/`/alerts/page.tsx`/`/dashboard/page.tsx`
ไม่มีการ type-check แบบเข้มงวดที่จะปฏิเสธฟิลด์ส่วนเกิน:

```ts
export type NoOwnerAlertItem = AlertItem & { id: number };
export type StockAlertItem = AlertItem & { id: number; onHand: number; unit: string };
export type PendingRequestAlertItem = AlertItem & { ageDays: number };
```

`Alerts.noOwner: NoOwnerAlertItem[]`, `Alerts.outOfStock: StockAlertItem[]`, `Alerts.lowStock: StockAlertItem[]`,
`Alerts.pendingRequests: PendingRequestAlertItem[]` — field อื่นทั้งหมดใน `Alerts` คงเป็น `AlertItem[]` เหมือนเดิม

**UI:** `TodayCard` ใน `today-board.tsx` (client component, มีอยู่แล้ว) แยกเป็น variant ใหม่สำหรับ 2 หมวด
ที่มี action — แถวแต่ละแถวมีฟอร์มเล็กในตัว (combobox+ปุ่ม หรือ number input+ปุ่ม) แทนที่จะเป็นแค่ `<Link>`
ใช้ `useTransition` + `router.refresh()` เพื่ออัปเดตรายการหลัง action สำเร็จ (แพตเทิร์นเดียวกับที่ใช้ใน
`ProcurementTicketBody`/`LoanCustodyDialog` ที่ทำไปแล้วในแผนก่อนหน้า) — แถวที่ทำ action สำเร็จหายไปจาก
การ์ดทันที (ไม่ต้องรอ refresh ทั้งหน้า)

**Aging badge:** ตัวหนังสือ/สี badge ในแถว "ใบแจ้งซ่อมรอรับเข้า" ที่ `ageDays > 2` — ใช้สีแดงเหมือนกลุ่ม
"เกินกำหนด" (`URGENCY_META.overdue`) เป็นตัวชี้วัดภาพ ไม่ย้ายแถวออกจาก section backlog เดิม (ยังอยู่ในกลุ่ม
"งานค้าง" เหมือนเดิม แค่เน้นแถวที่ค้างนานเป็นพิเศษด้วยสี)

## Error handling

ทั้งสอง action ใช้ pattern เดียวกับที่ระบบใช้อยู่แล้วทั่วแอป (`try/catch` + `sessionErrorToast()` เมื่อ
server action reject, toast ปกติเมื่อ `res.success === false`) — ไม่มี logic ใหม่ที่ต้องคิดเพิ่ม

## Testing

ไม่มี pure logic ใหม่ที่ซับซ้อนพอจะเขียนเทสแยก ยกเว้น **การคำนวณ `ageDays`** (`Math.floor` ของผลต่างวัน
จาก `createdAt` ถึงวันนี้) — คุ้มค่าแยกเป็น pure function มีเทสคล้าย `timeAgo()` ที่เพิ่งทำไปในแผนยืม-คืน
(ครอบคลุม: วันนี้ = 0, ค้าง 1 วัน, ค้าง 3 วัน ผ่านเกณฑ์, ค้างพอดี 2 วันไม่ผ่านเกณฑ์)
