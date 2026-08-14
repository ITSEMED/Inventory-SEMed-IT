---
target: Software License (ซอฟต์แวร์/License key)
total_score: 10
max_score: 16
p0_count: 2
p1_count: 1
p2_count: 1
p3_count: 1
timestamp: 2026-08-14T07-37-28Z
slug: src-lib-actions-software-ts
---
Method: dual-agent (A: aa103a13d57fed6be · B: a0bd7626c6183a42c)

## Design Health Score

Average ≈ 2.4/4 (Acceptable). Weakest: Consistency (#4, score 1) and Error Prevention (#5, score 1).

## Design Specificity Verdict

**LLM assessment (A):** โมดูลนี้มีสถาปัตยกรรมสองชั้นซ้อนกัน — (A) `SoftwareLicense.licenseKey` legacy field แบบเดี่ยว และ (B) ระบบคลังคีย์เต็มรูปแบบ (`LicenseKey` pool) ที่เข้ารหัส/mask/gate ด้วย `secret:reveal`/audit ถูกต้อง ทั้งสองระบบไม่เคย reconcile กัน — ดูเผินๆ เหมือนทำการบ้านเรื่อง security มาดี (มี audit log, encryption, escalation ผูกกับระบบกลาง) แต่ประตูหลังที่เปิดโล่งคือฟิลด์เดิมที่ไม่มีใครไปปิด

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — grep ยืนยัน `licenseKey` ไม่มี `encrypt()`/`decrypt()` ครอบเลยสักจุด (8 จุดในโค้ด) ต่างจาก `LicenseKey.keyEnc` ที่ถูกต้อง, `licenseInstallation.create` ทั่วโปรเจกต์ = 0 ผลลัพธ์ (ฟีเจอร์นับ seat แบบ manual ตายทั้ง backend), จุด mutate ที่ไม่เช็ค seat quota = 2 จุด (`addLicenseKeys`, `assignLicenseKey`)

ทั้งสอง assessment ชี้ไปจุดเดียวกันโดยไม่เห็นผลกัน (licenseKey ไม่เข้ารหัส + ไม่มี seat cap) — สัญญาณหนักแน่นว่าเป็นบั๊กจริง

## Overall Impression

ต่างจากโมดูลอื่นในเซสชันนี้ตรงที่ทีมได้สร้าง pattern ที่ถูกต้องไว้แล้วจริงๆ (key pool เข้ารหัส + reveal-gate + audit) แต่ไม่ได้ apply กับฟิลด์ legacy ที่ใช้งานบ่อยกว่า — เป็นความไม่สม่ำเสมอที่อันตรายกว่าการไม่มี pattern ที่ถูกต้องเลย เพราะสร้างภาพลวงว่าระบบปลอดภัยครบแล้ว

## What's Working

1. Key pool (`LicenseKey.keyEnc`) เข้ารหัส AES-256-GCM จริง เก็บ `keyMasked` (5 ตัวท้าย) แยกไว้โชว์โดยไม่ต้อง decrypt
2. `revealLicenseKey` แยก capability `secret:reveal` จาก `software:write` พร้อม audit log ทุกครั้งที่เปิดดู
3. Escalation ผูกกับระบบกลางถูกต้อง (`expiryDate` ใน `alerts/registry.ts`)
4. Seat formula แหล่งเดียว (`lib/software/seat-usage.ts`) แก้ปัญหาที่เคยมีจริง (หน้าหลักกับ compliance คิดคนละสูตร)
5. Soft-delete + guard เปิดหน้า (`deletedAt` เช็คใน `[id]/page.tsx`)

## Priority Issues

**[P0] `SoftwareLicense.licenseKey` เป็น sensitive field ที่ไม่เข้ารหัสเลย** ✅ **แก้แล้ว**
- What: เก็บ plaintext ตรงๆ, โชว์เต็มในหน้า detail ให้ทุกคนที่เปิดหน้าเห็นทันทีโดยไม่ต้องผ่าน `secret:reveal`/audit — ต่างจาก key pool ที่ทำถูกต้องอยู่ข้างๆ
- Why it matters: CLAUDE.md ระบุชัดว่า field ประเภทนี้ต้องเข้ารหัส (เทียบ os_product_key/ms_product_key) ถ้า DB รั่วหรือมีคนดู backup โดยไม่มีสิทธิ์ ก็ยังได้ license key ไปฟรีๆ ผ่านฟิลด์นี้
- Fix ที่ทำ: เข้ารหัสด้วย `encrypt()` (idempotent, ไม่ต้อง backfill) ก่อนเขียน DB ทั้ง create/update; เพิ่ม `revealSoftwareLicenseKey()` action gate ด้วย `secret:reveal` + audit log; ฟอร์มแก้ไขเว้นว่างช่อง License Key เสมอ (ไม่โชว์ ciphertext กลับมา, พิมพ์ใหม่เท่านั้นถึงจะเปลี่ยน — ตาม pattern เดียวกับ `secretField` ในฟอร์มแก้ไข asset) หน้ารายละเอียดใช้ปุ่ม reveal/mask แทนโชว์ตรงๆ

**[P0] Key pool ไม่มี cap กับ totalSeats — เพิ่ม/assign ได้ไม่จำกัด** ✅ **แก้แล้ว**
- What: `addLicenseKeys`/`assignLicenseKey` ไม่เทียบ `keys.length` กับ `license.totalSeats` เลย — paste คีย์ 50 บรรทัดเข้า license ที่ซื้อ 10 seat ได้เงียบๆ
- Why it matters: โมดูลที่ตั้งใจสร้างมาเพื่อ SAM compliance กลับไม่มี guard เรื่อง over-deploy ที่สำคัญที่สุด
- Fix ที่ทำ: `addLicenseKeys` เช็คจำนวนคีย์ที่มีอยู่ + ที่จะเพิ่มใหม่เทียบกับ `totalSeats` (ถ้าตั้งไว้) ปฏิเสธพร้อมบอกว่าเพิ่มได้อีกกี่คีย์; dedupe คีย์ซ้ำภายใน batch เดียวกัน

**[P1] `assignLicenseKey` ไม่มี status-transition guard — เสี่ยง race condition** ✅ **แก้แล้ว**
- What: update `status`/`assetDbId` โดยไม่เช็คว่าคีย์ยัง `available` จริงหรือไม่ — สองคน assign คีย์เดียวกันพร้อมกันจะเขียนทับกันเงียบๆ
- Fix ที่ทำ: เปลี่ยนเป็น `updateMany({where: {id, status:"available"}, ...})` แบบ atomic เช็ค-แล้ว-เขียนในคำสั่งเดียว ถ้า `count===0` แจ้ง error ให้รีเฟรชแล้วลองใหม่

**[P2] ไม่มี audit log สำหรับ mutation ในคลังคีย์ (add/assign/unassign/delete)** ✅ **แก้แล้ว**
- Fix ที่ทำ: เพิ่ม `logAudit` ครบทุก mutation ใน `license-keys.ts` ให้ระดับเดียวกับ `revealLicenseKey`/`software.ts`

**[P3] ไม่มี duplicate-license check ตอนสร้าง (`createSoftware`)** ✅ **แก้แล้ว**
- Fix ที่ทำ: เพิ่มเช็คชื่อ+เวอร์ชันซ้ำแบบ case-insensitive ก่อน create

## ยังไม่แก้ (นอกขอบเขตรอบนี้)

- **[P1]** Seat usage (`usedSeats`) ไม่นับจาก key pool assignment เลย — license ที่จัดการผ่านคลังคีย์อย่างเดียว (ไม่ตั้ง `seatSource`) จะโชว์ "0/N seat" ตลอดกาลแม้ assign ครบแล้ว เป็นการตัดสินใจ product ว่าจะรวม 3 แหล่งนับเป็นสูตรเดียวหรือให้แอดมินเลือกทางใดทางหนึ่งต่อ license — ควรถามทีมก่อนแก้
- `LicenseInstallation` ฟีเจอร์ตายทั้ง backend (ไม่มี server action สร้างแถวเลย) — เป็นคำถามผลิตภัณฑ์ว่าจะ implement หรือ deprecate

## Persona Red Flags

**Alex (power user):** เดิมเสี่ยง race condition ตอน assign หลายคีย์พร้อมกัน (แก้แล้ว)
**Riley (ตรวจสอบ compliance):** เดิมตัวเลข seat ไม่ตรงความจริงถ้าใช้ workflow คลังคีย์ (ยังไม่แก้ — ต้องตัดสินใจ product ก่อน)
**Jordan (มือใหม่):** เดิมเข้าใจผิดว่า "License Key" ในฟอร์มหลักเข้ารหัสเหมือนคลังคีย์ (แก้แล้ว — เข้ารหัสจริงแล้วทั้งคู่)
**Sam (security-conscious):** จะยกธง P0 ทันทีที่เห็น field เดียวหลุดจากมาตรฐาน — แก้แล้ว ครบทุกจุดตามมาตรฐานเดียวกันแล้ว

## Questions to Consider

- `totalSeats` ควรผูกเป็น hard cap (บล็อกจริง) หรือคง soft warning ต่อไป — ตอนนี้แก้แค่จุด `addLicenseKeys` (เพิ่มคีย์เกิน) แต่ `seatSource`-based usage ยังเป็น soft badge เหมือนเดิม
- seat usage ที่แท้จริงควรรวม 3 แหล่ง (seatSource/LicenseInstallation/LicenseKey.assigned) เป็นสูตรเดียวหรือไม่?
- `LicenseInstallation` มีแผนจะ implement จริงหรือควร deprecate ทิ้ง?
