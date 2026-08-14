---
target: Defects/Rooms/Health/Today (หน้ารอง)
p1_count: 2
p2_count: 3
p3_count: 2
timestamp: 2026-08-14T09-15-25Z
slug: src-app-main-defects-page-tsx
---
Method: dual-agent (A: a5e56eaf54dfd2f67 · B: acfae692248f7dc2c)

**ขอบเขต:** 4 หน้ารอง — Defects, Rooms (+[roomId]+unassigned), Health, Today (+calendar)

## Design Health Score

เฉลี่ยรวม/40 ต่อหน้า: Defects 31, Rooms 33, Health 32, Today/Calendar 34 — คะแนนต่ำสุดของทั้งชุดคือ Error Prevention (#5) ตรงกับจุดที่พบบั๊กจริง

## Design Specificity Verdict

**LLM assessment (A):** โค้ดเขียนดีระดับ engineering craft — คอมเมนต์อธิบาย "ทำไม" ไว้แทบทุกจุด และ `src/lib/alerts.ts` เป็นตัวอย่างสถาปัตยกรรมที่ดี (แหล่งข้อมูลเดียวป้อนทั้ง `/today`, `/today/calendar`, กระดิ่ง, `/alerts`, `/dashboard`) แต่พอลงลึกที่ "การกระทำ" พบว่าหน้า Defects มีช่องโหว่ status-transition guard จริง — retire/lost ไม่กันการ retire/lost ซ้ำ และ dialog เปิดโอกาสให้เลือกเครื่องที่ retired/lost ไปแล้วได้โดยตรง (แค่โชว์ข้อความเตือน ไม่ block) — pattern บั๊กที่โปรเจกต์นี้เจอซ้ำๆ

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — grep พบว่า 6 ใน 7 หน้า (defects, rooms×3, today×2) ไม่มี page-level auth guard เลย มีแค่ `health/page.tsx` ที่ทำถูก (`requireStaff()`) ส่วน mutation (retireAsset, markAssetLost, deleteDefectEntry, bulkAssignRoomByDepartment, setAssetRoom) auth-gate ครบทุกจุด — `/api/health` implement ปลอดภัยมาก (ไม่ leak env/connection string เลย)

ทั้งสอง assessment ชี้ไปจุดเดียวกันโดยไม่เห็นผลกัน (retire/lost ซ้ำได้ + missing page auth guard) — สัญญาณหนักแน่นว่าเป็นบั๊กจริง

## Overall Impression

จุดที่น่ากังวลที่สุดคือ 6 ใน 7 หน้ารองไม่มี page-level defense-in-depth ทั้งที่ `_session.ts` เขียนนโยบายไว้ชัดเจน (CVE-2025-29927) และเพื่อนบ้าน (`/performance`, `/reports/compliance`, `/settings/*`) ทำถูกอยู่แล้ว — เป็นช่องว่างเชิง "coverage" มากกว่า "การออกแบบผิด"

## What's Working

1. `src/lib/alerts.ts` เป็น single source of truth ที่ดีจริง — `/today`/`/today/calendar` ไม่มีทาง drift จาก `/alerts`/`/dashboard`/กระดิ่ง
2. Defects actions ใช้ void-then-recreate แทน delete/update ทับ — audit trail ไม่ขาดหาย
3. `EventCalendar` จัดการ hydration mismatch และ serialize function ข้าม server/client boundary ได้ดี
4. Rooms bulk-assign กัน "ผูกห้องข้ามอาคาร" และ default `onlyEmpty:true` ทำให้กดซ้ำได้อย่างปลอดภัย
5. Business Rule 2 (asset ต้อง "ตามหาตัวได้") รวมศูนย์ผ่าน `UNTRACEABLE_ASSET_WHERE` ใช้ร่วมกันทั้ง `/health` และ `noOwner` ใน `/today`
6. `/api/health` implement ถูกหลัก security มาก — response คืนแค่ `{status,db}` เท่านั้น ไม่มีรายละเอียดภายในหลุดออกไปเลย

## Priority Issues

**[P1] `retireAsset`/`markAssetLost` ไม่มี status-transition guard — ปั๊มรายงาน Defects ซ้ำได้** ✅ **แก้แล้ว**
- What: ไม่เช็คว่า `asset.status` เป็น `retired`/`lost` อยู่แล้วหรือไม่ก่อนสร้าง `AssetMovement` ใหม่ — `ReportDefectDialog` แค่โชว์ข้อความเตือนไม่ block การ submit
- Why it matters: หน้า Defects นับ KPI จากจำนวนแถว movement ไม่ใช่จำนวนเครื่อง — กดซ้ำ (ตั้งใจหรือพลาด) ทำให้ตัวเลขในรายงาน PDF ที่ออกให้ผู้บริหารพองขึ้นเงียบๆ
- Fix ที่ทำ: เพิ่มเช็คสถานะปัจจุบันใน `retireAsset`/`markAssetLost` ก่อนสร้าง movement ปฏิเสธพร้อมข้อความชัดเจนถ้าเครื่อง retired/lost อยู่แล้ว

**[P1] 6 ใน 7 หน้ารองไม่มี page-level auth guard** ✅ **แก้แล้ว**
- What: `defects`, `rooms`, `rooms/[roomId]`, `rooms/unassigned`, `today`, `today/calendar` ไม่เรียก `requireAuth`/`requireStaff` เลย พึ่ง middleware อย่างเดียว (เช็คแค่ login ไม่เช็ค role/isActive) — มีแค่ `health/page.tsx` ที่ทำถูก
- Why it matters: ตรงกับ pattern ที่โจทย์ระบุว่าโปรเจกต์นี้เจอซ้ำ พนักงานที่ถูกปิดใช้งาน (`isActive=false`) แต่ session Supabase ยังไม่หมดอายุ ยังเห็นข้อมูลแผนก/พนักงาน/งานประจำวันได้ครบ
- Fix ที่ทำ: เพิ่ม `requireAuth()` ทั้ง 6 หน้า

**[P2] ปุ่ม CTA หลักของ Defects/Rooms โชว์เต็มหน้าแม้ผู้ใช้ไม่มีสิทธิ์ — พังตอน submit เท่านั้น** ✅ **แก้แล้ว**
- What: `BulkAssignRoom` (ต้อง `masterdata:manage`) และ `ReportDefectDialog` (ต้อง `asset:write`) render ให้ทุกคนเห็นโดยไม่เช็ค `hasCap()` ก่อน ทั้งที่ระบบมี helper นี้พร้อมใช้อยู่แล้ว
- Fix ที่ทำ: เพิ่ม `hasCap()` check ในทั้งสองหน้า ซ่อนปุ่มถ้าไม่มีสิทธิ์

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[P2]** ตัวเลข "อุปกรณ์ชำรุด/สูญหาย" ระหว่าง `/health` (ทุกเครื่อง ไม่จำกัดเวลา) กับ `/defects` (ปีปัจจุบัน) ไม่ reconcile กัน ไม่มี label อธิบาย scope ต่าง — เป็นคำถาม product ว่าควรรวม query หรือแค่เพิ่ม label อธิบาย
- **[P2]** ฟิลด์ "สาเหตุ" ใน ReportDefectDialog เป็น optional — ลดคุณค่ารายงานสรุปปลายปี เป็นการตัดสินใจ UX ที่ควรคุยก่อนบังคับ
- **[P3]** `rooms/unassigned`/`rooms/[roomId]` ไม่มี row cap — ปลอดภัยตอนนี้เพราะ dataset เล็ก (~900 เครื่อง) แต่ไม่สอดคล้องกับ pattern `ALERT_QUERY_CAP` ที่ไฟล์อื่นมี
- **[P3]** Total counter ของ `/today` ไม่รวม componentWarranty/contractExpiring/ispContract ทั้งที่ปฏิทินโชว์ — ตัวเลขหน้าแรกดูน้อยกว่าที่เจอจริงในปฏิทิน

## Persona Red Flags

**Alex (ช่าง IT หน้างาน, รีบ):** เดิมเสี่ยงสร้างรายการ defect ซ้ำจากการกดซ้ำ/รีบ (แก้แล้ว)
**Riley (ผู้ตรวจสอบข้อมูล):** ยังเจอ P2 ตัวเลข health vs defects ไม่ตรงกัน (ยังไม่แก้ — ต้องตัดสินใจ product)
**Jordan (session ค้างหลังถูกปิดสิทธิ์):** เดิมยังเห็นข้อมูลแผนก/พนักงาน/งานประจำวันได้ต่อ (แก้แล้ว)
**Sam (role viewer):** เดิมเห็นปุ่ม CTA ที่กดไม่ได้จริง เจอ error ทุกครั้ง (แก้แล้ว — ซ่อนปุ่มแล้ว)

## Questions to Consider

- `/health` กับ `/defects` KPI ควรใช้ query เดียวกัน (ต่าง filter ช่วงเวลา) หรือควรมี label อธิบาย scope ต่างกันชัดเจนบนทั้งสองหน้า?
- ฟิลด์ "สาเหตุ" ใน ReportDefectDialog ควรบังคับกรอกหรือไม่ (กระทบคุณค่า insight ที่หน้าใช้สรุปให้ผู้บริหาร)?
