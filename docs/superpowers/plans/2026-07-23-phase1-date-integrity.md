# เฟส 1 — Date Integrity (BE/CE) + Companion Unassign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ล้างข้อมูลวันที่ที่เก็บปี พ.ศ. ไว้ในช่อง ค.ศ. (เช่น asset 13004 → 3114) ให้ถูกต้อง และปิดช่องขาเข้าไม่ให้เพี้ยนอีก + เพิ่มปุ่มยกเลิกการถือครองอุปกรณ์รายชิ้นในโปรไฟล์พนักงาน

**Architecture:** DB เก็บ ค.ศ. เสมอ / แสดงผลเป็น พ.ศ. เสมอ (`formatDate` ใช้ `th-TH` +543 อยู่แล้ว — ไม่แตะ). แก้ 3 ด้าน: (A) helper `parseDateInput` normalize พ.ศ.→ค.ศ. ขาเข้าทุก write path, (B) Prisma data-migration ล้างของเก่าทุกคอลัมน์วันที่ (ปี ≥ 2400 → ลบ 543, idempotent), (C) verification. Companion: reuse `returnAsset()` เดิม + ปุ่ม UI ในโปรไฟล์พนักงาน

**Tech Stack:** Next.js 14 (App Router), TypeScript, Prisma + Supabase Postgres, Node built-in test runner (`tsx --test`), server actions

## Global Constraints

- **DB workflow: prod-only.** ใช้ `prisma migrate deploy` เท่านั้น (build รันให้อัตโนมัติ). **ห้าม** `prisma migrate dev` / `migrate reset` / `db push` กับ prod (จะ reset ข้อมูล) — ดู `CLAUDE.md`
- **Migration ต้อง idempotent** — ทุก `UPDATE` มี `WHERE ... EXTRACT(YEAR ...) >= 2400` (ไม่แตะแถวถูกต้อง; รันซ้ำไม่เพี้ยน)
- **ไม่แตะ logic การแสดงผลวันที่** (`formatDate`/`formatDateTime` +543 ถูกต้องเมื่อข้อมูลเป็น ค.ศ.)
- **เกณฑ์ พ.ศ. = ปี ≥ 2400** (ค.ศ. จริง ≤ ~2200; พ.ศ. หลุดมา 2500–2700)
- **@db.Date + timezone:** ประกอบ Date ด้วย `Date.UTC(...)` เสมอ กันวันเลื่อน
- **Test runner:** `npm test` = `tsx --test src/**/*.test.ts` (Node `node:test` + `node:assert`). ทดสอบเฉพาะ logic บริสุทธิ์ (ไม่มี DB/React test harness ในโปรเจกต์). ส่วน server action / migration / UI ใช้ gate = typecheck (`npx tsc --noEmit`) + `next lint` + manual verification (Task 5)
- **Commit บ่อย** ทีละ task; ทำงานบน branch `feat/phase1-date-integrity` (สร้างแล้ว)

---

### Task 1: `parseDateInput` helper + unit tests

**Files:**
- Modify: `src/lib/utils.ts` (เพิ่มฟังก์ชันท้ายไฟล์)
- Test: `src/lib/parse-date-input.test.ts` (สร้างใหม่)

**Interfaces:**
- Produces: `parseDateInput(v: string | Date | null | undefined): Date | null` — คืน Date (UTC midnight) ที่ปีเป็น ค.ศ. เสมอ; ถ้าปี input ≥ 2400 ลบ 543; input ว่าง/parse ไม่ได้ → `null`

- [ ] **Step 1: เขียน test ที่ fail ก่อน**

สร้าง `src/lib/parse-date-input.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDateInput } from "./utils";

test("ค.ศ. ปกติ คงเดิม", () => {
  const d = parseDateInput("2028-02-13");
  assert.equal(d?.getUTCFullYear(), 2028);
  assert.equal(d?.toISOString().slice(0, 10), "2028-02-13");
});

test("พ.ศ. (≥2400) แปลงเป็น ค.ศ. (ลบ 543)", () => {
  const d = parseDateInput("2571-02-13");
  assert.equal(d?.getUTCFullYear(), 2028);
  assert.equal(d?.toISOString().slice(0, 10), "2028-02-13");
});

test("timezone ไม่เลื่อนวัน", () => {
  assert.equal(parseDateInput("2028-01-01")?.toISOString().slice(0, 10), "2028-01-01");
  assert.equal(parseDateInput("2028-12-31")?.toISOString().slice(0, 10), "2028-12-31");
});

test("ค่าว่าง/ null / undefined → null", () => {
  assert.equal(parseDateInput(""), null);
  assert.equal(parseDateInput(null), null);
  assert.equal(parseDateInput(undefined), null);
});

test("string parse ไม่ได้ → null", () => {
  assert.equal(parseDateInput("ไม่ใช่วันที่"), null);
});

test("รับ Date instance (พ.ศ.) ได้", () => {
  const d = parseDateInput(new Date(Date.UTC(2571, 1, 13)));
  assert.equal(d?.getUTCFullYear(), 2028);
});

test("ขอบเขต 2400: 2200 คงเดิม, 2400 แปลง", () => {
  assert.equal(parseDateInput("2200-06-15")?.getUTCFullYear(), 2200);
  assert.equal(parseDateInput("2400-06-15")?.getUTCFullYear(), 2400 - 543);
});
```

- [ ] **Step 2: รัน test ให้เห็นว่า fail**

Run: `npx tsx --test src/lib/parse-date-input.test.ts`
Expected: FAIL — `parseDateInput` is not exported / not a function

- [ ] **Step 3: implement `parseDateInput` ใน `src/lib/utils.ts`**

เพิ่มท้ายไฟล์ `src/lib/utils.ts`:

```ts
/**
 * แปลง input วันที่จากผู้ใช้ → Date (UTC midnight) ที่เป็น ค.ศ. เสมอ
 * - รับ 'yyyy-mm-dd' (native date input / DatePicker) หรือ Date
 * - ถ้าปีที่ได้ ≥ 2400 (ผู้ใช้/ไฟล์ import ใส่ พ.ศ. มา) → ลบ 543
 * - ประกอบด้วย Date.UTC เพื่อกัน timezone เลื่อนวัน (คอลัมน์เป็น @db.Date)
 * - คืน null ถ้า input ว่าง/parse ไม่ได้ (ไม่ throw)
 */
export function parseDateInput(v: string | Date | null | undefined): Date | null {
  if (v == null || v === "") return null;
  let y: number, m: number, d: number;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    y = v.getUTCFullYear();
    m = v.getUTCMonth() + 1;
    d = v.getUTCDate();
  } else {
    const s = String(v).trim();
    const iso = s.match(/^(\d{3,4})-(\d{1,2})-(\d{1,2})/);
    if (iso) {
      y = Number(iso[1]);
      m = Number(iso[2]);
      d = Number(iso[3]);
    } else {
      const parsed = new Date(s);
      if (isNaN(parsed.getTime())) return null;
      y = parsed.getFullYear();
      m = parsed.getMonth() + 1;
      d = parsed.getDate();
    }
  }
  if (y >= 2400) y -= 543;
  const out = new Date(Date.UTC(y, m - 1, d));
  return isNaN(out.getTime()) ? null : out;
}
```

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `npx tsx --test src/lib/parse-date-input.test.ts`
Expected: PASS ทุก test

- [ ] **Step 5: commit**

```bash
git add src/lib/utils.ts src/lib/parse-date-input.test.ts
git commit -m "feat: add parseDateInput helper (normalize BE→CE dates)"
```

---

### Task 2: กันขาเข้า — assets.ts + import (จุด vector หลัก)

**Files:**
- Modify: `src/lib/actions/import-assets.ts` (ฟังก์ชัน `toDate`, ~บรรทัด 39-43)
- Modify: `src/lib/actions/assets.ts` (บรรทัด 303,304,399,400,436,437,649)

**Interfaces:**
- Consumes: `parseDateInput` (Task 1)

- [ ] **Step 1: แก้ `import-assets.ts` `toDate` ให้ใช้ `parseDateInput`**

เพิ่ม import (บนสุดของไฟล์ ร่วมกับ import เดิม):
```ts
import { parseDateInput } from "@/lib/utils";
```
แทนที่ฟังก์ชัน `toDate` เดิม:
```ts
function toDate(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
```
ด้วย:
```ts
function toDate(s?: string | null): Date | null {
  return parseDateInput(s);
}
```

- [ ] **Step 2: แก้ `assets.ts` ทุกจุดที่ parse วันจาก input**

เพิ่ม `parseDateInput` เข้า import จาก `@/lib/utils` (ไฟล์ import `@/lib/utils` อยู่แล้ว — เพิ่มชื่อฟังก์ชันเข้าไป).

แทนที่ทีละจุด (คงตรรกะ ternary `undefined` = "ไม่แก้", `""` = "ล้างเป็น null" ไว้เหมือนเดิม):

บรรทัด 303-304 (create):
```ts
        dateAdded: parseDateInput(d.dateAdded),
        warrantyEnd: parseDateInput(d.warrantyEnd),
```

บรรทัด 399-400 (update):
```ts
          dateAdded: d.dateAdded ? parseDateInput(d.dateAdded) : d.dateAdded === "" ? null : undefined,
          warrantyEnd: d.warrantyEnd ? parseDateInput(d.warrantyEnd) : d.warrantyEnd === "" ? null : undefined,
```

บรรทัด 436-437 (update variant):
```ts
      { ...d, dateAdded: d.dateAdded ? parseDateInput(d.dateAdded) : d.dateAdded === "" ? null : undefined,
        warrantyEnd: d.warrantyEnd ? parseDateInput(d.warrantyEnd) : d.warrantyEnd === "" ? null : undefined },
```

บรรทัด 649 (ispContractEnd):
```ts
    const contractEnd = ispContractEnd ? parseDateInput(ispContractEnd) : ispContractEnd === "" ? null : undefined;
```

> หมายเหตุ: ตรวจว่ายังมี `new Date(d.xxx)` อื่นใน assets.ts ที่รับ input วันหรือไม่ — ถ้ามี (เช่น assignedDate) ให้แปลงเช่นกัน

- [ ] **Step 3: typecheck + lint ผ่าน**

Run: `npx tsc --noEmit && npx next lint --file src/lib/actions/assets.ts --file src/lib/actions/import-assets.ts`
Expected: ไม่มี type error; lint ผ่าน (ถ้า `--file` ไม่รองรับ ให้รัน `npx tsc --noEmit` อย่างเดียวก็พอ)

- [ ] **Step 4: ยืนยันไม่มี `new Date(<input>)` หลงเหลือในไฟล์ทั้งสอง**

Run: `grep -nE "new Date\(" src/lib/actions/assets.ts src/lib/actions/import-assets.ts | grep -viE "new Date\(\)|Date\.now"`
Expected: ไม่มีบรรทัดที่รับ input ผู้ใช้ (เหลือได้เฉพาะ `new Date()` / คำนวณภายใน)

- [ ] **Step 5: commit**

```bash
git add src/lib/actions/assets.ts src/lib/actions/import-assets.ts
git commit -m "fix: normalize BE→CE dates on asset create/update/import"
```

---

### Task 3: กันขาเข้า — write action ที่เหลือ

**Files (Modify):**
- `src/lib/actions/asset-components.ts:13`
- `src/lib/actions/component-repair.ts:114`
- `src/lib/actions/repairs.ts:74,130`
- `src/lib/actions/procurement-requests.ts:79`
- `src/lib/actions/ups-battery.ts:25,33,38`
- `src/lib/actions/software.ts:48,49`
- `src/lib/actions/stock.ts:204`
- `src/lib/actions/pm.ts:92,124,233`
- `src/lib/actions/budget.ts:130,161,217,218`

**Interfaces:**
- Consumes: `parseDateInput` (Task 1)

- [ ] **Step 1: แต่ละไฟล์ — เพิ่ม import แล้วแทน `new Date(<input>)` → `parseDateInput(<input>)`**

ในทุกไฟล์เพิ่ม (ถ้ายังไม่มี): `import { parseDateInput } from "@/lib/utils";`

`asset-components.ts:13` — helper แปลงวัน:
```ts
  const d = parseDateInput(v);
```
(คงบรรทัดคืนค่าเดิมที่เช็ค `isNaN` — ถ้าเดิมเป็น `const d = new Date(v); return isNaN(...)`, เปลี่ยนเป็น `const d = parseDateInput(v); return d;`)

`component-repair.ts:114`:
```ts
            warrantyEnd: input.replacement?.warrantyEnd ? parseDateInput(input.replacement.warrantyEnd) : null,
```

`repairs.ts:74`:
```ts
              expectedReturn: input.expectedReturn ? parseDateInput(input.expectedReturn) : null,
```
`repairs.ts:130`:
```ts
        expectedReturn: input.data.expectedReturn ? parseDateInput(input.data.expectedReturn) : undefined,
```

`procurement-requests.ts:79`:
```ts
            neededByDate: input.neededByDate ? parseDateInput(input.neededByDate) : null,
```

`ups-battery.ts:25` (required → non-null assert):
```ts
    const replacedDate = parseDateInput(input.replacedDate)!;
```
`ups-battery.ts:33`:
```ts
      nextDueDate = parseDateInput(input.nextDueDate);
```
`ups-battery.ts:38` (คำนวณจาก replacedDate — **ไม่ใช่ input**, คงเดิม `new Date(replacedDate)`):
```ts
      nextDueDate = new Date(replacedDate);
```
> บรรทัด 38 ไม่ต้องแก้ (เป็นการ clone replacedDate ภายใน ไม่ใช่ input string)

`software.ts:48,49`:
```ts
    purchaseDate: input.purchaseDate ? parseDateInput(input.purchaseDate) : null,
    expiryDate: input.expiryDate ? parseDateInput(input.expiryDate) : null,
```

`stock.ts:204`:
```ts
    const warrantyEndDate = input.warrantyEnd ? parseDateInput(input.warrantyEnd) : null;
```

`pm.ts:92` (required):
```ts
        dueDate: parseDateInput(input.dueDate)!,
```
`pm.ts:124` (required):
```ts
    const due = parseDateInput(input.dueDate)!;
```
`pm.ts:233` (required):
```ts
    const due = parseDateInput(input.scheduledDate)!;
```

`budget.ts:130,161` (expense date, required):
```ts
        date: parseDateInput(input.date)!,
```
`budget.ts:217,218` (project start/end, required):
```ts
      startDate: parseDateInput(input.startDate)!,
      endDate: parseDateInput(input.endDate)!,
```

- [ ] **Step 2: typecheck ผ่าน**

Run: `npx tsc --noEmit`
Expected: ไม่มี type error

- [ ] **Step 3: ยืนยันไม่มี `new Date(<input>)` ที่รับ input หลงเหลือ**

Run: `grep -rnE "new Date\(" src/lib/actions/ | grep -viE "new Date\(\)|Date\.now|new Date\(replacedDate\)"`
Expected: ไม่เหลือบรรทัดที่ส่ง input string ผู้ใช้เข้า `new Date(...)` (ถ้าเหลือ ให้ประเมิน/แปลงเพิ่ม)

- [ ] **Step 4: commit**

```bash
git add src/lib/actions/asset-components.ts src/lib/actions/component-repair.ts src/lib/actions/repairs.ts src/lib/actions/procurement-requests.ts src/lib/actions/ups-battery.ts src/lib/actions/software.ts src/lib/actions/stock.ts src/lib/actions/pm.ts src/lib/actions/budget.ts
git commit -m "fix: normalize BE→CE dates across remaining write actions"
```

---

### Task 4: Data cleanup migration (ล้างของเก่าทุกคอลัมน์)

**Files:**
- Create: `prisma/migrations/20260723000000_fix_be_year_dates/migration.sql`

**Interfaces:** ไม่มี dependency กับ Task อื่น (data-only migration; ทำงานตอน `migrate deploy`)

- [ ] **Step 1: สร้างโฟลเดอร์ + migration.sql**

สร้างไฟล์ `prisma/migrations/20260723000000_fix_be_year_dates/migration.sql`:

```sql
-- Data fix: ปี พ.ศ. ถูกเก็บเป็น ค.ศ. (เช่น asset 13004 warranty 2571 → แสดง 3114)
-- ทั้งโปรเจกต์ไม่มีการแปลง BE→CE (-543) ตอนบันทึก แต่ display (th-TH) +543 เสมอ
-- คำสั่งนี้ลบ 543 ปีเฉพาะแถวที่ปี >= 2400 (พ.ศ. หลุดมา) — idempotent, ไม่แตะแถว ค.ศ. ที่ถูกต้อง
DO $$
DECLARE
  n bigint;
  total bigint := 0;
BEGIN
  -- assets
  UPDATE "assets" SET assigned_date = assigned_date - INTERVAL '543 years' WHERE assigned_date IS NOT NULL AND EXTRACT(YEAR FROM assigned_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'assets.assigned_date: %', n; total := total + n;
  UPDATE "assets" SET date_added = date_added - INTERVAL '543 years' WHERE date_added IS NOT NULL AND EXTRACT(YEAR FROM date_added) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'assets.date_added: %', n; total := total + n;
  UPDATE "assets" SET warranty_end = warranty_end - INTERVAL '543 years' WHERE warranty_end IS NOT NULL AND EXTRACT(YEAR FROM warranty_end) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'assets.warranty_end: %', n; total := total + n;

  -- asset_computer_specs
  UPDATE "asset_computer_specs" SET ups_battery_exp = ups_battery_exp - INTERVAL '543 years' WHERE ups_battery_exp IS NOT NULL AND EXTRACT(YEAR FROM ups_battery_exp) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_computer_specs.ups_battery_exp: %', n; total := total + n;

  -- asset_ups_details
  UPDATE "asset_ups_details" SET last_battery_change_date = last_battery_change_date - INTERVAL '543 years' WHERE last_battery_change_date IS NOT NULL AND EXTRACT(YEAR FROM last_battery_change_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_ups_details.last_battery_change_date: %', n; total := total + n;
  UPDATE "asset_ups_details" SET next_battery_change_date = next_battery_change_date - INTERVAL '543 years' WHERE next_battery_change_date IS NOT NULL AND EXTRACT(YEAR FROM next_battery_change_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_ups_details.next_battery_change_date: %', n; total := total + n;

  -- ups_battery_replacements
  UPDATE "ups_battery_replacements" SET replaced_date = replaced_date - INTERVAL '543 years' WHERE replaced_date IS NOT NULL AND EXTRACT(YEAR FROM replaced_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'ups_battery_replacements.replaced_date: %', n; total := total + n;
  UPDATE "ups_battery_replacements" SET next_due_date = next_due_date - INTERVAL '543 years' WHERE next_due_date IS NOT NULL AND EXTRACT(YEAR FROM next_due_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'ups_battery_replacements.next_due_date: %', n; total := total + n;

  -- asset_components
  UPDATE "asset_components" SET purchase_date = purchase_date - INTERVAL '543 years' WHERE purchase_date IS NOT NULL AND EXTRACT(YEAR FROM purchase_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_components.purchase_date: %', n; total := total + n;
  UPDATE "asset_components" SET warranty_end = warranty_end - INTERVAL '543 years' WHERE warranty_end IS NOT NULL AND EXTRACT(YEAR FROM warranty_end) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_components.warranty_end: %', n; total := total + n;
  UPDATE "asset_components" SET installed_date = installed_date - INTERVAL '543 years' WHERE installed_date IS NOT NULL AND EXTRACT(YEAR FROM installed_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_components.installed_date: %', n; total := total + n;
  UPDATE "asset_components" SET removed_date = removed_date - INTERVAL '543 years' WHERE removed_date IS NOT NULL AND EXTRACT(YEAR FROM removed_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_components.removed_date: %', n; total := total + n;

  -- asset_mobile_details
  UPDATE "asset_mobile_details" SET sim_expiry = sim_expiry - INTERVAL '543 years' WHERE sim_expiry IS NOT NULL AND EXTRACT(YEAR FROM sim_expiry) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_mobile_details.sim_expiry: %', n; total := total + n;

  -- asset_network_details
  UPDATE "asset_network_details" SET sim_renewal_date = sim_renewal_date - INTERVAL '543 years' WHERE sim_renewal_date IS NOT NULL AND EXTRACT(YEAR FROM sim_renewal_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_network_details.sim_renewal_date: %', n; total := total + n;
  UPDATE "asset_network_details" SET isp_contract_end = isp_contract_end - INTERVAL '543 years' WHERE isp_contract_end IS NOT NULL AND EXTRACT(YEAR FROM isp_contract_end) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_network_details.isp_contract_end: %', n; total := total + n;

  -- asset_movements
  UPDATE "asset_movements" SET movement_date = movement_date - INTERVAL '543 years' WHERE movement_date IS NOT NULL AND EXTRACT(YEAR FROM movement_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_movements.movement_date: %', n; total := total + n;

  -- repair_tickets
  UPDATE "repair_tickets" SET sent_date = sent_date - INTERVAL '543 years' WHERE sent_date IS NOT NULL AND EXTRACT(YEAR FROM sent_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'repair_tickets.sent_date: %', n; total := total + n;
  UPDATE "repair_tickets" SET expected_return = expected_return - INTERVAL '543 years' WHERE expected_return IS NOT NULL AND EXTRACT(YEAR FROM expected_return) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'repair_tickets.expected_return: %', n; total := total + n;
  UPDATE "repair_tickets" SET returned_date = returned_date - INTERVAL '543 years' WHERE returned_date IS NOT NULL AND EXTRACT(YEAR FROM returned_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'repair_tickets.returned_date: %', n; total := total + n;

  -- repair_requests
  UPDATE "repair_requests" SET incident_date = incident_date - INTERVAL '543 years' WHERE incident_date IS NOT NULL AND EXTRACT(YEAR FROM incident_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'repair_requests.incident_date: %', n; total := total + n;

  -- procurement_requests
  UPDATE "procurement_requests" SET needed_by_date = needed_by_date - INTERVAL '543 years' WHERE needed_by_date IS NOT NULL AND EXTRACT(YEAR FROM needed_by_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'procurement_requests.needed_by_date: %', n; total := total + n;

  -- asset_inspections
  UPDATE "asset_inspections" SET inspection_date = inspection_date - INTERVAL '543 years' WHERE inspection_date IS NOT NULL AND EXTRACT(YEAR FROM inspection_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'asset_inspections.inspection_date: %', n; total := total + n;

  -- pm_batches
  UPDATE "pm_batches" SET scheduled_date = scheduled_date - INTERVAL '543 years' WHERE scheduled_date IS NOT NULL AND EXTRACT(YEAR FROM scheduled_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'pm_batches.scheduled_date: %', n; total := total + n;

  -- pm_schedules
  UPDATE "pm_schedules" SET due_date = due_date - INTERVAL '543 years' WHERE due_date IS NOT NULL AND EXTRACT(YEAR FROM due_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'pm_schedules.due_date: %', n; total := total + n;
  UPDATE "pm_schedules" SET completed_date = completed_date - INTERVAL '543 years' WHERE completed_date IS NOT NULL AND EXTRACT(YEAR FROM completed_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'pm_schedules.completed_date: %', n; total := total + n;

  -- alert_notifications
  UPDATE "alert_notifications" SET alert_date = alert_date - INTERVAL '543 years' WHERE alert_date IS NOT NULL AND EXTRACT(YEAR FROM alert_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'alert_notifications.alert_date: %', n; total := total + n;
  UPDATE "alert_notifications" SET expiry_date = expiry_date - INTERVAL '543 years' WHERE expiry_date IS NOT NULL AND EXTRACT(YEAR FROM expiry_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'alert_notifications.expiry_date: %', n; total := total + n;

  -- software_licenses
  UPDATE "software_licenses" SET expiry_date = expiry_date - INTERVAL '543 years' WHERE expiry_date IS NOT NULL AND EXTRACT(YEAR FROM expiry_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'software_licenses.expiry_date: %', n; total := total + n;
  UPDATE "software_licenses" SET purchase_date = purchase_date - INTERVAL '543 years' WHERE purchase_date IS NOT NULL AND EXTRACT(YEAR FROM purchase_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'software_licenses.purchase_date: %', n; total := total + n;

  -- license_installations
  UPDATE "license_installations" SET installed_at = installed_at - INTERVAL '543 years' WHERE installed_at IS NOT NULL AND EXTRACT(YEAR FROM installed_at) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'license_installations.installed_at: %', n; total := total + n;

  -- stock_transactions
  UPDATE "stock_transactions" SET txn_date = txn_date - INTERVAL '543 years' WHERE txn_date IS NOT NULL AND EXTRACT(YEAR FROM txn_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'stock_transactions.txn_date: %', n; total := total + n;

  -- expenses
  UPDATE "expenses" SET date = date - INTERVAL '543 years' WHERE date IS NOT NULL AND EXTRACT(YEAR FROM date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'expenses.date: %', n; total := total + n;

  -- budget_projects
  UPDATE "budget_projects" SET start_date = start_date - INTERVAL '543 years' WHERE start_date IS NOT NULL AND EXTRACT(YEAR FROM start_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'budget_projects.start_date: %', n; total := total + n;
  UPDATE "budget_projects" SET end_date = end_date - INTERVAL '543 years' WHERE end_date IS NOT NULL AND EXTRACT(YEAR FROM end_date) >= 2400;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'budget_projects.end_date: %', n; total := total + n;

  RAISE NOTICE 'TOTAL date cells fixed: %', total;
END $$;
```

- [ ] **Step 2: ตรวจ SQL syntax เบื้องต้น (ไม่รันจริงกับ prod)**

Run: `grep -c "GET DIAGNOSTICS" prisma/migrations/20260723000000_fix_be_year_dates/migration.sql`
Expected: **34** (จำนวนคอลัมน์ทั้งหมดตรงกับตารางใน spec §4.2)

- [ ] **Step 3: commit (ยังไม่ deploy)**

```bash
git add prisma/migrations/20260723000000_fix_be_year_dates/migration.sql
git commit -m "fix: data migration to correct BE years stored as CE dates"
```

> การ apply จริงเกิดตอน `prisma migrate deploy` (build/Vercel). **ก่อน deploy: ให้ผู้ใช้ snapshot Supabase ก่อน** (prod-only DB). ยืนยันผลใน Task 5

---

### Task 5: Verification (หลัง migrate deploy)

**Files:** ไม่มีไฟล์โค้ด — เป็น checklist ตรวจสอบกับ prod หลัง deploy

**Interfaces:** Consumes ผลของ Task 2,3,4

- [ ] **Step 1: (ก่อน deploy) นับแถวเพี้ยน — baseline**

รัน query นี้กับ prod DB (Supabase SQL editor หรือ `npx prisma db execute --stdin` ผ่าน `DATABASE_URL`):
```sql
SELECT 'assets.warranty_end' AS col, count(*) FROM assets WHERE EXTRACT(YEAR FROM warranty_end) >= 2400
UNION ALL SELECT 'assets.date_added', count(*) FROM assets WHERE EXTRACT(YEAR FROM date_added) >= 2400
UNION ALL SELECT 'asset_network_details.isp_contract_end', count(*) FROM asset_network_details WHERE EXTRACT(YEAR FROM isp_contract_end) >= 2400;
```
Expected: มีอย่างน้อย 1 แถว count > 0 (รวมถึง asset 13004)

- [ ] **Step 2: Deploy (apply migration)**

ผ่าน pipeline ปกติ: push branch → merge → Vercel build รัน `prisma migrate deploy` อัตโนมัติ (ดู `package.json` build script). ตรวจ build log หา `RAISE NOTICE` บรรทัด `TOTAL date cells fixed: N`

- [ ] **Step 3: (หลัง deploy) ยืนยันเหลือ 0 ทุกคอลัมน์**

รัน query ครอบคลุมทุกคอลัมน์ (ทำ UNION ALL ให้ครบทั้ง 34 คอลัมน์ตาม migration) — ตัวอย่างแกนหลัก:
```sql
SELECT count(*) AS remaining FROM (
  SELECT warranty_end AS d FROM assets
  UNION ALL SELECT date_added FROM assets
  UNION ALL SELECT assigned_date FROM assets
  UNION ALL SELECT isp_contract_end FROM asset_network_details
  UNION ALL SELECT sim_renewal_date FROM asset_network_details
  UNION ALL SELECT sim_expiry FROM asset_mobile_details
  -- ... เพิ่มให้ครบทุกคอลัมน์ใน migration
) t WHERE EXTRACT(YEAR FROM d) >= 2400;
```
Expected: `remaining = 0`

- [ ] **Step 4: Spot check asset 13004**

```sql
SELECT asset_id, warranty_end, EXTRACT(YEAR FROM warranty_end) AS yr FROM assets WHERE asset_id = '13004';
```
Expected: `warranty_end = 2028-02-13`, `yr = 2028`
แล้วเปิดหน้าเว็บอุปกรณ์ 13004 → ต้องแสดง **13/02/2571** (พ.ศ.)

- [ ] **Step 5: ตรวจ regression + warranty alert**

- เปิด 2–3 หมวด (network / mobile / computer) ในหน้ารายการ → วันแสดงเป็น พ.ศ. ปกติ ไม่มีปีเพี้ยน
- เปิดหน้า alerts / dashboard → การแจ้งเตือนประกันคำนวณจากปีที่ถูกต้อง (ไม่มีรายการปี 3xxx)

- [ ] **Step 6: Guard test (กันขาเข้า)**

เพิ่ม/แก้ asset ทดสอบ 1 ตัว โดยกรอก warranty เป็นวันปกติ → บันทึก → query DB ยืนยันปีเป็น ค.ศ.
(ถ้าต้องการจำลอง import พ.ศ.: import แถวที่ warranty cell เป็น `2571-xx-xx` → DB ต้องเก็บ 2028)

---

### Task 6 (Companion): ปุ่มยกเลิกการถือครองอุปกรณ์รายชิ้น

**Files:**
- Modify: `src/app/(main)/settings/page.tsx` (เพิ่ม `id` ใน assets.map — สาย employee ~87-92 และ user branch ~62-67)
- Modify: `src/components/settings/people-directory.tsx` (type `DirAsset` ~บรรทัด 23; ลิสต์อุปกรณ์ใน `ProfileDrawer` ~544-555)

**Interfaces:**
- Consumes: `returnAsset({ assetId, revalidatePaths })` จาก `src/lib/actions/assets.ts:90` (มีอยู่แล้ว — ตั้ง `assignedTo=null`, `status="spare"`, `assignedDate=null`, สร้าง movement `return`; เช็ค capability `asset:write`)

- [ ] **Step 1: เพิ่ม `id` เข้า row data ใน `settings/page.tsx`**

ในทั้งสองจุดที่ map `assignedAssets` (สาย employee และ user branch) เพิ่ม `id: a.id` เป็นฟิลด์แรก:
```ts
        assets: e.assignedAssets.map((a) => ({
          id: a.id,
          tag: a.assetId,
          type: a.category?.nameTh ?? "อุปกรณ์",
          model: [a.brand, a.series].filter(Boolean).join(" ") || a.deviceName || a.assetId,
          serial: a.serialNo ?? "-",
        })),
```
> ตรวจว่า query ที่ดึง `assignedAssets` มี `select`/`include` ที่รวม `id` แล้ว (โดย default Prisma คืน `id`; ถ้ามี `select` ชัดเจน ให้เพิ่ม `id: true`)

- [ ] **Step 2: เพิ่ม `id` เข้า type `DirAsset` ใน `people-directory.tsx`**

แก้ type (บรรทัด ~23):
```ts
type DirAsset = { id: number; tag: string; type: string; model: string; serial: string };
```

- [ ] **Step 3: เพิ่มปุ่มยกเลิกถือครอง + confirm ในลิสต์อุปกรณ์**

เพิ่ม import ในไฟล์:
```ts
import { returnAsset } from "@/lib/actions/assets";
```
ในลูป `m.assets.map((a) => ...)` (บรรทัด ~544-555) เพิ่มปุ่มท้ายแถว (ใช้ `useTransition`/`toast`/`router.refresh()` ที่ ProfileDrawer มีอยู่แล้ว):
```tsx
<button
  type="button"
  onClick={() => {
    if (!confirm(`ยกเลิกการถือครอง "${a.model}" (${a.tag})?\nอุปกรณ์จะกลายเป็นสถานะ "สำรอง" และไม่มีเจ้าของ`)) return;
    startTransition(async () => {
      const res = await returnAsset({ assetId: a.id, revalidatePaths: ["/settings"] });
      if (res.ok) {
        toast.success(`ยกเลิกถือครอง ${a.tag} แล้ว (เป็นสำรอง)`);
        router.refresh();
      } else {
        toast.error(res.error ?? "ยกเลิกไม่สำเร็จ");
      }
    });
  }}
  disabled={isPending}
  className="shrink-0 rounded-lg px-2 py-1 text-xs text-muted-foreground hover:text-destructive disabled:opacity-50"
>
  ยกเลิกถือครอง
</button>
```
> ใช้ชื่อ state/hook ให้ตรงกับที่ ProfileDrawer ประกาศไว้ (`startTransition`/`isPending` จาก `useTransition`, `router` จาก `useRouter`, `toast` จาก sonner). ถ้าชื่อไม่ตรง ให้ปรับตามของจริงในไฟล์
> ปุ่มควรซ่อน/disable ถ้าผู้ใช้ไม่มี capability `asset:write` — ถ้า ProfileDrawer มี prop/`can()` เช็คสิทธิ์อยู่แล้ว ให้ครอบด้วยเงื่อนไขนั้น (returnAsset จะปฏิเสธฝั่ง server อยู่แล้วเป็น safety net)

- [ ] **Step 4: typecheck + lint ผ่าน**

Run: `npx tsc --noEmit`
Expected: ไม่มี type error (โดยเฉพาะ `DirAsset.id` ถูกใช้ครบ)

- [ ] **Step 5: Manual verify (webapp-testing)**

- เปิด `/settings` → เลือกพนักงานที่มีอุปกรณ์กองรวม → เปิด drawer
- กด "ยกเลิกถือครอง" ชิ้นหนึ่ง → ยืนยัน → toast สำเร็จ
- ลิสต์/จำนวนอัปเดต (ชิ้นนั้นหายจากคนนี้)
- เปิดหน้าอุปกรณ์ชิ้นนั้น → สถานะ = สำรอง, ไม่มีเจ้าของ, มี movement `return` ในประวัติ

- [ ] **Step 6: commit**

```bash
git add src/app/\(main\)/settings/page.tsx src/components/settings/people-directory.tsx
git commit -m "feat: unassign held device to spare from employee profile"
```

---

## Self-Review Notes

- **Spec coverage:** §4 (cleanup) → Task 4; §5 (guard) → Task 1,2,3; §6 (verification) → Task 5; §9 (companion unassign) → Task 6. ครบ
- **Type consistency:** `parseDateInput` signature เดียวกันทุก task; `DirAsset.id: number` ตรงกับ `returnAsset({ assetId: number })`
- **No placeholders:** SQL เต็มทุกคอลัมน์; โค้ด guard แสดงทุกจุด; test มีจริง
- **Known repo reality:** ไม่มี React/DB test harness → UI + server action + migration ใช้ typecheck + manual verify (ตาม Global Constraints); เฉพาะ `parseDateInput` (logic บริสุทธิ์) มี unit test
```
