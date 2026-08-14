---
target: Inventory/Assets core (ทะเบียนอุปกรณ์หลัก)
total_score: 29
max_score: 40
p0_count: 1
p1_count: 1
p2_count: 2
p3_count: 1
timestamp: 2026-08-14T05-43-34Z
slug: src-lib-actions-assets-ts
---
Method: dual-agent (A: a8f92cb6c864b644c · B: aaa040db2ff066720)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | toast ครบทุก action, ไทม์ไลน์ "ห่างจากรายการก่อนหน้า N วัน" ดีมาก แต่เพิ่ม/แก้อุปกรณ์ที่มีรายละเอียดย่อยเรียกหลาย server action ต่อกันไม่มี progress ระหว่างทาง |
| 2 | Match System / Real World | 4 | คำศัพท์ไทยตรงงานจริง ("เบิก"/"คืน"/"แจ้งชำรุด"/"ปลดระวาง") |
| 3 | User Control and Freedom | 3 | undo ผ่าน void+relog ไม่ใช่ลบทับ, ปุ่มยกเลิกครบทุก dialog |
| 4 | Consistency and Standards | 2 | STATUS dropdown ในฟอร์มแก้ไขเป็นทางที่สองในการเปลี่ยนสถานะที่ไม่ผ่านด่านตรวจเดียวกับปุ่ม action เฉพาะทาง (แก้แล้ว — บั๊กร้ายแรงที่สุดของโมดูล) |
| 5 | Error Prevention | 2 | bulk status เสนอตัวเลือก "ใช้งาน" ที่ server ปฏิเสธเสมอ (แก้แล้ว); edit-dialog ไม่กัน retired คอมไม่มี disposal form (แก้แล้ว) |
| 6 | Recognition Rather Than Recall | 4 | asset-id auto-suggest, ตัวเลือกดึงจากข้อมูลจริง |
| 7 | Flexibility and Efficiency | 3 | เพิ่มพร้อมกันได้ 20 ชิ้น, คงค่าฟอร์มไว้ตอน "บันทึกแล้วเพิ่มอีก" |
| 8 | Aesthetic and Minimalist Design | 3 | ข้อมูลแน่นแต่จัดกลุ่มเป็นระบบ (primary/secondary field) |
| 9 | Error Recovery | 3 | error message ภาษาไทยเจาะจง แต่กรณี "บันทึกสำเร็จบางส่วน" (ไม่ atomic) ไม่มีปุ่ม retry เฉพาะส่วนที่พลาด (ยังไม่แก้) |
| 10 | Help and Documentation | 2 | ไม่มี help/tooltip อธิบาย edge case เช่น "สำรองที่มีคนถือครองอยู่" |

**Total: 29/40 (Good — 73%)**

## Design Specificity Verdict

**LLM assessment (A):** โมดูลนี้ไม่ใช่ CRUD generic — กติกา "active ต้องมีผู้ถือครอง", ฟอร์ม disposal บังคับ wipe-method ก่อนปลดระวางคอม (ตอบโจทย์ PDPA), แยกใบซ่อมเฉพาะชิ้นส่วนออกจากสถานะเครื่องทั้งตัว คอมเมนต์จำนวนมากบันทึกบั๊กจริงที่เคยเกิดในโปรดักชันและวิธีแก้ — โค้ดฐานนี้ผ่านการเจ็บตัวจริงมาหลายรอบ จุดอ่อนที่แท้จริงคือมีสองทางเข้าถึงการเปลี่ยนสถานะที่กติกาไม่เท่ากัน (ทางที่ตั้งใจออกแบบ vs ทางลัดผ่าน edit dialog) — ตรงกับ pattern บั๊ก "duplicate-action-entry-points" ที่ระบบนี้เคยเจอมาแล้วในโมดูลอื่น แต่จุดนี้ยังไม่เคยถูกแก้

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — auth-gate ครบ 24/24 mutation (100%), duplicate-check `asset_id` มีจริงพร้อม P2002 fallback, sensitive fields เข้ารหัสจริงทุกจุด (`encrypt()` ครอบ osProductKey/msProductKey/anyDeskPass/ubuntuPass/omId/omPass), Movement History ครบทุก transaction ที่ควรบันทึก, delete-guard เข้มงวดมาก (บล็อกลบถ้ามีประวัติผูกอยู่ 20+ ประเภท) — แต่ยืนยันตรงกับ A ว่า `changeStatus` (single-asset) และ `updateAsset` (ฟอร์มแก้ไข) ไม่มีการเช็ก disposal-guard เหมือน `retireAsset`/`bulkChangeStatus` เลย และพบเพิ่มว่า `serial_no` ไม่มี duplicate-check เลย (schema ไม่มี unique constraint)

ทั้งสอง assessment ชี้ไปจุดเดียวกันโดยไม่เห็นผลกัน (PDPA disposal-guard หลุดที่ edit dialog) — สัญญาณหนักแน่นว่าเป็นบั๊กจริง ไม่ใช่ความเห็น

## Overall Impression

โมดูลนี้คือหัวใจของระบบ และเป็นโมดูลที่มีคุณภาพ craft สูงที่สุดเท่าที่ตรวจมาในเซสชันนี้ทั้งหมด (encryption, audit trail, delete-guard, dedupe แบบ case-insensitive, race condition handling ล้วนมี comment อธิบายเหตุผลจากเหตุการณ์จริง) แต่ก็ยังมีช่องโหว่ P0 ที่ร้ายแรงที่สุดในเซสชันรองจาก Stock — เพราะเป็นคอมพิวเตอร์โรงพยาบาลที่อาจมีข้อมูลผู้ป่วยติดเครื่อง การปลดระวางข้ามด่าน PDPA ผ่านฟอร์มที่ใช้บ่อยที่สุด (ปุ่ม "แก้ไข" อยู่บนสุดทุกหน้า) มีความเสี่ยงสูงกว่าช่องโหว่ที่ซ่อนลึก

## What's Working

1. Movement History เป็นหลักฐาน ISO จริง — void+insert ใหม่แทนแก้ทับ, ลบถาวรจำกัด admin พร้อม prompt เหตุผลบังคับลง audit
2. Sensitive fields เข้ารหัส + audit การเปิดดูจริง — `revealSecret`/`revealNetworkLogin` ต้องมี capability `secret:reveal` และ log ทุกครั้งที่มีคนกดดู ไม่ใช่แค่ตอนแก้
3. Progressive disclosure ในตารางรายการ — คอลัมน์จริง 25+ ต่อหมวด แต่ default แสดงแค่ 7-10 ตาม Working Memory Rule ส่วนที่เหลือซ่อนในเมนู "คอลัมน์"
4. duplicate-check `asset_id` มีจริงพร้อม retry เมื่อชน race condition (P2002)
5. dedupe vendor แบบ case-insensitive ("Dell"/"dell" รวมกัน) พร้อมคอมเมนต์อธิบายเหตุผล

## Priority Issues

**[P0] ฟอร์มแก้ไขปลดระวางคอมพิวเตอร์ได้โดยไม่ผ่านฟอร์ม disposal (wipe method)** ✅ **แก้แล้ว**
- What: `updateAsset()` เช็กแค่กรณีเปลี่ยนเป็น `active` ว่าต้องมี `assignedTo` เท่านั้น ไม่มีการเช็กเลยว่าถ้าเปลี่ยนเป็น `retired` และเครื่องมี `computerSpecs` ต้องกรอกฟอร์ม disposal ก่อน — ต่างจาก `retireAsset()`/`bulkChangeStatus()` ที่บังคับไว้แล้วทั้งคู่พร้อมคอมเมนต์อธิบายเหตุผล PDPA ตรงๆ มีเพียง edit dialog ทางเดียวที่หลุด
- Why it matters: คอมพิวเตอร์โรงพยาบาลอาจมีข้อมูลผู้ป่วย/รหัสผ่านระบบติดเครื่อง การปลดระวางโดยไม่มีหลักฐานการล้างข้อมูลเป็นช่องโหว่ PDPA จริง และปุ่ม "แก้ไข" อยู่บนสุดของทุกหน้าอุปกรณ์ ความเสี่ยงที่จะถูกใช้โดยไม่ได้ตั้งใจสูงกว่าช่องโหว่ที่ซ่อนลึก
- Fix ที่ทำ: เพิ่มเงื่อนไขเดียวกับ `retireAsset`/`bulkChangeStatus` ใน `updateAsset()` — ถ้าเปลี่ยนสถานะเป็น `retired` และ asset มี `computerSpecs` ปฏิเสธพร้อมข้อความให้ไปใช้ปุ่ม "แจ้งชำรุด/ปลดระวาง" แทน

**[P1] ไม่มี status-transition guard ระดับ server สำหรับ transition อื่นๆ — พึ่ง UI planner เพียงชั้นเดียว — ยังไม่แก้**
- What: `issueAsset`/`returnAsset`/`sendToRepair` ไม่เช็กสถานะปัจจุบันก่อนเปลี่ยนเลย กติกาทั้งหมดอยู่ที่ `asset-action-rules.ts` ซึ่งเป็นไฟล์ฝั่ง UI ไม่ใช่ server action (คอมเมนต์ในไฟล์เดียวกันยอมรับว่าเคยมีบั๊กจากช่องว่างนี้)
- ทำไมยังไม่แก้: เป็นการย้าย business logic จาก UI planner มาเป็น shared server-side guard ทั่วทั้งไฟล์ — ขอบเขตใหญ่กว่า bug-fix ที่ปลอดภัยจะทำแบบ isolated รอบนี้ ต้องออกแบบ `assertTransitionAllowed()` ให้ครอบคลุมทุก transition โดยไม่กระทบ path ที่ทำงานถูกอยู่แล้ว แนะนำให้รันแยกเป็นงาน `/impeccable harden` เฉพาะจุด

**[P2] เพิ่ม/แก้อุปกรณ์แบบมีรายละเอียดย่อยไม่ atomic — ล้มเหลวบางส่วนได้เงียบๆ — ยังไม่แก้**
- What: `createAsset`/`updateAsset` ตามด้วย `updateComputerSpec`/`updateNetworkDetail` เป็นคนละ transaction ถ้าตัวหลังพัง (เช่น IP ชนกัน) asset ถูกสร้าง/แก้ไปแล้วครึ่งเดียว มีแค่ toast รวม error ที่หายใน 4 วินาที
- ทำไมยังไม่แก้: ต้องขยาย `insertAssetTx` ให้รับ detail data เข้า transaction เดียวจริง เป็นงาน refactor ขนาดกลางที่กระทบหลาย call site แนะนำแยกเป็นงาน `/impeccable harden`

**[P2] Bulk "เปลี่ยนสถานะ" เสนอตัวเลือกที่ server ปฏิเสธเสมอ + ไม่มี confirm ก่อนกระทบหลายเครื่อง** ✅ **แก้แล้ว**
- What: dropdown bulk มีตัวเลือก "ใช้งาน" (active) ทั้งที่ `bulkChangeStatus()` reject เสมอ และไม่มี confirm dialog ก่อนเปลี่ยนสถานะหลายสิบเครื่องพร้อมกัน ต่างจากปุ่มลบที่ใช้ `useConfirm()` ทุกจุด
- Fix ที่ทำ: ตัดตัวเลือก "ใช้งาน" ออกจาก dropdown ให้ตรงกับ business rule ที่ server บังคับ, เพิ่ม `useConfirm()` ระบุจำนวนเครื่องที่จะกระทบก่อนยิง `bulkChangeStatus`

**[P3] `receiveAsset()` เป็น dead-but-live server action ที่มีบั๊กซ่อนอยู่ (ไม่ล้าง assignedTo)** ✅ **แก้แล้ว**
- What: ไม่มี UI ใดเรียกใช้เลย แต่ยัง export เป็น server action ที่เรียกได้จริงจากภายนอก และตั้ง `status: "spare"` โดยไม่ clear `assignedTo`/`assignedDate` — ถ้าถูกเรียกกับ asset ที่มีคนถือครองอยู่ จะได้สถานะ "สำรอง" ที่ยังผูกกับคนเดิม
- Fix ที่ทำ: เพิ่ม `assignedTo: null, assignedDate: null` ให้ตรงกับ pattern ของ `simpleStatusMove`/`returnAsset` — กันกับดักไว้รอวันมีคนต่อ UI ใหม่เข้ากับฟังก์ชันนี้

## Persona Red Flags

**Alex (power user, คีย์อุปกรณ์เป็นสิบ/วัน):** ไม่มี keyboard shortcut สำหรับ "เบิก/คืน" — ยังไม่แก้ (นอกขอบเขต); เพิ่มพร้อมกันจำกัด 20 ชิ้นไม่มีคำอธิบายในฟอร์ม
**Riley (stress-tester):** ยืนยันแล้วว่าเดิมเปลี่ยนสถานะ "ยกเลิก" ของคอมได้ตรงๆ โดยไม่กรอก wipe method (แก้แล้ว); bulk "active" เลือกได้ทั้งที่พังเสมอ (แก้แล้ว)
**Jordan (มือใหม่):** หน้ารายละเอียดอุปกรณ์มีข้อมูล 10+ การ์ดในหน้าเดียว อาจไม่รู้ว่าต้องมองตรงไหนก่อน — ยังไม่แก้ (งาน UX ใหญ่กว่าขอบเขต)
**Casey/Sam:** ไม่มี finding เฉพาะเจาะจงจาก assessment รอบนี้

## Minor Observations

- `AssetActions` มีคอมเมนต์ยาวอธิบายบั๊ก overflow ที่วัดจริงบน prod (84-235px) — ตัวอย่างที่ดีของ regression note ในโค้ด
- Field ความลับ (`RevealField`) ไม่มี auto-hide หลังเวลาหนึ่ง — เปิดดูแล้วค้างจนกว่าจะปิดเองหรือรีเฟรช เสี่ยง shoulder-surfing ถ้าจอสาธารณะ (minor, ไม่ได้แก้รอบนี้)
- `serial_no` ไม่มี duplicate-check และไม่มี `@unique` ใน schema เลย — ต่างจาก `asset_id` ที่มีครบ ไม่ได้แก้รอบนี้เพราะ S/N บางหมวด (เช่นอุปกรณ์ที่ผลิตเก่า) อาจมี S/N ซ้ำได้จริงในทางปฏิบัติ (relabel/refurbish) ควรเป็น soft-warning ไม่ใช่ hard block — แนะนำให้ทีมตัดสินใจก่อนแก้

## Questions to Consider

- ทำไม "สถานะ" ยังเป็นช่องแก้ไขตรงๆ ในฟอร์มแก้ไข ทั้งที่ระบบมีปุ่ม action เฉพาะทางครบทุก transition แล้ว — มี use case ที่ต้อง "แก้" สถานะย้อนหลังโดยไม่ผ่าน movement ปกติไหม หรือควรตัดช่องนี้ออกจากฟอร์มแก้ไขทั้งหมด?
- กติกา "ต้อง gate ผ่านฟอร์ม disposal ก่อน retire คอม" ควรบังคับที่ shared guard function เดียวที่ทุก entry point เรียกใช้ แทนที่จะ implement ซ้ำในแต่ละ action ไหม (กันไม่ให้เกิดช่องโหว่แบบเดียวกันซ้ำถ้ามี entry point ใหม่ในอนาคต)?
- `serial_no` ควรมี duplicate-check แบบ soft-warning (ไม่ block) หรือปล่อยไว้แบบนี้ — เคยเจอปัญหาจริงจาก S/N ซ้ำในทะเบียนหรือยัง?
