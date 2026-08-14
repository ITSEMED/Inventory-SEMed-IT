---
target: Loan-request (public form)
p0_count: 1
p1_count: 2
p2_count: 1
timestamp: 2026-08-14T13-51-43Z
slug: src-app-loan-request-loan-request-form-tsx
---
Method: dual-agent (A: a9091b6715363b84b · B: a46ef6454c6787ad3)

## Design Health Score

เฉลี่ยรวม 3.0/4

## Design Specificity Verdict

**LLM assessment (A):** ฟอร์มนี้สร้างจาก pattern เดียวกับ `report-issue`/`procurement-request` (honeypot, rate-limit, track token, unsaved-changes guard) และงาน a11y/transaction ทำได้ดีกว่าค่าเฉลี่ย — โดยเฉพาะ `assetHasLoanConflict` ใน Serializable transaction เป็นจุดแข็งที่ทำถูกต้องเชิงเทคนิคจริง แต่ฟอร์มนี้ต่างจากฟอร์มพี่น้องตรงที่เป็น "หลายมิติ" (เลือกได้ถึง 10 เครื่อง/ครั้ง) ในขณะที่ rate-limit ยังใช้สมมติฐาน "1 การกระทำ = 1 แถวข้อมูล" แบบเดิม

**Deterministic scan (B):** ยืนยันว่า rate-limit/honeypot/getClientIp เหมือนกันทุกจุดกับ report-issue และ procurement-request เป๊ะ (ไม่ใช่ divergence) conflict-guard ทำถูกต้องเชิง concurrency จริง (Serializable transaction + retry) — พบเพิ่มว่าไม่เช็ค startDate ย้อนหลัง

ทั้งสอง assessment ยืนยันตรงกันว่า pattern ป้องกันพื้นฐาน (rate-limit ตัวเลข, honeypot) มีครบเหมือนฟอร์มพี่น้อง — จุดต่างคือ "หน่วยนับ" ของ rate-limit ที่ A ระบุว่าผิดเพราะฟอร์มนี้เป็น multi-select

## Overall Impression

จุดที่สร้างช่องโหว่จริงในฟอร์มนี้ไม่ใช่การขาด pattern ป้องกัน (มีครบ) แต่เป็นการ copy pattern จากฟอร์ม "1 การกระทำ = 1 แถว" มาใช้กับฟอร์มที่เป็น "1 การกระทำ = สูงสุด 10 แถว" โดยไม่ปรับหน่วยนับ — เป็นบั๊กเชิงออกแบบที่ subtle กว่าการลืมใส่ป้องกันไปเลย

## What's Working

1. Conflict guard ถูกต้องเชิง concurrency จริง — `assetHasLoanConflict` ใน Serializable transaction ป้องกัน race แบบสองคำขอแซงกันได้จริง
2. Honeypot + IP rate-limit ครบเหมือนฟอร์มพี่น้อง
3. A11y wiring แน่น — `Field`/`useFieldControl`, โฟกัสไปหัวข้อผลลัพธ์ตอนสำเร็จ, scroll ไปช่อง error แรก
4. แยก transaction ต่อเครื่อง (`createSingleLoan`) — เครื่องหนึ่งชนคิวไม่ล้มทั้งคำขอ
5. แสดงสถานะ "ติดจองถึงวันที่" บนการ์ดเลือกอุปกรณ์ตั้งแต่ตอนเลือก ไม่ใช่มาเจอตอน submit

## Priority Issues

**[P0] Rate-limit นับผิดหน่วย — ฟอร์มเองล็อกผู้ใช้ที่ทำถูกต้อง** ✅ **แก้แล้ว**
- What: เพดานคือ "5 แถวในตาราง assetLoan" แต่ฟอร์มเลือกได้ถึง 10 เครื่อง/ครั้ง — 1 submission ที่ถูกต้อง 100% (เช่น ยืม notebook+adapter+mouse 6 ชิ้น) ก็สร้าง 6 แถวไปแล้ว เกินเพดานตั้งแต่ครั้งแรก
- Why it matters: ในบริบทโรงพยาบาลที่เครื่องในไซต์เดียวกันมักออกอินเทอร์เน็ตผ่าน NAT/proxy กลาง คนแรกที่ยืม 5 เครื่องพอ ก็ปิดโอกาสคนถัดไปในตึกเดียวกันไม่ให้ยืมอะไรเลย 10 นาที
- Fix ที่ทำ: เปลี่ยนมานับ distinct `requestGroupToken` (จำนวนครั้งที่ยิง POST) แทนจำนวนแถว `assetLoan` ที่ถูก insert

**[P1] อุปกรณ์ที่ถูกตัดออกเพราะ status เปลี่ยนตอน submit หายไปเงียบๆ** ✅ **แก้แล้ว**
- What: เครื่องที่ผู้ใช้เลือกไว้แต่ถูกเปลี่ยนสถานะ (ส่งซ่อม/ปิด isLoanable) ระหว่างกรอกฟอร์ม จะหายจากทั้ง `created` และ `skipped` โดยไม่มีคำอธิบายใดๆ — silent data loss ในมุมผู้ใช้
- Fix ที่ทำ: รวม asset ที่ถูกกรองออกเพราะ status เข้า `skipped[]` พร้อม `reason` แยกจากกรณี "ติดจอง" (เพิ่มฟิลด์ `reason` ต่อรายการ อัปเดต UI แสดงเหตุผลต่อเครื่องแทนข้อความรวมเดียว)

**[P1] ไม่มีการแจ้งเตือน IT ทันทีเมื่อมีคำขอใหม่** ✅ **แก้แล้ว**
- What: `report-issue`/`procurement-request` ยิง Discord webhook ทันทีที่มีคำร้องใหม่ แต่ `loan-request` ไม่มีเลย — คำขอนอนเงียบจนกว่า IT จะบังเอิญเปิดหน้า `/loans` เอง
- Why it matters: การยืมมักเร่งด่วนกว่าคำร้องแจ้งซ่อมทั่วไป (จะใช้พรุ่งนี้เช้า) ถ้า IT ไม่รู้จนสาย คำขออาจพลาดกำหนดการของผู้ยืม
- Fix ที่ทำ: เพิ่ม `postDiscord` ตาม pattern เดียวกับ procurement-request (ไม่ใส่ trackToken/ข้อมูลอ่อนไหวในข้อความ ตามเหตุผลเดียวกับที่ report-issue จงใจไม่ใส่)

**[P2] DatePicker ไม่กัน "วันคืนก่อนวันยืม" หรือ "วันในอดีต" ที่ระดับ UI** ✅ **แก้แล้ว**
- What: ไม่มี `min`/`max` prop ทั้งคู่ ทั้งที่ `DatePicker` รองรับอยู่แล้วและ `procurement-request-form.tsx` ใช้ `min=` จริงเป็นตัวอย่าง
- Fix ที่ทำ: เพิ่ม `min={todayISO()}` ที่ startDate, `min={startDate || todayISO()}` ที่ endDate ทั้ง client (DatePicker) และ server (เพิ่มเช็ค startDate ไม่ใช่วันในอดีต) พร้อมเพิ่มเช็ค `endDate < startDate` ในฟังก์ชัน `validate()` ฝั่ง client ให้ตรงกับ server

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[Minor]** Upload ลายเซ็นล้มเหลวถูก swallow เงียบๆ — ผู้ใช้เซ็นแล้วแต่ไม่รู้ว่าเก็บไม่สำเร็จ เป็น pattern เดียวกับ report-issue (ไม่ unique กับฟอร์มนี้)
- **[Minor]** ไม่มี `maxLength` สำหรับ `borrowerName`/`borrowerSurname` ฝั่ง client/server — ใส่เกิน DB VarChar(100) จะได้ generic 500 error
- **[Minor]** Loop สร้างใบยืมทีละเครื่องแบบ sequential await — เลือก 10 เครื่องพร้อมกันอาจ submit ช้าสังเกตได้

## Persona Red Flags

**Riley (ยืมเยอะ/ทีมงาน event):** เดิมโดนผลกระทบตรงจาก rate-limit ผิดหน่วยมากที่สุด (แก้แล้ว)
**Casey (มือถือ หน้างานเร่งรีบ):** เดิมเสี่ยงสูงสุดที่จะโดน false-positive จาก WiFi กลางโรงพยาบาล (แก้แล้ว)
**Sam (ผู้ใช้ระแวง):** เดิมไม่มีสัญญาณยืนยันว่า IT เห็นคำขอแล้ว (แก้แล้ว — มี Discord notify แล้ว)
**Alex (ผู้ใช้ใหม่):** เดิมเจอ error รวมเป็น comma-string ถ้าเลือกวันคืนก่อนวันยืม (บรรเทาแล้ว — ตอนนี้กันตั้งแต่ DatePicker/client validate ก่อนถึง server)

## Questions to Consider

- Business rule "ยืมข้ามคืนไม่ได้ถ้าวันคืนตรงกับวันเริ่มยืมของคนถัดไป" (จาก `hasLoanConflict`) เป็นกฎที่ต้องการจริงหรือเป็นผลข้างเคียงจากการ implement แบบง่ายสุด?
- ควรมีเพดานระยะเวลายืมสูงสุดไหม (ตอนนี้ยืม 2 ปีก็ผ่าน validation ได้ ปล่อยให้ IT staff เป็นด่านตรวจเองตอนอนุมัติ)?
