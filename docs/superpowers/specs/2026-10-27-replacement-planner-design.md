# วางแผนเปลี่ยนเครื่อง (`/budget/replacement`) — แบบที่อนุมัติแล้ว

> 2569-10-27 · เครื่องมือ IT ระลอก 2 ข้อ 2 (โจทย์ตั้งต้น: `2026-10-27-it-tools-wave2-3-brief.md`)
> Mockup ที่ผู้ใช้เลือก: แบบ A "คิวเปลี่ยนเครื่อง + ตะกร้าแผนงบ" — `docs/mockups/budget-replacement-nx.src.html` · https://claude.ai/artifact/La17YbLsucbbjVJTviJKrS
> ลำดับระลอก 2–3 ที่ผู้ใช้ยืนยัน: ข้อ 2 (หน้านี้) → ข้อ 3 คำนวณ UPS → ข้อ 7 ลิงก์รหัสผ่านครั้งเดียว

## เป้าหมาย

จัดลำดับว่าเครื่องไหนควรเปลี่ยนก่อน พร้อมเหตุผลที่อ่านออก แล้วส่งเครื่องที่เลือกเข้าแผนงบประจำปีเป็นแถว CAPEX โดยไม่ต้องกรอกเอง

ถือว่าสำเร็จเมื่อ:
1. ทุกเครื่องในหมวดที่นับมีคะแนนพร้อมเหตุผล หรือขึ้น "ไม่ทราบอายุ" ให้กรอกปีที่ซื้อ
2. กดส่งแล้วได้แถวในแผนงบปีที่เลือกจริง และเครื่องเดิมส่งซ้ำในปีงบเดียวกันไม่ได้
3. อายุเครื่องในหน้านี้กับ `/reports/lifecycle` ตรงกันเสมอ

## ข้อเท็จจริงจากข้อมูลจริง (ตรวจ 2569-10-27 แบบอ่านอย่างเดียว)

- `Asset.dateAdded` ใช้วัดอายุไม่ได้: คอมมีวันที่แค่ 51/191 เครื่อง และอายุสูงสุด 1.8 ปี (เป็นวันลงทะเบียน ไม่ใช่วันซื้อ) หมวด 06–12 แทบไม่มีเลย
- ช่อง CPU ในทะเบียนคอม (`AssetComputerSpec.cpu`) กรอกไว้ 188/191 เครื่อง 77 แบบ → แปลงเป็นปีได้ 171 เครื่อง
- Agent ติดตั้ง 21 เครื่อง ผูกกับทะเบียน 15 เครื่อง มี `biosDate` 20 เครื่อง
- ค่าซ่อมจริง (`RepairTicket.cost`) มี 9 ใบ 9 เครื่อง รวม 18,389 บาท
- แผนงบมีฉบับเดียว: ปี 2569 สถานะ `reviewing` · หมวดงบ: Hardware/Software/ค่าบริการ/ค่าเช่า/Project/PeopleWare
- ผลคะแนนตามกติกาด้านล่าง (605 เครื่องใน 12 หมวด): ควรเปลี่ยน 98 · เฝ้าดู 94 · ไม่ทราบอายุ 206

## การตัดสินใจของผู้ใช้

| เรื่อง | ที่ตกลง |
|---|---|
| อายุเครื่องรู้จากอะไร | ผสมหลายแหล่ง เรียงตามความน่าเชื่อ ทุกแถวบอกแหล่ง |
| เกณฑ์ | คะแนนรวม 0–100 พร้อมเหตุผลทีละข้อ |
| อายุที่ควรเปลี่ยน (ค่าเริ่มต้น) | คอม 5 · จอ 7 · UPS 5 · ปริ้นเตอร์ 5 · เครือข่าย 7 · แท็บเล็ต/มือถือ 4 · หมวดอื่นตามค่าเดิม |
| ส่งเข้าแผนงบ | สร้างแถวในแผนงบให้เลย (1 แถว CAPEX ต่อหมวดอุปกรณ์) · แผนที่อนุมัติแล้วส่งไม่ได้ |
| ราคาเครื่องใหม่ | ราคามาตรฐานต่อชนิด ค่าเริ่มต้นจากราคากลางในทะเบียน แก้รายเครื่องได้ |
| ที่อยู่ของหน้า | แท็บใน `/budget` ต่อจาก "วางแผนงบ" |
| เก็บข้อมูล | ในฐานข้อมูลครบ: ช่องปีที่ซื้อใน `Asset` + ตารางผูกเครื่องกับแถวงบ + ค่าตั้งใน AppSetting |
| ความสัมพันธ์กับรายงาน lifecycle | ใช้แหล่งเดียวกัน (อายุใช้งานต่อหมวด + ตัวประมาณอายุ) |
| หมวดที่นับ | ไม่นับ 03 คีย์บอร์ด/เมาส์ · 04 อุปกรณ์เสริม · 15 ซอฟต์แวร์ (เปิดกลับได้ในหน้าตั้งเกณฑ์) |

## 1. ข้อมูล

### Migration (เขียน `migration.sql` เอง + `prisma migrate deploy`)

1. `Asset.purchaseYear Int? @map("purchase_year")` — ปีที่ซื้อจริง (ค.ศ.) ที่คนกรอก รับค่า 1990 ถึงปีปัจจุบัน (แสดงเป็น พ.ศ.)
2. ตารางใหม่ `BudgetReplacementItem` (`budget_replacement_items`)

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | Int PK | |
| `fiscalYearBE` | Int | ปีงบที่ส่งเข้า |
| `assetId` | Int FK → Asset (onDelete Restrict) | |
| `budgetLineId` | Int FK → BudgetLine | แถวงบที่ยอดของเครื่องนี้อยู่ |
| `estimatedPrice` | Decimal(12,2) | ราคาที่ใช้ตอนส่ง |
| `month` | Int 1–12 | เดือนที่ลงยอด (1 = ม.ค. ตรงกับ `m01`) |
| `score` | Int? | คะแนนตอนส่ง (null = ไม่ทราบอายุ) |
| `reasons` | String[] | เหตุผลตอนส่ง เก็บไว้อ้างอิงตอนชี้แจงงบ |
| `createdByEmail` | VarChar(120) | |
| `createdAt` | DateTime | |

- `@@unique([fiscalYearBE, assetId])` — เครื่องหนึ่งอยู่ในแผนของปีงบหนึ่งได้ครั้งเดียว
- ไม่มี soft delete ของตัวเอง: เครื่องนับว่า "อยู่ในแผนแล้ว" เมื่อ `budgetLine.deletedAt` เป็น null เท่านั้น ถ้าแถวงบถูกลบ (เข้าถังขยะ) เครื่องจะกลับมาเลือกได้ และการส่งครั้งถัดไปเขียนทับแถวเดิมของคู่ `[fiscalYearBE, assetId]`
- เพิ่มเข้า `src/lib/backup-tables.ts` ตามลำดับ FK (หลัง `assets` และ `budget_lines`) ในคอมมิตเดียวกับ migration

### ค่าตั้ง (AppSetting)

- `lifecycle_useful_life` — **ตัวเดิม** อายุใช้งานต่อหมวด · ปรับ `DEFAULT_USEFUL_LIFE` ใน `src/lib/lifecycle/config.ts`: `"02": 7`, `"05": 5`, `"09": 4` (ตอนลงโค้ดให้ตรวจก่อนว่าใน DB มีค่าตั้งทับไว้หรือไม่ ถ้ามีให้บอกผู้ใช้)
- `replacement_config` (ใหม่ JSON) — `{ include: string[], warrantyYears: Record<cat,number>, standardPrice: Record<"01|PC"|"02"|…, number>, weights: { age, warranty, repair, disk }, cut: { replace, watch } }` · parse แบบปลอดภัยเหมือน `parseUsefulLifeConfig` (พัง/ว่าง → ค่าเริ่มต้น)
- ค่าเริ่มต้นของราคามาตรฐาน = ค่ากลางของ `purchasePrice` ในทะเบียนต่อ (หมวด, ชนิด) ตอนยังไม่เคยตั้ง คำนวณสดทุกครั้งที่หน้าโหลด · ชนิดที่ไม่มีราคาในทะเบียนเลย = ยังไม่ตั้ง (0)

## 2. ตัวประมาณอายุ — `src/lib/lifecycle/age-estimate.pure.ts` (ไฟล์ใหม่ ฟังก์ชันล้วน)

`estimatePurchaseYear(input) → { year: number | null; source: "manual" | "bios" | "cpu" | "warranty" | "added" | null }`

ลำดับแหล่ง (ใช้ตัวแรกที่ได้ค่า):
1. `manual` — `Asset.purchaseYear`
2. `bios` / `cpu` — ถ้ามีทั้งคู่: ใช้ปี BIOS ยกเว้นปี BIOS > ปี CPU + 3 (น่าจะอัปเดต BIOS ทีหลัง) ให้ใช้ปี CPU + 1 · มีอย่างเดียวใช้อย่างนั้น · ปี CPU = ปีที่รุ่นนั้นออกขาย + 1 (เครื่องมักถูกซื้อหลังรุ่นออก)
3. `warranty` — ปีของ `warrantyEnd` − ระยะประกันของหมวด (`warrantyYears`) — ติดป้ายว่าหยาบ
4. `added` — ปีของ `dateAdded` — ติดป้ายว่าหยาบ

`cpuReleaseYear(text) → number | null` — แปลงชื่อ CPU ที่พิมพ์แบบไม่เป็นระเบียบ (มี `(R)`/`(TM)`, `@ 3.2 GHz`, ตัวพิมพ์เล็กใหญ่ปน):
- Intel Core i3/i5/i7/i9: รุ่น 4 หลัก → ตัวแรก (2–9) ยกเว้นขึ้นต้นด้วย 1 → 2 ตัวแรก (1135G7 = 11) · 5 หลัก → 2 ตัวแรก (10–14) · ตารางรุ่น → ปี
- Intel Core Ultra · Core 2 Duo · Pentium (T/G/J/N + เลขรุ่น) · Celeron (G/J/N) · Xeon E3 vN · Xeon Scalable (Bronze/Silver/Gold/Platinum) · AMD Ryzen (หลักแรกของรุ่น) · AMD A-series · Athlon
- แปลงไม่ได้ (เช่น "Intel Xeon" เฉย ๆ, "Home") → null
- เทสต์ด้วยชื่อ CPU จริงทั้ง 77 แบบจากฐานข้อมูล (เก็บเป็น fixture ในไฟล์เทสต์)

`assetAgeYears` เดิมใน `calc.ts` เปลี่ยนมารับปีที่ประมาณได้ (กลางปี = ปี + 0.5) · `getLifecycleReport()` ใช้ตัวประมาณนี้ด้วย → ตัวเลขใน `/reports/lifecycle` จะขยับ (อายุมากขึ้น) **เป็นผลที่ตั้งใจ** และ `replacementFiscalYearBE` ต้องปรับตาม

## 3. คะแนน — `src/lib/lifecycle/replacement-score.pure.ts`

`scoreReplacement({ ageYears, lifeYears, warrantyEnd, today, repairCost, priceBase, diskBad, weights }) → { score: number | null; reasons: { text: string; strong: boolean }[] }`

- อายุ: `min(weights.age, round(50 × อายุ ÷ เกณฑ์))` — ครบเกณฑ์ = 50 · เกินเกณฑ์ 20% = 60 (ค่าเริ่มต้น `weights.age = 60`)
- หมดประกัน (`warrantyEnd < today`): `weights.warranty` (15) · "วันนี้" ใช้ `thTodayDate()`
- ค่าซ่อมจริงสะสม: `min(weights.repair, round(weights.repair × (ค่าซ่อม ÷ ราคาฐาน) ÷ 0.3))` (20) · ค่าซ่อม = `repairCost` จาก `getAssetRepairAggregates()` (ใบซ่อมที่ปิดแล้ว + งานซ่อมนอกสถานที่ ไม่รวมค่าประมาณการ ไม่รวมวัสดุสิ้นเปลือง) · ราคาฐาน = `purchasePrice` หรือราคามาตรฐานถ้าไม่มี · ไม่มีราคาทั้งคู่ = ครึ่งหนึ่งของน้ำหนัก
- ดิสก์จาก Agent `healthStatus` เป็น Warning/Unhealthy: `weights.disk` (15)
- ไม่ทราบอายุ → `score = null` (ไปช่อง "ไม่ทราบอายุ" แม้มีคะแนนส่วนอื่น)
- จำกัดไม่เกิน 100 · ควรเปลี่ยน ≥ `cut.replace` (60) · เฝ้าดู ≥ `cut.watch` (40)
- อายุคิด ณ วันนี้ ไม่ใช่ ณ ปีงบที่เลือก

## 4. หน้า `/budget/replacement`

ตามแบบ A ใน mockup ทุกอย่าง · ธีม nx ตัวย่อ `nxbr-` (CSS ใหม่ `src/components/budget/nx-budget-replacement.css` ยกจากช่วง `__NXBR_START__`–`__NXBR_END__` ของ mockup) ใช้ชิ้นส่วนร่วม `nxbg-` ของหมวดงบ

- **ฝั่ง server** (`page.tsx`): โหลดเครื่องสถานะ `active`/`spare`/`repair` ในหมวดที่นับ + สเปก CPU + Agent (biosDate, ดิสก์) + `getAssetRepairAggregates` + ค่าตั้ง + รายการ `BudgetReplacementItem` ที่แถวงบยังไม่ถูกลบ + สถานะแผนงบทุกปี · คำนวณคะแนนฝั่ง server ส่งแถวที่คำนวณแล้วลง client (ไม่มี `Date` ในข้อมูลที่ผ่าน `unstable_cache`; ถ้าไม่ใช้แคชก็ส่งเป็นข้อความ yyyy-mm-dd)
- **ฝั่ง client**: แถบสรุป 4 ช่องกดกรองได้ · ป้ายหมวด · ค้นหา · สาขา · เรียง (คะแนน/อายุ/ราคา) · แบ่งหน้า 20 · ติ๊กเลือก + "เลือกทั้งหน้านี้" · ตะกร้า (จอแคบเป็นแถบเกาะขอบล่าง) · หน้าต่างตั้งเกณฑ์ (อยู่นอก `.nasx` ตามกติกาหน้าต่าง nx)
- **ปีงบของหมวดงบเป็นปีปฏิทิน** (`currentBudgetYearBE()` ใน `src/lib/utils/project-weeks.ts` = ปี ค.ศ. + 543 · `BudgetLine.m01`–`m12` = ม.ค.–ธ.ค. ตรงกับหน้าวางแผนงบ) — ห้ามใช้ `currentFiscalYearBE()` (ปีงบ ต.ค.–ก.ย.) ในหน้านี้ · ปีที่เลือกได้: `currentBudgetYearBE()` ถึง +2 ค่าเริ่มต้น = ปีถัดไป · เดือนในตะกร้าเรียง ม.ค. → ธ.ค. (mockup แสดง ต.ค.–ก.ย. ซึ่งผิด)
- เพิ่มแท็บใน `budget-subnav.tsx` ต่อจาก "วางแผนงบ" · prefix `/budget` มีใน `nav-view-caps.ts` และ `layout.tsx` ครอบ `RequireView` อยู่แล้ว

### Server actions — `src/lib/actions/budget-replacement.ts` (`"use server"` ทุก export มี guard)

| action | สิทธิ์ | ทำอะไร |
|---|---|---|
| `setAssetPurchaseYear({ assetId, year })` | `asset:update` | เขียน `Asset.purchaseYear` (null = ล้าง) · `logAudit` entity `asset` |
| `saveReplacementConfig(cfg, usefulLife)` | `requireAdmin()` (เท่ากับหน้า `/settings/lifecycle` เดิม) | เขียน `replacement_config` + `lifecycle_useful_life` · `logAudit` |
| `sendToBudgetPlan({ fiscalYearBE, month, budgetCategoryId, items: { assetId, price }[] })` | `budget:create` | ดูด้านล่าง |

`sendToBudgetPlan` ใน `prisma.$transaction` (`timeout: 60_000, maxWait: 15_000`):
1. upsert แผนของปีงบ (แบบเดียวกับ `getOrCreatePlanInternal`) · สถานะ `approved` → ปฏิเสธ "แผนงบ … อนุมัติแล้ว ต้องยื่นคำขอแก้ไขแผน"
2. ตรวจราคา: ทุกเครื่อง > 0 และผ่าน `validateMoneyAmount` · เครื่องที่อยู่ในแผนปีนั้นแล้ว (แถวงบยังไม่ถูกลบ) → ปฏิเสธทั้งชุดพร้อมรายชื่อ
3. คำนวณคะแนนใหม่ฝั่ง server (ไม่เชื่อค่าจาก client) เพื่อเก็บ `score`/`reasons`
4. จัดกลุ่มตามหมวดอุปกรณ์ → ต่อหมวด: หาแถวงบที่สร้างจากหน้านี้ในแผนเดียวกัน หมวดงบเดียวกัน ชื่อ "เปลี่ยน{ชื่อหมวด}" และยังไม่ถูกลบ → บวกยอดเข้าเดือนที่เลือก · ไม่เจอ → สร้างแถว CAPEX ใหม่ชื่อ "เปลี่ยน{ชื่อหมวด}" (จำนวนเครื่องดูจากรายการที่ผูก ไม่ใส่ในชื่อ เพราะชื่อจะผิดเมื่อบวกเพิ่ม)
5. upsert `BudgetReplacementItem` ต่อเครื่อง
6. `logAudit` ต่อแถวงบ (entity `budget_line` แบบเดียวกับ `upsertBudgetLine` ระบุยอดก่อน/หลัง) + 1 แถวสรุปการส่ง · `revalidatePath("/budget", "layout")`

ส่งออก Excel ของรายการที่เลือก: ใช้ตัวช่วยกลางใน `src/lib/export` (ฝั่ง client ไม่ต้องมี action)

### ฟอร์มอุปกรณ์

เพิ่มช่อง "ปีที่ซื้อ (พ.ศ.)" ในส่วนข้อมูลทั่วไปของฟอร์มเพิ่ม/แก้อุปกรณ์ และแสดงในหน้ารายละเอียดเครื่อง (ตรวจ `ui-conventions.test.ts` และกติกาฟอร์ม `DESIGN.md` §7)

## 5. สิ่งที่ไม่ทำ

- ไม่แตะแถวงบอื่นนอกจากแถว "เปลี่ยน…" ที่หน้านี้สร้าง · แก้ยอดในหน้าวางแผนงบเองแล้วจะไม่ sync กลับมาที่หน้านี้
- ไม่มีปุ่ม "เอาออกจากแผน" ในหน้านี้ — ลบแถวงบที่หน้าวางแผนงบแล้วเครื่องจะกลับมาเลือกได้เอง
- ไม่มีแจ้งเตือนใหม่ · ไม่มี cron
- ไม่รวมรุ่นเดียวกันเป็นแถวเดียว (ข้อเสนอที่ผู้ใช้ยังไม่ได้ขอ)

## 6. ทดสอบ

- เทสต์หน่วย: `cpuReleaseYear` (fixture ชื่อจริง 77 แบบ + กรณีแปลงไม่ได้) · `estimatePurchaseYear` (ลำดับแหล่ง, BIOS ที่ใหม่เกิน) · `scoreReplacement` (ขอบเกณฑ์ 40/60, เพดาน 100, ไม่ทราบอายุ) · parse ค่าตั้งที่พัง · `backup-tables` · `nav-coverage`/`nav-view-caps`
- `npx tsc --noEmit` · `npm test` และ `TZ=UTC npm test`
- Production: เปิดหน้า 6 ขนาดจอ · กรอกปีที่ซื้อ เปลี่ยนเกณฑ์ และส่งเข้าแผนงบจริงด้วยข้อมูลติดป้าย `[TEST-CLAUDE-ลบได้]` บนปีงบที่ไม่ใช้งาน (ห้ามแตะแผน 2569 ที่กำลังตรวจสอบ) → ลบคืนให้นับแถวเท่าเดิม รวม audit log · ยืนยันว่า `/reports/lifecycle` แสดงอายุเดียวกับหน้านี้
