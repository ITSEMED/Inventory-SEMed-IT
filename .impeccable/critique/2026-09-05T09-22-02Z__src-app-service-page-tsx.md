---
target: /service (public hub — HIS/CRM copy)
total_score: 20
max_score: 40
na_heuristics: 
p0_count: 2
p1_count: 1
timestamp: 2026-09-05T09-22-02Z
slug: src-app-service-page-tsx
---
Method: dual-agent (A: design review · B: detector + browser evidence)

# Critique: /service — หัวข้อการ์ดแรกที่เพิ่ง dump "HIS, CRM" เข้าไป

## Design Health Score
| # | Heuristic | Score | Key Issue |
|---|---|---|---|
| 1 | Visibility of System Status | 3 | หลังเลือก stream ไม่มีที่ไหนยืนยันว่าเรื่องนี้จะไปถึงใคร |
| 2 | Match System / Real World | 1 | HIS/CRM/สารสนเทศ ไม่มีคำอธิบาย · "แจ้งซ่อม" สื่อว่าของพัง ไม่ใช่โปรแกรมค้าง |
| 3 | User Control & Freedom | 2 | สลับ stream กลางฟอร์มด้วย window.location.href ชนกับ useUnsavedChangesGuard → native "Leave site?" |
| 4 | Consistency & Standards | 2 | การ์ด 5 ใบมีไวยากรณ์ 3 แบบ · คำบนการ์ด ≠ คำใน dropdown |
| 5 | Error Prevention | 1 | จุดอ่อนสุด — การ์ดโฆษณา HIS/CRM แต่ landing ตั้ง default เป็น IT เสมอ |
| 6 | Recognition Rather Than Recall | 2 | ต้องจำว่าปัญหาอยู่กลุ่มไหนใน 3 กลุ่ม แล้วเลือกซ้ำอีกจอ |
| 7 | Flexibility and Efficiency | 3 | ?stream= deep-link ใช้ได้จริง แต่การ์ดฮับไม่เคยใช้ |
| 8 | Aesthetic and Minimalist | 2 | การ์ดใบแรกสูงกว่าใบอื่น 26-45% · รายการ 5 บริการพิมพ์ซ้ำ 2 รอบ |
| 9 | Error Recovery | 3 | ไม่มีทางกู้เคส "แจ้งผิดประเภทไปแล้ว" |
| 10 | Help and Documentation | 1 | ไม่มีจุดใดบอกว่า HIS/CRM คืออะไร |
| **Total** | | **20/40** | ต่ำกว่าเกณฑ์ — ด้านความสวยดี ด้านกันพลาดล้มเหลว |

## Design Specificity Verdict
เปลือกเฉพาะเจาะจงมาก (ระบบสี --svc ต่อการ์ด, สีการ์ด=คำสัญญาปลายทาง ยืนยันด้วยภาพจริง) แต่ hubTitle ของการ์ด repair คือการ dump 3 stream ลงหัวข้อเดียว — แก้ IA ด้วยการพิมพ์คำเพิ่มแทนแก้โครงสร้างเมนู

Deterministic scan: detect.mjs ทั้ง src/app/service และ src/app/report-issue = 0 findings (sanity-checked ว่าเครื่องมือทำงานจริง) ปัญหาทั้งหมดเป็นเชิง IA/copy ที่ detector จับไม่ได้

หลักฐานเบราว์เซอร์บน production จริง (1440/375, public ไม่ต้อง login): ไม่มี horizontal overflow, touch target <44px = 0 ตัว, console สะอาด, axe 0 violations สี (แต่ landmark-one-main/region moderate เพราะไม่มี <main>, color-contrast incomplete จาก bgGradient/elmPartiallyObscuring — h1 ใช้ gradient text วัดคอนทราสต์ไม่ได้เลย) วัดจริง: การ์ด repair สูง 110px(desktop)/159px(mobile) vs การ์ดอื่น 87/110 ที่ 375px หัวข้อขึ้น 2 บรรทัดตัดกลาง "HIS, CRM /" ↵ "แจ้งซ่อม" ยืนยัน /report-issue มี stream picker จริง default เป็น IT เสมอเว้นแต่มี ?stream= แนบมา

## Overall Impression
แก้ปัญหา "3 ระบบยัดเข้าการ์ดเดียว" ผิดทาง สร้างจุดตัดสินใจซ้ำสองรอบ (การ์ด→dropdown) โดยรอบสอง default อันตราย ระบบมีทุกอย่างที่ต้องใช้แล้ว (deep-link, accent สี) แค่ยังไม่ต่อกับการ์ดฮับ

## What's Working
1. public-services.ts เป็น single source of truth ที่ทำงานจริง
2. CombinedTrackLookup แก้ปัญหาถูกจุดที่สุด (ยุบ 5 ประเภทเหลือช่องเดียว) — แต่ครึ่งบนของหน้าเดียวกันทำตรงกันข้าม
3. รายละเอียดที่มักถูกลืมทำครบ (tap target, BackLink, draft, focus management)

## Priority Issues

[P0] การ์ดใบเดียวยัด 3 stream — ควรแยกเป็น 3 การ์ด
What: public-services.ts:68 ยัด IT/HIS/CRM ลงหัวข้อเดียว โยนภาระไปที่ dropdown ที่ default เป็น IT เงียบๆ
Why: ต้นทุนพื้นที่จริงแค่ +171px มือถือ, สี accent มีอยู่แล้วใน RequestStream, ถ้ามี stream ที่ 4 หัวข้อนี้พิสูจน์ในตัวว่า scale ไม่ได้
Fix: เพิ่ม ServiceKey "his"/"crm" แต่ละอันลิงก์ ?stream= ตรงๆ

[P0] หน้าปลายทางไม่ยืนยันการเลือก และบอกข้อมูลผิด
What: ?stream=his ได้หน้าตาเดียวกับ IT ทุกพิกเซล ท้ายหน้าเขียนว่า "ส่งตรงถึงฝ่าย IT" ซึ่งเท็จสำหรับ HIS/CRM
Why: กระทบตัวเลข KPI P1 จริง ไม่ใช่แค่ UX — เรื่องที่หลุดเข้า it_support จะถ่วง M2 ของ IT แทน
Fix: ผูก title/footer/SLA เข้ากับ stream ที่ resolve แล้ว

[P1] สลับ stream กลางฟอร์ม → native "Leave site?" ทั้งที่รูปแนบหายจริง
Fix: ตั้งธง switchingStream ก่อนเปลี่ยน URL ให้ guard ข้ามรอบนั้น

[P2] Copy ของการ์ดทั้ง 5 ไม่เป็นระบบเดียวกัน — ไวยากรณ์ 3 แบบปน, รายการ 5 บริการท่องซ้ำ 2 รอบ

## Persona Red Flags
พยาบาลแจ้งบั๊ก HIS: รู้ว่าการ์ดเป็นของตัวเองแต่ไม่มั่นใจ (คำ "แจ้งซ่อม" ฟังดูเหมือนของพัง) landing ยืนยันความลังเลด้วยไอคอนประแจ+หัวเรื่อง IT — เสี่ยงกดส่งแบบไม่แตะ dropdown
พนักงานใหม่: ไม่มีคำอธิบาย HIS/CRM สักตัว ไม่มีทางออก "ไม่แน่ใจ"
คนสแกน QR รีบ: หัวข้อขึ้น 2 บรรทัดตัดจุดแย่สุด อ่านแค่บรรทัดแรกแล้วมองข้ามว่าเป็นการ์ดแจ้งซ่อมทั่วไปด้วย

## Minor Observations
metadata.title ตายตัวเป็น "แจ้งปัญหา IT" · คำใน dropdown ไม่ตรงกับคำบนการ์ด · axe เจอ landmark-one-main/region (ไม่มี <main>) · access card ไม่มี trackHref แต่ copy โฆษณาว่าค้นได้

## Questions to Consider
1. ครึ่งบน-ล่างของหน้าเดียวกันใช้ปรัชญาคนละอัน (บังคับเลือกประเภท vs ไม่ต้องรู้ประเภท) ทำไม?
2. ทำไมผู้แจ้งต้องตัดสินเองว่าปัญหาเป็นของ HIS หรือ IT — ถ้ามีปุ่ม "โอนเรื่องข้าม stream" ที่หลังบ้าน ปัญหา intake นี้จะเบาลงทันที
3. ถ้ามี stream ที่ 4 การ์ดนี้จะเขียนว่าอะไร?
