# เฟส 4b — RQ→ใบซ่อม (ฟอร์ม + แก้ orphan delete) — Design Spec

วันที่: 2026-07-23 · สถานะ: อนุมัติแล้ว (design) · ดู [[inventory-improvement-phases]]

## 1. เป้าหมาย (ข้อเพิ่ม-1)
1. ฟอร์ม "แปลงเป็นใบซ่อม" (แผงใน `request-detail-dialog.tsx`) ให้ตรงกับฟอร์มเปิดใบซ่อมเอง — เพิ่ม **ร้าน/ศูนย์ซ่อม** + **ค่าซ่อม(ประมาณ)**
2. แก้ bug: ลบคำร้อง RQ ที่ผูกใบซ่อม → **ใบซ่อมค้าง (orphan)**. ผู้ใช้เลือก: **ลบใบซ่อมด้วย แต่มี dialog แจ้งเตือนก่อน**

## 2. ของเดิม (จาก scout)
- แผง convert (lines 170–197 ใน request-detail-dialog): asset picker, type(repair/claim), expectedReturn. call `convertRequestToTicket({requestId, assetId, type, expectedReturn})`
- `convertRequestToTicket` (repair-requests.ts:67–90): ไม่ส่ง vendorName/cost; มี redundant `findFirst` by ticketNo (ใช้ `r.id` จาก openRepair ได้แล้ว)
- `deleteRequest` (repair-requests.ts:133–142): soft-delete (`deletedAt`), ไม่แตะ `convertedTicketId`
- `deleteRepairTicket` (repairs.ts:261–294): hard delete + ลบ attachment + purgeStorage + คืน asset `repair→spare` + logAudit. **reuse ได้**
- relation: `RepairRequest.convertedTicketId @unique` → RepairTicket (default onDelete SetNull); ลบ ticket → convertedTicketId=null แต่ `status` ค้าง "converted" (bug ย้อนกลับ)
- requests page ยังไม่โหลด vendor; `RequestDetailDialog({request, staff, onClose})` ไม่มี vendorNames prop; render จาก `requests-inbox.tsx:211` (data มาจาก `page.tsx`)

## 3. การออกแบบ

### 3.1 Backend (`repair-requests.ts` + `repairs.ts`)
- **`convertRequestToTicket`**: เพิ่ม input `vendorName?: string|null; cost?: number|null` → ส่งเข้า `openRepair({..., vendorName, cost})` (openRepair สร้าง Vendor + set vendorId ให้แล้วจาก 4a). ใช้ `r.id` ตั้ง `convertedTicketId` (ตัด redundant findFirst)
- **`deleteRequest`**: ก่อน soft-delete → โหลด request (`select convertedTicketId`); ถ้ามี `convertedTicketId` → เรียก `deleteRepairTicket({ id: convertedTicketId })` (reuse: hard delete ticket + คืนสถานะ asset + purge). แล้วค่อย soft-delete request. audit เพิ่มว่า "ลบใบซ่อมที่ผูกด้วย"
- **`deleteRepairTicket` (แก้ทางย้อนกลับ)**: ในทรานแซกชัน ถ้าใบซ่อมมี `sourceRequest` → reset `repairRequest.status` จาก "converted" กลับ (เช่น "reviewing" หรือ status ก่อนหน้า) + เคลียร์ closedAt. กัน RQ ค้างสถานะ converted หลังลบ ticket

### 3.2 UI
- **ฟอร์ม convert (`request-detail-dialog.tsx`)**: เพิ่ม `<Combobox>` ร้านซ่อม (options=vendorNames, allowCreate) + `<Input type="number">` ค่าซ่อม; state `cvVendor`, `cvCost`; ส่งเข้า `convertRequestToTicket`. import `Combobox`
- **thread vendorNames**: `page.tsx` (เพิ่ม `vendor.findMany select name`) → `RequestsInbox` → `RequestDetailDialog` (prop `vendorNames: string[]`)
- **Confirmation ก่อนลบ**: ปุ่มลบคำร้อง (ในdialog) → ถ้า request มีใบซ่อมผูก (`convertedTicketId`/`convertedTicket.ticketNo`) → เปิด confirm dialog "คำร้องนี้มีใบซ่อม {RP-xxx} ผูกอยู่ — การลบจะลบใบซ่อมนั้นด้วย (กู้คืนไม่ได้)" → ยืนยันแล้วเรียก `deleteRequest`. ถ้าไม่มีใบซ่อม → confirm ปกติ. Row ต้องมี `convertedTicketId` + ticketNo (ถ้า query ยังไม่ include ให้เพิ่ม `convertedTicket: { select: { ticketNo } }`)

## 4. เกณฑ์สำเร็จ
- [ ] ฟอร์มแปลงเป็นใบซ่อมมีช่องร้านซ่อม(Combobox)+ค่าซ่อม → บันทึกลงใบซ่อม (vendorId+cost)
- [ ] ลบคำร้อง RQ ที่มีใบซ่อม → มี dialog เตือน (โชว์เลขใบซ่อม) → ยืนยันแล้วใบซ่อมถูกลบด้วย + asset คืนสถานะ + ไม่มี orphan
- [ ] ลบใบซ่อมที่มาจาก RQ → RQ ไม่ค้างสถานะ "converted" (ทางย้อนกลับ)
- [ ] ลบคำร้องที่ไม่มีใบซ่อม → ทำงานปกติ (ไม่ regression)
- [ ] typecheck ผ่าน

## 5. Non-goals / การทดสอบ
- ไม่มี schema change; ไม่แตะ 4a/4c/4d
- ไม่มี harness → gate = `npx tsc --noEmit` + manual (convert แนบร้าน/ค่าซ่อม; ลบ RQ+ticket; ลบ ticket แล้วเช็ค RQ status)
- หมายเหตุ: trash restore ของ RQ จะไม่คืนใบซ่อม (ยอมรับตามที่ผู้ใช้เลือก)
