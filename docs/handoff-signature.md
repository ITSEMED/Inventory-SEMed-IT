# Handoff — การปรับเส้นลายเซ็น (2569-11-07)

## สถานะ
ลงโค้ดแล้ว deploy แล้ว (`b406aef7` + คอมมิตปรับความหนาเส้นถัดมา) · แบบที่ผู้ใช้เลือก: `docs/mockups/signature-smoothing.html` แบบ B
(Artifact https://claude.ai/artifact/2pw8xtvap9JBf64xbyoDKP)

## ที่ผู้ใช้สั่ง (ห้ามเปลี่ยนโดยไม่ถาม)
- ระหว่างลาก เส้นตามนิ้วตรง ๆ · ยกนิ้วแล้วเส้นนั้นจัดตัวเป็นเส้นเนียน (220ms) — รอบแรกปรับไปพร้อมกับที่ลาก ผู้ใช้บอก "ยังเซ็นยาก"
- ค่าเริ่มต้น: ระดับ "น้อย" (25%) + เปิดเส้นหนาบางตามความเร็ว
- **ผู้เซ็นเลือกอะไรไม่ได้เลย** กล่องเซ็นไม่มีตัวเลือก · แอดมินตั้งที่ `/settings/signature-style` ที่เดียว (ทั้งระบบ)

## โค้ด
- ตรรกะ: `src/lib/signature-ink.pure.ts` (+ เทสต์) — resample → Gaussian (ปลายเส้นไม่เลื่อน) → เส้นโค้ง quadratic · `penWidths` ความหนาตามความเร็ว
- กล่องเซ็น: `SignatureCanvas` / `strokesToDataUrl` ใน `src/components/repairs/signature-pad.tsx` — ทุกจุดที่เซ็นใช้ตัวนี้ (signature-field ของฟอร์มสาธารณะ, sign-client ของเครื่องมือ PDF, โปรไฟล์)
- ค่า: AppSetting `signature_style` (JSON `{smooth, pen}`) · อ่านฝั่ง server `lib/signature-style-read.ts` · ฝั่งเบราว์เซอร์โหลดครั้งเดียวต่อหน้าจาก `GET /api/signature-style` (สาธารณะ อยู่ใน allowlist ของ `proxy.ts` เพราะฟอร์มสาธารณะไม่มี session) · บันทึก `lib/actions/signature-style.ts` (`requireAdmin` + `logAudit`)
- จุดเก็บค่าในเส้นเป็นสัดส่วน 0..1 + `t` (ms) — ลายเซ็นที่บันทึกไว้แล้วเป็น PNG ไม่ถูกปรับย้อนหลัง

## ทดสอบแล้ว
tsc + เทสต์ทั้งชุดสองเขตเวลา · production: กดบันทึกจริง 50% → คืน 25% (API อ่านค่าใหม่ทันที · audit log 2 แถว id 4409–4410 — เป็นการตั้งค่าจริงของแอดมิน ไม่ต้องลบ) · หน้าตั้งค่าเปิดได้ ลากเส้นในกล่องลองเซ็นได้ ไม่มี error ใน console · `/api/signature-style` ตอบ 200 โดยไม่ล็อกอิน

## ยังไม่ได้ทดสอบ
เซ็นด้วยนิ้วบนมือถือจริง (ความหนาเส้นที่ความเร็วจริงของมือ) · กล่องเซ็นในหน้าต่างส่งมอบ/รับคืน ใบซ่อม PM ฟอร์มสาธารณะบน production
