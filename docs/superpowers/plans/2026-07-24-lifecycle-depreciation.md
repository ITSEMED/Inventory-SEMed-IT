# Lifecycle / Depreciation / Refresh Forecast — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Compute per-asset depreciation (straight-line), total-cost-of-ownership, and a per-fiscal-year replacement forecast from existing data, with an admin-editable useful-life config and a report page — no schema migration.

**Architecture:** A pure compute layer `src/lib/lifecycle/` (config + calc, unit-tested) feeds a server aggregation `report.ts`. Useful-life-per-category lives in the existing `AppSetting` key-value table (JSON under one key), so there is NO Prisma migration. Two pages: `/settings/lifecycle` (admin edits years) and `/reports/lifecycle` (staff views table + forecast chart + CSV).

**Tech Stack:** Next.js 15 App Router (server components, `force-dynamic`), Prisma, TypeScript, recharts, Tailwind + `Card`/`TopBar`, `node:test` + `tsx`, existing `downloadCsv`, `getAppSettings`/`setAppSettings`, `currentFiscalYearBE`.

## Global Constraints

- **NO Prisma migration.** Do not edit `prisma/schema.prisma` or add anything under `prisma/migrations/`. Config is stored in `AppSetting` (key `lifecycle_useful_life`, value = JSON string). A task that changes the schema is a plan failure.
- **Test runner:** `npm test` = `tsx --test src/**/*.test.ts`; tests use `import { test } from "node:test"` + `import assert from "node:assert/strict"`. No DB in unit tests.
- **salvage = 0 always.** Straight-line only.
- **AppSetting API (verified):** `getAppSettings(keys: string[]): Promise<Record<string, string|null>>` and `setAppSettings(values: Record<string,string>): Promise<{ok, error?}>` from `@/lib/actions/app-settings`. Value stored is trimmed; empty → null.
- **Fiscal year (verified):** `currentFiscalYearBE(now: Date = new Date()): number` from `@/lib/utils` — `month>=9 (Oct) ? year+1 : year`, then `+543`. Reuse it; do not reimplement.
- **AppSetting key VarChar(60):** key `lifecycle_useful_life` (23 chars) fits.
- **Category codes:** 01..15 per CLAUDE.md. Default useful-life map is in Task 1.
- **Auth:** `/settings/lifecycle` → `requireAdmin()`; `/reports/lifecycle` → `requireStaff()`. Both from `@/lib/actions/_session`.
- **CRITICAL for subagents — shared git workspace:** never run `git checkout`/`switch`/`branch`/`reset`/`stash`/`clean`. Allowed: `git add <files>`, `git commit`, `git log`, `git status`, `git diff`. Commit trailer: `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.

---

## File Structure

**Create:**
- `src/lib/lifecycle/config.ts` — `DEFAULT_USEFUL_LIFE`, `parseUsefulLifeConfig`, `usefulLifeYears`.
- `src/lib/lifecycle/config.test.ts`
- `src/lib/lifecycle/calc.ts` — `assetAgeYears`, `straightLineBookValue`, `accumulatedDepreciation`, `replacementFiscalYearBE`, `tco`.
- `src/lib/lifecycle/calc.test.ts`
- `src/lib/lifecycle/report.ts` — `getLifecycleReport()` + types.
- `src/lib/actions/lifecycle.ts` — `"use server"` `saveLifecycleConfig`.
- `src/app/(main)/settings/lifecycle/page.tsx` — server page.
- `src/app/(main)/settings/lifecycle/lifecycle-config-form.tsx` — `"use client"` form.
- `src/app/(main)/reports/lifecycle/page.tsx` — server page.
- `src/components/lifecycle/forecast-chart.tsx` — `"use client"` recharts chart.
- `src/components/lifecycle/lifecycle-table.tsx` — `"use client"` table + CSV export.

**Modify:**
- `src/components/layout/sidebar.tsx` — add `/reports/lifecycle` to "รายงาน" group; `/settings/lifecycle` link.

---

## Task 1: Config layer (with tests)

**Files:**
- Create: `src/lib/lifecycle/config.ts`
- Test: `src/lib/lifecycle/config.test.ts`

**Interfaces produced:**
- `const DEFAULT_USEFUL_LIFE: Record<string, number>`
- `parseUsefulLifeConfig(raw: string | null): Record<string, number>`
- `usefulLifeYears(config: Record<string, number>, categoryCode: string): number`

- [ ] **Step 1: Write the failing test** — `src/lib/lifecycle/config.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_USEFUL_LIFE, parseUsefulLifeConfig, usefulLifeYears } from "./config";

test("DEFAULT มีครบ 15 หมวด (01..15) และเป็นจำนวนบวก", () => {
  for (let i = 1; i <= 15; i++) {
    const code = String(i).padStart(2, "0");
    assert.ok(DEFAULT_USEFUL_LIFE[code] > 0, `missing ${code}`);
  }
});

test("parse: null → {}", () => {
  assert.deepEqual(parseUsefulLifeConfig(null), {});
});

test("parse: JSON ถูกต้อง → เก็บเฉพาะเลขบวก", () => {
  const c = parseUsefulLifeConfig('{"01":6,"05":4,"99":0,"bad":"x"}');
  assert.equal(c["01"], 6);
  assert.equal(c["05"], 4);
  assert.equal(c["99"], undefined); // 0 ไม่เก็บ
  assert.equal(c["bad"], undefined); // ไม่ใช่เลข
});

test("parse: JSON พัง → {} (ไม่ throw)", () => {
  assert.deepEqual(parseUsefulLifeConfig("{not json"), {});
});

test("usefulLifeYears: config ทับ default", () => {
  assert.equal(usefulLifeYears({ "01": 6 }, "01"), 6);
});

test("usefulLifeYears: ไม่มีใน config → default", () => {
  assert.equal(usefulLifeYears({}, "01"), DEFAULT_USEFUL_LIFE["01"]);
});

test("usefulLifeYears: หมวดไม่รู้จัก → fallback 5", () => {
  assert.equal(usefulLifeYears({}, "ZZ"), 5);
});
```

- [ ] **Step 2: Run test to verify it fails** — Run: `npm test` — Expected: FAIL (cannot find `./config`).

- [ ] **Step 3: Implement** — `src/lib/lifecycle/config.ts`:

```ts
/** อายุใช้งานมาตรฐาน (ปี) ต่อ category code — ค่าเริ่มต้น ผู้ใช้แก้ทับได้ในหน้าตั้งค่า */
export const DEFAULT_USEFUL_LIFE: Record<string, number> = {
  "01": 5, "02": 5, "03": 3, "04": 3, "05": 3, "06": 5, "07": 4, "08": 7,
  "09": 3, "10": 7, "11": 5, "12": 7, "13": 7, "14": 5, "15": 1,
};

/** parse ค่าจาก AppSetting (JSON) อย่างปลอดภัย — เก็บเฉพาะจำนวนบวก, พัง/ว่าง → {} */
export function parseUsefulLifeConfig(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj)) {
      const n = typeof v === "number" ? v : Number(v);
      if (Number.isFinite(n) && n > 0) out[k] = Math.floor(n);
    }
    return out;
  } catch {
    return {};
  }
}

/** อายุใช้งานของหมวด: config → default → fallback 5 */
export function usefulLifeYears(config: Record<string, number>, categoryCode: string): number {
  return config[categoryCode] ?? DEFAULT_USEFUL_LIFE[categoryCode] ?? 5;
}
```

- [ ] **Step 4: Run tests to verify they pass** — Run: `npm test` — Expected: PASS (config tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/lifecycle/config.ts src/lib/lifecycle/config.test.ts
git commit -m "feat(lifecycle): useful-life config + defaults with tests

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 2: Calc layer (with tests)

**Files:**
- Create: `src/lib/lifecycle/calc.ts`
- Test: `src/lib/lifecycle/calc.test.ts`

**Interfaces produced:**
- `assetAgeYears(dateAdded: Date | null, asOf: Date): number | null`
- `straightLineBookValue(input: { price: number; usefulLifeYears: number; ageYears: number }): number`
- `accumulatedDepreciation(input: { price: number; usefulLifeYears: number; ageYears: number }): number`
- `replacementFiscalYearBE(dateAdded: Date | null, usefulLifeYears: number): number | null`
- `tco(purchasePrice: number, repairCostTotal: number): number`

**Interfaces consumed:** `currentFiscalYearBE` from `@/lib/utils`.

- [ ] **Step 1: Write the failing test** — `src/lib/lifecycle/calc.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { assetAgeYears, straightLineBookValue, accumulatedDepreciation, replacementFiscalYearBE, tco } from "./calc";

test("assetAgeYears: null dateAdded → null", () => {
  assert.equal(assetAgeYears(null, new Date("2026-01-01")), null);
});

test("assetAgeYears: 2 ปีพอดี ≈ 2", () => {
  const age = assetAgeYears(new Date("2024-01-01"), new Date("2026-01-01"))!;
  assert.ok(Math.abs(age - 2) < 0.02, `got ${age}`);
});

test("assetAgeYears: asOf ก่อน dateAdded → 0 (ไม่ติดลบ)", () => {
  assert.equal(assetAgeYears(new Date("2026-01-01"), new Date("2025-01-01")), 0);
});

test("bookValue: อายุครึ่งหนึ่งของ life → ครึ่งราคา", () => {
  assert.equal(straightLineBookValue({ price: 20000, usefulLifeYears: 4, ageYears: 2 }), 10000);
});

test("bookValue: อายุเกิน life → 0 (ไม่ติดลบ)", () => {
  assert.equal(straightLineBookValue({ price: 20000, usefulLifeYears: 4, ageYears: 6 }), 0);
});

test("bookValue: life <= 0 → คืนราคาเต็ม (กันหารศูนย์)", () => {
  assert.equal(straightLineBookValue({ price: 20000, usefulLifeYears: 0, ageYears: 3 }), 20000);
});

test("accumulatedDepreciation = price - bookValue", () => {
  assert.equal(accumulatedDepreciation({ price: 20000, usefulLifeYears: 4, ageYears: 2 }), 10000);
});

test("replacementFiscalYearBE: null dateAdded → null", () => {
  assert.equal(replacementFiscalYearBE(null, 5), null);
});

test("replacementFiscalYearBE: ซื้อ ม.ค. 2024 + life 5 = ครบ ม.ค. 2029 → ปีงบ 2572", () => {
  // ม.ค. 2029 อยู่ก่อน ต.ค. → ปีงบ = 2029 + 543 = 2572
  assert.equal(replacementFiscalYearBE(new Date("2024-01-15"), 5), 2572);
});

test("tco = ราคาซื้อ + ค่าซ่อมสะสม", () => {
  assert.equal(tco(20000, 3500), 23500);
});
```

- [ ] **Step 2: Run test to verify it fails** — Run: `npm test` — Expected: FAIL (cannot find `./calc`).

- [ ] **Step 3: Implement** — `src/lib/lifecycle/calc.ts`:

```ts
import { currentFiscalYearBE } from "@/lib/utils";

const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;

/** อายุใช้งาน (ปี, ทศนิยม) — null ถ้าไม่มีวันรับเข้า; ไม่ติดลบ */
export function assetAgeYears(dateAdded: Date | null, asOf: Date): number | null {
  if (!dateAdded) return null;
  const diff = asOf.getTime() - dateAdded.getTime();
  if (diff <= 0) return 0;
  return diff / MS_PER_YEAR;
}

/** มูลค่าตามบัญชี (straight-line, salvage 0) = max(0, price × (1 − age/life)); life<=0 → price */
export function straightLineBookValue(input: { price: number; usefulLifeYears: number; ageYears: number }): number {
  if (input.usefulLifeYears <= 0) return input.price;
  const remaining = 1 - input.ageYears / input.usefulLifeYears;
  return Math.max(0, input.price * Math.max(0, Math.min(1, remaining)));
}

/** ค่าเสื่อมสะสม = ราคาซื้อ − book value */
export function accumulatedDepreciation(input: { price: number; usefulLifeYears: number; ageYears: number }): number {
  return input.price - straightLineBookValue(input);
}

/** ปีงบ (พ.ศ.) ที่ครบอายุ = ปีงบของ (dateAdded + life ปี); null ถ้าไม่มีวันรับเข้า */
export function replacementFiscalYearBE(dateAdded: Date | null, usefulLifeYears: number): number | null {
  if (!dateAdded) return null;
  const end = new Date(dateAdded.getFullYear() + usefulLifeYears, dateAdded.getMonth(), dateAdded.getDate());
  return currentFiscalYearBE(end);
}

/** ต้นทุนรวมต่อเครื่อง */
export function tco(purchasePrice: number, repairCostTotal: number): number {
  return purchasePrice + repairCostTotal;
}
```

- [ ] **Step 4: Run tests to verify they pass** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/lifecycle/calc.ts src/lib/lifecycle/calc.test.ts
git commit -m "feat(lifecycle): straight-line depreciation + TCO + replacement-year calc with tests

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: Server aggregation (report.ts)

**Files:**
- Create: `src/lib/lifecycle/report.ts`

**Interfaces consumed:** `getAppSettings` from `@/lib/actions/app-settings`; `parseUsefulLifeConfig`, `usefulLifeYears` from `./config`; `assetAgeYears`, `straightLineBookValue`, `tco`, `replacementFiscalYearBE` from `./calc`; `prisma` from `@/lib/prisma`.

**Interfaces produced:**
- `type LifecycleRow` and `type LifecycleReport` (as in spec §5).
- `getLifecycleReport(): Promise<LifecycleReport>`.

- [ ] **Step 1: Implement** — `src/lib/lifecycle/report.ts`:

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/actions/app-settings";
import { parseUsefulLifeConfig, usefulLifeYears } from "./config";
import { assetAgeYears, straightLineBookValue, tco, replacementFiscalYearBE } from "./calc";

export const USEFUL_LIFE_KEY = "lifecycle_useful_life";

export type LifecycleRow = {
  assetId: string; label: string; categoryCode: string; categoryNameTh: string;
  ageYears: number | null; usefulLifeYears: number;
  purchasePrice: number; bookValue: number; repairCostTotal: number; tco: number;
  replacementFiscalYearBE: number | null; href: string;
};

export type LifecycleReport = {
  rows: LifecycleRow[];
  forecastByYear: { fiscalYearBE: number; count: number; estimatedCost: number }[];
  totals: { assetCount: number; totalBookValue: number; totalTco: number };
  ok: boolean;
  error?: string;
};

export async function getLifecycleReport(): Promise<LifecycleReport> {
  try {
    const asOf = new Date();
    const settings = await getAppSettings([USEFUL_LIFE_KEY]);
    const config = parseUsefulLifeConfig(settings[USEFUL_LIFE_KEY]);

    const [assets, repairSums] = await Promise.all([
      prisma.asset.findMany({
        where: { status: { in: ["active", "spare"] } },
        select: {
          id: true, assetId: true, deviceName: true, brand: true, dateAdded: true, purchasePrice: true,
          category: { select: { code: true, nameTh: true } },
        },
        orderBy: { assetId: "asc" },
      }),
      prisma.repairTicket.groupBy({
        by: ["assetId"],
        where: { deletedAt: null, cost: { not: null } },
        _sum: { cost: true },
      }),
    ]);

    const repairByAsset = new Map<number, number>(
      repairSums.map((r) => [r.assetId, Number(r._sum.cost ?? 0)])
    );

    const rows: LifecycleRow[] = assets.map((a) => {
      const price = Number(a.purchasePrice ?? 0);
      const life = usefulLifeYears(config, a.category.code);
      const ageYears = assetAgeYears(a.dateAdded, asOf);
      const bookValue = ageYears == null ? price : straightLineBookValue({ price, usefulLifeYears: life, ageYears });
      const repairCostTotal = repairByAsset.get(a.id) ?? 0;
      return {
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
        categoryCode: a.category.code,
        categoryNameTh: a.category.nameTh,
        ageYears,
        usefulLifeYears: life,
        purchasePrice: price,
        bookValue,
        repairCostTotal,
        tco: tco(price, repairCostTotal),
        replacementFiscalYearBE: replacementFiscalYearBE(a.dateAdded, life),
        href: `/assets/item/${a.assetId}`,
      };
    });

    const forecastMap = new Map<number, { count: number; estimatedCost: number }>();
    for (const r of rows) {
      if (r.replacementFiscalYearBE == null) continue;
      const cur = forecastMap.get(r.replacementFiscalYearBE) ?? { count: 0, estimatedCost: 0 };
      cur.count += 1;
      cur.estimatedCost += r.purchasePrice;
      forecastMap.set(r.replacementFiscalYearBE, cur);
    }
    const forecastByYear = [...forecastMap.entries()]
      .map(([fiscalYearBE, v]) => ({ fiscalYearBE, ...v }))
      .sort((a, b) => a.fiscalYearBE - b.fiscalYearBE);

    const totals = {
      assetCount: rows.length,
      totalBookValue: rows.reduce((s, r) => s + r.bookValue, 0),
      totalTco: rows.reduce((s, r) => s + r.tco, 0),
    };

    return { rows, forecastByYear, totals, ok: true };
  } catch (e) {
    return { rows: [], forecastByYear: [], totals: { assetCount: 0, totalBookValue: 0, totalTco: 0 }, ok: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 2: Typecheck** — Run: `npx tsc --noEmit` — Expected: 0 errors from `report.ts`. If `repairTicket.groupBy`/`_sum.cost` typing differs, adjust to the generated Prisma client (cost is `Decimal?`; `Number(r._sum.cost ?? 0)` handles it).

- [ ] **Step 3: Commit**

```bash
git add src/lib/lifecycle/report.ts
git commit -m "feat(lifecycle): server aggregation — per-asset depreciation/TCO + forecast by fiscal year

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: Settings page — edit useful life per category

**Files:**
- Create: `src/lib/actions/lifecycle.ts`
- Create: `src/app/(main)/settings/lifecycle/page.tsx`
- Create: `src/app/(main)/settings/lifecycle/lifecycle-config-form.tsx`

**Interfaces consumed:** `requireAdmin` from `@/lib/actions/_session`; `setAppSettings`, `getAppSettings` from `@/lib/actions/app-settings`; `parseUsefulLifeConfig`, `DEFAULT_USEFUL_LIFE` from `@/lib/lifecycle/config`; `USEFUL_LIFE_KEY` from `@/lib/lifecycle/report`; `prisma`; `TopBar`; `Card`.

**Interfaces produced:** `saveLifecycleConfig(map: Record<string, string>): Promise<{ ok: boolean; error?: string }>` (server action).

- [ ] **Step 1: Create the server action** — `src/lib/actions/lifecycle.ts`:

```ts
"use server";

import { requireAdmin } from "@/lib/actions/_session";
import { setAppSettings } from "@/lib/actions/app-settings";
import { USEFUL_LIFE_KEY } from "@/lib/lifecycle/report";

/** บันทึกอายุใช้งานต่อหมวด (map: categoryCode → ปี as string). ค่าว่าง/≤0 = ตัดออก (ใช้ default) */
export async function saveLifecycleConfig(map: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    const clean: Record<string, number> = {};
    for (const [code, raw] of Object.entries(map)) {
      const n = Math.floor(Number(raw));
      if (Number.isFinite(n) && n > 0 && n <= 20) clean[code] = n;
    }
    return await setAppSettings({ [USEFUL_LIFE_KEY]: JSON.stringify(clean) });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 2: Create the client form** — `src/app/(main)/settings/lifecycle/lifecycle-config-form.tsx`:

```tsx
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { saveLifecycleConfig } from "@/lib/actions/lifecycle";

export type CategoryLife = { code: string; nameTh: string; current: number; isDefault: boolean };

export function LifecycleConfigForm({ categories }: { categories: CategoryLife[] }) {
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(categories.map((c) => [c.code, String(c.current)]))
  );
  const [saving, setSaving] = useState(false);

  async function onSave() {
    setSaving(true);
    const res = await saveLifecycleConfig(values);
    setSaving(false);
    if (res.ok) toast.success("บันทึกอายุใช้งานแล้ว");
    else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <Card className="rounded-[22px] p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {categories.map((c) => (
          <label key={c.code} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">
              <span className="text-muted-foreground">{c.code}</span> {c.nameTh}
            </span>
            <span className="flex items-center gap-1.5">
              <input
                type="number" inputMode="numeric" min={1} max={20}
                value={values[c.code] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [c.code]: e.target.value }))}
                className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-right text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                aria-label={`อายุใช้งาน (ปี) ของ ${c.nameTh}`}
              />
              <span className="text-xs text-muted-foreground">ปี</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex justify-end">
        <button
          onClick={onSave} disabled={saving}
          className="surface surface-interactive rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {saving ? "กำลังบันทึก…" : "บันทึก"}
        </button>
      </div>
    </Card>
  );
}
```

- [ ] **Step 3: Create the server page** — `src/app/(main)/settings/lifecycle/page.tsx`:

```tsx
export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { requireAdmin } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/actions/app-settings";
import { parseUsefulLifeConfig, DEFAULT_USEFUL_LIFE } from "@/lib/lifecycle/config";
import { USEFUL_LIFE_KEY } from "@/lib/lifecycle/report";
import { LifecycleConfigForm, type CategoryLife } from "./lifecycle-config-form";

export default async function LifecycleSettingsPage() {
  await requireAdmin();
  const [categories, settings] = await Promise.all([
    prisma.assetCategory.findMany({ orderBy: { code: "asc" }, select: { code: true, nameTh: true } }),
    getAppSettings([USEFUL_LIFE_KEY]),
  ]);
  const config = parseUsefulLifeConfig(settings[USEFUL_LIFE_KEY]);

  const rows: CategoryLife[] = categories.map((c) => {
    const has = config[c.code] != null;
    return { code: c.code, nameTh: c.nameTh, current: has ? config[c.code] : (DEFAULT_USEFUL_LIFE[c.code] ?? 5), isDefault: !has };
  });

  return (
    <div className="flex flex-col">
      <TopBar title="อายุใช้งานอุปกรณ์" subtitle="กำหนดอายุใช้งานมาตรฐาน (ปี) ต่อหมวด สำหรับคำนวณค่าเสื่อมและแผนเปลี่ยนเครื่อง" />
      <div className="flex-1 space-y-5 p-6">
        <p className="text-sm text-muted-foreground">ช่องที่ไม่กรอก/ลบออก จะใช้ค่าเริ่มต้นของหมวดนั้น</p>
        <LifecycleConfigForm categories={rows} />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Typecheck** — Run: `npx tsc --noEmit` — Expected: 0 new errors. Confirm `sonner`'s `toast` import path matches repo usage (grep an existing client component that imports `toast` from `sonner`).

- [ ] **Step 5: Commit**

```bash
git add src/lib/actions/lifecycle.ts src/app/\(main\)/settings/lifecycle/
git commit -m "feat(lifecycle): admin settings page to edit useful-life per category

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 5: Report page — table + forecast chart + CSV

**Files:**
- Create: `src/components/lifecycle/forecast-chart.tsx`
- Create: `src/components/lifecycle/lifecycle-table.tsx`
- Create: `src/app/(main)/reports/lifecycle/page.tsx`

**Interfaces consumed:** `getLifecycleReport`, `LifecycleRow` from `@/lib/lifecycle/report`; `requireStaff`; `downloadCsv` from `@/lib/export/csv`; recharts; `TopBar`; `Card`; `Link`.

- [ ] **Step 1: Create the forecast chart** — `src/components/lifecycle/forecast-chart.tsx`:

```tsx
"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

const baht = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

export function ForecastChart({ data }: { data: { fiscalYearBE: number; count: number; estimatedCost: number }[] }) {
  if (data.length === 0) return <p className="text-sm text-muted-foreground">ยังไม่มีข้อมูลพอสำหรับพยากรณ์ (ต้องมีวันรับเข้า)</p>;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="fiscalYearBE" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
          <YAxis tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
          <Tooltip
            formatter={(v: number, name) => name === "estimatedCost" ? [`${baht(v)} บาท`, "งบประมาณ"] : [v, "จำนวนเครื่อง"]}
            labelFormatter={(y) => `ปีงบ ${y}`}
            contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }}
          />
          <Bar dataKey="count" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 2: Create the table** — `src/components/lifecycle/lifecycle-table.tsx`:

```tsx
"use client";

import { Download, ExternalLink } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { LifecycleRow } from "@/lib/lifecycle/report";

const num = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);
const age = (a: number | null) => (a == null ? "-" : a.toFixed(1));

export function LifecycleTable({ rows }: { rows: LifecycleRow[] }) {
  function exportCsv() {
    downloadCsv(
      "lifecycle-report",
      ["asset_id", "หมวด", "อายุ(ปี)", "อายุใช้งาน(ปี)", "ราคาซื้อ", "มูลค่าคงเหลือ", "ค่าซ่อมสะสม", "TCO", "ปีที่ควรเปลี่ยน"],
      rows.map((r) => [r.assetId, r.categoryNameTh, age(r.ageYears), r.usefulLifeYears, r.purchasePrice, Math.round(r.bookValue), r.repairCostTotal, Math.round(r.tco), r.replacementFiscalYearBE ?? "-"])
    );
  }

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">ไม่มีข้อมูล</p>;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button onClick={exportCsv} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <Download className="h-3.5 w-3.5" aria-hidden /> Export CSV
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">อุปกรณ์</th>
              <th className="py-2 pr-3 font-medium">อายุ</th>
              <th className="py-2 pr-3 text-right font-medium">มูลค่าคงเหลือ</th>
              <th className="py-2 pr-3 text-right font-medium">ค่าซ่อมสะสม</th>
              <th className="py-2 pr-3 text-right font-medium">TCO</th>
              <th className="py-2 pr-3 font-medium">เปลี่ยนปีงบ</th>
              <th className="py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.assetId} className="border-b border-border/50">
                <td className="py-2 pr-3 font-medium text-foreground">{r.label}</td>
                <td className="py-2 pr-3 tabular-nums text-muted-foreground">{age(r.ageYears)}/{r.usefulLifeYears}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-foreground">{num(r.bookValue)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{num(r.repairCostTotal)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-foreground">{num(r.tco)}</td>
                <td className="py-2 pr-3 tabular-nums text-muted-foreground">{r.replacementFiscalYearBE ?? "-"}</td>
                <td className="py-2">
                  <a href={r.href} className="inline-flex items-center gap-1 text-primary hover:underline">เปิด <ExternalLink className="h-3 w-3" aria-hidden /></a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Create the page** — `src/app/(main)/reports/lifecycle/page.tsx`:

```tsx
export const dynamic = "force-dynamic";

import Link from "next/link";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { requireStaff } from "@/lib/actions/_session";
import { getLifecycleReport } from "@/lib/lifecycle/report";
import { ForecastChart } from "@/components/lifecycle/forecast-chart";
import { LifecycleTable } from "@/components/lifecycle/lifecycle-table";

const baht = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

export default async function LifecycleReportPage() {
  await requireStaff();
  const report = await getLifecycleReport();

  return (
    <div className="flex flex-col">
      <TopBar title="ค่าเสื่อม & แผนเปลี่ยนเครื่อง" subtitle="มูลค่าคงเหลือ ต้นทุนรวมต่อเครื่อง และปีงบที่ควรตั้งงบเปลี่ยน" />
      <div className="flex-1 space-y-7 p-6">
        {!report.ok ? (
          <Card className="rounded-[22px] p-5 text-sm text-red-400">โหลดรายงานไม่สำเร็จ: {report.error}</Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Card className="rounded-[22px] p-5"><p className="text-xs text-muted-foreground">จำนวนเครื่อง</p><p className="font-manrope text-2xl font-bold tabular-nums">{report.totals.assetCount.toLocaleString()}</p></Card>
              <Card className="rounded-[22px] p-5"><p className="text-xs text-muted-foreground">มูลค่าคงเหลือรวม</p><p className="font-manrope text-2xl font-bold tabular-nums">{baht(report.totals.totalBookValue)}</p></Card>
              <Card className="rounded-[22px] p-5"><p className="text-xs text-muted-foreground">TCO รวม</p><p className="font-manrope text-2xl font-bold tabular-nums">{baht(report.totals.totalTco)}</p></Card>
            </div>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">แผนเปลี่ยนเครื่องต่อปีงบ</h2>
                <Link href="/budget/planning" className="text-xs text-primary hover:underline">ไปวางแผนงบ →</Link>
              </div>
              <Card className="rounded-[22px] p-5"><ForecastChart data={report.forecastByYear} /></Card>
            </section>

            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">รายเครื่อง</h2>
              <Card className="rounded-[22px] p-5"><LifecycleTable rows={report.rows} /></Card>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Typecheck** — Run: `npx tsc --noEmit` — Expected: 0 new errors. Confirm recharts import names match the installed version (repo already uses recharts — grep an existing chart for the exact import style, e.g. `src/components/dashboard/*chart*`).

- [ ] **Step 5: Commit**

```bash
git add src/components/lifecycle/ src/app/\(main\)/reports/lifecycle/
git commit -m "feat(lifecycle): report page — depreciation/TCO table + refresh-forecast chart + CSV

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 6: Nav links

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Add report link** — In the "รายงาน" group `items` array, add (import `TrendingDown` already exists; use `Coins` — add it to the `lucide-react` import):

```tsx
{ href: "/reports/lifecycle", label: "ค่าเสื่อม & เปลี่ยนเครื่อง", icon: Coins },
```

- [ ] **Step 2: Add settings link** — In the footer admin section (the block rendering `/settings/audit-log` for admins), add another `Link` (reuse an existing icon already imported, e.g. `Coins`):

```tsx
{(role === "admin" || role == null) && (
  <Link href="/settings/lifecycle" className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-foreground/[0.04] hover:text-foreground">
    <Coins className="h-3.5 w-3.5" />
    อายุใช้งานอุปกรณ์
  </Link>
)}
```

- [ ] **Step 3: Typecheck + verify** — Run: `npx tsc --noEmit` (0 errors). Sidebar shows both links; `/reports/lifecycle` active-highlights.

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(lifecycle): sidebar links for report + settings

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage:**
- Config in AppSetting (no migration) + defaults → Task 1, 3, 4. ✓
- Pure calc (depreciation/TCO/age/replacement year), salvage 0 → Task 2. ✓
- Server aggregation + forecast by fiscal year → Task 3. ✓
- Admin settings page to edit years → Task 4. ✓
- Report page: totals + chart + table + CSV + budget link → Task 5. ✓
- Nav → Task 6. ✓
- Auth: settings=admin, report=staff → Tasks 4, 5. ✓
- Unit tests for pure logic → Tasks 1, 2. ✓
- No schema migration → Global Constraints + verified by `git diff` at end. ✓

**Placeholder scan:** none — full code in every step.

**Type consistency:** `LifecycleRow`/`LifecycleReport` defined in Task 3 and consumed unchanged in Task 5; `usefulLifeYears`/`parseUsefulLifeConfig`/`DEFAULT_USEFUL_LIFE` defined Task 1, consumed Tasks 3, 4; `USEFUL_LIFE_KEY` defined in Task 3 (`report.ts`), consumed Tasks 4; `saveLifecycleConfig` defined Task 4. Calc signatures identical between Task 2 definition and Task 3 usage.

**Note for implementer:** Before Task 5, grep an existing recharts chart in `src/components/dashboard/` to match the exact recharts import/version idiom; before Task 4, grep an existing `sonner` `toast` import. Both libraries are already dependencies.
