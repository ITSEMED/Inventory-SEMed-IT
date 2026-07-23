# เฟส 4a — ฟอร์มใบซ่อม/เคลม (open-repair) — Design Spec

วันที่: 2026-07-23 · สถานะ: อนุมัติแล้ว (design) · ดู [[inventory-improvement-phases]]

## 1. เป้าหมาย (ข้อ 6)
ปรับฟอร์ม "เปิดใบงานซ่อม/เคลม" (`open-repair-dialog.tsx`):
1. **แนบรูปอุปกรณ์** ที่ส่งซ่อมได้
2. **ร้าน/ศูนย์ซ่อม เป็น Combobox** เลือกจาก Vendor เดิม หรือพิมพ์เพิ่ม (ลดพิมพ์ผิด advice/adviice)
3. **อาการ/รายละเอียด บังคับกรอก**
4. **ผู้รับคืน = เฉพาะเจ้าหน้าที่ IT**

## 2. ข้อจำกัดสำคัญ
`openRepair` ถูกเรียกจาก **3 ที่**: `open-repair-dialog.tsx`, `convertRequestToTicket` (repair-requests.ts), `component-repair.ts`. → เปลี่ยน signature ได้เฉพาะ **เพิ่ม optional / เพิ่ม return field**; **ห้าม**ทำ field เดิมเป็น required ฝั่ง server (จะพัง caller อื่น). "อาการบังคับ" ทำที่ **dialog เท่านั้น**

## 3. ของที่ reuse
- `Combobox` (เลือก/พิมพ์ใหม่)
- `uploadRepairAttachment(repairTicketId, formData, kind)` (`src/lib/actions/media.ts`) — สร้างแถว `RepairAttachment` (kind="photo"), เก็บที่ `repairs/{ticketId}/...`. close-repair flow ใช้อยู่แล้ว
- Vendor find-or-create by name (แพทเทิร์นเดียวกับ `createAsset`)
- Vendor list pattern `prisma.vendor.findMany({ select:{name:true}, orderBy:{name:"asc"} })`

## 4. การออกแบบ

### 4.1 `openRepair` (repairs.ts) — เพิ่ม 2 อย่าง (non-breaking)
- **คืน ticket id:** `return { ok, ticketNo, id: ticket.id }` (เดิมคืนแค่ ticketNo) — dialog ใช้ id อัปโหลดรูป
- **find-or-create Vendor → vendorId:** ถ้า `input.vendorName` มีค่า → `vendor = findFirst({name}) ?? create({name})` → set `vendorId` ใน `repairTicket.create` (ตอนนี้ปล่อย null). ยังเก็บ `vendorName` string เหมือนเดิม. ใช้กับทุก caller (convert ไม่ส่ง vendorName → ข้าม)

### 4.2 `open-repair-dialog.tsx`
- **ร้าน/ศูนย์ซ่อม:** เปลี่ยน free-text Input → `Combobox value={vendorName} options={vendorNames} allowCreate`. รับ prop `vendorNames: string[]`
- **อาการ บังคับ:** ปุ่ม "เปิดใบงาน" disable เมื่อ `!picked || !symptom.trim()`; หรือ validate + toast ตอน submit
- **แนบรูป:** photo picker (reuse pattern จาก `report-form.tsx`: เลือก/วาง/ลาก + preview via `URL.createObjectURL`, state `File[]`). **flow:** `openRepair(...)` สำเร็จ → ได้ `id` → loop upload แต่ละไฟล์ `uploadRepairAttachment(id, fd, "photo")` (แบบเดียวกับ close-repair). ถ้าบางรูปพลาด → `toast.warning` (ticket ยังถูกสร้าง), ถ้าสำเร็จหมด → toast success ปกติ

### 4.3 `repairs/page.tsx`
- โหลด **vendor names** (`vendor.findMany select name`) → ส่ง `vendorNames` เข้า `OpenRepairDialog`
- **filter ผู้รับคืน = IT:** เปลี่ยน `employees` query ให้เอาเฉพาะแผนก IT — `where: { isActive: true, department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] } }` (10xx สารสนเทศ, 50xx เทคโนโลยีสารสนเทศ). `receiverNames` จะเหลือเฉพาะ IT (ยังเป็น datalist suggestion — ไม่ hard-lock กันเคส historical)

## 5. เกณฑ์สำเร็จ
- [ ] เปิดใบซ่อมแนบรูปได้ → รูปโผล่ใน repair-detail (kind photo)
- [ ] ร้านซ่อมเป็น Combobox เลือก/พิมพ์เพิ่มได้; พิมพ์ใหม่ → สร้าง Vendor + set vendorId
- [ ] อาการว่าง → เปิดใบงานไม่ได้
- [ ] ผู้รับคืน suggestion เหลือเฉพาะเจ้าหน้าที่ IT
- [ ] caller อื่นของ openRepair (convert, component) ยังทำงานปกติ; typecheck ผ่าน

## 6. Non-goals / การทดสอบ
- ไม่แตะ RQ convert (4b), UPS (4c)
- ไม่มี harness → gate = `npx tsc --noEmit` + manual (เปิดใบซ่อม+แนบรูป, พิมพ์ร้านใหม่, อาการว่าง, เช็ค receiver IT-only)
