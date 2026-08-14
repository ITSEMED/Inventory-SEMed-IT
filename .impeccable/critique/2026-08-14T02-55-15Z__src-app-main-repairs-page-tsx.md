---
target: Repairs (core workflow)
total_score: 26
max_score: 36
na_heuristics: 10
p0_count: 1
p1_count: 1
timestamp: 2026-08-14T02-55-15Z
slug: src-app-main-repairs-page-tsx
---
Method: dual-agent (A: ab28eb7ae61a1498d · B: a1245bb1cbbfaef6b)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | สถานะ/stepper ชัด แต่ step "รอส่ง" ไม่เคยเกิดขึ้นจริง (ดู P2) |
| 2 | Match System / Real World | 4 | Vocabulary/บอร์ดกลุ่มร้านซ่อมตรงกับวิธีคิดของทีมจริง |
| 3 | User Control and Freedom | 3 | ยกเลิกทำได้/reversible แต่ไม่มี undo หลังรับคืนสำเร็จ |
| 4 | Consistency and Standards | 3 | Label ศูนย์กลางดี แต่ confirm-cancel dialog ก็อปสองที่ (แก้แล้ว) |
| 5 | Error Prevention | 2 | ไม่มีการกันเปิดใบซ่อมทั้งเครื่องซ้ำ (แก้แล้ว); ผลการซ่อมบังคับแค่ฝั่ง client |
| 6 | Recognition Rather Than Recall | 3 | Chip + บอร์ดร้านซ่อมช่วยลด recall แต่ผลการซ่อม/vocab ไม่โชว์ก่อนเปิดใบ |
| 7 | Flexibility and Efficiency | 2 | ไม่มี keyboard shortcut เลย ทั้งที่เปิดหน้านี้วันละหลายสิบครั้ง — "รับคืน" กรณีปกติยังต้องกรอกฟอร์ม 9 ช่องทุกครั้ง |
| 8 | Aesthetic and Minimalist Design | 3 | หนาแน่นแต่มีจุดประสงค์ชัด glow/beam ตกแต่งหัวหน้าเพจอาจเกินจำเป็นสำหรับหน้าที่เปิดบ่อย |
| 9 | Error Recovery | 3 | Toast เจาะจง บอก partial-failure count ตรงไปตรงมา |
| 10 | Help and Documentation | n/a | เครื่องมือ IT-only ภายใน ไม่คาดหวัง help system |

**Total: 26/36 (Good — 72%)**

## Design Specificity Verdict

**LLM assessment:** ไม่ใช่ ticket tracker ทั่วไป — ใบซ่อมชิ้นส่วนที่ไม่กระทบสถานะเครื่องหลัก, ฟอร์มแบต UPS/หมึกปริ้นเตอร์ที่โผล่ตามหมวดอุปกรณ์, ลายเซ็นรับ-ส่ง, เบอร์ติดต่อร้านฝังในหน้าเดียว, และบอร์ด "ของค้างที่ร้านไหนบ้าง" ล้วนเป็นความต้องการเฉพาะงานจริงที่เครื่องมือทั่วไปไม่คิดจะสร้าง

**Deterministic scan:** สแกน `repairs/` ทั้งหมด — 2 findings ทั้งคู่เป็น pattern ที่ยืนยันแล้วว่าเป็น false positive (calendar-legend, repair-timeline ที่ลดเป็น border-l-2 แล้วในรอบ audit ก่อนหน้า)

## Overall Impression

จุดแข็งสุดคือความเข้าใจ workflow จริงลึกมาก (บอร์ดร้านซ่อม, single-source label) แต่จุดอ่อนคือ pattern เดียวกับที่เจอซ้ำทั้งเซสชัน — ไม่มีการกันเปิดใบซ่อมซ้ำสำหรับเครื่องเดียวกัน และสำหรับหน้าที่เปิดบ่อยที่สุดในระบบ กลับไม่มี accelerator ใดๆ เลยสำหรับ power user

## What's Working

1. `src/components/repairs/repair-active-table.tsx` (`groupVendorHoldings`) — บอร์ดกลุ่มตามร้านซ่อมตอบคำถามที่ทีมถามทุกวันจริง ("ตอนนี้อะไรค้างอยู่ร้านไหน")
2. `src/lib/repair-status.ts` — แหล่งเดียวของ label/สถานะ คอมเมนต์ระบุชัดว่าแทนที่ของเดิมที่กระจาย 7+ จุด
3. `src/lib/actions/repairs.ts` (`resolveVendorId`) — resolve ชื่อร้าน→vendorId ที่ server ทุก write path กันคะแนนผู้ขายเพี้ยนจากชื่อสะกดต่าง

## Priority Issues

**[P0] ไม่มีการกันเปิดใบซ่อม "ทั้งเครื่อง" ซ้ำสำหรับเครื่องเดียวกัน** ✅ **แก้แล้ว**
- What: `openRepair` สร้างใบซ่อมใหม่โดยไม่เช็คว่าเครื่องนั้นมีใบซ่อมทั้งเครื่องเปิดอยู่แล้วหรือไม่
- Why it matters: สองคนเปิดพร้อมกัน (หรือกดซ้ำจาก 2 แท็บ) ได้ใบซ่อม 2 ใบสำหรับเครื่องเดียว ทำให้นับค่าใช้จ่าย/บอร์ดของค้างที่ร้านเพี้ยนเป็น 2 เท่า และไม่รู้ใบไหนคือใบจริง
- Fix ที่ทำ: เช็คก่อนสร้างใบใหม่ — บล็อกเฉพาะกรณี "ทั้งเครื่อง" ซ้ำ (asset.status เป็น repair อยู่แล้ว) ไม่บล็อกกรณีส่งเฉพาะชิ้นส่วนหลายชิ้นพร้อมกัน (ยังทำได้ตามปกติ เพราะเครื่องยังอยู่ ไม่ใช่ของซ้ำจริง)

**[P1] ไม่มี keyboard/accelerator ใดๆ เลยสำหรับหน้าที่เปิดวันละหลายสิบครั้ง** — ยังไม่แก้ (scope ใหญ่ ต้องออกแบบ "quick receive" ก่อน)
- Fix แนะนำ: เพิ่ม one-click "รับคืนแบบด่วน" สำหรับ 90% ของเคส (ไม่มีค่าใช้จ่ายเพิ่ม/ซ่อมสำเร็จ) แทนฟอร์ม 9 ช่องเต็มทุกครั้ง
- Suggested command: `/impeccable shape` (ออกแบบ flow ก่อน)

**[P2] Status "รอส่ง" (open) มีอยู่ในระบบแต่ไม่เคยเกิดขึ้นจริง** — ยังไม่แก้ (ต้องตัดสินใจเชิงผลิตภัณฑ์)
- What: `openRepair` สร้างใบซ่อมเป็น `status: "in_progress"` เสมอ ไม่มี code path ไหนที่ปล่อยให้ค้างที่ `open`
- Why it matters: ผู้ใช้ที่เรียนรู้ mental model "รอส่ง = ยังไม่ได้ส่งร้าน" จะไม่เคยเห็นสถานะนี้เกิดขึ้นจริง stepper สัญญา 4 ขั้นแต่ 2 ขั้นแรก "เสร็จ" ทันทีเสมอ
- Fix แนะนำ: ตัดสินใจว่าจะสร้าง intake-queue state จริง หรือยุบ enum/stepper ให้เหลือเฉพาะสถานะที่เกิดขึ้นจริง — ต้องคุยกับทีม IT ก่อนว่าต้องการ workflow แบบไหนจริงๆ

**[P3] Confirm-cancel dialog ก็อปโค้ดซ้ำ 2 จุด** ✅ **แก้แล้ว**
- What: `RepairActions` เขียน dialog ยืนยันยกเลิกซ้ำเกือบทุกตัวอักษรใน 2 branch (ใบซ่อมชิ้นส่วน vs ปกติ)
- Fix ที่ทำ: รวมเป็น `CancelRepairDialog` component เดียว เรียกใช้ทั้งสอง branch

## Persona Red Flags

**Alex (power user เปิดหน้านี้วันละหลายสิบครั้ง):** คาดหวังว่ายิ่งใช้บ่อยยิ่งเร็วขึ้น (จำทางลัดได้) แต่ "รับคืน" ซึ่งเป็น action จบงานที่พบบ่อยที่สุด ยังต้นทุนเท่าเดิมทุกครั้ง (ฟอร์ม 9 ช่อง) — เป็นหนี้ heuristic 7 ที่สะสมทุกวัน; ถ้าเจอเครื่องมีใบซ่อมซ้ำ (ก่อนแก้ P0) จะเริ่มไม่เชื่อตัวเลขในบอร์ด แล้วกลับไปใช้ความจำแทน

## Minor Observations

- หน้า hub มี glow/beam ตกแต่งที่ทำงานทุกครั้งที่โหลดหน้า — สำหรับหน้าที่เปิดวันละหลายสิบครั้งอาจเป็นสิ่งรบกวนมากกว่าน่าประทับใจ
- หน้ารายละเอียดใบซ่อมมีปุ่ม "พิมพ์" 2 แบบวางติดกัน (PrintPageButton + ลิงก์ไปหน้า print) ไม่มีความต่างที่มองเห็นได้ว่าใช้ต่างกันยังไง ผู้ใช้ครั้งแรกแยกไม่ออก
- Chip แถวกรองด่วนไม่มีตัวกรองตาม "ผู้ขาย/ร้าน" ทั้งที่เป็นมิติหลักของบอร์ดด้านบน ต้องกดที่บอร์ดแทนซึ่งเป็นรูปแบบ interaction คนละแบบกับแถว chip ข้างล่าง

## Questions to Consider

- ถ้า `RepairStatus.open` ("รอส่ง") ไม่มี code path ไหนสร้างมันขึ้นมาเลย เป็น dead schema หรือมีทางสร้างอีกทาง (bulk import/migration) ที่ไม่มีใครบันทึกไว้?
- Dispatch มอบหมายช่างให้ `RepairRequest` ส่วน hub ติดตาม `RepairTicket` — สอง object คนละ lifecycle เชื่อมกันผ่าน `sourceRequest` เท่านั้น ทีม IT คิดแบบสอง mental model นี้จริงในชีวิตประจำวัน หรือเป็นรอยต่อของ data model ที่หลุดเข้ามาใน IA?
- "รับคืน" เป็น action จบงานที่ถี่ที่สุดในระบบ ทำไมต้นทุนการโต้ตอบ (ฟอร์ม 9 ช่อง) ไม่ลดลงสำหรับเคสปกติเหมือนที่ chip กรองด่วนลดต้นทุนการค้นหาไปแล้ว — งาน audit/compliance บังคับให้ต้องกรอกทุกช่องทุกครั้งจริงไหม หรือปรับได้?
