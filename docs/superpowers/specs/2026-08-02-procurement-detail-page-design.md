# หน้าใบเต็ม `/procurement/[requestNo]` — Design

## บริบท

หน้า `/procurement` แสดงรายละเอียดคำขอเบิกอุปกรณ์ผ่าน `Dialog` เท่านั้น (component: `ProcurementInbox`,
บล็อก `dialog?.type === "ticket"` ที่ `src/app/(main)/procurement/procurement-inbox.tsx:353-441`) —
ส่งลิงก์ตรงให้เพื่อนร่วมทีมเปิดดูใบเดียวไม่ได้ ปัญหาเดียวกับที่แก้ไปแล้วสำหรับ `/maintenance/[visitNo]`
และ `/loans/[loanNo]` ในสองแผนก่อนหน้า

## เป้าหมาย

เพิ่ม URL แชร์ได้ต่อคำขอ 1 ใบ โดย**ไม่ทิ้ง dialog เดิม** (ยังเปิดจากบอร์ด/รายการได้เร็วเหมือนเดิม)
เพิ่มปุ่ม "เปิดเต็มหน้า" ใน dialog ชี้ไปหน้าใหม่

## สถาปัตยกรรม

**แยกเนื้อหาออกจาก dialog wrapper** — สกัดบล็อก `dialog?.type === "ticket"` ปัจจุบัน (การ์ดข้อมูลคำขอ,
ช่องอัปเดตสถานะ, `RequestItemsPanel`, ปุ่ม action ท้าย: ตีกลับ/ยกเลิก/เปิดเคสใหม่/ลบ, dialog ซ้อน
`IssueItemDialog`) ออกเป็นคอมโพเนนต์ `ProcurementTicketBody` ที่ถือ state ของตัวเอง
(`rejecting`, `rejectReason`, `linkCopied`, `issuing`) — ยกเลิกทั้งหมดนี้จาก `ProcurementInbox`
เข้าไปอยู่ใน component ใหม่

`ProcurementInbox`'s dialog เปลี่ยนไปเรียก `<ProcurementTicketBody row={trow} .../>` แทนเนื้อหา inline
เดิม พร้อมเพิ่มปุ่ม "เปิดเต็มหน้า" ใน `DialogTitle` ชี้ไป `/procurement/${trow.requestNo}` (แพตเทิร์นเดียวกับ
`repair-detail-dialog.tsx`)

**หน้าใบเต็มใหม่** `src/app/(main)/procurement/[requestNo]/page.tsx` — server component:
`prisma.procurementRequest.findUnique({ where: { requestNo } })` พร้อม include เดียวกับ query
รวมของ `procurement/page.tsx` (department, items+category) → `notFound()` ถ้าไม่พบหรือ `deletedAt != null`
→ เรียก `toProcRow()` (ดูด้านล่าง) แปลงเป็น `ProcRow` เดียวกับที่ list ใช้ → render `TopBar` +
`BackLink href="/procurement"` + header band (requestNo/badge สถานะ/ความเร่งด่วน) + `<ProcurementTicketBody row={...} .../>`
โดยไม่มี `Dialog` ห่อ — เนื้อหาเดียวกัน วางลงในหน้าตรงๆ

**Data flow — กันข้อมูลดริฟท์ระหว่างสองหน้า:** logic แปลง Prisma row → `ProcRow` (ปัจจุบันอยู่ใน
`procurement/page.tsx:50-83` ตัวเดียว) ดึงออกเป็นฟังก์ชันกลาง `toProcRow(request, assetById)` ที่
`src/lib/queries/procurement-request-row.ts` (export `type ProcRow` จากที่นี่แทนที่จะ export จาก
`procurement-inbox.tsx` เหมือนเดิม — ทั้งสองไฟล์ import `ProcRow` จากที่นี่) ทั้ง `procurement/page.tsx`
(list, หลาย row) และ `procurement/[requestNo]/page.tsx` (หน้าใบเต็ม, row เดียว) เรียกฟังก์ชันเดียวกัน

## Auth / 404

เหมือนหน้าอื่นในกลุ่มนี้ทั้งหมด — gate ผ่าน `(main)` layout เดิม (ไม่มี auth check พิเศษเพิ่ม)
`notFound()` เมื่อ `requestNo` ไม่มีจริงหรือถูก soft-delete แล้ว

## Testing

ไม่มี pure logic ใหม่ที่ควรเขียนเทส — เป็น UI wiring + data-mapping ตรงไปตรงมา (เหมือนแผนยืมก่อนหน้านี้)
`toProcRow()` เป็นการ map field ตรงๆ ไม่มี branching ที่ควรค่าแก่การเขียนเทสแยก (สอดคล้องกับ `loans/page.tsx`
ที่ไม่มีเทสสำหรับ row-mapping เช่นกัน)

## Layout ที่ยืนยันแล้ว (จาก mockup)

หัวข้อ (requestNo + badge สถานะ/ความเร่งด่วน + ปุ่ม action) → การ์ด "ข้อมูลคำขอ" → การ์ด "อัปเดตสถานะ"
(เฉพาะใบที่ยังไม่ปิด) → การ์ด "รายการ" (พร้อมสถานะย่อยรายชิ้น + ปุ่ม จ่าย/รอของ/ตัดรายการ)
