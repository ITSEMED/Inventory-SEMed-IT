---
target: Report PDF export (react-pdf)
total_score: 39
max_score: 45
p0_count: 0
p1_count: 1
p2_count: 3
p3_count: 1
timestamp: 2026-08-14T05-44-56Z
slug: src-lib-export-report-document-tsx
---
Method: dual-agent (A: a63761fd7f92c961f · B: a1372eafc8306ab69)

**ขอบเขต:** เฉพาะฟีเจอร์ export/print PDF (react-pdf) ทั่วระบบ — `src/lib/export/**` (shared helpers) และทุกจุดเรียกใช้ (~20 จุดใน 13+ ไฟล์) ไม่ใช่ทั้งโมดูล Reports ทั่วไปที่ตรวจแยกไปแล้วก่อนหน้านี้

## Design Health Score

Assessment A ให้คะแนนแบบ 1-5 ต่อหมวด (ต่างจาก Nielsen's 10 heuristics ที่ใช้ในรายงานอื่น เนื่องจากโฟกัสเฉพาะ PDF export flow) — สรุปดังนี้:

| หมวด | คะแนน (1-5) | หมายเหตุ |
|---|---|---|
| Loading feedback ระหว่างสร้าง PDF | 4 | ปุ่ม disabled + spinner ครบเกือบทุกจุด |
| Error recovery เมื่อสร้าง PDF ล้มเหลว | 2→4 | เดิมไม่สม่ำเสมอ — 2 จุด (Compliance, Report Builder) ไม่มี catch เลย (แก้แล้ว) |
| ความสอดคล้องของ shared helper | 5 | ฟอนต์/CSP/timeout/hyphenation รวมศูนย์จุดเดียวจริง |
| ฟอนต์ไทยและการตัดคำ | 4 | `Intl.Segmenter` แก้ hyphenation, มี ZWSP workaround กับบั๊ก glyph-drop แต่ยังไม่ครอบคลุมทุกไฟล์ |
| CSP allowances สำหรับ react-pdf | 5 | ครบทั้ง 4 อย่างตามที่ทีมเคยบันทึกไว้ |
| ข้อมูล sensitive หลุดใน PDF | 5 | ไม่พบเลยสักจุด |
| ความสอดคล้องตัวเลข PDF vs หน้าเว็บ | 4 | มี `report-insights.ts` เป็น single source แล้ว แต่ยังไม่ apply ทุกรายงาน |
| Mobile PDF experience | 2 | `&lt;iframe src={blobUrl}&gt;` เป็นจุดอ่อนที่รู้กันดีบน iOS Safari (ยังไม่แก้) |
| Accessibility ของปุ่ม export | 4 | label ข้อความคู่ icon เสมอ |

**เฉลี่ยเดิม: 3.9/5 (Good — 78%)**

## Design Specificity Verdict

**LLM assessment (A):** ระบบ PDF export นี้ออกแบบดีกว่าค่าเฉลี่ยงานลักษณะนี้มาก — shared layer เดียวถูก harden จากปัญหาจริงหลายรอบ (ฟอนต์ไทยตัดคำไม่ได้, glyph หายจากบั๊ก fontkit, CSP บล็อก worker/wasm ทำให้ปุ่มหมุนค้าง, timeout 45 วิ) ทุกจุดมีคอมเมนต์อธิบายที่มาชัดเจนราวกับทีมเคยโดนจริงมาแล้วทีละเคส ปัญหาหลักไม่ได้อยู่ที่ shared library แต่อยู่ที่จุดเรียกใช้ — `ReportToolbar` มี try/catch ครบ แต่ 2 หน้าคัดลอก pattern เดียวกันแล้วตกหล่น `catch` และดันเป็น 2 จุดที่ควรมี error handling แน่นที่สุด (Software Compliance ใช้เพื่อ ISO audit, Report Builder ที่ผู้ใช้เลือกจำนวนแถวเองไม่จำกัดจึงเสี่ยงชน timeout สูงสุด)

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — `tsc --noEmit` สะอาด, `detect.mjs` ว่างเปล่าทุกไฟล์, CSP ครบ 4 เงื่อนไขตรงกับ memory ทีม (พร้อมเลขบรรทัดยืนยัน), grep sensitive field (osProductKey/msProductKey/anydeskPass/ubuntuPass/omPass) ในทุกไฟล์ export/print **ไม่พบเลยแม้แต่จุดเดียว**, ตัวเลข/label ใน PDF ใช้ตัวแปรชุดเดียวกับหน้าเว็บจริง (ไม่คำนวณซ้ำแยก), มี `withTimeout()` ครอบทุกจุดสร้าง PDF พร้อม error UI + retry ใน `DocumentPreview`

**หมายเหตุ:** นี่คือโมดูลที่ทั้งสอง assessment ยืนยันตรงกันว่า "สะอาดที่สุด" ในเซสชันนี้ — ไม่มี P0 เลย บั๊กจริงที่พบมีแค่ 1 จุด (P1) และเป็นบั๊กเชิง error-handling ที่ตกหล่น ไม่ใช่ business-logic หรือ security bug

## Overall Impression

จุดแข็งของฟีเจอร์นี้คือการ harden ที่ผ่านการเจ็บตัวจริงมาหลายรอบ (มีบันทึกการทดสอบวันที่จริงในคอมเมนต์) แต่การไม่ centralize error-handling เข้า hook เดียวทำให้เกิดจุดตกหล่นที่คัดลอกโค้ดแล้วลืม `catch` — ตรงกับ pattern "duplicate action entry point ที่ field ไม่เท่ากัน" ที่ระบบนี้เจอซ้ำๆ ในโมดูลอื่น เพียงแต่ครั้งนี้เป็น error-handling ไม่ใช่ business rule

## What's Working

1. CSP ของ react-pdf ครบ 4 เงื่อนไขพร้อมคอมเมนต์อธิบายอาการที่จะเกิดถ้าขาดแต่ละอัน (ปุ่มหมุนค้างไม่มี error) — แสดงว่าทีมเข้าใจ failure mode จริง
2. `withTimeout()` ห่อทุกจุดสร้าง PDF ที่ 45 วิ พร้อมข้อความไทยบอกสาเหตุและวิธีแก้
3. `DocumentPreview` (ฟอร์มเซ็นเอกสาร) มี UX ดีมาก — auto-generate, iframe preview เต็มจอ, retry button, ปุ่ม disabled ระหว่างโหลด
4. ฟอนต์ไทย hyphenation แก้ด้วย `Intl.Segmenter` แทน fallback เดิมที่ตัดคำไทยไม่ได้เลย
5. บั๊ก glyph หายของ fontkit ถูกวินิจฉัยและมี defense-in-depth (ZWSP) พร้อมบันทึกการทดสอบละเอียด
6. ไม่พบ sensitive field หลุดเข้า PDF เลยสักจุด — ตรวจครบทุกหน้า print/export
7. `report-insights.ts` แก้ปัญหา "PDF บอกคนละเรื่องกับหน้าเว็บ" ที่เคยเกิดจริงมาก่อน ด้วย pure function ใช้ร่วมกันทั้งสองฝั่ง พร้อม unit test

## Priority Issues

**[P1] หน้า Software Compliance และ Report Builder ไม่มี error handling เมื่อสร้าง PDF ล้มเหลว** ✅ **แก้แล้ว**
- What: `handleExportPdf`/`handlePrintPdf` ใน `compliance-report.tsx` และ `exportPdf`/`printPdf` ใน `report-builder.tsx` มีแค่ `try { ... } finally { setPdfLoading(false); }` ไม่มี `catch` เลย — ตกหล่นจาก pattern ที่ `report-toolbar.tsx` ทำถูกต้อง (`catch (e) { toast.error(...) }`)
- Why it matters: ถ้า `downloadReportPdf` throw (ชน timeout 45 วิ, error จาก react-pdf) จะกลายเป็น unhandled promise rejection — ปุ่มแค่หยุดหมุนกลับสถานะปกติโดยไม่มีข้อความใดๆ ผู้ใช้ไม่รู้ว่าล้มเหลว Report Builder เป็นจุดที่ผู้ใช้เลือกจำนวนแถว/คอลัมน์เองไม่จำกัด จึงมีโอกาสชน timeout สูงสุดในทั้งระบบ แต่กลับเป็นจุดที่ไม่มี toast แจ้ง error เลย — ความเสี่ยงสูงสุดบวกกับ safety net อ่อนที่สุดมาเจอกันพอดี ส่วน Compliance report ใช้เพื่อ "Software Audit / ISO 9001" ที่ผู้ใช้พึ่งพารายงานนี้ยืนยันการตรวจสอบ ควรได้ feedback ที่ชัดเจนที่สุด
- Fix ที่ทำ: เพิ่ม `catch (e) { toast.error(\`สร้าง PDF ไม่สำเร็จ: ${(e as Error).message}\`); }` ให้ตรงกับ pattern ของ `report-toolbar.tsx` ที่ทำถูกอยู่แล้ว ทั้ง 4 handler (export/print × 2 หน้า)

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[P2]** Report Builder ไม่มี cap จำนวนแถวก่อนส่งเข้า PDF generator — เสี่ยงชน timeout/ได้ไฟล์ใหญ่ผิดปกติ ควรมี soft warning ("เกิน N แถว แนะนำ Excel แทน") แต่เป็นงาน UX decision ที่ควรคุยกับทีมก่อน
- **[P2]** `DocumentPreview` ใช้ `&lt;iframe src={blobUrl}&gt;` ซึ่งพังบน iOS Safari เป็นที่รู้กันดี — ต้องมี feature-detect + fallback card เป็นงาน UX แยก
- **[P2]** `printPdfBlob()` พึ่ง `setTimeout` แบบ heuristic (400ms/1500ms fallback) ไม่ใช่ event-based รอ render เสร็จจริง — เสี่ยงพิมพ์หน้าที่ยัง render ไม่ครบถ้า PDF ใหญ่
- **[P3]** `safeText()` (ZWSP workาround กับบั๊ก glyph-drop) ใช้ครบใน `form-document.tsx` แต่ไม่ได้ใช้ใน `report-document.tsx`/`pdf-charts.tsx`/`label-pdf.tsx` — ทีมเองเขียนคอมเมนต์ไว้ว่าตั้งใจให้ apply กว้างกว่านี้แต่ยังไม่ได้ backport

## Persona Red Flags

**Alex (power user, export บ่อย):** ใช้ Report Builder เป็นเครื่องมือหลัก — เดิมเป็นจุดที่ไม่มี error toast เลย (แก้แล้ว) แต่ยังไม่มี cap แถว (ยังไม่แก้)
**Riley (stress-tester):** พิมพ์รายงาน appendix ขนาดใหญ่ผ่าน `printPdfBlob` มีโอกาสเจอ print dialog ของ PDF ที่ยัง render ไม่ครบ (ยังไม่แก้)
**Jordan (มือใหม่):** เดิมถ้า PDF ล้มเหลวในหน้า compliance/builder จะไม่เห็น error เลยและไม่รู้จะทำอย่างไรต่อ (แก้แล้ว); ปุ่ม "พิมพ์" disabled ระหว่างรอ "ดาวน์โหลด PDF" ไม่มี label อธิบายเหตุผล (minor, ยังไม่แก้)
**Casey (มือถือ):** เปิดใบรับแจ้งปัญหา/ใบส่งมอบผ่าน `DocumentPreview` บน iOS Safari เสี่ยงเจอพื้นที่พรีวิวว่างเปล่า (ยังไม่แก้ — ปุ่มดาวน์โหลด/พิมพ์แยกยังใช้งานได้)
**Sam (accessibility):** ปุ่ม export ทุกตัวมี label ข้อความคู่ icon ผ่านเกณฑ์พื้นฐาน — ไม่พบปัญหาใหญ่

## Minor Observations

- CSP comment ใน `next.config.ts` เขียนอธิบายเหตุผลของแต่ละ directive ไว้ละเอียดระดับ postmortem — ควรใช้เป็นแบบอย่างในไฟล์อื่น
- `kpiColumns()` ใน `report-document.tsx` จัดคอลัมน์การ์ด KPI ให้เต็มแถวสุดท้ายเสมอ (2/3/4 คอลัมน์ตามจำนวนจริง) — รายละเอียดเล็กที่แสดงความใส่ใจ
- ปุ่ม "ดาวน์โหลด PDF"/"พิมพ์" ใน `ReportToolbar` ใช้ `pdfLoading` เดียวกันสำหรับทั้งสองปุ่ม — ถูกต้องเชิง safety (กันสร้างซ้อน) แต่ไม่มี label อธิบายว่าทำไม disable

## Questions to Consider

- ควรตั้ง hard limit จำนวนแถวสำหรับ PDF export ใน Report Builder หรือไม่ (เช่น เกิน 500 แถว บังคับ Excel แทน)? ตอนนี้ไม่มี guardrail ใดๆ
- `safeText()` ตั้งใจให้ apply กับ "ไฟล์ export PDF อื่นถ้าเจอปัญหาเดียวกัน" (ตามคอมเมนต์ในโค้ดเอง) — มีแผน backport ไปที่ `report-document.tsx`/`pdf-charts.tsx` หรือประเมินแล้วว่าความเสี่ยงต่ำพอในบริบทตาราง/กราฟ?
- ทำไม `compliance-report.tsx`/`report-builder.tsx` ไม่ใช้ `ReportToolbar` component กลางที่มี error handling ครบอยู่แล้ว แทนที่จะ implement ปุ่ม export ของตัวเอง? อาจคุ้มที่จะแยก error-handling logic เป็น hook กลาง (`useReportPdfExport`) ให้ทุกจุดเรียกใช้แทนการ copy-paste try/catch — กันตกหล่นแบบนี้ซ้ำในอนาคต
