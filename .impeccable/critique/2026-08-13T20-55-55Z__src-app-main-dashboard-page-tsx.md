---
target: Dashboard หลัก (src/app/(main)/dashboard/page.tsx)
total_score: 21
max_score: 32
na_heuristics: 9,10
p0_count: 0
p1_count: 2
timestamp: 2026-08-13T20-55-55Z
slug: src-app-main-dashboard-page-tsx
---
Method: dual-agent (A: a8467e55c75af86d1 · B: a18833417087b9e1a)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | ไม่มี `loading.tsx` สำหรับ route ที่หนักที่สุดในระบบ (9 query, force-dynamic) — โหลดครั้งแรกเห็นหน้าว่างจนกว่า server render จะเสร็จ |
| 2 | Match System / Real World | 3 | ภาษาไทยตรงกับศัพท์งาน IT-ops จริง ("ยืมอุปกรณ์เกินกำหนดคืน", "PM เกินกำหนด") |
| 3 | User Control and Freedom | 3 | ทุกอย่างเป็น Link ไม่ trap focus แต่ marquee ที่เลื่อนอัตโนมัติลดการควบคุมของผู้ใช้ |
| 4 | Consistency and Standards | 2 | มีระบบสี accent คู่ขนาน 3 ชุดสำหรับ stat card แบบเดียวกัน — ขัดกับ `STAT_TILE_ACCENTS` ที่ DESIGN.md ระบุว่าเป็นแหล่งเดียว |
| 5 | Error Prevention | 3 | หน้านี้เป็น read-only overview ความเสี่ยง error ต่ำอยู่แล้ว |
| 6 | Recognition Rather Than Recall | 3 | ไอคอน+label+ตัวเลขมาด้วยกันเสมอ ไม่ต้องจำ |
| 7 | Flexibility and Efficiency | 2 | ไม่มีทาง reorder/collapse การ์ด ไม่มี keyboard shortcut ทั้งที่ทีม IT เปิดหน้านี้วันละ 20+ ครั้ง |
| 8 | Aesthetic and Minimalist Design | 2 | มี 8 บล็อกภาพแยกกันเรียงต่อกันโดยไม่มีการลดความสำคัญของส่วนไหนเลย |
| 9 | Error Recovery | n/a | ไม่มี error state ให้ประเมินในไฟล์นี้ (query ไม่มี error boundary — ดู Minor Observations) |
| 10 | Help and Documentation | n/a | ไม่จำเป็นสำหรับเนื้อหาหน้านี้ ถูกต้องแล้วที่ไม่มี |

**Total: 21/32 (Acceptable — 65.6%)**

## Design Specificity Verdict

**LLM assessment (Assessment A):** หน้านี้ไม่ใช่เทมเพลตทั่วไป — มี business logic จริงฝังอยู่ในโค้ด (คอมเมนต์อธิบายว่าทำไมนับ "กำลังซ่อม/เคลม" จาก `repairTicket` ไม่ใช่ `Asset.status`, ระบบ tier สีจาก `alert-throttle.ts`) ซึ่งเป็นจุดแข็งที่ dashboard ทั่วไปไม่ค่อยมี แต่การ**ดำเนินการด้านภาพ**กลับทำลายความจำเพาะนั้น: glow เมื่อ hover, radial gradient, beam-ring pulse, ตัวเลขนับแบบ animate, และ marquee เลื่อน — ทั้งหมดคือภาษาภาพของหน้า landing/SaaS การตลาด ไม่ใช่เครื่องมือที่ช่างไอทีเปิดดู 30+ ครั้งต่อวันเพื่อไล่ดูงานค้าง ธีม "Nebula" ถูกใช้เท่ากันทั้งหน้าไม่ว่าจะเป็นพื้นที่ตกแต่ง (welcome bar) หรือพื้นที่ที่มีความเสี่ยงจริง (คิวงานด่วน) — สัญญาณภาพที่ดังที่สุด (glow/beam) ถูกใช้เท่ากันทั้งกับ "นี่คือเวลา" และ "อุปกรณ์ 18 ชิ้นหมดประกันแล้ว"

**Deterministic scan (Assessment B):** สแกนไฟล์ `page.tsx` และทั้ง 10 ไฟล์ใน `src/components/dashboard/` ด้วย `detect.mjs` — **exit code 0, findings ว่างเปล่า (`[]`)** ไม่มี pattern ที่ตัวตรวจจับอัตโนมัติจับได้เลย ยืนยันแล้วว่าตัวตรวจจับทำงานจริง (ไม่ใช่ error เงียบ) ด้วยการรันซ้ำแบบ `--no-config` ยังคงได้ผลว่างเหมือนกัน

**สรุปจุดที่ขัดแย้งกัน:** ตัวตรวจจับอัตโนมัติสะอาดหมด แต่การประเมินของนักออกแบบพบปัญหาเชิงพฤติกรรม/hierarchy/consistency จริงจัง — เป็นสัญญาณตรงไปตรงมาว่าปัญหาของหน้านี้**ไม่ใช่**เรื่อง slop แบบ generic AI (คอนทราสต์ต่ำ, การไล่สี, eyebrow ซ้ำๆ) แต่เป็นเรื่อง **การตัดสินใจเชิงโครงสร้าง/ลำดับความสำคัญ** ที่ detector แบบ rule-based ตรวจจับไม่ได้ — เช่น การ์ดที่หมายถึง "เสร็จแล้ว" ไปอยู่ในกลุ่ม "ต้องทำ" หรือระบบสี 3 ชุดที่ขัดกับ DESIGN.md

**Visual overlays:** ไม่สามารถแสดง overlay ในเบราว์เซอร์ได้ — ทั้งสอง assessment ยืนยันตรงกันว่าหน้า `/dashboard` อยู่หลัง auth wall (Supabase) และไม่มี credentials ให้ทดสอบ ทั้ง `curl` และ Playwright ถูก redirect ไปที่ `/login` (307) ก่อนจะถึงเนื้อหาจริง — การประเมินภาพจึงอิงจากโค้ดต้นทางทั้งหมด ไม่มีการทดสอบ live DOM

## Overall Impression

จุดแข็งที่สุดของหน้านี้คือความรู้โดเมนที่ฝังอยู่ในโค้ด — ไม่มีใครเขียนคอมเมนต์อธิบายทำไมนับสถานะจาก repair ticket แทน asset status แบบนี้โดยไม่เข้าใจงานจริง แต่หน้าตาที่ออกมากลับพูดคนละภาษากับเนื้อหา: ธีม "อวกาศ" ที่ดูดีบนหน้า landing page กลายเป็นตัวรบกวนสมาธิเมื่อสิ่งที่ต้องสื่อคือ "อุปกรณ์ 18 ชิ้นหมดประกัน" โอกาสใหญ่ที่สุดคือการแยกระดับความสำคัญทางภาพระหว่างพื้นที่ตกแต่ง (welcome bar, ตัวนับเวลา) กับพื้นที่ที่มีความเสี่ยงจริง (คิวงานด่วน, หมดประกัน) ให้ต่างกันจริง แทนที่จะใช้ glow/beam เท่ากันทั้งหน้า

## What's Working

1. **Business-rule correctness ฝังในคอมเมนต์โค้ด** — `page.tsx` บรรทัด 30-35, 110-112, 138-142 แสดงความเข้าใจโดเมนจริง (แยก repair-ticket จาก asset-status, เหตุผลที่การ์ดค่า 0 กลายเป็น noise) เป็นความจำเพาะที่หาไม่ได้จากเทมเพลตทั่วไป
2. **การรวมศูนย์ `HoverGlow`/`ACTION_TONE` ภายในไฟล์เดียวกัน** (`page.tsx` บรรทัด 83-103) — เจตนาแก้บั๊กที่เคยเกิดว่าสีชิปกับสี glow เพี้ยนกัน เป็นการเขียนโค้ดเชิงป้องกันที่ดี (แม้จะยังขัดกับกฎ single-source ข้ามไฟล์ก็ตาม — ดู Priority Issues #1)
3. **การจัดการ truncation ใน `WelcomeBar`** (บรรทัด 25-36) — คอมเมนต์เรื่อง `min-w-0` ต้องอยู่ที่ flex item ไม่ใช่แค่ child สะท้อนความรู้เฉพาะเรื่องข้อความไทย (ไม่มีจุดตัดคำ) ที่ใช้ถูกต้อง
4. **Detector สะอาดหมด (Assessment B)** — ไม่มี generic AI slop pattern เลยใน 11 ไฟล์ที่สแกน (คอนทราสต์, gradient text, eyebrow ซ้ำ ฯลฯ) แปลว่างานฝีมือระดับ micro (สี, ตัวอักษร, spacing แต่ละจุด) อยู่ในเกณฑ์ดี ปัญหาทั้งหมดที่พบเป็นเรื่อง IA/hierarchy ไม่ใช่ polish

## Priority Issues

**[P1] ระบบสี accent 3 ชุดคู่ขนานสำหรับ stat card แบบเดียวกัน**
- **What**: `page.tsx` มี `ACTION_TONE` ของตัวเอง (บรรทัด 85-91), `stats-grid.tsx` มี `accents` ของตัวเอง (บรรทัด 14-50), ไม่มีใครอิง `STAT_TILE_ACCENTS` จาก `src/components/ui/stat-tile.tsx` ที่ DESIGN.md ระบุไว้ชัดว่าเป็นแหล่งเดียวสำหรับ "การ์ด KPI"
- **Why it matters**: DESIGN.md ถูกเขียนขึ้นเพราะปัญหานี้เป๊ะๆ (มี case study เรื่อง hex สี chart เพี้ยนใน light mode) — ตอนนี้ `blue` accent ใน `stats-grid.tsx` กับ `primary` ใน `stat-tile.tsx` ใช้สีคนละเฉด ทั้งที่สื่อความหมายเดียวกัน การเปลี่ยน palette ครั้งต่อไปต้องแก้ 3 ที่
- **Fix**: ให้ `StatsGrid` เรนเดอร์ผ่าน `<StatTile accent={STAT_TILE_ACCENTS.x}>` แทนการ reimplement, รวม `ACTION_TONE` เข้ากับตารางสีเดียวกัน (คีย์ตรงกันอยู่แล้ว: red/amber/sky/emerald/violet)
- **Suggested command**: `/impeccable colorize` หรือ `/impeccable polish`

**[P1] ไม่มี `loading.tsx` สำหรับ route ที่หนักที่สุดในระบบ**
- **What**: `dashboard/page.tsx` เป็น `force-dynamic` ยิง ~9 query ผ่าน 2 `Promise.all` แต่ไม่มี `src/app/(main)/dashboard/loading.tsx`
- **Why it matters**: DESIGN.md ระบุชัดว่า route ที่ query หนักต้องมี `loading.tsx` — บนเน็ตช้า (สถานการณ์จริงของทีม IT เดินสำรวจตึกด้วยแท็บเล็ต) ผู้ใช้เจอช่องว่างขาวแทนที่จะเป็น skeleton ที่มีหัวเรื่อง
- **Fix**: เพิ่ม `dashboard/loading.tsx` ด้วย `<TableSkeleton>`/`<StatRowSkeleton>` พร้อมหัวเรื่อง "Dashboard"
- **Suggested command**: `/impeccable harden`

**[P2] Marquee เลื่อนอัตโนมัติแสดงงานด่วนที่สุด แต่ pause-on-hover ใช้ไม่ได้บนจอสัมผัส**
- **What**: `AlertMarquee` เลื่อนข้อความยืมเกินกำหนด/PM เกินกำหนด/ประกันหมดอัตโนมัติ หยุดเมื่อ hover/focus เท่านั้น — แต่ persona หลักของงานภาคสนาม (stocktake, สแกน) ใช้แท็บเล็ต/มือถือที่ไม่มี hover
- **Why it matters**: เป็นสิ่งแรกที่แสดงบนหน้า และเป็นเนื้อหาที่ DESIGN.md เรียกว่า "ต้องลงมือวันนี้" — บังคับให้อ่านข้อความที่กำลังเคลื่อนที่โดยหยุดไม่ได้บนอุปกรณ์หลักที่ใช้ภาคสนาม เสี่ยงพลาดรายการสำคัญ
- **Fix**: ทำให้ tap-to-pause บนจอสัมผัส หรือตัด marquee ออกเลย (คอมเมนต์ในโค้ดเองยอมรับว่า marquee ซ้ำกับ grid ด้านล่าง "by design" — คุณค่าที่เพิ่มมาไม่คุ้มกับต้นทุนด้าน accessibility)
- **Suggested command**: `/impeccable adapt`

**[P2] การ์ด "ดำเนินการแล้ว" (เสร็จแล้ว) ปนอยู่ในกลุ่ม "ต้องดำเนินการ"**
- **What**: `actions` array (บรรทัด 122-136) มีการ์ด `{ label: "ดำเนินการแล้ว", tone: emerald }` อยู่ในส่วนที่หัวข้อบอกว่า "ต้องดำเนินการ"
- **Why it matters**: ขัด IA ตรงๆ — ผู้ใช้ที่กวาดตาหา "ยังต้องทำอะไรอีก" ต้องกรองการ์ดที่ความหมายตรงข้ามออกเอง และทำให้ section นี้ขยายถึง 7 การ์ดเมื่อมีการแจ้งเตือนพร้อมกันหลายประเภท (สถานการณ์จริงของโรงพยาบาลที่มีอุปกรณ์ 900+ ชิ้น) เกินเกณฑ์ 4 รายการ/กลุ่ม
- **Fix**: ย้าย "ดำเนินการแล้ว" ออกจาก grid นี้ไปเป็น pill เล็กๆ บนการ์ด "รอดำเนินการ" แทน (มี field `sub` อยู่แล้วที่ใช้ pattern คล้ายกันตรงบรรทัดใกล้กัน)
- **Suggested command**: `/impeccable layout`

**[P3] Empty state เขียนเป็น `<p>` เองแทนที่จะใช้ `<EmptyState>` ที่มีอยู่**
- **What**: `WarrantyAlert` และ `RecentMovements` เขียน `<p className="py-8 text-center text-xs text-muted-foreground">...` เองแทนใช้ `src/components/ui/empty-state.tsx` ที่ DESIGN.md ระบุเป็นมาตรฐาน
- **Why it matters**: รูปแบบเดียวกับปัญหาสี — reinvent ของที่ componentize ไว้แล้ว ทำให้ empty state ของ dashboard ดูเป็นคนละแอปกับส่วนอื่น ในจังหวะที่ควรให้ความมั่นใจมากที่สุด (ไม่มีข้อมูล = ข่าวดี)
- **Fix**: เปลี่ยนทั้งสองจุดเป็น `<EmptyState icon={...} title="..." description="..." />`
- **Suggested command**: `/impeccable polish`

## Persona Red Flags

**Alex (ทีม IT, เปิดหน้านี้วันละ 20+ ครั้ง)**: ไม่มีทาง collapse/reorder การ์ดเลย ทุกครั้งที่เข้าเห็น 8 บล็อกเดิมไม่ว่าวันนั้นสนใจอะไร — marquee แสดงข้อมูลที่เพิ่ง triage ไปเมื่อ 5 นาทีก่อนซ้ำอีก โดยไม่มี state "รับทราบแล้ว" ให้เห็นบนหน้า dashboard เอง (ระบบ ack มีอยู่ใน DESIGN.md แต่ไม่ถูกเอามาแสดงตรงนี้)

**Sam (ผู้ใช้ที่พึ่ง accessibility)**: นาฬิกาใน `WelcomeBar` อัปเดตทุกวินาที (`setInterval` 1000ms) โดยไม่มี `aria-live="off"` กำกับ — เสี่ยงเป็นจุดรบกวน screen reader; `AlertMarquee` เคลื่อนไหวต่อเนื่องเข้าข่าย WCAG 2.2.2 (Pause, Stop, Hide) และผู้ใช้จอสัมผัสไม่มีทาง pause เลย (สอดคล้องกับ P2 ข้างต้น)

**Casey (ผู้ใช้ภาคสนามบนมือถือ, stocktake/สแกน)**: ข้อความ marquee เคลื่อนที่ขณะพยายามอ่านบนจอเล็กระหว่างทำงานอื่น (สแกน/ถืออุปกรณ์) เป็นสถานการณ์ที่แย่ที่สุดสำหรับ persona นี้; บนมือถือการ์ด action grid เรียงเป็นคอลัมน์เดียว (`grid-cols-1`) ทำให้ต้องเลื่อนผ่านการ์ดเรืองแสงสูงถึง 7 ใบก่อนถึงส่วน stats/charts — scroll ยาวของการ์ดหน้าตาคล้ายกันสแกนยากกว่า list แบบกระชับ

## Minor Observations

- `page.tsx` บรรทัด 106-107: 4 async call ใน `Promise.all` เดียว ไม่มี error boundary แยก — ถ้า `getCachedDataQuality()` throw ทั้งหน้าจะ 500 แทนที่จะซ่อนแค่การ์ด data-health
- ควรยืนยันว่า DB ว่างเปล่าไม่ทำให้เกิด `NaN%` ที่จุดอื่นนอกจาก `stats-grid.tsx` บรรทัด 58 ที่มี guard อยู่แล้ว
- Greeting ใน `WelcomeBar`: ช่วง 17:00-08:59 ทั้งหมดขึ้น "สวัสดีตอนเย็น" — ทักช่างที่ on-call ตอนตี 2 ว่า "ตอนเย็น" เป็นจุดพลาดเล็กๆ สำหรับระบบที่ต้องรองรับ 24/7
- การ์ด 2 ใบชี้ไปที่ `href="/repairs/requests"` เดียวกัน (บรรทัด 132, 133) — โค้ดมีคอมเมนต์ป้องกัน key-collision อยู่แล้ว แต่จาก UX แล้วการ์ด 2 ใบไปหน้าเดียวกันด้วย framing ต่างกันยังทำให้ลังเลได้ว่า "กดใบไหนถูก"

## Questions to Consider

- ถ้า marquee กับ action grid ตั้งใจให้แสดงเนื้อหาซ้ำกัน "เพื่อให้เห็นทันทีที่เปิดหน้า" (ตามคอมเมนต์ในโค้ด) — เคยวัดไหมว่าทีม IT อ่าน marquee จริงหรือแค่มองข้ามไปตรง grid เลย ถ้าใช่ marquee ก็เป็นต้นทุนด้าน motion ที่ไม่มีประโยชน์ด้าน comprehension เพิ่ม
- Dashboard นี้ให้ "ดี" (data health) กับ "ต้องทำ" (คิวงาน) น้ำหนักภาพเกือบเท่ากัน — ถ้า data health คือสัญญาณความน่าเชื่อถือของระบบคลังที่ผ่าน ISO ไม่ควรมีหน้าตา/พฤติกรรมต่างจาก to-do item ชัดเจนกว่านี้หรือ?
- DESIGN.md มีปรัชญา alert-tiering และ progressive disclosure ที่ทดสอบมาอย่างดี (`redRule: never` vs `byDays` vs `always`) — ทำไม layout ของ dashboard เองถึงไม่ใช้วินัยแบบเดียวกัน ("ไม่ต้องโชว์ทุกอย่าง โชว์เฉพาะที่ต้องลงมือ") กับตัวมันเองบ้าง แทนที่จะแปะการ์ด 7+ ใบ, กราฟ 2 อัน, list การ์ด 2 อัน เรียงต่อกันยาวๆ
