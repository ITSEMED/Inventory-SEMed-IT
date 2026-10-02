# PM checklist: DB templates, typed items, per-item results

ก่อนหน้านี้ `PmChecklistItem` มีแค่ `label` + `checked` (boolean) แม่แบบเป็นค่าคงที่ `PM_TYPES[].checklist` ในโค้ด
(`src/lib/pm-types.ts`) ไม่มีหน้าแก้ ไม่มีค่าตัวเลข ไม่มี N/A ไม่มีหมายเหตุรายข้อ ใบพิมพ์ออกได้แค่ `[X]/[ ]` และข้อที่ไม่ผ่านไม่เชื่อม
ใบซ่อม — ไม่พอสำหรับงานอย่างตรวจเช็คเซิร์ฟเวอร์ประจำเดือน (อุณหภูมิ Inlet 18–27 °C, พื้นที่ดิสก์คงเหลือ, Backup สำเร็จ)
ออกแบบจากการเทียบกับ CMMS ตัวอื่น (2569-10-02, `/grill-with-docs` + รีวิว UX)

## Decision

1. **แม่แบบอยู่ในฐานข้อมูล** (`PmChecklistTemplate` + `PmChecklistTemplateItem`, รหัสเช่น `CL-SRV-M`) ผูก **ชนิดอุปกรณ์ + รอบ**
   (`monthly|quarterly|yearly|adhoc`) แก้ที่ `/pm/checklists` แก้แล้ว `version+1` และ **มีผลกับงานที่สร้างใหม่เท่านั้น** — ข้อถูกคัดลอกเข้า
   `PmChecklistItem` ตอนสร้างงาน (`PmSchedule.templateId/templateVersion` บันทึกที่มา) ปิดใช้งานแทนการลบ
2. **ชนิดข้อ 4 แบบ**: `section` (หัวข้อกลุ่ม ไม่นับ), `passfail` (ผ่าน/ไม่ผ่าน/N/A), `number` (ค่า + เกณฑ์ min–max + หน่วย),
   `text` (บันทึกข้อความ) พร้อมธง `required`
3. **ขยาย `PmChecklistItem` ไม่สร้างตารางผลแยก**: เพิ่ม `kind/unit/minValue/maxValue/required/result/valueNumber/valueText/note/
   repairTicketId` ผลรายข้อ (`result`) เป็น source of truth **คงคอลัมน์ `checked` ไว้เป็นค่าสะท้อน** (pass|na ⇒ true) เพื่อไม่ให้ auto-check
   (ADR 0009), `writeInspectionFromPm`, ใบพิมพ์เดิมพัง — ถอดทีหลังได้ (backfill: checked=true → result=pass)
4. **ข้อตัวเลขนอกเกณฑ์ = ไม่ผ่านอัตโนมัติ คำนวณฝั่ง server เสมอ** (`resolveAnswer` ใน `src/lib/pm-item-result.ts`) ไม่รับ `result` ของข้อ
   ตัวเลขจาก client
5. **ผลรวมของงาน (ผ่าน/ไม่ผ่าน) คำนวณจากผลรายข้อ** (`evaluateClose`) ไม่ให้ผู้ใช้เลือกเอง: ไม่มี fail และตอบข้อบังคับครบ = ผ่าน; ข้อบังคับ
   ยังไม่ตอบ → ปิดไม่ได้ ยกเว้นระบุเหตุผล "ปิดทั้งที่ตรวจไม่ครบ" (ผลรวม = ไม่ผ่าน); ข้อที่ไม่ผ่านต้องมีหมายเหตุสาเหตุก่อนปิด (guard ฝั่ง server)
6. **Auto-check เขียนได้แค่ "ผ่าน" หรือล้างกลับเป็นยังไม่ตอบ** ไม่เคยเขียน "ไม่ผ่าน" เอง (ไม่มีสัญญาณ ≠ ไม่ผ่าน — ADR 0009) และไม่แตะข้อที่ไม่ใช่
   `passfail`
7. **ข้อไม่ผ่านเปิดใบซ่อมได้ด้วยมือ** ผ่าน `OpenRepairDialog` เดิม (เติมเครื่อง+อาการให้ ช่างเลือกซ่อมภายใน/ส่งนอกเอง) แล้วผูก
   `repairTicketId` — ไม่เปิดใบเงียบ ๆ อัตโนมัติ เครื่องหนึ่งเปิดใบค้างได้ใบเดียว ข้อไม่ผ่านอื่นในงานเดียวกันผูกเข้าใบเดิม
8. **PM Server รายครั้ง/รายเดือนใช้ `PmSchedule` เดิม** ไม่สร้าง Work Order ใหม่ (Maintenance Visit = ช่างนอก มีค่าใช้จ่าย ไม่มี checklist —
   คนละแนวคิดตาม CONTEXT.md ยังคงเดิม)
9. **รอบถัดไป = ปุ่ม "สร้างรอบถัดไป"** คัดลอกรอบ/งานเดิม ไม่ใช้ cron/ความถี่อัตโนมัติ (ผู้ใช้คุมเอง; Vercel cron เต็มโควตาแล้ว) แสดงตัวอย่างก่อน
   ยืนยันเสมอ ข้ามเครื่องปลดระวาง/สูญหาย/มีแผน PM ค้าง (กฎเดียวกันทั้งตัวอย่างและตอนสร้างจริง — `src/lib/pm-copy-plan.ts`)
10. **หน้าบันทึกผลเป็นหน้าเต็ม `/pm/task/[pmNo]`** (ใช้ดูย้อนหลังด้วย) แทนการ์ดพับ + dropdown ในหน้า `/pm` — ใช้ `/pm/task/` เพราะ
    `/pm/[token]` (หน้าสาธารณะของสติ๊กเกอร์ QR) ครอง slug ระดับเดียวกันอยู่ Next ห้ามชื่อ slug ต่างกัน บันทึกรายข้อแบบ optimistic ไม่
    `router.refresh()` ทุกข้อ
11. **ใบพิมพ์ขยาย**: ช่องใหม่ `checklist_result` / `checklist_value` / `checklist_note` (กลุ่ม row วางตำแหน่งที่ `/pm/settings`) ห้ามใช้ glyph
    Unicode checkbox (ฟอนต์ Sarabun ไม่มี)

## Consequences

- แม่แบบตั้งต้น 11 ตัว seed จาก `PM_TYPES` เดิม (`CL-<ชนิด>-Y`) + `CL-SRV-M` ใหม่ (`prisma/seed-pm-templates.ts`, idempotent) — ค่าเกณฑ์ของ
  `CL-SRV-M` เป็นค่าตั้งต้นให้ผู้ดูแลปรับ `PM_TYPES[].checklist` ยังอยู่เป็นทางถอยสำหรับชนิดที่ไม่มีแม่แบบ (เช่น "กำหนดเอง")
- ตาราง `pm_checklist_templates` / `pm_checklist_template_items` อยู่ใน backup + restore-snapshot แล้ว
- ไม่ทำในรอบนี้: เติมค่าตัวเลขจาก Agent อัตโนมัติ (disk free %, CPU temp), แนบรูปต่อข้อ, กราฟแนวโน้มค่าที่วัด, ความถี่/cron สร้าง PM เอง,
  telemetry Backup/UPS (ยังไม่มีข้อมูลต้นทาง)
