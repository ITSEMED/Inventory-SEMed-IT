# Lifecycle / Depreciation / Refresh Forecast — Design

วันที่: 2026-07-24
สถานะ: อนุมัติ direction แล้ว (ตอบคำถาม policy ครบ) — spec รอ review ก่อนทำ plan
Sub-project ที่ 2 จาก 3 ของ "ชั้น Insights & Compliance" (1 = Data Quality merged แล้ว; 3 = ISO/Audit ถัดไป)

---

## 1. ปัญหา / เป้าหมาย

ระบบมี `dateAdded`, `purchasePrice`, `RepairTicket.cost` อยู่แล้ว แต่ยังไม่เอามาตอบคำถามผู้บริหาร:
- อุปกรณ์แต่ละตัว **ค่าเสื่อมเหลือเท่าไร** (book value)
- **ต้นทุนรวมต่อเครื่อง (TCO)** = ราคาซื้อ + ค่าซ่อมสะสม — เครื่องไหน "ซ่อมจนไม่คุ้ม"
- **ปีงบไหนควรตั้งงบเปลี่ยนอะไรบ้าง** (refresh forecast) เพื่อป้อนเข้า Budget planning

---

## 2. ขอบเขต

**In scope:**
- Compute layer `src/lib/lifecycle/` — pure functions + config loader (test ได้ล้วน)
- เมนูตั้งค่า `/settings/lifecycle` — กรอกอายุใช้งาน (ปี) ต่อหมวด (admin แก้เองได้)
- หน้ารายงาน `/reports/lifecycle` — ตารางค่าเสื่อม/TCO/อายุ + กราฟแผนเปลี่ยนเครื่องต่อปีงบ + Export CSV + ลิงก์ไป Budget
- Nav links

**Out of scope:**
- **ไม่มี Prisma migration** (ใช้ AppSetting เก็บ config)
- ไม่มี per-asset useful-life override (YAGNI — เพิ่มทีหลังถ้าจำเป็น)
- ค่าซาก (salvage) = 0 เสมอ
- ไม่ auto-write BudgetLine (แค่แสดง + export + ลิงก์)
- ISO/Audit = sub-project 3

---

## 3. Data model — ไม่แตะ schema

เก็บอายุใช้งานต่อหมวดใน `AppSetting` (ตารางมีอยู่แล้ว, API `getAppSettings`/`setAppSettings` พร้อม):
- key = `lifecycle_useful_life`
- value = JSON string `{ "<categoryCode>": <years>, ... }` เช่น `{"01":5,"05":3}`
- ถ้า key ว่าง หรือ หมวดใดไม่มีใน JSON → ใช้ `DEFAULT_USEFUL_LIFE` เป็น fallback

**DEFAULT_USEFUL_LIFE (ปี) — ค่าเริ่มต้น (ผู้ใช้แก้ทับได้ในหน้าตั้งค่า):**

| code | ปี | code | ปี |
|------|----|------|----|
| 01 Computer | 5 | 09 Mobile | 3 |
| 02 Monitor | 5 | 10 Access Control | 7 |
| 03 Keyboard/Mouse | 3 | 11 Access Point | 5 |
| 04 Accessories | 3 | 12 CCTV | 7 |
| 05 UPS | 3 | 13 Network | 7 |
| 06 Phone | 5 | 14 Printer | 5 |
| 07 Tablet | 4 | 15 Software | 1 |
| 08 TV | 7 | | |

---

## 4. Compute layer (pure — TDD)

`src/lib/lifecycle/config.ts`
- `DEFAULT_USEFUL_LIFE: Record<string, number>` (ตารางข้างบน, key = category code)
- `parseUsefulLifeConfig(raw: string | null): Record<string, number>` — parse JSON อย่างปลอดภัย (คืน `{}` ถ้า null/พัง)
- `usefulLifeYears(config: Record<string, number>, categoryCode: string): number` — คืนค่าจาก config ถ้ามี, ไม่งั้น DEFAULT, ไม่งั้น fallback สุดท้าย = 5

`src/lib/lifecycle/calc.ts` (salvage = 0 เสมอ)
- `assetAgeYears(dateAdded: Date | null, asOf: Date): number | null` — คืน null ถ้าไม่มี dateAdded; ไม่ติดลบ
- `straightLineBookValue(input: { price: number; usefulLifeYears: number; ageYears: number }): number` — `max(0, price × (1 − age/life))`; ถ้า life ≤ 0 คืน price
- `accumulatedDepreciation(input): number` — `price − bookValue`
- `replacementFiscalYearBE(dateAdded: Date | null, usefulLifeYears: number): number | null` — ปีงบ (พ.ศ.) ที่ครบอายุ = ปีงบของ `dateAdded + life`; null ถ้าไม่มี dateAdded. ใช้ helper ปีงบเดิมของโปรเจกต์ (`currentFiscalYearBE`/logic เดียวกัน)
- `tco(purchasePrice: number, repairCostTotal: number): number` — ผลรวม

`src/lib/lifecycle/*.test.ts` — unit tests ต่อ pure function (ตาม pattern `node:test` เดิม)

---

## 5. Server aggregation

`src/lib/lifecycle/report.ts` — `getLifecycleReport(): Promise<LifecycleReport>`
- อ่าน config จาก AppSetting (`getAppSettings(["lifecycle_useful_life"])` → parse)
- query assets: `status in [active, spare]`, include category.code; รวมค่าซ่อมต่อ asset ผ่าน `prisma.repairTicket.groupBy` by assetId sum(cost) (เฉพาะ deletedAt null)
- ต่อ asset คำนวณ: ageYears, bookValue, accumulatedDepreciation, TCO, replacementFiscalYearBE
- aggregate: `forecastByYear: { fiscalYearBE, count, estimatedCost }[]` — จัดกลุ่มตามปีที่ควรเปลี่ยน; estimatedCost = ผลรวม purchasePrice ของกลุ่ม (ประมาณการ)
- คืน `{ rows, forecastByYear, totals }`; ห่อ error graceful

Type:
```ts
type LifecycleRow = {
  assetId: string; label: string; categoryCode: string; categoryNameTh: string;
  ageYears: number | null; usefulLifeYears: number;
  purchasePrice: number; bookValue: number; repairCostTotal: number; tco: number;
  replacementFiscalYearBE: number | null; href: string;
};
type LifecycleReport = {
  rows: LifecycleRow[];
  forecastByYear: { fiscalYearBE: number; count: number; estimatedCost: number }[];
  totals: { assetCount: number; totalBookValue: number; totalTco: number };
};
```

---

## 6. UI

### เมนูตั้งค่า `/settings/lifecycle` (admin)
- ฟอร์ม 16 แถว (ต่อหมวด): label หมวด + input ตัวเลข "อายุ (ปี)" — prefill จาก config ปัจจุบัน (หรือ default)
- Save → `setAppSettings({ lifecycle_useful_life: JSON.stringify(map) })` ผ่าน server action
- validate: จำนวนเต็มบวก 1–20; ค่าว่าง = ใช้ default ของหมวดนั้น
- ตาม web-interface-guidelines: input `inputmode="numeric"`, label ผูก control, ปุ่ม save มี loading state, toast (`sonner`) เมื่อสำเร็จ

### หน้ารายงาน `/reports/lifecycle` (staff)
- การ์ดสรุปบน: จำนวนเครื่อง · book value รวม · TCO รวม
- กราฟ (recharts) "แผนเปลี่ยนเครื่องต่อปีงบ" — bar ต่อปีงบ (count + estimatedCost)
- ตาราง drill-down: asset · หมวด · อายุ · book value · ค่าซ่อมสะสม · TCO · ปีที่ควรเปลี่ยน · [เปิด →]
- Export CSV (reuse `downloadCsv`) · ลิงก์ไป `/budget/planning`
- `tabular-nums`, locale-aware ตัวเลข/สกุลเงิน (`Intl.NumberFormat`), empty state

---

## 7. Performance / Error / Permissions / Testing

- **Performance:** query แคบ + `select`; รวมค่าซ่อมด้วย `groupBy` ครั้งเดียว (ไม่ N+1); หน้า `force-dynamic`
- **Error:** `getLifecycleReport` ห่อ try/catch, หน้าแสดง fallback ถ้าพัง
- **Permissions:** `/settings/lifecycle` = `requireAdmin` (หรือ cap `masterdata:write`); `/reports/lifecycle` = `requireStaff`
- **Testing:** pure functions ใน `config.ts`/`calc.ts` มี unit test ครบ (age ปกติ/ติดลบ/null, book value เต็ม/หมด/life=0, replacement year, parse config พัง)

---

## 8. ไฟล์ที่คาดว่าจะแตะ

**สร้างใหม่:**
- `src/lib/lifecycle/config.ts` + `config.test.ts`
- `src/lib/lifecycle/calc.ts` + `calc.test.ts`
- `src/lib/lifecycle/report.ts`
- `src/app/(main)/settings/lifecycle/page.tsx` + form component (client)
- `src/app/(main)/reports/lifecycle/page.tsx` + chart/table components
- server action สำหรับ save config (อาจใช้ `setAppSettings` เดิมตรง ๆ)

**แก้ของเดิม:**
- `src/components/layout/sidebar.tsx` — เพิ่มลิงก์ `/reports/lifecycle` (กลุ่ม "รายงาน"); ลิงก์ `/settings/lifecycle` (footer/settings)

---

## 9. เกณฑ์ว่าเสร็จ

1. เมนูตั้งค่ากรอกอายุต่อหมวด บันทึกลง AppSetting ได้ และรายงานใช้ค่าที่กรอก
2. รายงานแสดง book value/TCO/อายุ/ปีที่ควรเปลี่ยน ถูกต้องตามสูตร straight-line (salvage 0)
3. กราฟ refresh forecast รวมยอดต่อปีงบถูกต้อง
4. Export CSV + ลิงก์ไป budget ได้
5. pure functions มี unit test ผ่าน
6. ไม่มี Prisma migration (ยืนยันด้วย `git diff` ว่า `schema.prisma`/`prisma/migrations` ไม่เปลี่ยน)
7. tsc ผ่าน 0 errors
