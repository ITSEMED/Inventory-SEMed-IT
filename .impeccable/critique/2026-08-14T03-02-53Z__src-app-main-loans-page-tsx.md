---
target: Loans (internal queue)
total_score: 29
max_score: 36
na_heuristics: 10
p0_count: 0
p1_count: 1
timestamp: 2026-08-14T03-02-53Z
slug: src-app-main-loans-page-tsx
---
Method: dual-agent (A: ab756e4690df1965d · B: ab7992a6125211fef)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 4 | Tab count + LoanTracker 4 ขั้น + timeAgo ครบ |
| 2 | Match System / Real World | 4 | Custody phase/เกรดสภาพ/เลขที่ปี พ.ศ. ตรงกับงานจริง |
| 3 | User Control and Freedom | 3 | ยกเลิกได้, ต่ออายุไม่ต้องปิด-เปิดใหม่ แต่แก้ผู้ยืม/วัตถุประสงค์หลังสร้างไม่ได้ |
| 4 | Consistency and Standards | 2 | Tab ไม่ sync URL ตาม pattern เดียวกับที่อื่น; approveLoan/cancelLoan ขาด guard ที่จุดอื่นมีครบ (แก้แล้ว) |
| 5 | Error Prevention | 3 | กันจองซ้ำเก่งมาก (Serializable transaction) แต่กันอนุมัติซ้ำไม่มี (แก้แล้ว) |
| 6 | Recognition Rather Than Recall | 3 | Badge จองแสดงในตัวเลือกเครื่อง แต่ไม่ผูกกับวันที่ที่กำลังพิมพ์ |
| 7 | Flexibility and Efficiency | 2 | ไม่มี bulk action, ค้นหาได้แค่ 3 แท็บสถานะ |
| 8 | Aesthetic and Minimalist Design | 4 | ความหนาแน่นเหมาะสม สอดคล้อง design system |
| 9 | Error Recovery | 4 | Toast เจาะจง, บอก partial-failure รายชิ้น |
| 10 | Help and Documentation | n/a | เครื่องมือ IT-only ภายใน |

**Total: 29/36 (Good — 80.6%)**

## Design Specificity Verdict

**LLM assessment:** ไม่ใช่ checkout-tracker ทั่วไป — โมเดล custody แยก phase ส่งมอบ/รับคืน แต่ละ phase มีคนส่ง-รับ/เกรดสภาพ/อุปกรณ์เสริมพร้อมเหตุผลถ้าขาด/ลายเซ็นแยกกัน สะท้อนพิธีการส่งมอบจริง ไม่ใช่ boolean ยืม/คืน ช่องทางคู่ (สาธารณะขอยืม→รอ IT อนุมัติ, IT สร้างตรง→อนุมัติทันที) ตรงกับ workflow จริงของโต๊ะ IT โรงพยาบาล

**Deterministic scan:** สแกน `loans/` ทั้งหมด — 2 findings ทั้งคู่เป็น false positive ที่ยืนยันแล้ว (calendar-legend pattern, broken-image ที่การ์ดมี guard `!a.url` อยู่แล้ว)

## Overall Impression

**จุดแข็งที่โดดเด่นที่สุดในเซสชันนี้**: การกันจองซ้ำ (double-booking) ทำถูกต้องตั้งแต่แรกด้วย Serializable transaction ใน 3 จุดเขียนพร้อมกัน (`createLoanDirect`, `extendLoan`, public intake) ใช้ helper เดียวกันมีเทสต์คุม — เป็นตัวอย่างที่ควรยึดเป็นมาตรฐานสำหรับจุดอื่นในระบบ แต่จุดอ่อนคือ "อนุมัติซ้ำ" (adjacent bug class เดียวกัน) กลับไม่ได้รับการป้องกันแบบเดียวกัน ทั้งที่ฟังก์ชันข้างเคียงในไฟล์เดียวกันมี pattern ป้องกันให้ดูเป็นตัวอย่างอยู่แล้ว

## What's Working

1. `src/lib/actions/loans.ts` + `src/lib/queries/loan-conflicts.ts` — กันจองซ้ำด้วย Serializable transaction ในทุกจุดเขียนจริง (`hasLoanConflict`/`assetHasLoanConflict` แหล่งเดียว มีเทสต์) รวม `requested` เป็น active status ด้วยกันสองคำขอทับกันไม่ได้ตั้งแต่ต้น
2. `loan-custody-dialog.tsx` + `loans.ts:170-249` — audit trail เต็มต่อ phase (คนส่ง-รับ/สภาพ/อุปกรณ์เสริม/ลายเซ็น/รูป) สะท้อนพิธีส่งมอบจริง
3. `LoanStatusTabs` ตั้งค่าเริ่มต้นที่ "รออนุมัติ" — จัดลำดับความสำคัญของคิวงานที่เร่งด่วนที่สุดให้เห็นก่อนถูกต้อง

## Priority Issues

**[P1] อนุมัติใบยืมซ้ำได้ — ไม่มี guard สถานะก่อนเขียน (ต่างจากฟังก์ชันข้างเคียงในไฟล์เดียวกัน)** ✅ **แก้แล้ว**
- What: `approveLoan`/`cancelLoan` (ผ่าน `setStatus`) เช็คแค่ว่าใบยืมมีอยู่จริง ไม่เช็คว่าสถานะปัจจุบันคือ "รออนุมัติ" ก่อนเปลี่ยน ต่างจาก `markLoanPickedUp`/`markLoanReturned` ที่ guard สถานะไว้แล้วทั้งคู่
- Why it matters: สองคนกดอนุมัติใบเดียวกันพร้อมกัน (คนละแท็บ/สองคน) จะสำเร็จทั้งคู่เงียบๆ คนหลังเขียนทับชื่อ/เวลาผู้อนุมัติของคนแรกโดยไม่มี error เตือนใคร
- Fix ที่ทำ: เพิ่มเช็ค `existing.status !== "requested"` ใน `approveLoan` ก่อนเขียน และเพิ่มเช็คใน `setStatus` ว่ายกเลิกได้เฉพาะใบที่ยังไม่รับเครื่อง (`requested`/`approved`)

**[P2] บันทึกชื่อ/เวลาผู้อนุมัติไว้แล้วแต่ไม่เคยแสดงบนจอ — คอมเมนต์อธิบายเหตุผลกลายเป็นเท็จไปแล้ว** ✅ **แก้แล้ว**
- What: `approveLoan` เขียน `approvedByName`/`approvedAt` จริง (คอลัมน์มีอยู่แล้วใน schema) แต่หน้ารายละเอียดใบยืม hardcode `approvedAt: null` พร้อมคอมเมนต์ว่า "ไม่มีคอลัมน์จริงในฐานข้อมูล" ซึ่งไม่จริงแล้ว
- Why it matters: `LoanTracker` ทั้งหน้ามีไว้เพื่อความโปร่งใสของ workflow แต่ขั้น "อนุมัติ" ไม่เคยโชว์ว่าใคร/เมื่อไหร่เลย ทั้งที่ข้อมูลมีอยู่จริงในฐานข้อมูล
- Fix ที่ทำ: ดึง `loan.approvedAt`/`loan.approvedByName` จริงมาใส่ทั้งใน `LoanTrackerData` และ `steps` array (ขั้นที่ 2 ของ tracker) แก้คอมเมนต์ที่ล้าสมัยใน `loan-timeline.ts` ด้วย

**[P2] Badge จองอุปกรณ์ไม่ผูกกับวันที่ที่กำลังกรอกในฟอร์ม** — ยังไม่แก้ (ต้องออกแบบ UI ใหม่)
- What: `LoanDevicePicker` โชว์แค่การจองที่ใกล้ที่สุดครั้งเดียว ไม่รับ startDate/endDate จากฟอร์มมาเทียบสด — เครื่องที่มีการจองครั้งที่สองจะขึ้น "ว่าง" หลอกๆ สำหรับวันหลังจากจองแรกจบ
- Why it matters: ระบบยัง**ป้องกันจองซ้ำจริงได้ที่ server** (ไม่ใช่บั๊กข้อมูล) แต่ผู้ใช้จะกรอกฟอร์มยาวจนจบแล้วเพิ่งรู้ว่าชนกันตอน submit — เสียเวลากรอกฟรี
- Fix แนะนำ: ส่ง start/end date ที่กำลังกรอกเข้าไปให้ picker เทียบสดกับ booking ทั้งหมด ไม่ใช่แค่อันใกล้สุด — **scope ใหญ่พอควร ยกไว้รอบหน้า**

**[P2] Tab สถานะไม่ sync URL ต่างจาก pattern เดียวกันที่ใช้ทั่วแอป** — ยังไม่แก้
- What: `LoanStatusTabs` ยอมรับเองในคอมเมนต์ว่าจงใจไม่ sync URL ตาม `RepairDetailTabs`
- Why it matters: refresh เต็มหน้า/แชร์ลิงก์/กด back เสมอกลับไปแท็บ "รออนุมัติ" เสียบริบทที่กำลังทำงานอยู่ (เช่นดูแท็บ "กำลังยืม")
- Fix แนะนำ: sync กับ URL search param ตาม pattern เดียวกับที่อื่น — **scope กลาง ยกไว้รอบหน้า**

**[P3] ไม่มี bulk action / ค้นหาข้ามแค่ 3 แท็บสถานะ** — ยังไม่แก้ (priority ต่ำ)

## Persona Red Flags

**Alex (power user ใช้ทุกวัน):** เสียตำแหน่งแท็บทุกครั้งที่ refresh เต็มหน้า/เปิดลิงก์แชร์; ไม่มีทาง bulk-clear คำขอวันเดียวกันหลายใบ; ต้องเปิด `/loans/calendar` แยกเพื่อดู booking เต็มของเครื่อง เพราะ badge ในฟอร์มสร้างใบโชว์แค่อันใกล้สุด
**Riley (stress-tester):** ทดสอบเป้าหมายตรง — **การจองซ้ำ (double-booking) ไม่เกิดขึ้นจริง** ยืนยันจากโค้ด Serializable transaction 3 จุด เป็นผลบวกที่ควรเน้น สิ่งที่ Riley เจอจริงคือบั๊กข้างเคียงคนละแบบ: กดอนุมัติซ้ำสองแท็บสำเร็จเงียบๆ (แก้แล้ว) และ badge ว่างหลอกที่ทำให้เสียเวลากรอกฟอร์มก่อนเจอ error ตอน submit

## Minor Observations

- คอมเมนต์ในโค้ดทั่วทั้งไฟล์นี้อธิบาย "ทำไม" ไม่ใช่แค่ "ทำอะไร" — ช่วยรีวิวได้จริง เป็นตัวอย่างที่ดี
- `CreateLoanDialog` ยิง `createLoanDirect` แยกต่อเครื่องแบบขนาน (ไม่ใช่ transaction เดียวรวมทุกเครื่อง) — เป็นการตัดสินใจที่ตั้งใจ มีคอมเมนต์อธิบาย ตรงกับ pattern เดียวกับฟอร์มสาธารณะ ไม่ใช่บั๊ก
- History/Report สอดคล้องกับ hub ทั้ง vocabulary และ badge convention ไม่พบความเบี่ยงเบน

## Questions to Consider

- ถ้าบันทึก `approvedAt`/`approvedByName` ไว้เพื่อให้ใบยืมที่พิมพ์ออกมาโชว์ผู้อนุมัติได้ ทำไมหน้าจอ tracker ถึงไม่เคยโชว์เลย — ลืมทำ หรือตั้งใจซ่อนด้วยเหตุผลที่ไม่มีบันทึกไว้?
- ทั้งฟอร์มสาธารณะและคิวภายในเรียก conflict-check ตัวเดียวกันด้วยความเข้มงวดระดับ transaction จริง — เป็นหลักการออกแบบที่ตั้งใจทำสม่ำเสมอ หรือบังเอิญสร้างที่จุดหนึ่งก่อนแล้วก็อปมาใช้ที่อื่น? ถ้าเป็นแบบแรก ทำไม `approveLoan` ถึงไม่ได้รับวินัยแบบเดียวกับ `markLoanPickedUp`/`markLoanReturned` (ก่อนแก้รอบนี้)?
- Subtitle ของหน้า hub สัญญาไว้ว่า "ทวงคืน" เป็นงานประจำวัน — งานนั้นเกิดขึ้นจริงที่ไหน มีระบบเตือนสำหรับใบที่เลย endDate ไปแล้วไหม หรือทีมต้องจำเช็ค stat tile เอง?
