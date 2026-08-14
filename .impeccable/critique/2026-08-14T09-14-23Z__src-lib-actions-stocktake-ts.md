---
target: Stocktake (นับสต็อกจริง)
p0_count: 2
p1_count: 2
p2_count: 2
p3_count: 1
timestamp: 2026-08-14T09-14-23Z
slug: src-lib-actions-stocktake-ts
---
Method: dual-agent (A: aa0eeee44f5513e91 · B: aa337a61bd9640cc3)

## Design Health Score

Average ≈ 3.2/4 (Good) — สูงกว่าค่าเฉลี่ยของเซสชันนี้มาก แต่มีช่องโหว่ workflow ระดับองค์กรที่ร้ายแรงซ่อนอยู่

## Design Specificity Verdict

**LLM assessment (A):** โค้ดคุณภาพสูงกว่าค่าเฉลี่ยของโปรเจกต์ในแง่ comment อธิบาย "ทำไม" (TOCTOU guard ใน `confirmLocationUpdate`, เหตุผลใช้ callback-form transaction เพราะ timeout, เหตุผล dedupe แถว mismatch) — เห็นชัดว่าคนเขียนคิดเคส concurrency มาบ้างแล้ว แต่มีช่องโหว่ระดับ workflow ที่สำคัญกว่าที่เขียน comment ไว้: `openSession()` ไม่มีการกันเปิดสองรอบซ้อนกัน และ `closeSession()` เป็น one-way door ที่ไม่มีทาง reopen

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริงและตรงกับ A แบบเป๊ะ — พบ TOCTOU concrete 2 จุด เทียบกับ pattern ที่ถูกต้องของ `atomicDecrementOnHand` ใน stock.ts: `confirmLocationUpdate` เช็ค `locationConfirmed` นอก transaction (ไม่มี row lock) และ `closeSession` เช็ค `status !== "open"` นอก transaction แล้ว update ไม่มี `WHERE status:"open"` กำกับ — auth-gate ครบทุกจุด (5/5), tsc/detector สะอาด

ทั้งสอง assessment ชี้ไปจุดเดียวกันโดยไม่เห็นผลกัน (TOCTOU 2 จุด + missing open-session guard) — สัญญาณหนักแน่นว่าเป็นบั๊กจริง

## Overall Impression

Stocktake เป็นฟีเจอร์ใหม่ล่าสุดที่มี craft สูง (append-only scans, previousLocation snapshot guard, dedupe mismatch ล่าสุดต่อเครื่องพร้อมกฎพิเศษ) แต่พลาดจุดเดียวกับที่ระบบนี้เจอซ้ำๆ ทั้งเซสชัน — รู้ปัญหา concurrency แล้วแก้บางจุด (เช่น previousLocation guard) แต่ไม่ครบทุกจุดที่มีความเสี่ยงเดียวกัน (`openSession`/`closeSession`/double-confirm)

## What's Working

1. `recordScan` เป็นจุดบรรจบเดียวของ scan/list ใช้ `resolveScan()` ร่วมกับหน้า `/scan` — กัน logic จับคู่รหัสเพี้ยนกันคนละทาง
2. TOCTOU guard ใน `confirmLocationUpdate` เทียบ `previousLocation` snapshot ก่อนเขียนทับ — ป้องกันเขียนทับข้อมูลที่ถูกต้องอยู่แล้วด้วยค่าเก่า
3. `closeSession` ใช้ callback-form transaction พร้อม timeout 60s พร้อมคอมเมนต์อธิบายเหตุผล (~900 เครื่อง)
4. `getDiscrepancies` dedupe แถว mismatch ล่าสุดต่อเครื่องพร้อมกฎ "ถ้ามีแถวยืนยันแล้วให้ยึดไว้เสมอ"
5. Append-only `stocktake_scans` เก็บหลักฐานทุกครั้งที่นับ ตรงกับ Business Rule 8 (ISO annual inspection)

## Priority Issues

**[P0] ไม่มี guard กันเปิดหลายรอบตรวจนับซ้อนกัน (`openSession`)** ✅ **แก้แล้ว**
- What: `openSession()` create ทันทีไม่เช็คว่ามี session `status="open"` อยู่แล้วหรือไม่ ทั้งไม่มี DB constraint ด้วย ทั้งที่ comment ในโค้ดเองยืนยันว่า "ทั้งองค์กรต่อรอบเสมอ"
- Why it matters: สองคนเปิดรอบพร้อมกัน (คนละสาขา) จะได้ scan กระจายคนละ session ทำให้ทั้งสองรอบรายงาน "หาไม่เจอ" ผิดพลาดเกือบ 100% ทั้งคู่ — ผู้บริหารเข้าใจผิดเรื่องความครบถ้วนของสต็อกทั้งองค์กร
- Fix ที่ทำ: เช็คมี session เปิดอยู่แล้วก่อน create ครอบด้วย Serializable transaction กัน race ตอนสองคนกดเปิดพร้อมกัน (P2034 → ข้อความแจ้งให้ลองใหม่)

**[P0] `closeSession` เป็น one-way door + ไม่ atomic — ปิดซ้ำได้** ✅ **แก้ atomicity แล้ว (undo ยังไม่มี — เป็นงานแยก)**
- What: เช็ค `status !== "open"` นอก transaction แล้ว update สถานะท้ายสุดไม่มี `WHERE status:"open"` กำกับ — สองคนกดปิดพร้อมกันผ่านเช็คทั้งคู่ วิ่ง transaction 60 วิซ้ำสองรอบ (audit log ซ้ำ)
- Why it matters: ปิดรอบเขียนทับ `AssetInspection` ของปีนั้นทันที (หลักฐาน ISO) — ถ้าปิดผิดจังหวะ (ปุ่มอยู่ติดปุ่มที่ใช้บ่อยกว่า) ไม่มีทางแก้คืนจาก UI เลย
- Fix ที่ทำ: ย้ายเช็คสถานะเข้าไปเป็นส่วนหนึ่งของ transaction เดียวกัน + `updateMany({where:{status:"open"}})` เป็นเงื่อนไขสุดท้าย ทำให้ double-close ปลอดภัย (คนที่สองได้ error ทันที ไม่ใช่ปิดซ้ำเงียบๆ) — **การเพิ่มปุ่ม "เปิดรอบใหม่" (undo) ยังไม่ทำ เพราะเป็นการตัดสินใจ product ว่าควรอนุญาตหรือไม่ (ดู Questions)**

**[P1] TOCTOU race: `confirmLocationUpdate` double-confirm สร้าง `AssetMovement` ซ้ำได้** ✅ **แก้แล้ว**
- What: เช็ค `scan.locationConfirmed` จาก `findUnique` นอก transaction ไม่มี row lock — กดยืนยันซ้ำสองครั้งไล่กันเร็วๆ (double-click/network retry บนมือถือ) ผ่านเช็คพร้อมกันได้ทั้งคู่
- Why it matters: ได้ `AssetMovement` สองแถวซ้ำสำหรับการย้ายครั้งเดียว ขัด Business Rule 3 (1 movement ต่อ 1 การย้ายจริง)
- Fix ที่ทำ: เปลี่ยนเป็น `updateMany({where:{id,locationConfirmed:false}})` แบบ atomic claim ก่อนสร้าง movement (pattern เดียวกับ `atomicDecrementOnHand`)

**[P1] `confirmLocationUpdate` ไม่เช็คว่า session ยังเปิดอยู่** ✅ **แก้แล้ว**
- What: ต่างจาก `recordScan` ที่เช็ค — เรียก action นี้ตรงๆ (เช่นจาก DevTools) หลังปิดรอบไปแล้วยังเขียน `Asset.location`+`assetMovement` จริงได้
- Fix ที่ทำ: เพิ่มเช็คสถานะ session ภายใน transaction เดียวกันก่อนดำเนินการ

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[P1]** `recordScan` เช็ค session status นอก transaction เช่นกัน — ความเสี่ยงต่ำกว่ามาก (insert-only ไม่กระทบข้อมูลอื่น) ไม่ได้แก้รอบนี้
- **[P2]** cap เดียว (`asset:write`) สำหรับทั้งเปิด/ปิดรอบทั้งองค์กรและสแกนนับรายวัน — ไม่แยกสิทธิ์ "คนคุมรอบ" จาก "คนเดินนับ" เป็นคำถาม product ว่าตั้งใจให้ staff ทั่วไปคุมรอบได้หรือไม่
- **[P2]** `getSessionProgress`/`getDiscrepancies` คำนวณ "expected" จาก status ปัจจุบัน ไม่ snapshot ตอนเปิดรอบ — เครื่องใหม่ที่รับเข้าระหว่างรอบจะทำให้ progress % ตกฮวบ เป็นงาน design เพิ่มเติม
- **[P3]** ปุ่ม "ปิดรอบ" กับ "เริ่ม/นับต่อ" อยู่ติดกัน — ควรมี friction เพิ่ม (เช่น พิมพ์ยืนยัน) เพราะกดผิดกู้คืนไม่ได้ ไม่ได้แก้ UI รอบนี้เพราะเป็นการตัดสินใจ UX

## Persona Red Flags

**Riley (คนเดินนับหน้างานจริง):** เดิมเจอ TOCTOU ปิดรอบระหว่างสแกน งานที่ทำไปหายไปเงียบๆ (บรรเทาแล้ว — closeSession atomic ตอนนี้)
**Jordan (ผู้จัดการหลายสาขา):** เดิมชนกับเปิดหลายรอบซ้อน (แก้แล้ว)
**Casey (ผู้ดูแล ISO):** เดิมพึ่งพา `AssetInspection` เป็นหลักฐาน compliance ที่ปิดผิดแล้วเขียนทับถาวร — atomicity แก้แล้วแต่ undo ยังไม่มี (ยังต้องระวังตอนกดปิดจริง)

## Questions to Consider

- ถ้าปิดรอบผิด กระบวนการแก้ไขที่ตั้งใจไว้คืออะไร — แก้ผ่าน DB ตรงๆ โดยแอดมิน หรือควรมีปุ่ม "เปิดรอบใหม่อีกครั้ง" ในสถานะพิเศษ? (ยังไม่ implement เพราะเป็นการตัดสินใจ product)
- ทำไม `closeSession`/`openSession` ใช้ capability เดียวกับการนับสต็อกรายวัน (`asset:write`) — ตั้งใจให้ staff ทั่วไปคุมรอบทั้งองค์กรได้จริงหรือไม่?
