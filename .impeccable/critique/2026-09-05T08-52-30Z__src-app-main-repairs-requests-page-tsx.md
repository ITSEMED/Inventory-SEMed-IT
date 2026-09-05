---
target: /repairs/requests (3 streams mixed)
total_score: 22
max_score: 40
na_heuristics: 
p0_count: 1
p1_count: 2
timestamp: 2026-09-05T08-52-30Z
slug: src-app-main-repairs-requests-page-tsx
---
Method: dual-agent (A: design review · B: detector + browser evidence)

# Critique: `/repairs/requests` — กระดานรวม 3 stream (IT Support / HIS / CRM)

> **สถานะ: แก้ครบทุก priority issue แล้วในเซสชันเดียวกัน** — ทุกข้อมีป้าย ✅ FIXED กำกับ
> รายละเอียดการแก้อยู่ใน `CLAUDE.md` → "Handoff 2569-09-05 (ต่อ 7)"

## คำถามตั้งต้น

"ตอนมีคำร้อง 3 ประเภทอยู่ด้วยกัน หน้านี้ดูยากไหม" — ทีม IT Support ดูแล `it_support`,
โปรแกรมเมอร์ 2 คนดูแล HIS และ CRM คนละระบบ

**ตอบ: ยากขึ้นจริง** แต่ไม่ใช่เพราะป้ายแยก stream (ป้ายทำมาดี) รากคือ 3 อย่าง:
1. ใบ HIS/CRM เข้ามาแบบไม่มีเจ้าของทุกใบ → กองในคอลัมน์ "ใหม่" ปนกับงาน IT ที่ต้องรีบรับ
2. ตัวกรอง stream ไม่ถูกจำเลย → กดแล้วเปิดใบหนึ่ง กลับมาต้องกดใหม่ทุกครั้ง
3. ไม่มีตัวกรอง "งานของฉัน" ทั้งที่ข้อมูลที่ต้องใช้ถูกส่งมาถึงหน้าแล้ว

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|---|---|---|
| 1 | Visibility of System Status | 3 | ตัวเลขบนชิปคิดคนละฐาน (ชิป stream ไม่ขยับตามคำค้น ชิปสถานะขยับ) ✅ FIXED |
| 2 | Match System / Real World | 2 | หัวเรื่อง "Ticket Support" ไม่พูดถึง HIS/CRM ✅ FIXED · คอลัมน์ `รออะไหล่`/`ส่งซ่อมอยู่` ไม่มีความหมายกับบั๊กซอฟต์แวร์ (ยังคงอยู่ — หนี้เชิงโครงสร้าง) |
| 3 | User Control and Freedom | 2 | `streamFilter` เป็น useState ล้วน ไม่เข้า URL/localStorage ✅ FIXED |
| 4 | Consistency and Standards | 2 | ตัวกรอง stream สองสำนวนในหน้าเดียว · ป้าย stream สองหน้าตา ✅ FIXED |
| 5 | Error Prevention | 3 | dropdown มอบหมายยัดรายชื่อ staff ทั้งองค์กรให้ทุกใบ (ยังคงอยู่) |
| 6 | Recognition Rather Than Recall | 2 | ต้องจำเองว่าแถบสีหัวการ์ด = ไม่ใช่งานตัวเอง ✅ บรรเทาด้วยชิป "งานของฉัน" + ค่าเริ่มต้นตามเจ้าของ stream |
| 7 | Flexibility and Efficiency | 1 | ไม่มี "งานของฉัน" · `currentEmail` เป็น prop ตาย ✅ FIXED |
| 8 | Aesthetic and Minimalist | 2 | 11 ชิปแถวเดียวก่อนถึงการ์ดใบแรก · ชิปคอลัมน์ซ้ำสองชุดบนมือถือ ✅ FIXED |
| 9 | Error Recovery | 3 | empty state ไม่มีปุ่มล้างตัวกรอง ✅ FIXED |
| 10 | Help and Documentation | 2 | ไม่มีที่ไหนบอกว่า HIS/CRM คืออะไร ใครเป็นเจ้าของ ✅ บรรเทาบางส่วน (หัวเรื่อง + ป้ายกลุ่มตัวกรอง) |
| **Total** | | **22/40** | Needs work — ฝีมือชั้น IT สูงมาก แต่ล้มที่ชั้นสองทีมใช้ร่วมกัน |

## Design Specificity Verdict

**LLM assessment:** ไม่ใช่ template — `triageSort` เรียงแบบ triage จริง, นาฬิกา SLA หยุดตอน
`document.hidden`, `converted` ถูกกันออกจาก `OPENISH_STATUSES` เพราะเครื่องอยู่ที่ร้านแล้ว,
`ROW_GRID` มีคอมเมนต์อธิบายว่าทำไมต้อง `minmax(0,…)` — ของที่ผ่านสนามจริงมาแล้ว

แต่ HIS/CRM เป็นของที่ถูก "แปะเพิ่ม" ไม่ใช่ของที่ถูกออกแบบเข้ามา หลักฐานชัดที่สุด: งานกราฟิกได้โมดูล
ของตัวเอง (`/design`) มีบอร์ด/สถานะ/KPI แยก แต่โปรแกรมเมอร์ 2 คนถูกยัดเข้าบอร์ด IT ทั้งที่โครงสร้างงาน
เหมือนกราฟิกมากกว่า — องค์กรตั้งบรรทัดฐานไว้เองแล้วว่า "เจ้าของแยก = คิวแยก" แล้วไม่ทำตามกับ HIS/CRM

**Deterministic scan:** `detect.mjs` ทั้งไดเรกทอรี (18 ไฟล์) = **0 findings, exit 0** และยืนยันว่า
สคริปต์ไม่ได้เงียบเพราะพัง (รันกับ dir แม่ได้ findings จริง) — ปัญหาทั้งหมดของหน้านี้เป็นเชิงโครงสร้าง/IA
ที่ detector จับไม่ได้โดยธรรมชาติ (รันซ้ำหลังแก้: 0 findings เหมือนเดิม)

**Browser evidence:** `.auth/state.json` มีคุกกี้ผูก `domain=localhost` จึงใช้กับ production ไม่ได้เลย
(ทั้ง 3 viewport เด้ง `/login`) — ใช้ dev server `localhost:3000` ที่โค้ดตรงกับ `main` แทน
ผลก่อนแก้: ไม่มี horizontal overflow ทุก viewport (ยกเว้น `div.lumen-blob` decorative ที่ถูกคลิป —
false positive ที่บันทึกไว้แล้ว) · axe-core **0 violations** ทั้ง 3 viewport (passes 40–41 rules) แต่
`color-contrast` ขึ้น incomplete 85 nodes @1440 / 43 @375 (axe ตัดสินไม่ได้เองเพราะพื้นกึ่งโปร่งใสของ
ธีม Lumen — **ยังไม่มีใครวัดมือ จึงยังสรุปไม่ได้**) · touch target < 44px ที่ 375px มี **7 ตัว**
อยู่ใน target dir ทั้งหมด → **หลังแก้เหลือ 0**

## What's Working

1. **`StreamStrip` เป็นการตัดสินใจที่ถูก** — วางเป็นแถบหัวการ์ดแทนป้ายที่ 5 ในแถวหัวที่แน่นอยู่แล้ว
   และปล่อยขอบซ้ายให้เป็นของความเร่งด่วน ไม่แย่งช่องสัญญาณกัน (คอมเมนต์ในไฟล์อธิบายเหตุผลไว้ครบ)
2. **ไม่ติดป้ายให้ `it_support`** — ค่าเริ่มต้นไม่ต้องประกาศตัว ป้ายมีค่าเฉพาะตอนเป็นข้อยกเว้น
3. **โหมดรายการกรอง stream ก่อนเข้าทุกอย่าง** — ตัวเลขบนการ์ดสถิติตรงกับสิ่งที่กรองไว้จริง

## Priority Issues

### [P0] ✅ FIXED — `defaultAssigneeEmail` ถูกตั้งค่าลง production แต่ไม่มีโค้ดไหนอ่านเลย
ยืนยันด้วย grep: ฟิลด์นี้โผล่ 12 จุด ทั้งหมดอยู่ในหน้า settings/action/type เท่านั้น ส่วน
`api/report-issue/route.ts` ที่สร้างคำร้องจริงไม่มีคำว่า `assignedToEmail` แม้แต่บรรทัดเดียว
→ รากของทั้ง cross-team noise และ missed ownership · ชิป "ยังไม่มอบหมาย" ซึ่งเป็นตัวกรอง triage หลัก
ของทีม IT นับงานทีมอื่นเข้าไปด้วย
**แก้:** เติม `assignedToEmail` ตอนสร้าง พร้อมเช็คว่ามี `AppUser` ที่ `isActive` จริงก่อนเสมอ

### [P1] ✅ FIXED — ไม่มี "งานของฉัน" ทั้งที่ `currentEmail` ส่งมาถึงหน้าแล้ว (prop ตาย)
**แก้:** ชิป "งานของฉัน (N)" ชิปแรกของแถว ใช้ได้ทั้งสองโหมด

### [P1] ✅ FIXED — ตัวกรอง stream ไม่ถูกจำที่ไหนเลย
**แก้:** URL (`?stream=`, `?mine=1`) + localStorage + ค่าเริ่มต้นจาก stream ที่ตัวเองเป็นเจ้าของ
(ข้าม `it_support` เสมอ) · state ในเครื่องเป็นค่าจริง URL เป็นกระจกสะท้อน (หน้านี้ force-dynamic
ถ้าอ่านจาก useSearchParams ตรง ๆ ชิปไม่ขยับทันทีและกดเร็ว ๆ จะสลับผิดด้าน — เจอจริงตอนทดสอบ)

### [P2] ✅ FIXED — สีของ stream ชนความหมายของสถานะบนการ์ดใบเดียวกัน
`sky` ของ HIS = คอลัมน์ "ส่งซ่อมอยู่" · `amber` ของ CRM = "รออะไหล่"
**แก้:** ป้าย stream ใช้รูปทรง (พื้นเทากลาง + ตัวอักษรหนา) เป็นภาษาหลัก เหลือ accent เป็นจุด 6px
ไว้แยก HIS/CRM + เขียนกฎ "ACCENT ทั้ง 6 คีย์ถูกจองให้ขั้นของงานแล้ว" ไว้เหนือ `ACCENT` ใน `shared.ts`

### [P2] ✅ FIXED — แถวตัวกรอง 11 ชิปในระนาบเดียว ชิปคนละมิติหน้าตาเหมือนกันเป๊ะ
**แก้:** `scope-filters.tsx` ใหม่ (แถบ "งานที่ดู:" ใช้ร่วมสองโหมด) · `BoardFilters` เหลือมิติ
"ขั้นของงาน" อย่างเดียว · ชิปคอลัมน์ซ่อนต่ำกว่า lg เพราะ `KanbanColumnTabs` แสดงชุดเดียวกันอยู่แล้ว

## Persona Red Flags

**ช่าง IT Support** — คอลัมน์ "ใหม่" ปนใบที่ตัวเองแตะไม่ได้ (✅ FIXED ผ่าน P0) · ชิป "ยังไม่มอบหมาย"
นับงานทีมอื่น (✅ FIXED) · เอา HIS/CRM ออกจากสายตาถาวรไม่ได้ (✅ FIXED)

**โปรแกรมเมอร์ HIS (`staff` เพิ่งได้สิทธิ์)** — ค่าเริ่มต้นคือกระดานของคนอื่น (✅ FIXED ผ่านค่าเริ่มต้น
ตามเจ้าของ stream) · alert `programmerPendingRequests` ลิงก์มาที่ `/repairs/requests` เปล่า ๆ ทั้งที่
`designPendingRequests` ที่อยู่บรรทัดติดกันส่งไป `/design` ซึ่งเป็นคิวของเจ้าของโดยตรง (**ยังไม่แก้**) ·
dropdown สถานะเสนอ `รออะไหล่` ที่ server จะปฏิเสธ (**ยังไม่แก้**) · dropdown มอบหมายเสนอ staff ทั้งองค์กร

**ผู้ใช้มือถือที่ไขว้เขว (375px)** — 11 ชิป + `KanbanColumnTabs` ซ้ำอีกชุด (✅ FIXED) · โหมดรายการ
ไม่มี pagination (✅ FIXED) · ตัวควบคุมสูง 34–37px (✅ FIXED เหลือ 0 ตัวที่ต่ำกว่า 44px)

## Minor Observations

✅ FIXED: ค้นหาไม่ครอบ `streamName` · ตัวเลขชิปคิดคนละฐาน · empty state ไม่บอกว่ากรองอะไรอยู่ ·
`CARD_TABS` สี "ใหม่" ไม่ตรงกับกระดาน · `StreamBadge` ไม่เคยแสดงชื่อที่แอดมินตั้ง · prop `vendorNames` ตาย
ยังไม่แก้: ชิป stream ไม่มี `role="group"` (มีแล้วในตัวใหม่) · ใบ mockup "ทดสอบ HIS"/"ทดสอบ CRM"
ยังค้างใน production 2 ใบ · `color-contrast` incomplete ยังไม่วัดมือ

## Questions to Consider

1. ถ้ากราฟิกได้ `/design` เป็นของตัวเอง — เหตุผลอะไรที่ HIS/CRM ไม่ควรได้แบบเดียวกัน นอกจาก
   "มันบังเอิญเก็บอยู่ในตาราง `RepairRequest` เดียวกัน"?
2. `defaultAssigneeEmail` ถูกกรอกลง production ตั้งแต่ 09-05 แต่โค้ดไม่เคยอ่าน — ถ้าไม่มี review นี้
   ใครจะเป็นคนพบ และพบเมื่อไหร่? อะไรอีกในระบบที่ "ตั้งค่าได้แต่ไม่มีผล" แบบเดียวกัน
3. ตอน HIS/CRM โตเป็น 30 ใบ/วัน คอลัมน์ "รออะไหล่" กับ "ส่งซ่อมอยู่" จะยังเป็นคอลัมน์ที่ 3 และ 4 อยู่ไหม
