# วางแผนเปลี่ยนเครื่อง (`/budget/replacement`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หน้าใหม่ในหมวดงบที่ให้คะแนนเครื่องที่ควรเปลี่ยน พร้อมเหตุผล แล้วส่งเครื่องที่เลือกเข้าแผนงบเป็นแถว CAPEX ต่อหมวด

**Architecture:** ตรรกะทั้งหมด (แปลง CPU → ปี, ประมาณปีที่ซื้อ, คะแนน, ค่าตั้ง, จัดกลุ่มแถวงบ) เป็นไฟล์ `.pure.ts` ไม่แตะฐานข้อมูล มีเทสต์ครบ · ตัวโหลดฝั่ง server ไฟล์เดียว (`candidates.ts`) ใช้ร่วมกับ `/reports/lifecycle` · action 3 ตัวในไฟล์ `"use server"` ใหม่ · หน้า server + client ธีม nx ตาม mockup แบบ A

**Tech Stack:** Next.js 16 App Router · Prisma 5 (Supabase Postgres, migration เขียนมือ) · node:test (`npm test` = `node scripts/run-tests.mjs`) · ธีม nx (CSS ล้วน)

**Spec:** `docs/superpowers/specs/2026-10-27-replacement-planner-design.md` · mockup `docs/mockups/budget-replacement-nx.src.html`

## Global Constraints

- ตอบ/ข้อความ UI ภาษาไทย · ตัวเลขเงินแสดงแบบ `฿23,900`
- หมวดที่นับเริ่มต้น: ทุกหมวดยกเว้น `03`, `04`, `15`
- อายุใช้งานเริ่มต้น (`DEFAULT_USEFUL_LIFE`): เปลี่ยนเฉพาะ `"02": 7`, `"05": 5`, `"09": 4` ที่เหลือคงเดิม
- ระยะประกันเริ่มต้น (ปี): `01:3 02:3 05:2 06:1 07:1 08:1 09:1 10:1 11:3 12:2 13:3 14:1`
- น้ำหนักเริ่มต้น: age 60 · warranty 15 · repair 20 · disk 15 · cut.replace 60 · cut.watch 40
- ปีของหมวดงบ = ปีปฏิทิน (`currentBudgetYearBE()` จาก `src/lib/utils/project-weeks.ts`) · `m01` = ม.ค. · **ห้ามใช้ `currentFiscalYearBE()` ในหน้านี้**
- ค่าซ่อม = `repairCost` จาก `getAssetRepairAggregates()` เท่านั้น ห้ามอ่าน `estimatedCost`
- "วันนี้" = `todayISOInThailand()` / `thTodayDate()` จาก `src/lib/utils.ts` · ห้าม `new Date().toISOString().slice(0,10)`
- ทุก mutation: guard (`requireCap`/`requireAdmin`) + `logAudit` · ทุก query ของงบใส่ `deletedAt: null`
- commit: `git add -- <ไฟล์>` แล้ว `git commit --only -F <ไฟล์ข้อความ> -- <ไฟล์>` · ข้อความ commit เขียนลงไฟล์ด้วย Write (heredoc พังกับภาษาไทย) · ลงท้าย `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- ก่อน commit ทุกงานที่มีโค้ด: `npx tsc --noEmit` (OOM → `NODE_OPTIONS=--max-old-space-size=6144`) + `npm test` + `TZ=UTC npm test`

## Review Focus

1. **แผนของปีที่เลือกอนุมัติไปแล้วระหว่างที่หน้าเปิดค้าง** → action ต้องปฏิเสธ (ตรวจสถานะในธุรกรรม ไม่เชื่อสถานะที่หน้าส่งมา) — Task 5 เทสต์ `planReplacementLines` + guard ในธุรกรรม
2. **สองคนส่งเครื่องเดียวกันเข้าปีเดียวกันพร้อมกัน** → คนที่สองได้ข้อความรายชื่อเครื่องซ้ำ ไม่ใช่ error ดิบของ unique constraint — Task 5
3. **แถวงบ "เปลี่ยน…" ถูกลบไปแล้วแต่ยังมี `BudgetReplacementItem` ค้าง** → เครื่องกลับมาเลือกได้ และส่งใหม่เขียนทับรายการเดิม — Task 4 (นับเฉพาะแถวที่ยังไม่ถูกลบ) + Task 5 (upsert)
4. **ชื่อ CPU ที่พิมพ์แปลก ๆ** (ตัวเล็กใหญ่ปน, `@3.0GHz` ติดกัน, `(R)(TM)`, ชื่อหมวดไม่ใช่ CPU เช่น "Home") → ได้ปีที่ถูกหรือ null ไม่ใช่ปีมั่ว — Task 1 fixture
5. **กรอกปีที่ซื้อเป็น ค.ศ. แทน พ.ศ.** (เช่น 2020) → ปฏิเสธด้วยข้อความ "กรอกเป็น พ.ศ." ไม่บันทึกเป็นปี 1477 — Task 3 เทสต์ `parsePurchaseYearBE`

---

### Task 1: แปลง CPU → ปี และประมาณปีที่ซื้อ

**Files:**
- Create: `src/lib/lifecycle/age-estimate.pure.ts`
- Test: `src/lib/lifecycle/age-estimate.pure.test.ts`

**Interfaces:**
- Produces:
  - `cpuReleaseYear(text: string | null | undefined): number | null`
  - `type AgeSource = "manual" | "bios" | "cpu" | "warranty" | "added"`
  - `estimatePurchaseYear(i: { purchaseYear: number | null; biosYear: number | null; cpuText: string | null; warrantyEndISO: string | null; warrantyYears: number; dateAddedISO: string | null }): { year: number | null; source: AgeSource | null }`
  - `ageFromYear(year: number | null, todayISO: string): number | null` — อายุ = (ปีวันนี้ + (เดือน−1)/12) − (year + 0.5) ไม่ติดลบ ทศนิยม

- [ ] **Step 1: สร้าง fixture ชื่อ CPU จริง** — สคริปต์อ่านอย่างเดียว `scripts/tmp-cpu-list.ts` ดึง `assetComputerSpec.cpu` แบบไม่ซ้ำ (normalize ช่องว่าง) รันด้วย `npx tsx --env-file=.env.local` แล้ววางลงเทสต์เป็นตาราง `[ชื่อ, ปีที่คาด]` ครบทุกแบบ แล้วลบสคริปต์ทิ้ง ปีที่คาดอย่างน้อย:

```ts
["Intel Core i5 13420H", 2023], ["Intel Core I5 13420H @2.1GHz", 2023], ["13th Gen Intel(R) Core(TM) i5-13420H", 2023],
["AMD Ryzen 5 5500U 4.00GHz", 2021], ["AMD Ryzen 3 3250U with Radeon Graphics", 2019], ["AMD Ryzen 3 2200G 3.50GH", 2018],
["AMD Ryzen 9 9950x @5.7 GHZ", 2024], ["Intel Core i3 7100U @ 2.40GHz", 2017], ["Intel Core i5-12500 @ 3.0GHz", 2022],
["Intel Core i3 1315U", 2023], ["11th Gen Intel(R) Core(TM) i5-1155G7 @ 2.50GHz", 2021], ["Intel Core i5 4310U @ 2.00GHz", 2013],
["Intel Core i3-6100 @3.6 GHz", 2015], ["Intel Core i7 14700F", 2024], ["Intel Core Ultra 5 225", 2024],
["intel Core 2 Duo E8200 @ 2.66Ghz", 2008], ["Intel Pentium T4300 @ 2.10GHz", 2009], ["Intel Pentium 2020M @ 2.40GHz", 2012],
["Intel Pentium G3240 @ 3.10GHz", 2014], ["Intel Pentium G4400T @ 2.90GHz", 2015], ["Intel Pentium J3710 @ 1.60GHz", 2016],
["Intel Celeron G540 @ 2.50GHz", 2011], ["Intel Celeron G4930 @ 3.20GHz", 2019], ["AMD A10-9700", 2016],
["AMD ATHLON SILVER 3050U", 2020], ["Intel Xeon E3-1225 v5 @3.30GHz", 2015], ["Intel Xeon Silver 4314 @ 2.40GHz", 2021],
["Intel Xeon", null], ["Home", null], ["", null]
```

- [ ] **Step 2: เขียนเทสต์ที่ล้ม**
  - `cpuReleaseYear` ครบทุกแถวของ fixture
  - `estimatePurchaseYear`: manual ชนะทุกแหล่ง · BIOS 2019 + CPU 2018 → `{2019,"bios"}` · BIOS 2025 + CPU 2018 (ห่างเกิน 3) → `{2019,"cpu"}` (CPU + 1) · CPU อย่างเดียว 2021 → `{2022,"cpu"}` · ไม่มีทั้งคู่ + warrantyEnd `2023-11-30` ระยะ 1 → `{2022,"warranty"}` · เหลือแค่ dateAdded `2025-03-01` → `{2025,"added"}` · ไม่มีอะไรเลย → `{null,null}`
  - `ageFromYear(2021, "2026-10-27")` ≈ 5.25 (±0.01) · `ageFromYear(2027, "2026-10-27")` = 0 · `ageFromYear(null, …)` = null

- [ ] **Step 3: รัน `npm test` → ล้มเพราะยังไม่มีไฟล์**

- [ ] **Step 4: เขียน `age-estimate.pure.ts`** — normalize: ลบ `(R)`/`(TM)` ตัวพิมพ์เล็กใหญ่ไม่สน · กฎ Intel Core: รุ่น 4 หลักขึ้นต้น 1 หรือ 5 หลัก → 2 หลักแรกเป็นรุ่น ไม่งั้นหลักแรก · ตารางรุ่น→ปี: `2:2011 3:2012 4:2013 5:2015 6:2015 7:2017 8:2018 9:2019 10:2020 11:2021 12:2022 13:2023 14:2024` · Ryzen หลักแรกของเลขรุ่น `1:2017 … 8:2024, 9:2024` · ตารางเล็กของ Pentium/Celeron/Xeon/A-series/Athlon/Core 2/Core Ultra ตาม fixture · ไม่เข้ากฎไหน → null · ไม่มี import อื่นนอกจากชนิด

- [ ] **Step 5: `npm test` → ผ่าน**

- [ ] **Step 6: Commit** `feat(lifecycle): ประมาณปีที่ซื้อจากรุ่น CPU/BIOS/ประกัน`

---

### Task 2: คะแนนและค่าตั้ง

**Files:**
- Create: `src/lib/lifecycle/replacement.pure.ts`
- Test: `src/lib/lifecycle/replacement.pure.test.ts`
- Modify: `src/lib/lifecycle/config.ts` (`DEFAULT_USEFUL_LIFE` ตาม Global Constraints) · `src/lib/lifecycle/config.test.ts` ถ้าอ้างค่าเดิม

**Interfaces:**
- Produces:
  - `type ReplacementConfig = { include: string[]; warrantyYears: Record<string, number>; standardPrice: Record<string, number>; weights: { age: number; warranty: number; repair: number; disk: number }; cut: { replace: number; watch: number } }`
  - `DEFAULT_REPLACEMENT_CONFIG: ReplacementConfig` (standardPrice ว่าง `{}`)
  - `REPLACEMENT_CONFIG_KEY = "replacement_config"`
  - `parseReplacementConfig(raw: string | null): ReplacementConfig` — merge ทีละช่องกับค่าเริ่มต้น ตัวเลขติดลบ/ไม่ใช่ตัวเลขทิ้ง JSON พังคืนค่าเริ่มต้น
  - `priceKey(categoryCode: string, deviceType: string | null): string` — `"01|PC"` ถ้ามีชนิด ไม่งั้น `"01"`
  - `resolveStandardPrice(cfg, medians: Record<string, number>, categoryCode, deviceType): number` — ลำดับ: cfg[`cat|type`] → cfg[`cat`] → medians[`cat|type`] → medians[`cat`] → 0
  - `type Reason = { text: string; strong: boolean }`
  - `scoreReplacement(i: { ageYears: number | null; lifeYears: number; warrantyEndISO: string | null; todayISO: string; repairCost: number; priceBase: number; diskBad: boolean; weights: ReplacementConfig["weights"] }): { score: number | null; reasons: Reason[] }`
  - `bucketOf(score: number | null, cut: ReplacementConfig["cut"]): "replace" | "watch" | "ok" | "unknown"`

- [ ] **Step 1: เทสต์ที่ล้ม**
  - อายุ 5 เกณฑ์ 5 + หมดประกัน → 65, `bucketOf` = `"replace"` · อายุ 4 เกณฑ์ 5 + หมดประกัน → 55 `"watch"` · อายุ 6 ไม่มีประกัน → 60 `"replace"` · อายุ 20 + ทุกข้อ → 100 (เพดาน)
  - ค่าซ่อม 2,250 ราคา 23,900 → +6 · ค่าซ่อม 9,000 ราคา 20,000 → +20 · ค่าซ่อม > 0 ไม่มีราคา → +10
  - `ageYears: null` → `score: null` แม้หมดประกัน · `warrantyEndISO` = วันนี้ → ยังไม่นับว่าหมด
  - เหตุผล: อายุ ≥ เกณฑ์ → `{ text: "อายุ ≈6 ปี เกินเกณฑ์ 5 ปี", strong: true }` · อายุ ≥ 0.8 เกณฑ์ → `"ใกล้ครบอายุ 5 ปี"` · `"หมดประกันแล้ว"` · `"ค่าซ่อมจริงสะสม ฿2,250 (9% ของราคา)"` · `"ดิสก์ไม่ปกติ (Agent)"`
  - `parseReplacementConfig("{bad")` = ค่าเริ่มต้น · `{"weights":{"age":-1}}` → age ยังเป็น 60 · `{"include":["01"]}` → include `["01"]` ช่องอื่นค่าเริ่มต้น
  - `resolveStandardPrice` ลำดับครบ 5 ขั้น

- [ ] **Step 2: `npm test` ล้ม → Step 3: เขียนโค้ด → Step 4: `npm test` + `TZ=UTC npm test` ผ่าน** (สูตรตาม spec §3: อายุ `min(w.age, round(50×อายุ÷เกณฑ์))` · ค่าซ่อม `min(w.repair, round(w.repair×(ซ่อม÷ราคา)÷0.3))`)

- [ ] **Step 5: เช็กค่าตั้งเดิมใน DB** — สคริปต์อ่านอย่างเดียวดู `app_settings` key `lifecycle_useful_life` ถ้ามีค่าตั้งทับหมวด 02/05/09 อยู่ ค่าเริ่มต้นใหม่จะไม่มีผล → แจ้งผู้ใช้ก่อน commit (ลบสคริปต์ทิ้ง)
- [ ] **Step 6: Commit** `feat(lifecycle): คะแนนเปลี่ยนเครื่อง + ค่าตั้ง replacement_config`

---

### Task 3: Schema, migration, backup

**Files:**
- Modify: `prisma/schema.prisma` (model `Asset` เพิ่ม `purchaseYear` + relation `replacementItems`; `BudgetLine` เพิ่ม relation `replacementItems`; model ใหม่ `BudgetReplacementItem` ต่อท้ายกลุ่มงบ)
- Create: `prisma/migrations/20261028100000_budget_replacement/migration.sql` (ชื่อต้องอยู่หลัง `20261028090000_signage` — เช็ก `ls prisma/migrations | tail` ก่อน ถ้ามีใหม่กว่าให้เลื่อน)
- Modify: `src/lib/backup-tables.ts` — `{ key: "budgetReplacementItems", model: "BudgetReplacementItem" }` ต่อจาก `budgetLines`
- Create: `src/lib/lifecycle/purchase-year.pure.ts` + test

**Interfaces:**
- Produces: `prisma.budgetReplacementItem` (ฟิลด์ตาม spec §1: `fiscalYearBE Int`, `assetId Int`, `budgetLineId Int`, `estimatedPrice Decimal(12,2)`, `month Int`, `score Int?`, `reasons String[]`, `createdByEmail VarChar(120)`, `createdAt`, `@@unique([fiscalYearBE, assetId])`, `@@index([budgetLineId])`, map `budget_replacement_items`) · `Asset.purchaseYear Int?` map `purchase_year`
- Produces: `parsePurchaseYearBE(input: string, todayISO: string): { ok: true; yearCE: number | null } | { ok: false; error: string }` — ว่าง → `yearCE: null` · ต้องเป็น พ.ศ. 2533 ถึงปีปัจจุบัน (พ.ศ.) · ตัวเลข 1990–2100 → error `"กรอกเป็นปี พ.ศ. เช่น 2565"`

- [ ] **Step 1: เทสต์ `parsePurchaseYearBE`** — `"2565"` → 2022 · `""` → null · `"2020"` → error ข้อความข้างบน · `"2571"` ณ `2026-10-27` → error "ยังไม่ถึงปีนี้" · `"abc"` → error
- [ ] **Step 2: ล้ม → เขียน → ผ่าน**
- [ ] **Step 3: แก้ schema + เขียน migration.sql เอง** (`ALTER TABLE "assets" ADD COLUMN "purchase_year" INTEGER;` + `CREATE TABLE` + unique + index + FK สองตัว `ON DELETE RESTRICT`) แล้ว `npx prisma generate` (ถ้า `EPERM` = มี dev server เปิดอยู่ ให้ถามผู้ใช้ ห้ามปิด process ของ session อื่น)
- [ ] **Step 4: `npm test`** — `backup-tables.test.ts` ต้องผ่าน (ลำดับแม่ก่อนลูก)
- [ ] **Step 5: `npx prisma migrate deploy`** (production ชุดเดียว · ห้าม `migrate dev`) → `npx prisma migrate status` ต้องบอก up to date
- [ ] **Step 6: Commit** schema + migration + backup-tables + purchase-year ในคอมมิตเดียว `feat(budget): ตาราง budget_replacement_items + Asset.purchaseYear`

---

### Task 4: ตัวโหลดฝั่ง server และรายงาน lifecycle ใช้ตัวประมาณอายุ

**Files:**
- Create: `src/lib/lifecycle/candidates.ts` (`import "server-only"`)
- Modify: `src/lib/lifecycle/report.ts` · `src/lib/lifecycle/calc.ts` (`replacementFiscalYearBE` รับปีที่ซื้อ ค.ศ. แทน `Date`) · `src/lib/lifecycle/calc.test.ts`

**Interfaces:**
- Consumes: Task 1 `estimatePurchaseYear`, `ageFromYear` · Task 2 ทั้งหมด · `getAssetRepairAggregates` (`src/lib/queries/asset-repair-cost.ts`) · `getAppSettings` · `parseUsefulLifeConfig`, `usefulLifeYears`
- Produces:
  - `type ReplacementRow = { id: number; assetId: string; name: string; categoryCode: string; categoryNameTh: string; deviceType: string | null; siteCode: string | null; departmentName: string | null; purchaseYear: number | null; ageSource: AgeSource | null; ageYears: number | null; lifeYears: number; standardPrice: number; repairCost: number; score: number | null; reasons: Reason[]; bucket: "replace" | "watch" | "ok" | "unknown"; inPlanYear: number | null }` (ไม่มี `Date` — ส่งลง client ได้ตรง)
  - `loadReplacementRows(opts: { budgetYearBE: number }): Promise<{ rows: ReplacementRow[]; config: ReplacementConfig; usefulLife: Record<string, number>; medians: Record<string, number>; plans: Record<number, BudgetDocStatus> }>`
  - `loadAgeEstimates(assetIds: number[]): Promise<Map<number, { year: number | null; source: AgeSource | null }>>` — ใช้ทั้งใน `loadReplacementRows` และ `getLifecycleReport`

- [ ] **Step 1: แก้เทสต์ `calc.test.ts`** ให้ `replacementFiscalYearBE(2024, 5)` → ปีงบของ ก.ค. 2029 (กลางปี) = 2572 · `(null, 5)` → null → `npm test` ล้ม
- [ ] **Step 2: แก้ `calc.ts`** (`assetAgeYears` คงไว้ถ้ายังมีที่อื่นเรียก — `grep -rn assetAgeYears src`) → ผ่าน
- [ ] **Step 3: เขียน `candidates.ts`** — query เดียวของ asset (สถานะ `active`/`spare`/`repair`, หมวดใน `config.include`) select: `purchaseYear`, `dateAdded`, `warrantyEnd`, `purchasePrice`, `deviceName`/`brand`/`series`, `itemType`, หมวด, สาขา, แผนก, `computerSpecs.cpu`/`deviceType`, `agentDevice.biosDate`/`disks.healthStatus` · ค่ากลางราคา (median ของ `purchasePrice` > 0 ต่อ `priceKey`) · `budgetReplacementItem.findMany({ where: { fiscalYearBE, budgetLine: { deletedAt: null } } })` · แผนทุกปี `{ fiscalYearBE, status }` · ชื่อแสดง = `deviceName ?? [brand, series].join(" ") ?? ชื่อหมวด` · `todayISO = todayISOInThailand()`
- [ ] **Step 4: `report.ts` ใช้ `loadAgeEstimates`** แทน `assetAgeYears(dateAdded)` · เพิ่มคอลัมน์แหล่งอายุใน `LifecycleRow` (`ageSource`) แต่ไม่ต้องแก้ตาราง UI รอบนี้
- [ ] **Step 5: `npx tsc --noEmit` + `npm test` + `TZ=UTC npm test`** ผ่าน
- [ ] **Step 6: ตรวจตัวเลขกับข้อมูลจริง** — สคริปต์ชั่วคราวเรียกไม่ได้ (`server-only`) ให้ยืนยันหลัง deploy ใน Task 8 แทน: ควรเปลี่ยน ≈ 98 · เฝ้าดู ≈ 94 · ไม่ทราบอายุ ≈ 206 (ห่างจากนี้มากให้หยุดหาสาเหตุ)
- [ ] **Step 7: Commit** `feat(lifecycle): ตัวโหลดเครื่องที่ควรเปลี่ยน + รายงาน lifecycle ใช้อายุแบบประมาณ`

---

### Task 5: Server actions

**Files:**
- Create: `src/lib/lifecycle/replacement-plan.pure.ts` + test
- Create: `src/lib/actions/budget-replacement.ts` (`"use server"`)

**Interfaces:**
- Produces (pure):
  - `planReplacementLines(i: { items: { assetId: number; categoryCode: string; categoryNameTh: string; price: number }[]; existingLines: { id: number; name: string; categoryId: number }[]; budgetCategoryId: number; month: number }): { lineName: string; existingLineId: number | null; addAmount: number; assetIds: number[] }[]` — 1 กลุ่มต่อหมวดอุปกรณ์ · ชื่อ `"เปลี่ยน" + categoryNameTh` · จับคู่แถวเดิมด้วยชื่อ + หมวดงบเดียวกัน
  - `monthKey(month: number): "m01" | … | "m12"` — 1 → `"m01"` · นอก 1–12 โยน error
- Produces (actions, ทุกตัวคืน `{ ok: boolean; error?: string }`):
  - `setAssetPurchaseYear(input: { assetId: number; yearBE: string })` — `requireCap("asset:update")` · ใช้ `parsePurchaseYearBE` · `logAudit({ entity: "asset", entityId, action: "update", summary: "ปีที่ซื้อ … → …" })` · `revalidatePath("/budget/replacement")` + หน้ารายละเอียดเครื่อง
  - `saveReplacementConfig(input: { config: ReplacementConfig; usefulLife: Record<string, number> })` — `requireAdmin()` · เขียน `replacement_config` (ผ่าน `parseReplacementConfig(JSON.stringify(...))` ก่อน) + `lifecycle_useful_life` ผ่าน `writeAppSettings` · `logAudit` entity `app_setting` · revalidate `/budget/replacement` + `/reports/lifecycle`
  - `sendToBudgetPlan(input: { budgetYearBE: number; month: number; budgetCategoryId: number; items: { assetId: number; price: number }[] })` — `requireCap("budget:create")` · ขั้นตอนตาม spec §4 ใน `prisma.$transaction(fn, { timeout: 60_000, maxWait: 15_000 })` · คะแนนคำนวณใหม่ด้วย `loadReplacementRows` นอกธุรกรรมก่อนเริ่ม · ราคา ≤ 0 → `"มี N เครื่องยังไม่มีราคา"` · ชน unique (P2002) → `"เครื่องต่อไปนี้อยู่ในแผนปี … แล้ว: …"` · แผน `approved` → `"แผนงบ … อนุมัติแล้ว ต้องยื่นคำขอแก้ไขแผนที่หน้าวางแผนงบ"` · ยอดใหม่ของแถวผ่าน `validateMoneyAmount` (ย้ายฟังก์ชันนี้จาก `actions/budget.ts` ไป `src/lib/budget-money.ts` ไฟล์ธรรมดา แล้วให้ทั้งสองไฟล์ import — ไฟล์ `"use server"` export ฟังก์ชันช่วยไม่ได้) · audit ต่อแถวงบแบบ `upsertBudgetLine` (ยอดรวมก่อน → หลัง) + 1 แถวสรุป entity `budget_plan` · `revalidatePath("/budget", "layout")`

- [ ] **Step 1: เทสต์ `planReplacementLines` + `monthKey`** — 3 คอม + 2 จอ → 2 กลุ่ม ยอดถูก · มีแถว "เปลี่ยนคอมพิวเตอร์" หมวดงบเดียวกันอยู่แล้ว → `existingLineId` = id นั้น · ชื่อตรงแต่หมวดงบต่าง → สร้างใหม่ · `monthKey(13)` โยน
- [ ] **Step 2: ล้ม → เขียน pure → ผ่าน**
- [ ] **Step 3: เขียน actions** + ย้าย `validateMoneyAmount`
- [ ] **Step 4: `npx tsc --noEmit` + `npm test`** (เทสต์ที่ตรวจว่าทุก export ใน `"use server"` มี guard ต้องผ่าน)
- [ ] **Step 5: Commit** `feat(budget): action ส่งเครื่องเข้าแผนงบ + ปีที่ซื้อ + ค่าตั้งเกณฑ์`

---

### Task 6: หน้า `/budget/replacement`

**Files:**
- Create: `src/app/(main)/budget/replacement/page.tsx` · `src/app/(main)/budget/replacement/replacement-client.tsx` · `src/components/budget/nx-budget-replacement.css` (ยกจาก mockup ช่วง `__NXBR_START__`–`__NXBR_END__`) · `src/components/budget/replacement-config-dialog.tsx`
- Modify: `src/components/budget/budget-subnav.tsx` — `{ href: "/budget/replacement", label: "วางแผนเปลี่ยนเครื่อง", icon: <ไอคอน lucide เช่น RefreshCcw> }` ต่อจาก "วางแผนงบ"

**Interfaces:**
- Consumes: Task 4 `loadReplacementRows` · Task 5 actions ทั้ง 3 · `currentBudgetYearBE()` · `hasCap`
- `page.tsx`: `requireCap("budget:view")` · `searchParams.y` (ค่าเริ่มต้น `currentBudgetYearBE() + 1`, จำกัดช่วงปีนี้ถึง +2) · ส่ง `rows`, `config`, `usefulLife`, `plans`, `budgetCategories`, `canSend = hasCap("budget:create")`, `canEditYear = hasCap("asset:update")`, `isAdmin` ลง client · ครอบด้วย `PageShell` + `BudgetSubnav` + `nxFontVars` แบบหน้า `planning/page.tsx`

- [ ] **Step 1: ทำหน้าให้ตรง mockup แบบ A** — ทุกส่วนใน spec §4 · ความต่างจาก mockup: เดือนในตะกร้า ม.ค.–ธ.ค. · ปุ่มที่ไม่มีสิทธิ์ disabled พร้อม `title` บอกเหตุ (ปุ่มเปิดเสมอ + guard ฝั่ง server ตาม `DESIGN.md` §7) · หน้าต่างตั้งเกณฑ์อยู่นอก `.nasx` ใช้ token กลางตามกติกาหน้าต่าง nx และใส่ `NX_DLG` (`src/styles/nx-fonts.ts`) · ส่ง Excel ด้วย `downloadXlsxSingle` (`src/lib/export/xlsx.ts`) คอลัมน์: รหัส ชื่อ หมวด ชนิด สาขา แผนก อายุ แหล่งอายุ คะแนน เหตุผล ราคา
- [ ] **Step 2: `npx tsc --noEmit` + `npm test`** — `nav-coverage`, `nav-view-caps`, `ui-conventions` ต้องผ่าน (ไม่เพิ่ม `PALETTE_PENDING`)
- [ ] **Step 3: Commit** `feat(budget): หน้าวางแผนเปลี่ยนเครื่อง /budget/replacement (แบบ A)`

---

### Task 7: ช่องปีที่ซื้อในฟอร์มอุปกรณ์

**Files:**
- Modify: `src/components/assets/asset-form.tsx` และ/หรือ `add-asset-dialog.tsx`, `asset-edit-dialog.tsx` (ตามที่ `dateAdded` ถูกแสดงอยู่) · `src/lib/actions/assets.ts` (createAsset/updateAsset: รับ `purchaseYearBE?: string`, ใช้ `parsePurchaseYearBE`, ใส่ในรายการ field label ของ audit "ปีที่ซื้อ") · `src/app/(main)/assets/item/[assetId]/page.tsx` + `src/components/assets/asset-item-nx.pure.ts` (แสดงถัดจากวันที่ได้มา)

- [ ] **Step 1: เพิ่มเทสต์ใน `asset-item-nx.pure.test.ts`** ว่าแสดง "ปีที่ซื้อ 2565" เมื่อ `purchaseYear = 2022` และไม่แสดงเมื่อ null → ล้ม → เขียน → ผ่าน
- [ ] **Step 2: ฟอร์มเพิ่ม/แก้** — ช่องตัวเลข "ปีที่ซื้อ (พ.ศ.)" error ใต้ช่องตามกติกาฟอร์ม · ส่งค่าเข้า action
- [ ] **Step 3: `npx tsc --noEmit` + `npm test` + `TZ=UTC npm test`**
- [ ] **Step 4: Commit** `feat(assets): ช่องปีที่ซื้อ (พ.ศ.) ในฟอร์มและหน้าเครื่อง`

---

### Task 8: Deploy และทดสอบบน production

- [ ] **Step 1:** `git log origin/main..HEAD` เป็นคำสั่งแยก → push เฉพาะคอมมิตของตัวเอง (`git push origin <sha>:main`; มีของ session อื่นคั่นให้รอหรือ cherry-pick ผ่าน worktree) → รอ Vercel (`gh api repos/Ratchanon-ransomware/Inventory-SEMed-IT/commits/<sha>/status`)
- [ ] **Step 2:** เปิด `/budget/replacement` 6 ขนาดจอ (1920/1440/1280/1024/768/360) ทั้งสองโหมดสี · ดู console ไม่มี error/CSP · ตัวเลขช่องสรุปใกล้ 98/94/206 · `/reports/lifecycle` อายุของเครื่องเดียวกันตรงกับหน้านี้
- [ ] **Step 3: กดจริงด้วยข้อมูลติดป้าย** — กรอกปีที่ซื้อให้เครื่องหนึ่งแล้วล้างคืน · บันทึกเกณฑ์แล้วคืนค่าเดิม · ส่ง 2 เครื่องเข้าปี **2571** (ไม่มีใครใช้) → เช็กแผน 2571 มีแถว "เปลี่ยน…" ยอดถูก + ส่งซ้ำต้องโดนปฏิเสธ
- [ ] **Step 4: ลบข้อมูลทดสอบ** — ลบ `budget_replacement_items`, `budget_lines`, `budget_plans` ปี 2571 ที่สร้าง (hard delete ด้วย id ของตัวเอง) + แถว audit ที่เกิด · นับแถวทุกตารางให้เท่าก่อนทดสอบ
- [ ] **Step 5:** เขียน `docs/handoff-replacement.md` (สถานะ · ทดสอบแล้ว/ยังไม่ได้ทดสอบ · กับดักเฉพาะ: ปีงบ = ปีปฏิทิน, CPU+1, BIOS > CPU+3) + บรรทัดชี้ใน `CLAUDE.md` ตาราง/หัวข้อ "งานค้าง" (ไม่เกิน 300 ตัวอักษร) + อัปเดตสถานะข้อ 2 ใน `docs/superpowers/specs/2026-10-27-it-tools-wave2-3-brief.md` → commit + push
