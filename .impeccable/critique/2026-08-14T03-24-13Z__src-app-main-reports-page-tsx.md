---
target: Reports (analytics/BI section)
total_score: 26
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
timestamp: 2026-08-14T03-24-13Z
slug: src-app-main-reports-page-tsx
---
Method: dual-agent (A: afc45167dcc406154 · B: adae19859f5b94826)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | ปุ่ม export โชว์สถานะ แต่หน้าหนักสุด (builder) ไม่มี loading.tsx (แก้แล้ว) |
| 2 | Match System / Real World | 4 | ปีงบประมาณ/showback/compliance ตรงบริบทบัญชี IT โรงพยาบาล |
| 3 | User Control and Freedom | 2 | ปุ่ม "ใช้" ช่วงกำหนดเองกดแล้วไม่ทำอะไรถ้ากรอกไม่ครบ ไม่มี feedback (แก้แล้ว) |
| 4 | Consistency and Standards | 2 | 6 รายงานใช้ ReportToolbar ร่วมกัน แต่ acquisitions/compliance/lifecycle มี pattern export/filter ของตัวเอง |
| 5 | Error Prevention | 1 | `resolveRange` ไม่เช็ค/สลับ from>to เลย ช่วงกลับด้านได้รายงานว่างเงียบๆ (แก้แล้ว) |
| 6 | Recognition Rather Than Recall | 2 | ไม่มีหน้ารวมรายงานทั้งหมด กระจายอยู่ 3 กลุ่ม sidebar ต่างกัน |
| 7 | Flexibility and Efficiency | 3 | Builder มี preset/URL-state/drill-down แข็งแรงแม้เป็นงาน periodic |
| 8 | Aesthetic and Minimalist Design | 3 | จังหวะ stat-card/section สม่ำเสมอ แต่ hub แน่นไป (8 ส่วนซ้อนกัน) |
| 9 | Error Recovery | 2 | PDF/Excel fail มี toast ที่ดี แต่ silent no-op ของช่วงกำหนดเองไม่มี error path เลย (แก้แล้ว) |
| 10 | Help and Documentation | 4 | มีคำอธิบายในตัว UI จริง (showback, depreciation hub) ดีกว่า BI tool ทั่วไป |

**Total: 26/40 (Acceptable — 65%)**

## Design Specificity Verdict

**LLM assessment:** ส่วนใหญ่เจาะจงจริง ไม่ใช่ BI chrome ทั่วไป — showback แยก "มูลค่าทรัพย์สินที่ยังถืออยู่" กับ "ต้นทุนดำเนินงานตามช่วงเวลา" พร้อมคำอธิบายในหน้าจอ (แก้ปัญหาจริงที่เคยเกิด: เครื่องซ่อมเสร็จหลุดจากมูลค่าแต่ยังนับต้นทุนซ่อม), หน้า depreciation แยก "เงินจ่ายออกจริง" กับ "ย้ายภายใน" พร้อมคำอธิบาย, Custom Report Builder มี preset/filter AND-OR/drill-down จริงจัง ไม่ใช่ตารางประดับ จุดที่หลุดไปทาง generic คือ chrome ของแต่ละรายงานที่ไม่สม่ำเสมอกัน และหน้า hub ที่จริงๆ ไม่ใช่ hub

**Deterministic scan:** สแกน `reports/` ทั้งหมด (page.tsx + 10 sub-route + components/reports 15 ไฟล์) — **สะอาด 0 findings**

## Overall Impression

จุดแข็งสุดคือรายงานที่มีความรู้โดเมนจริงลึก (showback, depreciation) แต่เจอบั๊กความถูกต้องที่ร้ายแรงในบริบทรายงานการเงิน — ป้าย "สะสม" บนตัวเลขที่จริงๆ คิดตามช่วงเวลาที่เลือก เป็นบั๊กที่พิสูจน์ได้จากโค้ดเอง (หน้าพิมพ์ของตัวเลขเดียวกันใช้ป้ายถูกต้อง) นี่คือรายงานที่ผู้บริหารใช้ประเมินแนวโน้มค่าซ่อม การอ่านตัวเลขผิดประเภทเวลาส่งผลต่อการตัดสินใจจริง

## What's Working

1. `showback/page.tsx` — แยก "มูลค่าทรัพย์สินคงเหลือ" กับ "ต้นทุนตามช่วงเวลา" พร้อมคำอธิบายในหน้าจอ แก้บั๊กจริงที่เคยเกิด (เครื่องซ่อมเสร็จหลุดจากมูลค่าแต่ยังนับต้นทุนซ่อม)
2. `reports/builder/report-builder.tsx` — preset + filter AND/OR + drill-down พร้อม breadcrumb เป็นฟีเจอร์ที่ลึกจริง ไม่ใช่ตารางประดับ
3. `maintenance/`, `vendors/`, `pm/` — empty state มีไอคอน+คำอธิบายเมื่อไม่มีข้อมูลในช่วงที่เลือก แทนตารางว่างเปล่า

## Priority Issues

**[P1] ป้ายตัวเลข "ค่าซ่อม/เคลมสะสม" ที่จริงคิดตามช่วงเวลาที่เลือก ไม่ใช่สะสมจริง** ✅ **แก้แล้ว**
- What: หน้าจอ (`reports/page.tsx:278`) และ PDF export (`:247`) ติดป้าย `repairCost` (ซึ่งคำนวณจาก range ที่เลือกไว้ตามคอมเมนต์บรรทัด 96 เอง) ว่า "สะสม" (cumulative) แต่หน้าพิมพ์ของตัวเลขเดียวกัน (`:390`) ติดป้ายถูกต้องว่า "ค่าซ่อมช่วงนี้" — พิสูจน์ว่าเป็นบั๊กจริง ไม่ใช่คำที่ตั้งใจ
- Why it matters: นี่คือรายงานที่ผู้บริหารใช้ประเมินแนวโน้มค่าซ่อม อ่านตัวเลขตามช่วงเวลาเป็น "สะสมทั้งหมด" ผิดเวลาตัดสินใจ
- Fix ที่ทำ: แก้ป้ายทั้งจุด on-screen และ PDF export ให้ตรงกับหน้าพิมพ์ ("ค่าซ่อม/เคลมช่วงนี้")

**[P1] ไม่มีหน้ารวมรายงานทั้งหมด — hub ที่จริงคือรายงานเฉพาะทาง** — ยังไม่แก้ (scope ใหญ่)
- What: `/reports` ไม่ใช่ directory ของ 7+ รายงานย่อย แต่เป็นรายงาน depreciation/budget เอง รายชื่อรายงานจริงกระจายอยู่ 3 กลุ่ม sidebar ต่างกัน (Ticket Support, งานซ่อม/เคลม, รายงาน) และกลุ่ม "รายงาน" เองก็ลิสต์แค่ 7 จาก 10 route
- Why it matters: Jordan (ผู้ใช้เดือนละครั้ง) ไม่มีจุดเริ่มต้นที่แน่นอน ต้องจำว่ารายงานที่ต้องการอยู่กลุ่มไหนใน sidebar
- Fix แนะนำ: เปลี่ยนชื่อ `/reports` เป็นชื่อที่ตรงจริง (เช่น `/reports/depreciation`) แล้วสร้างหน้า index จริงที่ลิงก์ครบทั้ง 10 รายงานพร้อมคำอธิบายบรรทัดเดียว — **ยกไว้รอบหน้า ต้อง IA ใหม่**

**[P2] ช่วงเวลากำหนดเอง กดปุ่ม "ใช้" แล้วไม่ทำอะไรเลยถ้ากรอกไม่ครบ + ไม่เช็คช่วงกลับด้าน** ✅ **แก้แล้ว**
- What: `report-toolbar.tsx` เดิมกดปุ่ม "ใช้" ได้เสมอแต่เงียบไม่ทำอะไรถ้ากรอกวันที่มาแค่ช่องเดียว และ `resolveRange` ไม่เคยเช็คว่า from > to เลย
- Why it matters: ตรงเป้า Riley เป๊ะ — ช่วงกลับด้าน/ไม่ครบไม่ error แต่ query ได้ผลว่างเปล่า อ่านเหมือน "ไม่มีข้อมูลในช่วงนี้" ทั้งที่จริงคือกรอกผิด
- Fix ที่ทำ: ปิดปุ่ม "ใช้" + บอกเหตุผลผ่าน title จนกว่าจะกรอกครบสองช่อง และสลับ from/to อัตโนมัติถ้ากลับด้านใน `resolveRange`

**[P2] Export/filter chrome ไม่สม่ำเสมอกันทั้ง 10 รายงาน** — ยังไม่แก้ (scope กว้าง)
- What: 6 รายงานใช้ `ReportToolbar` ร่วมกัน (chip ช่วงเวลา + Excel/PDF/Print) แต่ acquisitions ใช้ dropdown ปี/เดือนของตัวเอง (มีแค่ Excel+PDF), compliance/lifecycle มีแค่ปุ่ม PDF เดี่ยวไม่มีตัวกรองเวลาเลย
- Why it matters: ผู้ใช้ periodic ที่เพิ่งเรียนรู้ pattern จาก 5 หน้าแรกจะงงเมื่อเจอ 3 หน้าถัดมาที่ทำงานคนละแบบ
- Fix แนะนำ: ทำให้ทั้ง 10 หน้าใช้ `ReportToolbar` เดียวกันเมื่อมีมิติเวลาจริง หรือระบุเหตุผลในหน้าจอว่าทำไม compliance/lifecycle เป็น snapshot-only — **ยกไว้รอบหน้า**

**[P3] หน้าที่หนักที่สุด (builder) ไม่มี loading state** ✅ **แก้แล้ว**
- What: `reports/builder` ดึงตาราง Asset ทั้งหมดพร้อม join 6 ตารางทุกครั้งที่เข้าหน้า แต่ไม่มี `loading.tsx` ต่างจาก mttr/vendors/pm ที่มีแล้ว
- Fix ที่ทำ: เพิ่ม `loading.tsx` ตาม pattern เดียวกับ 3 หน้านั้น

## Persona Red Flags

**Jordan (ผู้ใช้รายเดือน/ไตรมาส):** ไม่มีจุดเริ่มต้นที่แน่นอน ต้องจำว่ารายงานอยู่กลุ่มไหนใน sidebar; ป้าย "สะสม" ที่ผิด (แก้แล้ว) เป็นจุดที่ผู้ใช้ไม่บ่อยมักเชื่อตามตัวหนังสือโดยไม่ตรวจกับหน้าพิมพ์
**Riley (stress-tester ช่วงเวลา/ตัวกรอง):** กรอกช่วงกำหนดเองแค่ช่องเดียว → เดิมไม่ทำอะไรเลย (แก้แล้ว); กรอกช่วงกลับด้าน → เดิมได้รายงานว่างเงียบๆ (แก้แล้ว); สลับ period chip บน hub เปลี่ยนบางส่วน (กราฟ, stat ค่าซ่อม) แต่ตาราง NBV/forecast ไม่ขยับเลย (เป็น all-time query ที่ไม่ผูกกับ period) — อาจสับสนว่าทำไมบางส่วนไม่เปลี่ยนตาม — ยังไม่แก้ ผลกระทบต่ำกว่า

## Minor Observations

- `reports/page.tsx:96` มีคอมเมนต์เตือนไม่ให้เอาตัวเลข range-scoped กับ all-time มารวมกัน — เจตนาดีแต่ป้ายที่ผิด (แก้แล้ว) แสดงว่า guardrail ยังไม่ครอบคลุมชั้น UI
- Empty state ไม่สม่ำเสมอ — maintenance/vendors/pm มีการ์ดไอคอน+ข้อความ แต่ mttr กับ depreciation hub แค่โชว์ "—" ในตัวเลขโดยไม่มีคำอธิบาย
- `acquisitions-report.tsx` มีคอมเมนต์อธิบายบั๊ก infinite-render ที่เคยเจอจริงในโปรดักชัน 2 รอบ — คุ้มค่าที่จะทำเป็น shared hook/lint rule เพราะ pattern `DataTable` แบบนี้ซ้ำในหลายรายงาน

## Questions to Consider

- ถ้าเปลี่ยนชื่อ `/reports` ให้ตรงกับสิ่งที่มันเป็นจริง (รายงาน depreciation) แล้วสร้างหน้า index การ์ดจริงที่ลิงก์ครบ 10 รายงาน จะแก้ปัญหาการค้นหาได้หมดไหม หรือต้องย้ายรายชื่อรายงานออกจากกลุ่ม sidebar อื่นด้วย?
- Default `period` ที่ต่างกันในแต่ละรายงาน (ปี/ปีงบ/เดือน) เป็นการตัดสินใจเชิงโดเมนต่อประเภทรายงานจริง หรือหลุดมาโดยไม่ตั้งใจ — ถ้าตั้งใจ ควรมี label บอกชัดๆ ว่า "ค่าเริ่มต้น: ปีงบประมาณ" ไหมเพื่อไม่ต้องเดาจากบริบท?
- `ReportBuilder` โหลดตาราง Asset เต็มพร้อม join 6 ตารางในหน้าเดียวทุกครั้งที่เข้า ไม่มี pagination ระดับ query — เคยทดสอบว่าจำนวนแถวเท่าไหร่ถึงจะเริ่มช้าจริงในสภาพข้อมูลที่โตกว่าตอนนี้ไหม?
