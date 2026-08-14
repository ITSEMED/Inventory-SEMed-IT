---
target: Procurement (คำขอเบิก/จัดซื้อ)
p1_count: 3
p2_count: 2
p3_count: 2
timestamp: 2026-08-14T13-50-40Z
slug: src-lib-actions-procurement-requests-ts
---
Method: dual-agent (A: ab731492901de9a08 · B: adbd58b3a7e8cdfe0)

## Design Health Score

เฉลี่ยรวม ~3.2/4 — สูงกว่าค่าเฉลี่ยของระบบชัดเจน แต่มีช่องโหว่เชิงลึก 2 จุดที่ยังไม่เคยถูกแตะ

## Design Specificity Verdict

**LLM assessment (A):** โมดูลนี้ "รู้ตัวเองดีที่สุด" ในระบบ — คอมเมนต์พูดถึงบั๊กที่เคยเจอและวิธีแก้ละเอียด (`procurement-flow.ts` ทั้งไฟล์เกิดมาเพื่อแก้บั๊ก `verified_at`/`approved_at` ว่างเปล่า) แต่ยังมี "หนี้เก่าที่ยังไม่จบ" 2 จุดใหญ่: การ track `issuedQty` แบบ read-then-write ไม่มี transaction/lock ครอบ และ action `markOrdered` ที่กลายเป็นโค้ดตายซ้ำรอยเดิมกับ `verifyRequest`/`approveRequest` ที่เพิ่งถูกลบไป

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — auth-gate ครบ 12/13 mutation (ตัวที่ 13 ใช้ requireAuth ถูกแล้ว), rate-limit/honeypot mirror report-issue เป๊ะ, atomic stock decrement ถูกต้อง (`atomicDecrementOnHand`) แต่ยืนยันตรงกับ A ว่า `rejectRequest`/`cancelRequest` ไม่มี status-transition guard และ `markOrdered` รอสถานะ `"approved"` ที่ grep ยืนยันว่า 0 call site เขียนถึงเลย

ทั้งสอง assessment ชี้ไปจุดเดียวกันโดยไม่เห็นผลกัน — สัญญาณหนักแน่นว่าเป็นบั๊กจริง

## Overall Impression

จุดแข็งของโมดูลนี้คือความตั้งใจแก้บั๊กซ้ำๆ ที่บันทึกไว้ในคอมเมนต์ (progress นับเป็น "ชิ้น" ไม่ใช่ "รายการ" เพราะนับรายการโกหกผู้ใช้ได้, แยก "ค้างเพราะรอ IT" กับ "ค้างเพราะรอร้าน") แต่จุดอ่อนที่พบคือ business-logic guard ที่ยังไม่ครบ — status ปิดแล้ว (issued) ยังตีกลับ/ยกเลิกซ้ำได้ และ lost-update race ที่ `issuedQty`

## What's Working

1. Rate-limit + honeypot ฝั่ง public mirror `report-issue` ครบทุกจุด (getClientIp ขวาสุด, 5 ครั้ง/10 นาที)
2. Idempotent asset creation ในโหมด `direct_asset` — เช็ค `item.createdAssetId && issuedQty===0` ก่อนสร้างเครื่องซ้ำ
3. Stock decrement เป็น atomic transaction จริง (`atomicDecrementOnHand`)
4. แยก "ค้างเพราะรอ IT กด" กับ "ค้างเพราะรอร้านส่งของ" ชัดเจนทั้ง data model และ UI
5. `nextSeq()` มี retry loop กัน P2002 ทั้ง internal action และ public route

## Priority Issues

**[P1] `rejectRequest`/`cancelRequest` ไม่มี status-transition guard** ✅ **แก้แล้ว**
- What: ทั้งคู่ไม่เช็ค `req.status` ก่อน update ต่างจาก `setProcStatus`/`addRequestItem` ในไฟล์เดียวกันที่มี guard — ตีกลับ/ยกเลิกใบที่ `issued` แล้วได้ ทำให้ `ProcurementRequest.status="cancelled"` ขัดกับ `ProcurementRequestItem.status="issued"` ของรายการข้างในที่ของออกไปแล้วจริง
- Fix ที่ทำ: เพิ่ม guard เดียวกับ `setProcStatus` (`["issued","rejected","cancelled"].includes(status)` → ปฏิเสธ) ในทั้งสองฟังก์ชัน

**[P1] Race condition ที่ `issueRequestItem()` — `issuedQty` เป็น lost update** ✅ **แก้แล้ว**
- What: อ่าน `item.issuedQty` มาคำนวณ `remaining` แล้วเขียนกลับแยกจากการตัดสต็อก (ซึ่ง atomic แล้ว) ไม่มี lock คั่นกลาง — สองคนเปิดใบเดียวกันพร้อมกันตัดสต็อกจริง 2 ครั้ง แต่ `issuedQty` เขียนทับกัน (ไม่ใช่ผลรวม)
- Why it matters: dashboard "ค้างจ่าย N ชิ้น" นับผิดจากที่ตัดจริง ในโหมด direct_asset อาจสร้าง Asset ซ้ำสองตัวสำหรับของชิ้นเดียว
- Fix ที่ทำ: เปลี่ยนเป็น `updateMany({where:{id,issuedQty: item.issuedQty}})` optimistic lock — ถ้าชนกัน (count=0) คืน error บอกให้รีเฟรช

**[P1] `markOrdered()` เป็นโค้ดตาย — รอสถานะที่ไม่มีทางเกิด** ✅ **แก้ guard แล้ว (ยังไม่ wire เข้า UI)**
- What: guard เช็ค `req.status !== "approved"` แต่ `approveRequest()` ที่เคยเขียนสถานะนี้ถูกลบทิ้งไปแล้ว (grep ยืนยัน 0 call site เขียน `"approved"`) ทำให้ปฏิเสธทุกการเรียกเสมอ และไม่มี UI ไหนเรียกฟังก์ชันนี้เลย
- Fix ที่ทำ: เปลี่ยนเงื่อนไขเป็น `req.status !== "verified"` ให้ตรงกับ flow จริง (`requested → verified → ordered`) — **ยังไม่ได้สร้าง UI ฟอร์มกรอกเลข PO** เพราะเป็นงาน UI ใหม่ที่ใหญ่กว่าขอบเขต bug-fix รอบนี้ (ต้องคุยก่อนว่าทีมยังต้องการ track เลข PO ในระบบหรือไม่ — ดู Questions)

**[P2] ไม่มี upper bound ของ "จำนวน" ต่อรายการ** ✅ **แก้แล้ว**
- What: `validateItems()` เช็คแค่ `quantity >= 1` ไม่มีเพดานบน ทั้งฝั่ง internal และ public — ส่ง 1,000,000 ชิ้นได้ โผล่ตรงใน Discord webhook ทันที
- Fix ที่ทำ: เพิ่มเพดาน 999 ชิ้น/รายการ ทั้ง `validateItems()` (internal) และ public route

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[P2]** ไม่มี idempotency guard กันส่งคำขอ public ซ้ำโดยไม่ตั้งใจ (network timeout แล้วกดซ้ำ) — rate-limit ไม่ช่วยเคสนี้เพราะออกแบบมากันสแปมไม่ใช่กัน duplicate submission ที่ตั้งใจส่งครั้งเดียว
- **[P3]** Enum ค่าตาย (`approved`/`received`) ยังฝังอยู่ในหลาย UI component — รอ verify ว่าไม่มีแถวเก่าติดสถานะนี้ในฐานข้อมูลจริงก่อนลบ
- **[P3]** `setProcStatus` อนุญาต IT set สถานะย้อนกลับ/ข้ามขั้นได้อิสระไม่มี confirm — ไม่ critical เพราะข้อมูลไม่พังจริง (idempotent) แต่กดพลาดง่าย

## Persona Red Flags

**Alex (เจ้าหน้าที่ผลัดเปลี่ยน):** เดิมเปิดใบที่เพื่อนร่วมงานจ่ายพร้อมกันเห็นตัวเลขผิด (แก้แล้ว)
**Riley (จัดซื้อ):** หาปุ่มบันทึกเลข PO ไม่เจอเพราะไม่เคย wire เข้า UI (ยังไม่แก้ — ต้องตัดสินใจ product ก่อนสร้าง UI ใหม่)
**Casey (หัวหน้า IT ดูแลงบ):** เดิมเชื่อตัวเลข "ค้างจ่าย" ที่คลาดเคลื่อนจาก race (แก้แล้ว)

## Questions to Consider

- `markOrdered` ควรถูก wire เข้า UI จริง (เพิ่มฟอร์มกรอกเลข PO) หรือควรลบทิ้งไปเลยถ้าทีมตัดสินใจว่าไม่ต้องการ track เลข PO ในระบบอีกต่อไป?
- ค่า enum ตาย (`approved`/`received`) ต้องรอ migration ข้อมูลเก่าจริงไหม หรือตรวจแล้วว่าไม่มีแถวไหนติดค้างสถานะนี้?
- ความถี่ที่ 2 คนเปิดใบเดียวกันพร้อมกันจริงมีแค่ไหนในทางปฏิบัติ — ถ้าน้อยมาก optimistic lock ที่เพิ่งเพิ่มก็เพียงพอแล้วโดยไม่ต้องทำอะไรเพิ่ม
