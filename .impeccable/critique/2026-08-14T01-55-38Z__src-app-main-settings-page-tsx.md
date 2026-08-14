---
target: Settings (src/app/(main)/settings/page.tsx + 12 sub-pages)
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 2
p1_count: 1
timestamp: 2026-08-14T01-55-38Z
slug: src-app-main-settings-page-tsx
---
Method: dual-agent (A: af1bd030ed45f7cf3 · B: a3aa5aeeb43db5bd6)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Toast/loading ครบ; backup save โชว์แถวปลอมก่อน reload — เล็กน้อย |
| 2 | Match System / Real World | 3 | ศัพท์ไทยตรงบริบทงาน IT/โรงพยาบาล |
| 3 | User Control and Freedom | 2 | ไม่มี undo หลังรวมแผนก/ลบสาขา นอกจาก confirm ครั้งเดียว |
| 4 | Consistency and Standards | 2 | Confirm dialog 3 แบบต่างกันสำหรับ action ทำลายข้อมูลระดับเดียวกัน |
| 5 | Error Prevention | 2 | Bulk-import ดีมาก แต่สร้างสาขา/แผนกไม่เช็คชื่อซ้ำ เช็คแค่โค้ดซ้ำ |
| 6 | Recognition Rather Than Recall | 3 | มีไอคอน+คำอธิบายครบ แต่ค้นข้าม 12 หน้าไม่ได้ |
| 7 | Flexibility and Efficiency | 2 | ไม่มี shortcut, Trash กู้ได้ทีละรายการ |
| 8 | Aesthetic and Minimalist Design | 3 | Layout สม่ำเสมอ โฟกัสต่อหน้าดี |
| 9 | Error Recovery | 2 | Trash กู้คืนได้ดี แต่ Backup ไม่มีทาง restore ในระบบเลย |
| 10 | Help and Documentation | 3 | มี hint ในตัวหลายจุด (รวมแผนกซ้ำ, SLA, retention) |

**Total: 25/40 (Acceptable — 62.5%)**

## Design Specificity Verdict

**LLM assessment:** บุคลิกแตกสองขั้ว — `bulk-workbook-import.tsx` และ `trash.ts` ออกแบบมาเจาะจงจริง (คอมเมนต์อ้างอิง incident จริงที่เคยเกิด + โค้ดป้องกันตรงจุด) แต่ `leave-quota-config-form.tsx`/`lifecycle-config-form.tsx` เป็นฟอร์ม CRUD ทั่วไปแทบไม่ต่างจาก template และ IA ของหน้า hub เองก็เป็นแค่ tab bar + grid ไอคอนแบน ไม่มีการจัดกลุ่มตามความเสี่ยง

**Deterministic scan:** สแกน `settings/` ทั้งหมด + `components/settings/` เจอ **1 finding เท่านั้น** (`ai-color-palette` ที่ `people-directory.tsx:880` — ปุ่ม "ยืนยันรวมโปรไฟล์" ใช้ violet gradient) ส่วนใหญ่สอดคล้องกับธีม Nebula ที่ตั้งใจไว้ ไม่ใช่ปัญหาจริง

**Visual overlays:** ทดสอบไม่ได้ — dev server ไม่ตอบสนองที่ localhost:3000 ตอนรัน assessment (คนละสาเหตุจาก auth wall ปกติ น่าจะ process เดิมหลุดระหว่าง session ยาวนี้) ต้องรีสตาร์ท dev server ก่อนตรวจภาพจริงรอบหน้า

## Overall Impression

จุดแข็งสุดของ Settings คือหน้าที่เคยมีปัญหาจริงมาก่อน (bulk-import, trash) ถูกป้องกันไว้อย่างรอบคอบมาก แต่หน้าที่ยังไม่เคยมีปัญหา (สร้างสาขา/แผนก) กลับไม่มีการป้องกันชื่อซ้ำเลย — ตรงกับ incident ที่เพิ่งเกิดจริงระหว่างเซสชันนี้เป๊ะ (สร้าง site ซ้ำ LKB/RJN) เป็นหลักฐานว่ารูปแบบปัญหานี้จะเกิดซ้ำได้อีกถ้าไม่ป้องกันที่ต้นทาง

## What's Working

1. `src/lib/actions/trash.ts:88-165` — กู้คืน asset จาก snapshot ตรวจ FK ทุกตัว (แผนก/ผู้ขาย/สาขา/หมวด) ว่ายังอยู่จริงก่อนสร้างแถวใหม่ และบันทึกชัดว่าตั้งใจไม่กู้อะไรบ้าง (`assignedTo`, `pmPublicToken`)
2. `bulk-workbook-import.tsx:206-226` — confirm dialog ก่อน apply import โชว์จำนวนสร้าง/แก้/ลบจริงล่วงหน้า และตั้ง tone เป็น destructive อัตโนมัติเมื่อมีการลบพนักงาน
3. `src/lib/actions/sites.ts:42-72` (`deleteSite`) — บล็อกการลบพร้อมแจกแจงรายการที่ยังผูกอยู่ (แผนก/อุปกรณ์/สัญญา/แร็ค/สต็อก/ผัง) แทน error ทั่วไป

## Priority Issues

**[P0] ไม่มีทาง restore จาก backup ในระบบเลย**
- What: `backup-manager.tsx` มีแค่ backup-now/download/ลบถาวร ไม่มีปุ่ม "กู้คืนไฟล์นี้เข้าฐานข้อมูล" เลย
- Why it matters: นี่คือ safety net สำคัญที่สุดของทั้งระบบ ถ้า bulk-import พังหรือ Trash purge ผิดพลาด ทางกู้คืนที่มีอยู่ตอนนี้คือ manual งานนอกระบบทั้งหมด
- Fix: เพิ่ม guarded restore flow (admin เท่านั้น, confirm สองชั้น, dry-run diff กับข้อมูลปัจจุบันก่อนจริง) — **ขนาดใหญ่ ต้องออกแบบแยก ไม่แก้ในรอบนี้**
- Suggested command: `/impeccable shape` (ออกแบบ flow ก่อนเขียนโค้ด)

**[P0] สร้างสาขา/แผนกซ้ำได้ — เช็คแค่โค้ดซ้ำ ไม่เช็คชื่อซ้ำ** ✅ **แก้แล้ว**
- What: `createSite`/`createDepartment` เช็คแค่ `code` ซ้ำ ไม่เช็คชื่อใกล้เคียง/ซ้ำ
- Why it matters: ตรงกับ incident จริงที่เพิ่งเกิดในเซสชันนี้เป๊ะ (สร้าง site ซ้ำสำหรับลาดกระบัง/โรจนะเพราะไม่รู้ว่ามีอยู่แล้ว) — ถ้า UI เตือนไว้ก่อน จะไม่มีวันเกิดเหตุนี้
- Fix ที่ทำ: เพิ่มเช็คชื่อซ้ำแบบ case-insensitive ก่อนสร้าง ทั้ง `createSite` (ขอบเขตทั้งระบบ) และ `createDepartment` (ขอบเขตต่อสาขาเดียวกัน — แผนกชื่อเดียวกันมีได้จริงคนละสาขา เช่น "แผนกบัญชี" แยกต่อคลินิก ไม่บล็อกข้ามสาขา)

**[P1] Confirm dialog หลายแบบสำหรับ action ทำลายข้อมูลระดับเดียวกัน** — ตรวจเพิ่มแล้วพบว่าใหญ่กว่าที่ประเมินตอนแรก
- What: ลบสาขาใช้ pattern `confirmDel` local state เอง — **แต่ pattern นี้ใช้ซ้ำอยู่แล้วถึง 12 ไฟล์ทั่วทั้งแอป** (ไม่ใช่แค่ใน Settings) ขณะที่ Backup/Trash ใช้ `useConfirm()` hook ที่ต่างออกไป
- Why it matters: เป็นสอง convention คู่ขนานที่มีอยู่จริงทั้งระบบ ไม่ใช่ความไม่สม่ำเสมอเฉพาะจุดใน Settings — ย้ายแค่ไฟล์เดียว (site-coords-form.tsx) จะทำให้มันต่างจากไฟล์พี่น้องอีก 11 ไฟล์ที่ใช้ pattern เดียวกันอยู่ แทนที่จะแก้ปัญหาจริง
- Fix: **ไม่แก้ในรอบนี้** — ควรเป็น `/impeccable polish` แยกทั้งแอป ตัดสินใจว่าจะรวมเป็น convention เดียวหรือไม่ ไม่ใช่แก้ทีละไฟล์ใน Settings
- Suggested command: `/impeccable polish` (ขอบเขตทั้งแอป ไม่ใช่แค่ Settings)

**[P2] Hub รวม 9 ลิงก์ system เป็น grid แบนไม่แบ่งกลุ่มตามความเสี่ยง** — ยังไม่แก้ (ขอบเขตรอบหน้า)
- Fix แนะนำ: แยกกลุ่ม "ความเสี่ยงสูง" (Permissions/Trash/Backup/Bulk Import) กับ "การตั้งค่าทั่วไป"
- Suggested command: `/impeccable layout`

**[P3] ไม่มีช่องค้นหาข้าม 12 หน้า Settings** — ยังไม่แก้ (priority ต่ำ ขอบเขตรอบหน้า)

## Persona Red Flags

**Alex (ทีม IT ใช้บ่อย):** เมนู 2 ชั้น (7 แท็บ + 9 ลิงก์) ไม่มีค้นหา/ทางลัด เสียเวลาทุกครั้งที่เข้า — ส่วน bulk-import export→แก้→import ซ้ำ ออกแบบมาดีสำหรับ workflow ที่ทำซ้ำ
**Riley (stress-tester):** การสร้างชื่อซ้ำ (P0 ที่แก้แล้ว) คือบั๊กสไตล์ Riley ตรงตัว — ไม่มีอะไรกันการกดส่งซ้ำเร็วๆ หรือชื่อใกล้เคียงกันมาก่อน; ชื่อหมวด "asset (คีย์ผิด/ซ้ำ)" ใน trash-view.tsx เป็นหลักฐานว่าปัญหาแบบนี้เคยเกิดกับ asset มาแล้วและถูกแก้ด้วยระบบกู้คืน แต่ไม่เคยถูกป้องกันที่ต้นทางสำหรับสาขา/แผนก

## Minor Observations

- `backup-manager.tsx`: หลัง backup สำเร็จใช้ `window.location.reload()` แบบ hard reload แทน `router.refresh()` — ทิ้ง client state ทั้งหมด
- `ticket-system-client.tsx`: "รีเซ็ตเป็นค่าเริ่มต้น" เปลี่ยนฟอร์มทันทีไม่มี confirm (ยังไม่ทำลายจริงจนกว่าจะกด Save แต่เสี่ยงกดเผลอ)
- การ์ดสาขาใน `site-coords-form.tsx` ไม่มีช่องค้นหา/กรอง — วันนี้แค่ 10 สาขายังโอเค แต่ไม่ scale

## Questions to Consider

- Trash purge ถาวรไม่มี second-confirmation หน่วงเวลา — ระบบทะเบียนทรัพย์สินของโรงพยาบาล ควรบังคับให้ต้องมี admin คนที่สองอนุมัติ (four-eyes) ก่อนลบถาวรไหม แทนที่จะพอใจแค่ confirm ครั้งเดียว?
- หน้า Backup บอกให้ admin ดาวน์โหลดไปเก็บ Google Drive เอง "เพื่อความปลอดภัยสูงสุด" — ถ้านั่นคือ safety net จริง หน้า Backup ในระบบควรจะเป็นแค่ trigger+list พอไหม หรือควรมี restore flow ในตัวจริงๆ (P0)?
- Duplicate-site incident เพิ่งเกิดจริงรอบนึงแล้ว — การเช็คชื่อซ้ำตอนสร้าง (แก้แล้ว) พอไหม หรือระบบควรมีรายงาน "รายการที่อาจซ้ำ" เป็นระยะ แทนที่จะหวังว่าคนจะไม่พิมพ์ผิดอีก?
