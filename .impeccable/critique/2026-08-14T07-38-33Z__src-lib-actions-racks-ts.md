---
target: IPAM & Network Racks
total_score: 11
max_score: 16
p0_count: 2
p1_count: 1
p2_count: 2
p3_count: 1
timestamp: 2026-08-14T07-38-33Z
slug: src-lib-actions-racks-ts
---
Method: dual-agent (A: a972e3ee7c93b8a1d · B: a3483f508c7e3fdb1)

## Design Health Score

Average ≈ 2.7/4 (Acceptable). Weakest: Error Prevention (#5, score 1).

## Design Specificity Verdict

**LLM assessment (A):** โมดูลมีสไตล์ภาพที่โดดเด่น (จำลอง patch panel จริง) และแสดงให้เห็นว่านักพัฒนา *รู้จัก* ปัญหา race condition อยู่แล้ว — comment ใน `addRackDevice`/`moveRackDevice` อธิบายเหตุผลที่ต้องใช้ Serializable transaction ไว้ชัดเจนมาก แต่ความรู้ตัวนั้นไม่ถูกนำไปใช้ครบทุกจุดที่มีความเสี่ยงเดียวกัน — "รู้ปัญหา แก้ไม่ครบทุกที่" ตรงกับ oversell pattern ที่เจอในโมดูล Stock ก่อนหน้านี้

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — grep คอนเฟิร์มทั้ง `AssetNetworkDetail.ipAddress` และ `NetworkPort.connectedAssetId` ไม่มี `@unique` ระดับ DB, `findFirst`+`upsert` แยกกันคนละ query ไม่มี transaction ครอบทั้งสองจุด (`updateNetworkDetail`, `upsertNetworkPort`) — data จริงใน production สะอาดตอนนี้ (dataset เล็ก: 3 ports, 38 IP) แต่ risk ยังไม่ถูกปิดที่ระดับ app

ทั้งสอง assessment ชี้ไปจุดเดียวกันโดยไม่เห็นผลกัน (missing transaction ตรงจุดที่ผลกระทบรุนแรงสุด) — สัญญาณหนักแน่นว่าเป็นบั๊กจริง ไม่ใช่ทฤษฎี

## Overall Impression

จุดที่น่ากังวลที่สุดคือ IP ชนกันจริง = network outage จริงหน้างาน ต่างจาก rack-position ชนกัน (แค่ผังผิด) — ถ้าเครื่องหนึ่งในนั้นเป็นอุปกรณ์การแพทย์ที่เชื่อมเครือข่าย การหลุดเน็ตแบบไม่มีสัญญาณเตือนล่วงหน้าเป็นความเสี่ยงต่อความปลอดภัยคนไข้โดยตรง ไม่ใช่แค่ความไม่สะดวก

## What's Working

1. Duplicate-IP check มีอยู่จริงแล้ว (ก่อนแก้) พร้อม error message บอกชื่อ/asset ID เครื่องที่ชน
2. Rack overlap check + Serializable transaction ใน `addRackDevice`/`moveRackDevice` — pattern ที่ถูกต้อง ใช้เป็นต้นแบบขยายไปจุดอื่น
3. NetworkPort conflict check (กันเครื่องเดียวถูกบันทึกว่าเสียบหลายพอร์ต) มีอยู่แล้ว
4. Rack deletion confirm dialog บอกจำนวนอุปกรณ์ที่จะหลุดออกจากตู้ก่อนลบจริง
5. ภาษาภาพ (RJ45 jack, LED, ห้องเซิร์ฟเวอร์) ทำให้ IT/network staff เข้าใจได้เร็ว

## Priority Issues

**[P0] ไม่มี format validation ของ IP address เลย** ✅ **แก้แล้ว**
- What: ผู้ใช้พิมพ์อะไรก็ได้ลง IP address (`"abc"`, `"999.999.1.1"`) — หน้า IPAM กรอง IP รูปแบบผิดทิ้งเงียบๆ (`if (parts.length !== 4) continue`) ทำให้อุปกรณ์หายจากผังทั้งกริดโดยไม่มีคำเตือน
- Why it matters: ทีม network จะเข้าใจผิดว่า "ไม่มีอุปกรณ์นี้ในวง" ทั้งที่มีจริงแค่กรอกผิด — อันตรายกว่าไม่มีข้อมูลเลยตอนวินิจฉัยปัญหาเครือข่ายฉุกเฉิน
- Fix ที่ทำ: เพิ่ม regex validate IPv4 format (4 ออกเต็ต ≤255) ใน `updateNetworkDetail` ก่อนบันทึก ปฏิเสธพร้อมข้อความบอกรูปแบบที่ถูกต้อง

**[P0] Duplicate-IP check และ Port-conflict check ไม่มี transaction ป้องกัน race condition** ✅ **แก้แล้ว**
- What: ทั้งสองจุดเป็น check-then-write ธรรมดา ไม่มี `$transaction`+`Serializable` แบบที่ `addRackDevice`/`moveRackDevice` ในไฟล์เดียวกันทำไว้แล้ว
- Why it matters: comment ในโค้ดเองยอมรับว่า "สาเหตุ network outage จริง" — สองคนบันทึก IP เดียวกันพร้อมกันผ่าน check ทั้งคู่แล้วชนกันได้จริง
- Fix ที่ทำ: ครอบทั้ง check+upsert ด้วย `$transaction(..., {isolationLevel: "Serializable"})` ทั้งใน `updateNetworkDetail` (assets.ts) และ `upsertNetworkPort` (racks.ts) ตาม pattern เดียวกับฟังก์ชันข้างเคียงที่ทำถูกอยู่แล้ว

**[P1] RackDevice ไม่กันอุปกรณ์ตัวเดียวถูกวางพร้อมกันในหลายตู้** ✅ **แก้แล้ว**
- What: `@@unique([rackId, assetId])` กันแค่ซ้ำในตู้เดียวกัน ไม่กันอุปกรณ์เดียวกันอยู่ 2 ตู้พร้อมกัน — ตรงกับ oversell pattern ที่โจทย์ระบุ
- Why it matters: ช่างสองคนดูผังคนละตู้แล้วเชื่อผังทั้งคู่ อาจไปตามหาอุปกรณ์ผิดที่ตอนเครือข่ายมีปัญหาเฉียบพลัน
- Fix ที่ทำ: เพิ่มเช็คใน `addRackDevice` (ภายใน transaction เดิม) ว่า assetId ไม่ได้อยู่ในตู้อื่นอยู่แล้ว ปฏิเสธพร้อมบอกชื่อตู้ที่ครองอยู่

**[P2] Port status ↔ connectedAssetId ไม่มี guard ความสอดคล้องกัน** ✅ **แก้แล้ว**
- What: ตั้ง "สถานะ: ว่าง" พร้อม "เครื่องปลายทาง: Server-01" ค้างไว้พร้อมกันได้ — ข้อมูลขัดแย้งกันเอง
- Fix ที่ทำ: `upsertNetworkPort` บังคับ `connectedAssetId = null` เมื่อ `status !== "in_use"` เสมอ (server-side normalize)

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[P1]** ไม่มี unique constraint ระดับ DB (`@@unique`/index) กัน IP ซ้ำ — Serializable transaction ปิด race ที่ app layer แล้ว แต่ยังไม่มี safety net ชั้นสุดท้ายจาก DB เผื่อมี entry point ใหม่ในอนาคต (bulk import, migration) ข้าม check นี้ไป — เป็นงาน schema migration ที่ต้องพิจารณาผลกระทบกับข้อมูลเดิมก่อน ไม่ทำแบบ isolated รอบนี้
- **[P2]** Auth capability แยกกันไม่สมเหตุผลระหว่างแก้ IP (`asset:write`) กับแก้ Rack/Port (`network:write`) — เป็นคำถามเชิง workflow/สิทธิ์ที่ต้องคุยกับทีมก่อนเปลี่ยน ไม่ใช่บั๊ก
- **[P2]** ไม่เช็คว่า IP อยู่ใน subnet ที่ถูกต้องของสาขา — ต้องมี mapping จริงผูกกับ Site model ก่อนถึงจะเช็คได้ เป็นงาน data-model ใหญ่กว่า
- **[P3]** IPAM page เป็น read-only เพียวๆ ไม่มี call-to-action "จองที่ IP นี้" จากกริดโดยตรง — งาน UX เสริม

## Persona Red Flags

**Riley (power user/ทีม network):** เดิมหงุดหงิดกับ P0 มากที่สุดเพราะรู้ว่า IP ผิด format จะทำให้อุปกรณ์หายจากผังเงียบๆ (แก้แล้ว)
**Jordan (ช่างหน้างาน):** เดิมเจอปัญหา status/connectedAssetId ไม่ sync ตอนไปตามสายจริงแล้วผังบอกผิด (แก้แล้ว)
**Sam (ผู้บริหารตอนเกิดเหตุฉุกเฉิน):** เดิมเชื่อกริด IPAM ว่าเป็นความจริงทั้งหมด ทั้งที่อุปกรณ์อาจหายไปเพราะ format ผิด (แก้แล้ว — ลดความเสี่ยงนี้ลงมากเพราะกันตั้งแต่ต้นทางแล้ว)

## Questions to Consider

- ทำไม IPAM ถึงออกแบบเป็น read-only dashboard ตั้งแต่แรก ทั้งที่ชื่อ/ตำแหน่งเมนูบอกเป็นนัยว่าเป็นเครื่องมือจัดการ — ตั้งใจ scope ไว้แค่ visualization หรือเหลือ backlog?
- ควรเพิ่ม unique constraint ระดับ DB สำหรับ IP/port-assignment เป็น follow-up migration หรือไม่?
- มีแผนรวมสิทธิ์ `asset:write`/`network:write` ให้สอดคล้องกับ workflow จริงของทีมหรือไม่?
