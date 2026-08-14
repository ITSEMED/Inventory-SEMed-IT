---
target: PM (preventive maintenance)
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 2
p1_count: 1
timestamp: 2026-08-14T03-08-43Z
slug: src-app-main-pm-page-tsx
---
Method: dual-agent (A: a57acf0caf64433e1 · B: a109d6e1c5c8edb23)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Stat card/progress bar ครบ แต่ progress bar ไม่ผูกกับการบังคับจริง (แก้บางส่วนแล้ว) |
| 2 | Match System / Real World | 4 | Checklist เฉพาะประเภทอุปกรณ์จากแหล่งเดียว (`pm-types.ts`) ตรงกับงานตรวจจริง |
| 3 | User Control and Freedom | 3 | มี "บันทึกความคืบหน้า" ไม่ต้องปิดงานทันที |
| 4 | Consistency and Standards | 3 | ใช้ EventCalendar ร่วมกับหน้าอื่น, modal pattern สม่ำเสมอ |
| 5 | Error Prevention | 1 | ไม่มีการกันสร้างแผน PM ซ้ำ และปิดงาน "ผ่าน" ได้แม้ติ๊กเช็คลิสต์ไม่ครบ (ทั้งคู่แก้แล้ว) |
| 6 | Recognition Rather Than Recall | 3 | มี dropdown/picker ครบ, เลข PM auto-generate |
| 7 | Flexibility and Efficiency | 2 | สร้างแบบ batch ทำได้ดี แต่ปิดงานแบบ batch ทำไม่ได้เลย ต้องทีละเครื่อง |
| 8 | Aesthetic and Minimalist Design | 3 | Layout สะอาด ไม่รก |
| 9 | Error Recovery | 2 | Toast มีแต่โชว์ raw error message ภาษาอังกฤษปนอยู่หลายจุด |
| 10 | Help and Documentation | 1 | มีแค่ DialogDescription บรรทัดเดียว ไม่มีคำอธิบายช่องปีงบ/batch-vs-single |

**Total: 25/40 (Acceptable — 62.5%)**

## Design Specificity Verdict

**LLM assessment:** ไม่ใช่ recurring-task tracker ทั่วไป — checklist เฉพาะประเภทอุปกรณ์จากแหล่งเดียว (คอม/เซิร์ฟเวอร์/UPS/ทีวี/access control/AP/CCTV/เครือข่าย/ปริ้นเตอร์ แต่ละแบบมีรายการตรวจต่างกันจริง เช่น UPS มี "ทดสอบตัดไฟจำลอง"), ปิดงาน PM เขียนต่อไปยังบันทึกตรวจประจำปี (`AssetInspection`) อัตโนมัติ กันกรอกซ้ำสองที่, และมีระบบ batch/โปรเจค PM แบบ CMMS มาตรฐาน แต่ช่องโหว่ 2 จุดที่เจอ (ปิดงานได้แม้เช็คลิสต์ไม่ครบ, สร้างซ้ำได้) ทำให้ระบบที่ออกแบบมาอย่างเอาใจใส่ กลายเป็น "checklist ที่ไม่มีผลบังคับจริง" ซึ่งขัดกับจุดประสงค์หลักของ PM เอง

**Deterministic scan:** สแกน `pm/` ทั้งหมด — 1 finding เป็น pattern เดียวกับ calendar-legend ที่ยืนยันแล้วว่าเป็น false positive (PM_KIND_META สีตามสถานะงาน)

## Overall Impression

จุดแข็งสุดคือความเข้าใจโดเมนลึก (checklist เฉพาะอุปกรณ์, auto-link ไปบันทึกตรวจประจำปี, กรองเครื่อง retired/lost ออกจาก picker แต่แรก) แต่ **เจอ pattern เดียวกันที่เจอทั่วทั้งเซสชัน** (missing duplicate-check) ซ้ำอีกครั้ง บวกกับปัญหาใหม่ที่ไม่เคยเจอมาก่อน — checklist ที่เป็นหัวใจของระบบ PM ไม่มีผลบังคับจริงตอนปิดงาน

## What's Working

1. `src/lib/pm-types.ts:25-63` — checklist เฉพาะประเภทอุปกรณ์จากแหล่งเดียว หลีกเลี่ยงกับดัก generic tracker ได้เต็มที่
2. Bulk scheduling กรองเครื่อง retired/lost ออกตั้งแต่ picker (`src/lib/actions/lookups.ts` `searchAssetsAny` + `pm/page.tsx`) — ป้องกันปัญหาที่ brief ถามถึงได้ถูกต้องอยู่แล้วโดยไม่ต้องแก้
3. `writeInspectionFromPm` (`pm.ts`) — ปิดงาน PM เขียนต่อไปบันทึกตรวจประจำปีอัตโนมัติ (upsert ตาม assetId+ปีงบ) กันกรอกซ้ำสองระบบ

## Priority Issues

**[P0] ปิดงาน PM เป็น "ผ่าน" ได้แม้ติ๊กเช็คลิสต์ไม่ครบสักรายการ** ✅ **แก้แล้ว**
- What: `completePmSchedule` ตั้ง status เป็น done ทันทีไม่เคยอ่าน `checklistItems` เลยว่าติ๊กครบหรือยัง ปุ่ม "ปิดงาน PM" ฝั่ง UI ก็ไม่ได้ผูกกับสถานะติ๊กเลย
- Why it matters: นี่คือระบบตรวจแบบ checklist สำหรับอุปกรณ์ IT โรงพยาบาล จุดประสงค์หลักคือบังคับให้ทำครบทุกขั้น (เช่น UPS self-test) ก่อนหน้านี้ช่างสามารถเลือกงานแล้วกด "ปิดงาน" โดยติ๊ก 0 จาก 7 รายการ แล้วระบบเขียนบันทึกตรวจประจำปีเป็น "ผ่าน" แบบเงียบๆ
- Fix ที่ทำ: เพิ่มเช็คใน `completePmSchedule` — ผลตรวจ "ผ่าน" ต้องติ๊กครบทุกรายการก่อน (server-side บังคับจริง) และเพิ่ม client-side gate ปิดปุ่มไว้ล่วงหน้าพร้อมคำอธิบายที่ `record-result.tsx` ("ไม่ผ่าน" ยังปิดงานได้แม้ติ๊กไม่ครบ เพราะเจอปัญหาระหว่างตรวจแล้วต้องหยุด/ส่งต่อได้จริง)

**[P0] ไม่มีการกันสร้างแผน PM ซ้ำสำหรับเครื่องเดียวกัน** ✅ **แก้แล้ว**
- What: ทั้ง `createPmSchedule` และ `createPmBatch` ไม่เช็คว่าเครื่องนั้นมีแผน PM ค้างอยู่แล้วหรือไม่ก่อนสร้างใหม่ `PmSchedule` ไม่มี unique constraint คลุม assetId เลย
- Why it matters: ตรงกับ pattern เดียวกับที่เจอซ้ำทั้งเซสชัน (site/department/IP/port/ใบซ่อม) — สร้างซ้ำได้เงียบๆ และเมื่อทั้งสองใบถูกปิดงาน จะ upsert `AssetInspection` ตาม (assetId, fiscalYear) เดียวกัน ใบหลังเขียนทับผลใบแรกโดยไม่มีใครรู้
- Fix ที่ทำ: เพิ่มเช็คก่อนสร้างทั้ง `createPmSchedule` (เครื่องเดียว) และ `createPmBatch` (เช็คทั้งชุดก่อนเขียนจริง บอกชื่อเครื่องที่ชนในข้อความ error)

**[P1] ไม่มีทาง "ปิดงานแบบ batch" ทั้งที่สร้างแบบ batch ได้ดี** — ยังไม่แก้ (scope ใหญ่)
- What: `BulkPmModal` เลือกทั้งหมดที่กรองแล้วสร้างพร้อมกันได้ แต่ `RecordResult` ปิดงานได้ทีละเครื่องผ่าน dropdown เดียวที่แสดงงานค้างทั้งระบบ ไม่ scope ตาม batch
- Why it matters: Alex ที่ทำรอบ PM UPS 30 เครื่องต้องเปิดปิดงานทีละเครื่อง 30 รอบ ทั้งที่สร้างพร้อมกันได้ในคลิกเดียว เป็นความไม่สมดุลของ workflow
- Fix แนะนำ: เพิ่ม action "ทำเครื่องหมายครบ/ปิดงานทั้งชุด" ที่การ์ด batch หรืออย่างน้อย scope picker ของ `RecordResult` ตาม batch ที่เพิ่งเปิด — **ยกไว้รอบหน้า ต้องออกแบบ UX**

**[P2] Error message ดิบจาก Prisma/Postgres หลุดไปถึงผู้ใช้** — ยังไม่แก้ (scope กว้างกว่าแค่ PM)
- What: ทุก catch block ใน `pm.ts` คืน `(e as Error).message` ตรงๆ ไม่แปลเป็นภาษาไทย
- Why it matters: ข้อความ error ภาษาอังกฤษที่มาจาก schema ("Unique constraint failed on...") งงสำหรับผู้ใช้ที่ไม่ใช่สายเทคนิค
- Fix แนะนำ: แม็พ Prisma error code (P2002, P2025 ฯลฯ) เป็นข้อความไทยก่อนคืน — **เป็น pattern ที่ซ้ำทั่วทั้งระบบ ไม่ใช่แค่ PM ควรทำเป็นรอบแยก**

**[P3] `maxPmSeq`/`maxBatchSeq` อ่านทั้งตารางทุกครั้งที่สร้าง** — ยังไม่แก้ (ยังไม่กระทบที่ปริมาณข้อมูลปัจจุบัน)

## Persona Red Flags

**Alex (ทำรอบ PM แบบ batch):** สร้างรอบ 30 เครื่องลื่นไหลดี (bulk picker) แต่ปิดงานต้องเลือกทีละเครื่องจาก dropdown รวมทั้งระบบ 30 รอบ (P1); สร้างรอบเดิมซ้ำเดือนถัดไปก่อนปิดรอบนี้จบจะโดนกันซ้ำแล้ว (แก้ P0 แล้ว)
**Riley (stress-tester):** ทดสอบตรงเป้า 2 จุด — (a) สร้างแผน PM ซ้ำสำหรับเครื่องเดียวกัน เดิมสำเร็จเงียบๆ ไม่มี error (แก้แล้ว) (b) ติ๊กเช็คลิสต์ 0 จาก N แล้วกดปิดงาน เดิมสำเร็จและบันทึก "ผ่าน" ลงประวัติตรวจประจำปีเงียบๆ (แก้แล้ว) (c) กดส่งซ้ำ (double-submit) การสร้าง PM — มี retry loop กัน `pmNo` ชนอยู่แล้ว จัดการได้ดี ไม่ใช่ปัญหา

## Minor Observations

- `record-result.tsx`: ผลตรวจ default เป็น "ผ่าน" ทุกครั้งที่เลือกงานใหม่ แม้กำลังดูงานที่ยังทำไม่เสร็จ — รวมกับช่องโหว่เช็คลิสต์เดิม (แก้แล้ว) เพิ่มความเสี่ยงบันทึก "ผ่าน" ผิดโดยไม่ตั้งใจ
- `pm/labels/page.tsx` มี `PM_CATEGORY_CODES` แยกต่างหากจาก `PM_TYPES` ใน `pm-types.ts` — สองรายการนี้ syncไม่กันเอง (เช่น UPS/TV อยู่ใน PM_TYPES แต่ไม่อยู่ในรายการป้าย) เสี่ยง drift ในอนาคต

## Questions to Consider

- "ปิดงาน PM" ควรกดได้ตอน 0/N รายการติ๊กจริงไหม หรือควรบังคับครบ 100% เสมอ (ซึ่งตอนนี้แก้แล้วสำหรับผล "ผ่าน") — ต้องการ override แบบมีเหตุผลบังคับสำหรับ "ไม่ผ่าน" ด้วยไหม (ตอนนี้ปิดได้โดยไม่ต้องมีหมายเหตุ)?
- อุปกรณ์เครื่องเดียวควรมีแผน PM คนละประเภทซ้อนกันพร้อมกันได้ไหม (เช่น PM ทั่วไป + PM เฉพาะทาง) — การกันซ้ำรอบนี้บล็อกทุกกรณีที่ยังไม่ done ไม่แยกตามประเภทงาน ถ้าต้องการแยกประเภทต้องปรับเงื่อนไขเพิ่ม
- ทำไม batch creation ถึงมี "เลือกทั้งหมดที่กรอง" แต่ completion ไม่มี "ปิดทั้งหมดที่เลือก" คู่กัน — เป็นแค่ยังไม่ได้ทำ หรือมีเหตุผลว่าการปิดงานต้องทำทีละเครื่องเสมอ (เพราะแต่ละเครื่องผลตรวจต่างกันได้จริง)?
