# Handoff — เครื่องมือ PDF (`/tools/pdf/*`)

> เขียน 2569-10-26 · กติกาทั่วไปอยู่ใน `CLAUDE.md` · เช็กกับโค้ดก่อนเชื่อ · spec: `docs/superpowers/specs/2026-10-26-it-tools-wave1-design.md` หัวข้อ 2

## สถานะ

- **ชุดที่ 1 ลงแล้ว** (`8b6f652d` + คอมมิตแก้ถัดมา): หน้ารวม `/tools/pdf` · รวมไฟล์ `/merge` · รูปเป็น PDF `/images` · PDF เป็นรูป `/to-image` · จัดหน้า `/organize` · แยก / ดึงหน้า `/split`
- **ชุดที่ 2 ยังไม่ทำ**: ลายน้ำ + เลขหน้า `/watermark` (ฝัง Sarabun ด้วย fontkit แบบ `src/lib/access-form-render.ts`)
- **ชุดที่ 3 ยังไม่ทำ**: ลายเซ็น / ตรา `/sign` + ปิดทับข้อมูล `/redact` — ตัวแก้ไขวางกล่องตัวเดียวกัน · ปิดทับต้องแปลงหน้าที่มีกล่องเป็นรูป (วาดกล่องทับอย่างเดียวข้อความยังคัดลอกได้)
- แบบที่ผู้ใช้เลือก: แบบ A "โต๊ะจัดเอกสาร" `docs/mockups/pdf-tools-nx-minimal.html` (มีหน้าของชุด 2–3 ครบแล้ว ใช้เป็นแบบตอนลงโค้ด) · CSS ของชุด 2–3 อยู่ใน `nx-pdf-tools.css` แล้ว (ลายน้ำ `.nxpdf-wm*` · ตัวแก้ไข `.nxpdf-ed/.nxpdf-box/.nxpdf-pad`)

## โครง

- ไม่มี action ไม่มีตาราง ไฟล์ไม่ขึ้นเซิร์ฟเวอร์ — `requireAuth()` อย่างเดียว (เปิดให้ทุกคนที่ล็อกอิน)
- `src/lib/pdf-tools/engine.ts` ตัวทำงานในเบราว์เซอร์ (dynamic import ทั้งหมด): `loadPdf` · `buildPdf(sources, plan)` (แผน = src/page/rotate — ใช้ทั้งรวม จัดหน้า แยก) · `imagesToPdf` · `renderThumb` / `pageToImage` (pdfjs, worker `/pdf.worker.min.mjs`) · `zipFiles` · `downloadFile`
- ตรรกะ pure + เทสต์ `pdf-tools.pure.test.ts`: `page-range.pure.ts` · `image-fit.pure.ts` · `guess.pure.ts` · `file-name.pure.ts`
- `tools.ts` = รายการเครื่องมือแหล่งเดียว (หน้ารวม แถบลิงก์ เทสต์ `nav-coverage` นับลิงก์จากที่นี่) — เพิ่มเครื่องมือใหม่: ใส่ใน `PDF_TOOLS` + `PDF_TOOL_ICONS` (`pdf-parts.tsx`) + โฟลเดอร์ใต้ `app/(main)/tools/pdf/`
- `handoff.ts` ส่งไฟล์จากหน้ารวมไปหน้าเครื่องมือผ่านหน่วยความจำของแท็บ (client navigation) · รีเฟรชแล้วหาย ตั้งใจ
- ชิ้นส่วนร่วม `src/components/pdf-tools/pdf-parts.tsx`: `FileDrop` · `PdfPageCanvas` (วาดเมื่อเลื่อนมาใกล้จอ หมุนด้วย CSS) · `useReorder` (ลาก + Alt+ลูกศร) · `useSinglePdf` / `SinglePdfHeader` · `SaveButton` (ปุ่มเปิดเสมอ ตรวจตอนกด บอกผลใต้ปุ่ม)

## ทดสอบบน production แล้ว 2569-10-26 (ไฟล์ทดสอบสร้างเอง ติดป้าย TEST-CLAUDE ไม่มีอะไรบันทึกลงระบบ)

- รวม 2 ไฟล์ + เลื่อนลำดับไฟล์ → 5 หน้าเรียงถูก · ภาพย่อ pdfjs ขึ้น (CSP ผ่าน) · console ไม่มี error
- จัดหน้า: หมุน · ลบ · Alt+ลูกศรย้ายและโฟกัสตาม · เลือกหลายหน้าแล้วแถบเครื่องมือขึ้น · ไฟล์ที่บันทึกเปิดในหน้า PDF เป็นรูปแล้วลำดับ/การหมุนตรง
- PDF เป็นรูป: ช่วงหน้าเกินขึ้นข้อความถูก · 2 หน้า → .zip (PK) · 1 หน้า 300 dpi แนวนอน = 3508×2479 px
- แยกหน้า: เฉพาะหน้าที่เลือก → PDF · แยกทุกหน้า → .zip 5 ไฟล์
- หน้ารวม: วางรูป 2 รูป → แนะนำ "รูปเป็น PDF" → กดแล้วไฟล์ตามไป → บันทึกได้ PDF 2 หน้า
- จอแคบ 328px ไม่ล้น ปุ่ม ≥44px
- **ยังไม่ได้ทดสอบ**: PDF ล็อกรหัสผ่านจริง (ข้อความ "ล็อกรหัสผ่านไว้" มาจากการจับข้อความ error ของ pdf-lib คำว่า encrypt) · ลากวางไฟล์จาก Explorer จริง · ลากสลับหน้าด้วยเมาส์ (ทดสอบแค่คีย์บอร์ด) · รูป JPG/WebP ขนาดใหญ่จริงจากมือถือ · ไฟล์ใหญ่ใกล้ 150 MB · มือถือจริง · โหมดสว่าง
- แก้หลังทดสอบ: แตะเลือกหน้าเร็ว ๆ ใน split/to-image เคยทับกัน (ใช้ค่า state เก่า) → เปลี่ยนเป็น functional update
