---
target: mockup A repair ticket detail
total_score: 23
max_score: 36
na_heuristics: 9
p0_count: 0
p1_count: 3
target_identity: "file:C:\\Users\\IT\\Documents\\GitHub\\Inventory-SEMed-IT\\docs\\mockups\\repair-ticket-nx-minimal.html"
target_fingerprint: "sha256:b0d81d89ccefa7b15b87cc60abd3f5ad4d1a18ad12e97043de9c5d8812495a21"
target_path: "C:\\Users\\IT\\Documents\\GitHub\\Inventory-SEMed-IT\\docs\\mockups\\repair-ticket-nx-minimal.html"
timestamp: 2026-10-06T01-38-04Z
slug: docs-mockups-repair-ticket-nx-minimal-html
---
Method: dual-agent (A: design-review agent · B: detector + browser-evidence agent)

# Critique — mockup แบบ A หน้ารายละเอียดใบซ่อม (docs/mockups/repair-ticket-nx-minimal.html)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | ไม่มีหน้าตาของสถานะ "อนุมัติแล้ว" · บนมือถือรางซ่อนวันที่ทุกขั้นยกเว้นขั้นปัจจุบัน |
| 2 | Match System / Real World | 3 | ใบซ่อมภายในยังมีขั้น "ส่งซ่อม" · ใช้ 3 คำเรียกของเดียวกัน (ใบซ่อม/ใบงาน/ใบงานซ่อม) |
| 3 | User Control and Freedom | 2 | ไม่มีปุ่มถอนอนุมัติ · ยกเลิกใบอยู่หลัง summary สูง 28px |
| 4 | Consistency and Standards | 3 | ปุ่ม "รับคืน ปิดงาน" disabled ขัด DESIGN.md §7 (ปุ่มเปิดเสมอ + guard ฝั่ง server) |
| 5 | Error Prevention | 2 | ช่องความคิดเห็นไม่บอกว่าใครเห็น (ภายใน/ผู้แจ้ง) · ข้อความยกเลิกใบไม่บอกว่าย้อนไม่ได้ |
| 6 | Recognition Rather Than Recall | 3 | สัญญาณอาการซ้ำของเครื่องซ่อนหลังปุ่มสลับท้ายหน้า |
| 7 | Flexibility and Efficiency | 2 | ไม่มีปุ่มคัดลอก S/N เลขเคลม เลขใบ · ปุ่มหลักบนมือถืออยู่เลยจอแรก |
| 8 | Aesthetic and Minimalist Design | 2 | "เกินวงเงิน รออนุมัติ" 4 ที่ · ผลซ่อมซ้ำ 3 ที่ · การ์ดว่าง 3–4 ใบ |
| 9 | Error Recovery | n/a | mockup ไม่มีสถานะ error |
| 10 | Help and Documentation | 3 | คำอธิบายใต้ปุ่มและ empty state ดี |
| **Total** | | **23/36 (64%)** | **Acceptable** |

## Design Specificity Verdict

LLM assessment: ~70% คือหน้ารายละเอียดคำร้องเปลี่ยนเนื้อหา ~30% ออกแบบเพื่อใบซ่อมจริง (ปุ่มขั้นถัดไปเป็นเหตุการณ์, ยอดเงิน+วงเงินในปุ่มอนุมัติ, เบอร์ร้านกดโทร, ประกันอะไหล่) ข้อเท็จจริงเฉพาะของใบซ่อมหายหรืออยู่ท้ายหน้า (S/N ตัวแทน, ชิ้นส่วนที่ซ่อม, ผู้อนุมัติ, อาการซ้ำ) ผังมือถือ = ผังเดสก์ท็อปซ้อนกัน

Deterministic scan: `impeccable detect` บนไฟล์ = 0 findings (DOM สร้างด้วย JS — ไม่ใช่หลักฐานว่าสะอาด) · สแกน URL ที่เรนเดอร์ = 19 findings: low-contrast ×12 (false positive — วัดพิกเซลจริง 5.8–18:1), dark-glow ×3 (จริง: .nxr-dot, .nxr-rail .fill, li.now>i — ของธีม nx), layout-transition ×1 (จริง: width .6s ของ .fill ปิดเมื่อ reduced motion), line-length ×1 (แถบอธิบายของ mockup), overused-font ×1 (ธีมฟอนต์เดียวโดยตั้งใจ), gpt-thin-border-wide-shadow ×1 (advisory, ปุ่มหลัก) · inject detect.js สำเร็จ 9 รอบ (headless — ไม่มี overlay ที่ผู้ใช้มองเห็น)

## Overall Impression
ทิศทางถูก (เลิกแท็บ 6 อัน, ปุ่มเป็นเหตุการณ์) แต่ยังเป็นหน้าของคนนั่งโต๊ะ โอกาสใหญ่สุด: จอแรกบนมือถือต้องตอบว่า "ต้องทำอะไรต่อ"

## What's Working
1. ปุ่มขั้นถัดไปพูดเป็นเหตุการณ์ ไม่ใช่สถานะ
2. เลิกแท็บ 6 อัน — เดสก์ท็อปเห็นอะไหล่ ความคิดเห็น ต้นทุน เวลา พร้อมกัน
3. วินัยของธีม: ไม่มี scroll แนวนอน, คอนทราสต์ข้อความที่ใช้งานได้ ≥5.3:1 สองโหมด, สีมีข้อความกำกับ, วงโฟกัสชัด

## Priority Issues

- **[P1] จอแรกบนมือถือไม่มีปุ่มให้ทำอะไร** — 360×686: ปุ่มหลักที่ y=1038px (ใบเลยกำหนด) / 793px (ใบรออะไหล่) จากหัว #page · nxr-info สูง 418px · หน้ายาว 3,510px (5.1 จอ) · ไม่มีอะไร sticky. Fix: จอแคบเรียง พาดหัว → ขั้นของงาน → ข้อมูลเครื่อง, ย่อแถบข้อมูลเหลือเครื่อง+ร้าน, ปุ่มหลักเกาะขอบล่าง, clamp h1 ด้วย .clamp/.more. Command: /impeccable adapt
- **[P1] ข้อเท็จจริงของใบซ่อมหายจากหน้าเดิม** — S/N ตัวที่ได้มา, ชิ้นส่วนที่ซ่อม, IP, ผู้อนุมัติ+เวลา, หลักฐานล้างข้อมูล, ส่วนต่างค่าจริง/ประมาณการ, คัดลอกลิงก์ติดตาม, แก้ไขล่าสุด. Fix: ช่องมีเงื่อนไขในแถบข้อมูล + แถวอนุมัติ/ส่วนต่างในการ์ดต้นทุน. Command: /impeccable harden
- **[P1] ช่องความคิดเห็นไม่บอกว่าใครจะเห็น** — ของจริงมี "บันทึกภายใน"/"ตอบผู้แจ้ง" (ไม่ใช่ภายใน = โผล่หน้าติดตามสาธารณะ). Fix: คงตัวเลือกข้างปุ่มส่ง ค่าเริ่มต้นภายใน + ป้ายต่อความคิดเห็น. Command: /impeccable harden
- **[P2] จังหวะอนุมัติออกแบบไม่ครบ** — ปุ่ม disabled (คำอธิบาย 2.5:1, หลุด tab order, ขัด §7), ไม่มีหน้าตาของคนไม่มีสิทธิ์ repair:approve, ไม่มีสถานะหลังอนุมัติ, ไม่มีถอนอนุมัติ. Fix: ปุ่มกดได้เสมอแล้วตอบเหตุผล, แถว "รออนุมัติจาก…", แสดงผู้อนุมัติ+ถอนในการ์ดต้นทุน. Command: /impeccable harden
- **[P2] ของสำคัญน้อยได้ที่ดี ของสำคัญมากอยู่ท้ายหน้า** — การ์ดขั้นของงานว่าง ~190px, การ์ดว่าง 3–4 ใบ, ตัวเลขใหญ่ไม่ตามสถานะ, อาการซ้ำอยู่ท้ายหน้า. Fix: ตัวเลขใหญ่ตามสถานะ, ป้ายอาการซ้ำใกล้พาดหัว, ยุบการ์ดว่างเป็นแถวเดียว, รวม "งานนี้ปิดแล้ว" กับ "ผลการซ่อม". Command: /impeccable distill

## Persona Red Flags
- ช่าง IT ยืนหน้าเครื่อง/คุยกับร้าน มือเดียว: เบอร์ร้าน 13px 91×38px ตัดบรรทัดกลางเบอร์ · S/N ตัดกลางสตริง · วันคาดคืนถูกซ่อนบนมือถือ · ช่องความคิดเห็นลึก ~2,080px
- Alex: ไม่มีปุ่มคัดลอก S/N/RMA/เลขใบ · "เครื่องนี้ (3)" นับใบปัจจุบัน
- Sam: เหตุผลของปุ่ม disabled เข้าไม่ถึง · summary สูง 28px · section 8 ใบไม่มีชื่อ
- Casey: หน้ายาว 3,510px 12 การ์ด ไม่มีจุดยึด

## Minor Observations
- .nxv-tfile ตัวไทย 12px (< 13px) · ปุ่มสลับ 40px · ลิงก์รหัสอุปกรณ์/คำร้องสูง 19px
- .nxv-tsign ล้นการ์ด 7px ที่ 360px (scenario 2)
- ป้าย "รออะไหล่มา 41 วัน" อ้างสิ่งที่ระบบไม่ได้เก็บ (นับจากเปิดใบ)
- audit log สลับสถานะ 3 ครั้งใน 17 วิ — ควรยุบ
- เส้นรางวิ่งตลอดแม้ใบค้าง 41 วัน
- "ค่าประมาณการ ฿0" ในใบเคลม · "ไม่เกินวงเงิน" สีเขียวบนใบ ฿0
- mockup ไม่มี doctype / viewport meta

## Questions to Consider
1. ใบรออะไหล่ 41 วัน ปุ่มหลักควรเป็นสิ่งที่ช่างทำได้ตอนนี้ (ตามของ/แก้วันคาดคืน) ไหม
2. พาดหัวควรเป็นอาการ หรือตัวตนของเครื่อง+ร้าน
3. บนมือถือ: หน้ายาวหน้าเดียว หรือปุ่ม+ข้อมูลหลักแล้วพับ 4 ส่วน
