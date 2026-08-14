---
target: Movements & Logs (audit history)
p0_count: 1
p1_count: 2
p2_count: 1
p3_count: 1
timestamp: 2026-08-14T09-13-16Z
slug: src-app-main-movements-page-tsx
---
Method: dual-agent (A: a1ef16c734736a85e · B: a0d2fa7cc0a02281a)

## Design Health Score

Average ≈ 2.8/4. Weakest: Consistency (#4, score 2) — auth-gate ระดับต่างกันสุดขั้วระหว่างสองหน้าที่เนื้อหาอ่อนไหวคล้ายกัน

## Design Specificity Verdict

**LLM assessment (A):** จุดแข็งที่สุดของระบบนี้ไม่ได้อยู่ที่หน้า UI แต่อยู่ที่ schema/action layer — `AssetMovement.voidedAt`+`correctsMovementId` implement append-only audit trail ถูกต้องตามหลัก ISO (แก้ = void แถวเก่า + สร้างแถวใหม่ ไม่ใช่ UPDATE ทับ) แต่หน้า Movements กลับไม่มีการป้องกันสิทธิ์เลย ในขณะที่หน้า Logs (เนื้อหาอ่อนไหวกว่า) จำกัดแค่ admin — ความไม่สมมาตรนี้คือจุดที่น่ากังวลที่สุด

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — grep `auditLog.update` = 0 ผลลัพธ์ (insert-only ผ่าน), `logs/page.tsx` เช็ค `role !== "admin"` ถูกต้อง แต่ `movements/page.tsx` **ไม่มีการเรียก auth guard เลยทั้งไฟล์** ยืนยันตรงกับ A พอดี พบเพิ่มว่า `masterdata.ts` มี `assetMovement.updateMany` แก้ FK ประวัติเก่าตอน merge พนักงาน/แผนก (ตรวจแล้วมี `logAudit` สรุปการ merge อยู่แล้ว ("รวมพนักงานซ้ำ") ถือว่าครอบคลุมเพียงพอ ไม่ใช่บั๊กเพิ่มเติม)

## Overall Impression

Schema/action layer มีวินัยสูงมาก (insert-only, void+correct, hard-delete จำกัด admin+snapshot) แต่ชั้น UI/access-control มีช่องโหว่จริงที่ต้องแก้ — หน้า Movements มีฟิลด์ที่ schema เองระบุว่าเป็น "PDPA log (customer)" (`recipientOrg`, `dataCategory`) หลุดออกไปโดยไม่มีการป้องกันสิทธิ์ใดๆ

## What's Working

1. Append-only design ถูกต้องจริง — `correctMovement()`/`updateDefectEntry()` ไม่เคย UPDATE ทับแถวเดิม
2. Hard-delete จำกัดชัดเจน — `deleteMovementHard()` ผูกกับ `asset:delete` (adminDefault) + snapshot ก่อนลบ
3. ไม่มี secret รั่วใน audit summary — เก็บแค่ชื่อ field ไม่ใช่ค่า decrypt
4. Logs page ทำ pagination/count ถูกวิธี — `groupBy` แยกจาก `findMany` ที่ถูก cap พร้อม truncation banner
5. Timezone handling ถูกต้อง (`TH_TIME_ZONE`)
6. Index ครบตาม query pattern จริงทั้ง `AssetMovement`/`AuditLog`

## Priority Issues

**[P0] หน้า Movements ไม่มีการตรวจสอบสิทธิ์เข้าถึงใดๆ เลย** ✅ **แก้แล้ว**
- What: ไม่เรียก `requireAuth()`/`requireStaff()` ใดๆ ทั้งไฟล์ ต่างจาก `logs/page.tsx` ที่กั้น admin ตรงๆ พึ่ง middleware อย่างเดียวซึ่งเช็คแค่ "login กับ Supabase อยู่ไหม" ไม่เช็ค `AppUser.role`/`isActive`
- Why it matters: มีข้อมูลชื่อพนักงานเต็ม + ฟิลด์ที่ schema ระบุว่าเป็น PDPA log (`recipientOrg`, `dataCategory`) — ผู้ใช้ที่ auth ผ่าน Supabase แต่ยังไม่ provision เป็น AppUser หรือถูกปิดใช้งานแล้ว ยังเห็นข้อมูลนี้ได้ครบ
- Fix ที่ทำ: เพิ่ม `requireAuth()` เป็น defense-in-depth ตรงกับนโยบายที่ `_session.ts` เขียนไว้เอง

**[P1] Filter/Search บนหน้า Movements ทำงานบนชุดข้อมูลที่ถูกตัดมาแล้ว โดยไม่แจ้งเตือน** ✅ **แก้แล้ว**
- What: server ดึงแค่ 200 แถวต่อประเภทคงที่ ไม่ผูกกับช่วงวันที่ที่ผู้ใช้เลือก ไม่มี banner บอกว่าตัดข้อมูล (ต่างจาก Logs ที่มี)
- Why it matters: ค้นหาช่วงวันที่เก่ากว่าที่ 200 แถวครอบคลุมจะเจอ "ไม่มีรายการ" ทั้งที่ข้อมูลมีจริง เป็น audit-trail lookup ที่ผลลัพธ์เงียบว่า "ไม่พบ" อันตรายกว่า error message
- Fix ที่ทำ: เพิ่ม banner แจ้งเตือนเมื่อผลลัพธ์ถึง cap พร้อมคำอธิบาย

**[P1] Entity label mapping ไม่ครอบคลุม — ข้อมูลดิบ snake_case โผล่ในหน้า Logs ภาษาไทย** ✅ **แก้แล้ว**
- What: `ENTITY` map มีแค่ 11 คีย์ แต่ `logAudit()` ทั่วระบบใช้จริงอย่างน้อย 29 แบบ (`budget_line`, `login_fail`, `asset_movement`, `procurement_request` ฯลฯ) ไม่ตรงกันเลย
- Why it matters: dropdown "ประเภท" โชว์ label ดิบปนกับภาษาไทยสวยๆ ทำให้แอดมิน IT ที่ตรวจสอบ compliance งงว่าคำเหล่านี้คืออะไร
- Fix ที่ทำ: ขยาย `ENTITY` map ให้ครอบคลุมทุกค่าที่ grep เจอจริงในโค้ด (29 คีย์) พร้อม icon ที่เหมาะสม

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[P2]** `login_fail` ใช้ `action: "view"` ปนกับ "เปิดดูความลับ" จริง — บิดเบือนสถิติความปลอดภัย ต้องเพิ่มค่าใน `AuditAction` enum (schema migration) ไม่ทำแบบ isolated รอบนี้
- **[P3]** Movements page ไม่มี export CSV (Logs มี) — งาน UX เสริม

## Persona Red Flags

**Casey (ตรวจสอบ compliance/ISO):** เดิมเจอ label ดิบปนในรายงาน (แก้แล้ว)
**Sam (ผู้ใช้ role=null/ปิดใช้งานแต่ session ค้าง):** เดิมยังเห็นหน้า Movements เต็มรูปแบบ (แก้แล้ว)
**Alex (มือใหม่):** เดิมค้นช่วงวันที่เก่าแล้วเข้าใจผิดว่าไม่เคยมีรายการ (แก้แล้ว — มี banner เตือนแล้ว)

## Questions to Consider

- หน้า Movements ควรมีระดับการเข้าถึงเท่ากับ Logs (admin only) หรือเปิดกว้างกว่านั้นโดยตั้งใจ (staff ทั่วไปน่าจะต้องอ้างอิงบ่อย)? ตอนนี้แก้แค่ให้ต้อง login/provisioned เท่านั้น ไม่ได้จำกัดเป็น admin — ถ้าต้องการจำกัดฟิลด์ PDPA เฉพาะ role สูงกว่า ต้องคุยเพิ่ม
- `AuditAction` enum ควรเพิ่มค่าที่เหมาะกับ `login_fail` แยกจาก `view` หรือไม่?
