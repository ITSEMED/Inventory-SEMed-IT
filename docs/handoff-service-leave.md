# Handoff — วันลาของผู้ให้บริการ (Service leave)

> อัปเดต 2569-11-05 · แบบที่ผู้ใช้เลือก: แบบ A `docs/mockups/settings-service-leave.html` (Artifact https://claude.ai/artifact/BQrXAY56sfxQ2U83EK49DT)

## โจทย์และสิ่งที่ผู้ใช้ตัดสิน
- IT (และ HIS / CRM / facility / กราฟิก) มีคนทำคนเดียว ลาแล้วไม่มีใครรับแทน → KPI ตกโดยไม่ใช่ความผิด
- ผู้ใช้ตัดสิน: **กรอกเองได้ ไม่ต้องรออนุมัติ** · **เลื่อนเส้นตาย ไม่ตัดใบออกจาก KPI** · มีลาครึ่งวัน · งานกราฟิก (G1) ได้ด้วย "เพื่อความเท่าเทียม"
- ความโปร่งใสแทนการอนุมัติ: audit log ทุกการเพิ่ม/แก้/ลบ · เดือนที่ล็อก KPI แล้วแก้ไม่ได้ · รายการ drill-down ของ KPI ต่อท้ายผลว่า "เส้นตายเลื่อนเพราะวันลา (เดิม …)"

## โครงสร้าง
- ตาราง `ServiceLeave` (`service_leaves`) — `target` = `stream` (ใช้ `streamId`) | `design` (`streamId` = null) · `part` full/am/pm (ครึ่งวันเฉพาะรายการวันเดียว) · ลบแบบจริง · อยู่ใน `backup-tables.ts`
- คำนวณที่ `src/lib/business-hours.ts` ที่เดียว: config กลางมี `streamLeaves` (key = `stream.code` หรือ `DESIGN_LEAVE_KEY`="design") แต่ **ไม่มีผลจนกว่าจะเรียก `withStreamLeave(cfg, code)`** — จุดที่ไม่เรียกได้พฤติกรรมเดิมทุกอย่าง
  - ครึ่งเช้า = นาฬิกาหยุดถึง "พักเสร็จ" · ครึ่งบ่าย = หยุดตั้งแต่ "เริ่มพัก" · ไม่มีพัก = แบ่งกึ่งกลาง
  - SLA นาทีของคำร้อง: ทุกวันลานับ (รวมที่กรอกย้อนหลัง)
  - วันส่งที่คนทำตั้งเอง (กราฟิก `committedDueDate`, HIS/CRM `committedDueDate` บนกระดาน): `computeEffectiveDueDate(..., leaveFrom)` + `unforeseenLeaveMinutes()` นับเฉพาะวันลาที่ **กรอกหลัง** รับงาน (`acceptedAt ?? createdAt` / `respondedAt ?? createdAt`) — กรอกก่อน = รู้แล้วตอนตั้งวันส่ง ไม่เลื่อนซ้ำ
- จุดที่เรียก `withStreamLeave`: row-mapper, sla-bar (+request-card/row, dispatch), kpi/compute (M2, P1, G1), alerts ackOverdue, service-desk-overview, request-overdue, present-stats, request-history, service-desk-report, programmer-report, repair-requests-report, design/view
- UI: แท็บ "วันลา" ใน `/settings/service-desk` (`leaves-tab.tsx`, CSS `nxsdc-lv*` ใน `nx-settings-servicedesk.css`) · action `src/lib/actions/service-leaves.ts` (`requireAdmin`) · ค่าคงที่/validate `src/lib/service-leave.ts`
- ป้ายประกาศสาธารณะ: `loadLeaveNotices()` (`service-leave-server.ts`) + `<LeaveNoticeBanner>` บน `/service`, `/report-issue`, `/design-request`

## สถานะ
- deploy แล้ว (`2fc0cb23`) · migration `20261105120000_service_leaves` + `20261105130000_service_leaves_design` ลงฐานข้อมูลแล้ว · tsc + `npm test` (2,732) ผ่านทั้งสองเขตเวลา · M2 golden ปี 2569 ตรงกับโค้ดเดิมทุกเดือน
- **ทดสอบกดจริงบน production แล้ว 2569-11-05 ~21:00** (นอกเวลาทำการ): เพิ่มลาครึ่งเช้า IT วันนี้ → ตัวอย่างผล 0.5 วันทำการ/เริ่มนับ 13:00 ถูก · ป้ายขึ้นบน `/service` และ `/report-issue` (ไม่ขึ้นบนหน้า HIS และ `/design-request`) · ลบผ่านหน้าต่างยืนยัน · เพิ่มช่องงานกราฟิก 14–15 ธ.ค. → แก้เป็น 14–16 → กันช่วงซ้อนได้ → ลบ · audit log 5 แถวครบ แล้วลบแถวทดสอบคืน (ตาราง service_leaves ว่าง) · จอ 360px ไม่ล้น
- ยังไม่ได้ทดสอบ: ป้าย "เส้นตายเลื่อนเพราะวันลา" ในหน้า drill-down ของ KPI กับข้อมูลจริง (ต้องมีวันลาที่คาบเกี่ยวใบจริง — ครอบด้วยเทสต์ใน compute.test.ts แล้ว) · ป้ายบนหน้า `/design-request` ตอนกราฟิกลาวันนี้ · การกันแก้ในเดือนที่ล็อก KPI
- dev server บนเครื่องนี้ (PID 7876 ของ session อื่น) ยังถือ Prisma client เก่า — หน้าที่โหลดเวลาทำการ error บน localhost จนกว่าจะรีสตาร์ท + `npx prisma generate`

## ยังไม่ได้ทดสอบ / ข้อจำกัดที่รู้
- ป้าย "ล็อก KPI แล้ว" ในรายการดูแค่เดือนแรกและเดือนสุดท้ายของช่วง (server ตรวจครบทุกเดือน)
- ตัวเลข "ใบที่เลื่อนเส้นตาย" ในแท็บเป็นค่าประมาณ (ใบที่คาบเกี่ยวช่วงลา) ไม่ใช่ diff เส้นตายจริง
- ช่วงลาที่เลือกในฟอร์มตอนแก้ไข: ตัวอย่างผลยังรวมวันลาเดิมของรายการนั้นอยู่ด้วย (แค่ข้อความตัวอย่าง ไม่กระทบการบันทึก)
