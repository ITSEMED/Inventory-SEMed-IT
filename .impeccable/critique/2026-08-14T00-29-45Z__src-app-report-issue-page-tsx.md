---
target: แจ้งปัญหา IT (src/app/report-issue/page.tsx)
total_score: 26
max_score: 36
na_heuristics: 10
p0_count: 1
p1_count: 1
timestamp: 2026-08-14T00-29-45Z
slug: src-app-report-issue-page-tsx
---
Method: dual-agent (A: a4b387f79da10c03a · B: a47c2e5cba202d44b)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Upload/submit spinner ดี แต่ transition ไปหน้าสำเร็จไม่มี aria-live/focus move |
| 2 | Match System / Real World | 4 | ภาษาไทยธรรมดา ไม่มีศัพท์เทคนิค |
| 3 | User Control and Freedom | 3 | มี back link + unsaved-changes guard ดี |
| 4 | Consistency and Standards | 2 | ใช้ `FieldWrap` เองแทน `<Field>` ที่ DESIGN.md กำหนด → ทำให้เกิด P0 ด้านล่าง |
| 5 | Error Prevention | 3 | `max` วันที่, honeypot, required marker ชัดเจน |
| 6 | Recognition Rather Than Recall | 4 | Placeholder ชัดทุกช่อง |
| 7 | Flexibility and Efficiency | 3 | Paste/drag-drop อัปโหลดรูป, batch upload ทันสมัย |
| 8 | Aesthetic and Minimalist Design | 3 | สวยเป็นระบบ แต่ 9 ฟิลด์เรียงยาวไม่มีการแบ่งกลุ่ม |
| 9 | Error Recovery | 1 | ข้อความ error ซ้ำกันทุกฟิลด์ ไม่มี aria wiring |
| 10 | Help and Documentation | n/a | เหมาะสมสำหรับฟอร์มสั้นขนาดนี้ |

**Total: 26/36 (Good — 72%)**

## Design Specificity Verdict

**LLM assessment:** ส่วนใหญ่ authored จริง ไม่ใช่ form-builder ทั่วไป — ชื่อองค์กร รหัสแผนก/สถานที่จริง กล่องเตือน "แคปหน้าจอเก็บรหัส" และ unsaved-changes guard ที่เขียนเจาะจงความเสี่ยงจาก back-link ใหม่ ล้วนเป็นหลักฐานความคิดจริง แต่ radio ความเร่งด่วน (ต่ำ/ปานกลาง/สูง) ไม่มีคำอธิบายเลย และข้อความ validation เป็น template เดียวซ้ำทุกฟิลด์

**Deterministic scan:** `src/app/report-issue` และ `src/components/public` สแกนสะอาด (exit 0) ด้วย static detector — แต่ live-browser detector (คนละโหมด ตรวจ DOM จริง) เจอ 10 ประเภท ปัญหา ที่สำคัญคือ **contrast จริง 4.0:1 (ต้องการ 4.5:1)** ของปุ่ม "ส่งคำร้อง" (ตัวอักษรขาวบนพื้นน้ำเงิน `#3d77ff`) — เป็นปัญหาระดับ design-token ของทั้งระบบ (ใช้ `--primary` ทุกที่) ไม่ใช่แค่หน้านี้ จึงไม่ได้แก้ในรอบนี้ ต้องพิจารณาเป็น `/impeccable colorize` หรือ `/impeccable polish` แยกทั้งระบบ
`em-dash-overuse: 76 ตัว` **น่าจะเป็น false positive** ของตัวตรวจ (หน้านี้มี em dash จริงแค่ 1 ตัวในหัวเรื่อง) — likely นับ glyph อื่นผิด ไม่ใช่ข้อบกพร่องจริง

**Visual overlays:** ยืนยันด้วย screenshot จริงทั้ง desktop (1280px) และ mobile (390px) — เลย์เอาต์ responsive ดี ไม่มี horizontal overflow บนมือถือ

## Overall Impression

ฟอร์มนี้มีความเอาใจใส่ทาง engineering สูง (paste-upload, batch, unsaved-guard) แต่จุดที่พลาดคือจุดที่คนกลุ่มเปราะบางที่สุดของระบบ (ผู้ใช้ที่พึ่ง screen reader) ต้องพึ่งมากที่สุด — dropdown สองอันชื่อซ้ำกัน ("แผนก" กับ "สถานที่ใช้งาน" อ่านเหมือนกันหมด) เพราะฟอร์มนี้ไม่ได้ใช้ `<Field>` ที่ระบบมีอยู่แล้วและ DESIGN.md ระบุไว้ชัด

## What's Working

1. Paste-to-upload + concurrency-capped batching (`report-form.tsx` เดิมบรรทัด ~76-93) — คอมเมนต์แสดงเหตุผลจริงเรื่อง wifi โรงพยาบาล
2. Unsaved-changes guard เจาะจงความเสี่ยงจาก back-link ใหม่ — คอมเมนต์ระบุ regression ที่ป้องกันตรงๆ
3. กล่องเตือน "แคปหน้าจอเก็บรหัสติดตาม" + ปุ่มคัดลอก 2 จุดตอนสำเร็จ — ออกแบบมาสำหรับระบบที่ไม่มี login และไม่มีทางย้อนหาตั๋วได้แน่นอน

## Priority Issues (แก้แล้วในรอบนี้ 4 จาก 5 ข้อ — ดูหมายเหตุท้ายแต่ละข้อ)

**[P0] Dropdown สองอันมี aria-label ซ้ำกัน — screen reader แยกไม่ออก** ✅ **แก้แล้ว**
- What: `#f-department` และ `#f-location` (จริงคือ "site") ต่างก็ได้ `aria-label="— เลือก —"` เหมือนกัน เพราะฟอร์มใช้ `FieldWrap` เอง ไม่ใช่ `<Field>` ที่ `Select` ต้องพึ่งเพื่อรู้ว่ามี label จริงอยู่แล้ว (ดู `select.tsx` — ถ้าไม่มี context จะ fallback ไปใช้ placeholder เป็นชื่อ)
- Fix ที่ทำ: เพิ่ม `aria-label={f.label}` ตรงๆ ที่ `<Select>` — ไม่เปลี่ยนไปใช้ `<Field>` ทั้งฟอร์มเพราะจะเปลี่ยนขนาด/สีตัวอักษร label ทั้งหน้า (ความเสี่ยงภาพเกินความจำเป็นของบั๊กนี้)

**[P1] ข้อความ validation error ซ้ำกันทุกฟิลด์ ไม่มี aria wiring** ✅ **แก้แล้ว**
- What: `validate()` ให้ "กรุณากรอกข้อมูลนี้" เหมือนกันทั้ง 5+ ฟิลด์ที่บังคับ ไม่มี `aria-invalid`/`aria-describedby` และไม่มี `role="alert"`
- Fix ที่ทำ: ข้อความเจาะจงต่อฟิลด์ (กรุณากรอก/เลือก{label}), เพิ่ม `aria-invalid`+`aria-describedby` ให้ input/select/textarea ทุกตัว ผูกกับ `<p id>` ของ error จริง, เพิ่ม `role="alert"` ทั้งที่ error รายฟิลด์และ submit error รวม

**[P2] หน้าสำเร็จไม่มี focus management / live region** ✅ **แก้แล้ว**
- What: หลังส่งสำเร็จ เนื้อหาใหม่ (เลขคำร้อง+รหัสติดตาม) mount ขึ้นมาโดยไม่มีอะไรย้าย focus หรือประกาศให้ screen reader รู้
- Fix ที่ทำ: เพิ่ม `role="status" aria-live="polite"` ที่ container และย้าย focus ไปหัวข้อ "ส่งคำร้องเรียบร้อยแล้ว" ด้วย `useEffect` ตอน `requestNo` เปลี่ยน

**[P2] ฟอร์ม 9 ฟิลด์เรียงยาวไม่มีการแบ่งกลุ่ม** — **ยกไปทำใน `/impeccable onboard`**
- ตรงกับงานออกแบบ first-run experience มากกว่าเป็น bug fix ทำต่อในขั้นถัดไป

**[P3] Radio ความเร่งด่วนไม่มีคำอธิบายระดับ** — **ยกไปทำใน `/impeccable onboard`**
- เช่นกัน เป็นเรื่อง guidance/first-run ไม่ใช่ bug — ทำต่อในขั้นถัดไป

**[Bonus fix ระหว่างตรวจ]** checkbox/radio group ใช้ `<label htmlFor>` ชี้ไปที่ `<div>` ซึ่งไม่ใช่ form control จริง (ไม่มีผลอะไรกับ screen reader) — เปลี่ยนเป็น `<fieldset>`/`<legend>` ให้ถูกความหมาย HTML

## Persona Red Flags

**First-timer / พยาบาลที่ไม่ใช่สาย tech:** ข้อความ error เดิม (ก่อนแก้) บอกไม่ได้ว่าฟิลด์ไหนขาด ต้องไล่อ่านทีละบรรทัด — แก้แล้ว; ยังไม่มีคำอธิบายระดับความเร่งด่วนทำให้เดาสุ่ม — รอ onboard
**Accessibility-dependent (screen reader):** dropdown ชื่อซ้ำ — แก้แล้ว; checkbox/radio group ไม่มี fieldset/legend ที่ถูกต้อง — แก้แล้ว
**มือถือ/ถูกขัดจังหวะกลางทาง:** `useUnsavedChangesGuard` ป้องกันแค่การนำทางในแอป ไม่มี draft persistence ใน localStorage — ถ้าถูกระบบมือถือ reclaim memory ระหว่างที่ออกไปทำอย่างอื่น ข้อมูลที่กรอก+รูปหายหมดไม่มีทางกู้คืน (ยังไม่แก้ — ความเสี่ยงจริงแต่ scope ใหญ่กว่ารอบนี้)

## Minor Observations

- Desktop (1440px) ยัง layout คอลัมน์เดียวเหมือนมือถือ ไม่ใช้พื้นที่แนวนอน — โอกาสพัฒนาระดับต่ำ
- หน้าสำเร็จโชว์ปุ่ม "มีรหัสติดตามอยู่แล้ว?" เดิมซ้ำกับปุ่มติดตามอันใหม่ที่ตรงกับ token ที่เพิ่งได้ — CTA แข่งกันเอง
- ปุ่มคัดลอกในหน้าสำเร็จมีขนาด ~24-28px ผ่านเกณฑ์ DESIGN.md (≥24px) แต่ไม่ถึง 44px ที่แนะนำสำหรับมือถือ
- ไม่มีลิงก์ "แจ้งปัญหาใหม่" หลังส่งสำเร็จ สำหรับคนที่ต้องแจ้งหลายเรื่องรอบเดียว

## Contrast finding (ระดับระบบ ไม่ได้แก้ในรอบนี้)

ปุ่ม "ส่งคำร้อง" (และปุ่ม primary ทั่วทั้งแอปที่ใช้ token เดียวกัน) มี contrast จริง 4.0:1 ต่ำกว่าเกณฑ์ 4.5:1 ของตัวอักษรขนาดปกติ — เป็นปัญหาระดับ design token (`--primary`) ที่กระทบทั้งระบบ ไม่ใช่แค่หน้านี้ แนะนำให้ทำเป็น `/impeccable colorize` หรือ `/impeccable audit` แยกทั้งระบบแทนการแก้จุดเดียว

## Questions to Consider

- ถ้า SLA ของ IT ขึ้นกับความเร่งด่วนที่ผู้แจ้งเลือกเอง เคยวัดไหมว่ามีกี่ % ที่ต้อง re-triage เพราะผู้แจ้งที่ไม่ผ่านการฝึกกด "สูง" ไม่ตรงความจริง — คำอธิบาย 3 คำต่อระดับอาจแก้ปัญหานี้ได้ส่วนใหญ่
- ฟอร์มนี้มีความเอาใจใส่ทาง engineering สูงมาก (paste-upload, batching, unsaved-guard) — ทำไมจุดที่คนตาบอด/สายตาเลือนรางต้องการมากที่สุดถึงพลาด ทั้งที่ `<Field>` ที่จะป้องกันปัญหานี้มีอยู่แล้วในระบบและ DESIGN.md ระบุว่าบังคับใช้
- หน้า "แจ้งปัญหา" ของโรงพยาบาลนี้ไม่มีช่องทางติดต่อฉุกเฉิน (เบอร์โทร/LINE) สำหรับเรื่องที่รอ async ไม่ได้ — ตั้งใจหรือไม่เคยถูกถามมาก่อน?
