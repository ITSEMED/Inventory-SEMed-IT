# PDF Export for Report Pages — Design

วันที่: 2026-07-24
สถานะ: อนุมัติ direction + scope แล้ว — spec รอ review ก่อนทำ plan

---

## 1. ปัญหา / เป้าหมาย

มี PDF report system กลางอยู่แล้ว (`src/lib/export/report-document.tsx` — `ReportSpec` + `downloadReportPdf`, ฟอนต์ไทย Sarabun, หัว/เลขหน้า/KPI/bar/ตาราง) แต่หน้ารายงานใหม่ 3 หน้ายังมีแค่ CSV และหน้าเก่า 1 หน้ามีแค่ Excel + พิมพ์หน้าจอดิบ
เป้าหมาย: เพิ่มปุ่ม "ดาวน์โหลด PDF" ดีไซน์มาตรฐานให้หน้ารายงานเหล่านี้ โดย reuse ระบบเดิม

---

## 2. ขอบเขต

**In scope — 4 หน้า, 1 ไฟล์ PDF ต่อหน้า:**
- `/health` (Data Quality) — ใหม่
- `/reports/lifecycle` (ค่าเสื่อม) — ใหม่
- `/reports/compliance` (ISO/Audit) — ใหม่
- `/reports/acquisitions` (ครุภัณฑ์รับเข้า) — เก่า มีแค่ Excel + `window.print()`

**Out of scope:**
- budget export (Excel data-dump, มี /budget/reports แยกแล้ว)
- หน้าที่มี PDF react-pdf อยู่แล้ว (maintenance, stock/report, repair-requests, builder, software/compliance)
- ไม่แตะ schema, ไม่มี migration

---

## 3. สถาปัตยกรรม

`ReportSpec` เป็น data ธรรมดา (string/number) serialize ได้ → **build spec แล้วส่งให้ปุ่ม client**; react-pdf โหลดเฉพาะตอนกด (lazy `import()`)

**(a) ขยาย `ReportSpec` (backward-compatible)** ใน `report-document.tsx`:
- เพิ่ม field `tables?: TableBlock[]` (นอกเหนือจาก `table?` เดิม) โดย `TableBlock = { heading?: string; columns: string[]; rows: string[][]; colFlex?: number[] }`
- render: ถ้ามี `table` render ก่อน แล้วตามด้วยแต่ละตัวใน `tables` — ของเดิมที่ใช้ `table` ไม่กระทบ
- ใช้กับ compliance ที่มีหลายตาราง (ยังไม่ตรวจ + sensitive)

**(b) ปุ่มกลาง `PdfExportButton`** (`src/components/reports/pdf-export-button.tsx`, client):
- props: `spec: ReportSpec`, `name: string`, `label?: string`
- lazy `import("@/lib/export/report-document")` → `downloadReportPdf(spec, name)`; loading state; จับ error → alert (pattern เดียวกับ `report-toolbar.tsx`)

**(c) Spec builders (pure, testable)** ใน `src/lib/export/report-specs.ts`:
- `buildHealthSpec(input)`, `buildLifecycleSpec(report)`, `buildComplianceSpec(report)`, `buildAcquisitionsSpec(input)`
- แปลง report data → `ReportSpec`; ใช้ `import type` สำหรับ type จาก server-only modules (ถูก erase, ไม่ดึง runtime)

---

## 4. โครง PDF ต่อหน้า

**Health:** KPIs = Health Score% · Critical · Warning · Info; table เดียว `[ระดับ, กฎ, อุปกรณ์, รายละเอียด]` (flatten ทุก issue)

**Lifecycle:** KPIs = จำนวนเครื่อง · มูลค่าคงเหลือรวม · TCO รวม; barGroups = แผนเปลี่ยนต่อปีงบ (count); table `[อุปกรณ์, อายุ, มูลค่าคงเหลือ, ค่าซ่อมสะสม, TCO, เปลี่ยนปีงบ]`

**Compliance:** KPIs = coverage% · เพิ่ม · แก้ · ลบ; barGroups = top users; `tables[]` = (1) ยังไม่ตรวจ `[Asset ID, อุปกรณ์]` (2) การเข้าถึงข้อมูลอ่อนไหว `[เวลา, ผู้ใช้, อุปกรณ์, ข้อมูล]`; filterSummary = "ปีงบ {fyBE}"

**Acquisitions:** KPIs = รวมจำนวน · มูลค่ารวม; table `[Asset ID, ชื่อ/รุ่น, หมวด, วิธีได้มา, วันที่รับเข้า, ราคา]`; filterSummary = ปี/เดือนที่กรอง (build จาก `filtered` ปัจจุบัน ฝั่ง client)

---

## 5. การวางปุ่มต่อหน้า

- **Lifecycle / Health / Compliance:** page เป็น server component → build spec ฝั่ง server ด้วย builder แล้วส่ง `spec` ให้ `<PdfExportButton>` วางข้างหัวเรื่อง/ปุ่ม CSV เดิม
- **Acquisitions:** client component มี filter → build spec จาก `filtered` ตอนกด (ปุ่มรับ builder หรือ compute spec ใน handler) วางข้างปุ่ม Excel

---

## 6. Performance / Error / Testing

- **Performance:** react-pdf lazy-load เฉพาะตอนกด (ไม่บวม bundle); spec เป็น data เบา
- **Error:** ปุ่มจับ error → alert ภาษาไทย (เหมือน report-toolbar); `generateReportPdf` มี `withTimeout` 45s เดิม
- **CSP:** react-pdf ต้องมี `wasm-unsafe-eval` ใน CSP — มีอยู่แล้ว (หน้าอื่นใช้ react-pdf ได้) ไม่ต้องแก้
- **Testing:** builders เป็น pure → unit test (จำนวน KPI/ตาราง/หัวคอลัมน์, compliance ได้ 2 tables, ตัวเลขถูก)

---

## 7. ไฟล์ที่คาดว่าจะแตะ

**สร้างใหม่:**
- `src/components/reports/pdf-export-button.tsx`
- `src/lib/export/report-specs.ts` + `report-specs.test.ts`

**แก้ของเดิม:**
- `src/lib/export/report-document.tsx` — เพิ่ม `tables?[]` + render
- `src/app/(main)/reports/lifecycle/page.tsx` — วางปุ่ม
- `src/app/(main)/reports/compliance/page.tsx` — วางปุ่ม
- `src/app/(main)/health/page.tsx` — วางปุ่ม
- `src/app/(main)/reports/acquisitions/acquisitions-report.tsx` — วางปุ่ม (client build)

---

## 8. เกณฑ์ว่าเสร็จ

1. ทั้ง 4 หน้ามีปุ่ม "ดาวน์โหลด PDF" ได้ไฟล์หน้าตามาตรฐาน (ฟอนต์ไทย/หัว/เลขหน้า)
2. compliance ได้ PDF เดียวครบ 3 ส่วน (ผ่าน `tables[]`)
3. acquisitions PDF สะท้อน filter ปี/เดือนปัจจุบัน
4. builders มี unit test ผ่าน
5. ของเดิมที่ใช้ `table` (maintenance ฯลฯ) ไม่พัง
6. tsc 0 errors, ไม่มี migration
