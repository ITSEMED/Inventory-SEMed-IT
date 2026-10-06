---
target: mockup C repair ticket detail
total_score: 28
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
target_identity: "file:C:\\Users\\IT\\Documents\\GitHub\\Inventory-SEMed-IT\\docs\\mockups\\repair-ticket-nx-minimal-c.html"
target_fingerprint: "sha256:eebefc1cd5c50a536360c6ff66970c4e17a36b95f13b7054395d81097a3e4ea9"
target_path: "C:\\Users\\IT\\Documents\\GitHub\\Inventory-SEMed-IT\\docs\\mockups\\repair-ticket-nx-minimal-c.html"
timestamp: 2026-10-06T02-31-17Z
slug: docs-mockups-repair-ticket-nx-minimal-c-html
---
Method: dual-agent (A: design-review agent · B: detector + browser-evidence agent)

# Critique — mockup แบบ C หน้ารายละเอียดใบซ่อม (docs/mockups/repair-ticket-nx-minimal-c.html)

แบบ C = แบบ A ที่แก้ตามรอบวิจารณ์แรก (23/36) + ปุ่มยกเลิกใบงานย้ายขึ้นหัวหน้าตามที่ผู้ใช้สั่ง

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | กดอนุมัติแล้วไม่มีข้อความยืนยัน โฟกัสหลุดไป BODY |
| 2 | Match System / Real World | 3 | มือถือ: ปุ่มยกเลิกเป็นไอคอนกากบาทในวงกลม อ่านว่า "ปิด" |
| 3 | User Control and Freedom | 3 | Esc ปิดแถบยืนยันไม่ได้ |
| 4 | Consistency and Standards | 3 | ปุ่ม 3 ตระกูล (nxr-do / nxv-cbtn / nxr-link) · h1 ไม่ clamp |
| 5 | Error Prevention | 2 | ข้อความยืนยันยกเลิกไม่ตรง cancelRepair · ปุ่มยืนยันห่างปุ่มเปิด 91px |
| 6 | Recognition Rather Than Recall | 3 | หัวหน้าบนมือถือ = ไอคอนไม่มีข้อความ 5 ตัว |
| 7 | Flexibility and Efficiency | 2 | 1024px + เมนูข้าง (679px) ทุกส่วนถูกพับ |
| 8 | Aesthetic and Minimalist Design | 3 | "เกินวงเงิน" 4 ครั้งในจอเดียว · การ์ดขั้นของงานว่าง 160–236px |
| 9 | Error Recovery | 3 | ข้อความ "ยังปิดงานไม่ได้" ชัด แต่บนมือถือแสดงที่ y=1482 (นอกจอ) |
| 10 | Help and Documentation | 3 | คำอธิบายใต้ปุ่มดี |
| **Total** | | **28/40 (70%)** | **Good (low end)** |

## Design Specificity Verdict

LLM assessment: เป็นใบซ่อมชัดเจน (ตัวเลขใหญ่ตามสถานะ, เบอร์ร้านในบรรทัดเครื่อง, ป้ายอาการซ้ำ) จุดอ่อนคือครึ่งล่าง — details 6 ใบน้ำหนักเท่ากันอ่านเป็น accordion ทั่วไป และของเฉพาะตัวหลายอย่างไม่มีข้อมูลรองรับ

Deterministic scan: `impeccable detect` บนไฟล์ = 0 (DOM สร้างด้วย JS) · สแกน URL = 22 findings: low-contrast ×11 (false positive — พิกเซลจริง 5.8–17.7:1), cramped-padding ×4–5 (false positive — ปุ่ม min-height 44/48 จัดกลาง), dark-glow ×3 (จริง, ของธีม nx), gpt-thin-border-wide-shadow ×1 (จริง, advisory, .nxr-do.pri), layout-transition ×1 (จริง, .nxr-rail .fill), overused-font ×1 และ line-length ×1 (false positive) · inject detect.js สำเร็จ 5 รอบ (headless ไม่มี overlay ที่ผู้ใช้เห็น)

## Overall Impression
แก้ปัญหาหลักของ A ได้จริง (จอแรกมือถือตอบ "ต้องทำอะไร") ที่เหลือคือ "ความจริง" ของสิ่งที่หน้าบอก: ข้อความยืนยันยกเลิก, แถบล่างเสนอปุ่มที่กดไม่ผ่าน, ของที่ระบบยังรองรับไม่ได้

## What's Working
1. ตัวเลขใหญ่ตามสถานะในการ์ดขั้นของงาน (มือถือ y=554–599 เหนือ dock 617)
2. จัดการสิทธิ์ตรงไปตรงมา — ปุ่มกดได้เสมอ อธิบายเหตุผล, แถว "รออนุมัติ" สำหรับคนไม่มีสิทธิ์
3. ป้าย ภายใน/ผู้แจ้งเห็น ต่อข้อความ + ช่องติ๊กรีเซ็ตเป็นภายในหลังส่ง

## Priority Issues

- **[P1] ข้อความยืนยันยกเลิกไม่ตรงกับ cancelRepair** — บอก "เครื่องกลับสู่สถานะเดิม" แต่จริง: asset → spare + ล้าง assignedTo/assignedDate (default), คืนอะไหล่เข้าคลัง (releaseRepairPartsInTx), null cost+estimatedCost, syncRequestFromTicket(cancelled) ปิดคำร้องต้นทาง (ยืนยันจาก src/lib/actions/repairs.ts:484–529). Fix: สร้างข้อความจากสถานะจริงของใบ. Command: /impeccable clarify
- **[P1] ตำแหน่งปุ่มยกเลิกเสี่ยงกดพลาด** — เดสก์ท็อป: ปุ่มยืนยันห่างปุ่มเปิด 91px, layout เลื่อน 106px · มือถือ: ไอคอนอย่างเดียว 49×44 ห่างปุ่มแก้ไข 8px (แถว 2 ใช้ 163/314px) · Esc ไม่ปิด · role=alertdialog บนแถบ non-modal · dock ยังโชว์ "อนุมัติ" ระหว่างยืนยัน. Fix: "ไม่ยกเลิก" อยู่ใต้ปุ่มเปิด, คงข้อความบนมือถือ + margin-left:auto, Esc, ซ่อน dock, role=group. Command: /impeccable harden
- **[P1] dock เสนอปุ่มที่กดไม่ผ่าน + คำตอบนอกจอ** — non-approver เห็น dock "รับคืน ปิดงาน" แบบ primary; .nxv-cmsg โผล่ y=1482 (จอเห็น 0–617). Fix: dock เป็นบรรทัดสถานะ "รออนุมัติค่าซ่อม" + ปุ่มโทร; ข้อความตอบกลับใน dock. Command: /impeccable adapt
- **[P2] ข้อมูลปริมาณมากทำผังพัง** — อาการ 300 ตัวอักษร: h1 10 บรรทัด/312px ที่ 360 (stage y=713 ตกจอ) · 15 ความคิดเห็น: stage card 2141px (ว่าง ~1576) · 30 log: 2086px · ปัจจุบันว่าง 160–236px. Fix: h1.clamp + ปุ่มแสดงทั้งหมด, .nxr-dt align-items:start, จำกัดรายการ + "ดูทั้งหมด N". Command: /impeccable harden
- **[P2] อนุมัติแล้วเงียบ + โฟกัสหาย** — ไม่มีข้อความ, activeElement=BODY หลัง approve/revoke/return/send. Fix: ประกาศใน role=status, คืนโฟกัสปุ่มหลักใหม่ (ห้ามติดไปในโค้ด React). Command: /impeccable harden
- **[P2] เกณฑ์พับไม่ตรงเจตนา** — 1024+เมนู = 679px < 860 → พับทุกส่วน. Fix: แยกเกณฑ์พับ (~560cq) จากเกณฑ์ 2 คอลัมน์ (860). Command: /impeccable adapt
- **[P2] โหมดสว่างคอนทราสต์ไม่ผ่าน** — .nxv-cvis.pub 3.74 · .nxr-tag.sig ok 4.12 · .nxr-st ok 4.16 · "อาการเดิม" 4.42 · warn tag 4.48–4.50 (โหมดมืด 0 failures, ต่ำสุด 5.34). Command: /impeccable colorize

## Persona Red Flags
- ช่าง IT มือเดียว: S/N หลังแถวพับบนมือถือ · คำใบ้ "ปุ่มด้านบน" ผิดบนมือถือ · Enter ส่งทันทีบนคีย์บอร์ดมือถือ
- Alex: 1024 ต้องกดเพิ่ม 3 ครั้ง · ไม่มีกางทั้งหมด
- Casey: ปุ่มโทร 2 ปุ่มในจอเดียว · dock "พิมพ์ใบซ่อม" ถาวรบนใบปิดแล้ว (69px)
- Sam: h2 ใน summary · dock บังองค์ประกอบที่โฟกัส 6 จุดที่ 360 (รวม #cm) · copy ไม่มี live region

## Minor Observations
- ข้อความใต้รางมือถือตัดบรรทัด ("คาด 2 / ต.ค.") · .nxr-other สูง 104px ตอนปิด
- .nxv-csecs แถวสูงไม่เท่า เหลือว่าง 139–315px
- ไอคอนคัดลอกหลังเลขคำร้อง = ลิงก์ติดตาม (กำกวม)
- แถบเทียบค่าซ่อม 3–10% · คำไม่ตรงระบบ (ใบงาน/ใบซ่อม, เปลี่ยนตัวใหม่ให้/เปลี่ยนเครื่องใหม่, เปิดเคส/เปิดเรื่อง RCA)
- ความคิดเห็นหลายบรรทัดแสดงเป็นบรรทัดเดียว · ร่างหายเมื่อ re-render
- กล่องลายเซ็น #fff · จุดสถานะกะพริบในใบปิดแล้ว · ไม่มี doctype/lang

## ระบบยังรองรับไม่ได้ (ต้องมีงานใหม่)
ตรวจอาการซ้ำ · ชื่อผู้มีสิทธิ์อนุมัติ · ขนาดไฟล์ · ยุบ log · แถบเทียบค่าซ่อม · ปุ่มลัดตั้งวันคาดคืน + คำว่า "ระบบจะเตือน" · S/N เดิมหลังทดแทน

## จากหน้าเดิมที่ยังขาด
ลบความคิดเห็นของตัวเอง + ผู้แจ้งเขียนจากหน้าติดตาม · ยกเลิกอะไหล่ที่เบิก + หมายเหตุ · รูปย่อ/เปิด/ลบไฟล์ · เคส RCA ที่ผูกอยู่ · wipeMethod + ผู้ยืนยัน · คำใบ้ผูกชิ้นส่วน · ร้าน/ช่างเป็นแถวข้อมูล · ส่วนต่างค่าจริง/ประมาณการ (ไม่ได้แสดงในสถานการณ์ใด) · สถานะ open "รอส่ง"

## Questions to Consider
1. S/N ควรอยู่จอแรกไหม
2. dock จำเป็นไหมในใบปิดแล้ว/รออนุมัติ
3. "อนุมัติค่าซ่อม" ควรหน้าตาเดียวกับ "แจ้งรออะไหล่" ไหม
