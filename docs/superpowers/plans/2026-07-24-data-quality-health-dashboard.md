# Data Quality + Health Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a `/health` page that surfaces data-integrity problems across all assets (missing/invalid/contradictory data), driven by a pluggable rule engine, with a Health Score and drill-down-to-fix tables.

**Architecture:** A rule engine in `src/lib/data-quality/` separates *rules* (each a pure-logic predicate + a thin Prisma query returning offending `Issue[]`) from *presentation*. A registry lists all rules; `run.ts` executes them in parallel (`Promise.all`), isolates per-rule errors, and computes a weighted Health Score. The `/health` server component renders a summary layer (score + severity counts) over accordion groups with drill-down tables and per-rule CSV export. This is orthogonal to `src/lib/alerts.ts` (which handles time/deadline alerts) — no logic is duplicated.

**Tech Stack:** Next.js 15 App Router (server components, `force-dynamic`), Prisma, TypeScript, Tailwind + existing `surface`/`Card` UI, `node:test` + `tsx` for unit tests, existing `src/lib/export/csv.ts` for CSV.

## Global Constraints

- **Test runner:** `npm test` runs `tsx --test src/**/*.test.ts`. Tests use `import { test } from "node:test"` and `import assert from "node:assert/strict"`. Test files are `*.test.ts` colocated with source.
- **No DB in unit tests:** Never query Prisma from a `*.test.ts`. Only pure functions (predicates, score) are unit-tested; Prisma-backed rules are verified by running the page.
- **Do not duplicate `src/lib/alerts.ts` logic.** The `active-no-owner` rule links to `/alerts`; it does not re-implement deadline logic.
- **Score scope:** Only `active` + `spare` assets count toward the Health Score. `retired`/`lost` appear in a separate tab and never affect the score.
- **Category codes (verified):** `01` = Computer, `02` = Monitor, `05` = UPS, `14` = Printer, `13` = Network. UPS links to a computer via the child's `parentAssetId` → computer.
- **Auth:** Read page gated with `requireStaff()` (staff + admin) from `src/lib/actions/_session.ts`. Sidebar link shown to staff/admin only.
- **Asset ID format:** `SSCCNNNN` — 2-digit site + 2-digit category + ≥1 digit sequence; all digits. Regex: `/^\d{4}\d+$/` (≥6 digits, all numeric). Non-numeric or <6 chars is invalid.
- **Commit style:** end commit messages with the repo's `Co-Authored-By` trailer.
- **File references in code comments/UI:** Thai copy, matching surrounding files.

---

## File Structure

**Create:**
- `src/lib/data-quality/types.ts` — `Severity`, `Issue`, `Rule`, `RuleResult`, `SEVERITY_WEIGHT`.
- `src/lib/data-quality/predicates.ts` — pure logic: `isValidAssetId`, `dateProblems`, `findDuplicateSerials`.
- `src/lib/data-quality/predicates.test.ts` — unit tests for predicates.
- `src/lib/data-quality/score.ts` — pure `computeHealthScore`, `scoreBand`.
- `src/lib/data-quality/score.test.ts` — unit tests for score.
- `src/lib/data-quality/rules/*.ts` — one file per rule (12 rules).
- `src/lib/data-quality/registry.ts` — `RULES` array.
- `src/lib/data-quality/run.ts` — `runDataQuality()` orchestration.
- `src/app/(main)/health/page.tsx` — server page.
- `src/components/health/health-summary.tsx` — score card + severity counts (client, for scroll-to-group).
- `src/components/health/rule-group.tsx` — accordion group + issue table + CSV export (client).

**Modify:**
- `src/components/layout/sidebar.tsx` — add `/health` nav item to the "ภาพรวม" group.
- `src/app/(main)/dashboard/page.tsx` — add a Health Score badge card linking to `/health`.

---

## Task 1: Types + pure predicates (with tests)

**Files:**
- Create: `src/lib/data-quality/types.ts`
- Create: `src/lib/data-quality/predicates.ts`
- Test: `src/lib/data-quality/predicates.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `type Severity = "critical" | "warning" | "info"`
  - `type Issue = { assetId?: string; label: string; detail: string; href: string }`
  - `type Rule = { id: string; title: string; description: string; severity: Severity; scope: string; run: () => Promise<Issue[]> }`
  - `type RuleResult = { rule: Rule; ok: true; issues: Issue[] } | { rule: Rule; ok: false; error: string }`
  - `const SEVERITY_WEIGHT: Record<Severity, number>` = `{ critical: 5, warning: 2, info: 1 }`
  - `isValidAssetId(id: string): boolean`
  - `dateProblems(a: { dateAdded: Date | null; warrantyEnd: Date | null; assignedDate: Date | null }): string[]` — returns Thai descriptions of each impossible-date problem (empty if none).
  - `findDuplicateSerials(rows: { assetId: string; serialNo: string | null }[]): { assetId: string; serialNo: string; others: string[] }[]` — groups by normalized non-empty serial; returns each asset that shares a serial with ≥1 other, listing the other asset IDs.

- [ ] **Step 1: Write the failing test**

Create `src/lib/data-quality/predicates.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidAssetId, dateProblems, findDuplicateSerials } from "./predicates";

test("isValidAssetId: SSCCNNNN ที่ถูกต้อง", () => {
  assert.equal(isValidAssetId("11001005"), true);
  assert.equal(isValidAssetId("110105"), true); // 6 หลักขั้นต่ำ
});

test("isValidAssetId: ผิดฟอร์แมต", () => {
  assert.equal(isValidAssetId("AP001"), false); // มีตัวอักษร
  assert.equal(isValidAssetId("1105"), false);   // สั้นกว่า 6 หลัก
  assert.equal(isValidAssetId(""), false);
  assert.equal(isValidAssetId("1100 05"), false); // มีช่องว่าง
});

test("dateProblems: warrantyEnd ก่อน dateAdded", () => {
  const probs = dateProblems({
    dateAdded: new Date("2024-01-10"),
    warrantyEnd: new Date("2023-01-10"),
    assignedDate: null,
  });
  assert.equal(probs.length, 1);
  assert.match(probs[0], /ประกัน/);
});

test("dateProblems: assignedDate ก่อน dateAdded", () => {
  const probs = dateProblems({
    dateAdded: new Date("2024-01-10"),
    warrantyEnd: null,
    assignedDate: new Date("2023-12-01"),
  });
  assert.equal(probs.length, 1);
  assert.match(probs[0], /จ่าย|มอบ/);
});

test("dateProblems: ไม่มีปัญหา → ว่าง", () => {
  assert.deepEqual(
    dateProblems({ dateAdded: new Date("2024-01-01"), warrantyEnd: new Date("2027-01-01"), assignedDate: new Date("2024-02-01") }),
    []
  );
});

test("dateProblems: dateAdded เป็น null → ตรวจไม่ได้ ไม่ถือว่าผิด", () => {
  assert.deepEqual(dateProblems({ dateAdded: null, warrantyEnd: new Date("2020-01-01"), assignedDate: null }), []);
});

test("findDuplicateSerials: จับซ้ำ (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย)", () => {
  const dups = findDuplicateSerials([
    { assetId: "A1", serialNo: "SN-1" },
    { assetId: "A2", serialNo: " sn-1 " },
    { assetId: "A3", serialNo: "SN-2" },
  ]);
  assert.equal(dups.length, 2);
  const a1 = dups.find((d) => d.assetId === "A1")!;
  assert.deepEqual(a1.others, ["A2"]);
});

test("findDuplicateSerials: ข้าม null/ว่าง", () => {
  const dups = findDuplicateSerials([
    { assetId: "A1", serialNo: null },
    { assetId: "A2", serialNo: "" },
    { assetId: "A3", serialNo: "   " },
  ]);
  assert.deepEqual(dups, []);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — cannot find module `./predicates`.

- [ ] **Step 3: Create the types file**

Create `src/lib/data-quality/types.ts`:

```ts
/** ความรุนแรงของปัญหาข้อมูล — ใช้ถ่วงน้ำหนัก Health Score */
export type Severity = "critical" | "warning" | "info";

export const SEVERITY_WEIGHT: Record<Severity, number> = { critical: 5, warning: 2, info: 1 };

/** ปัญหา 1 รายการที่กฎเจอ */
export type Issue = {
  assetId?: string;   // ถ้าเป็น record ระดับ asset
  label: string;      // ชื่อที่แสดง เช่น "11001005 · Dell OptiPlex"
  detail: string;     // อธิบายว่าอะไรผิด
  href: string;       // ลิงก์ไปหน้าแก้
};

/** กฎ 1 ข้อ — query เองแบบแคบ แล้วคืนเฉพาะ record ที่ผิด */
export type Rule = {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  scope: string;
  run: () => Promise<Issue[]>;
};

/** ผลของกฎ 1 ข้อ — ok=false เมื่อกฎ throw (ไม่ล้มทั้งหน้า) */
export type RuleResult =
  | { rule: Rule; ok: true; issues: Issue[] }
  | { rule: Rule; ok: false; error: string };
```

- [ ] **Step 4: Create the predicates file**

Create `src/lib/data-quality/predicates.ts`:

```ts
/** asset_id = SSCCNNNN: ตัวเลขล้วน อย่างน้อย 6 หลัก (site 2 + category 2 + sequence ≥2… ใช้ ≥6 รวม) */
export function isValidAssetId(id: string): boolean {
  return /^\d{6,}$/.test(id);
}

/** คืนคำอธิบายปัญหาวันที่ที่ "เป็นไปไม่ได้" (ว่าง = ไม่มีปัญหา). ถ้า dateAdded เป็น null จะตรวจไม่ได้ */
export function dateProblems(a: {
  dateAdded: Date | null;
  warrantyEnd: Date | null;
  assignedDate: Date | null;
}): string[] {
  const out: string[] = [];
  if (!a.dateAdded) return out;
  const added = a.dateAdded.getTime();
  if (a.warrantyEnd && a.warrantyEnd.getTime() < added) {
    out.push("วันหมดประกันอยู่ก่อนวันรับเข้า");
  }
  if (a.assignedDate && a.assignedDate.getTime() < added) {
    out.push("วันจ่าย/มอบอุปกรณ์อยู่ก่อนวันรับเข้า");
  }
  return out;
}

const normSerial = (s: string | null) => (s ?? "").trim().toLowerCase();

/** จับ serial ที่ซ้ำข้าม asset (ไม่นับ null/ว่าง; ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย) */
export function findDuplicateSerials(
  rows: { assetId: string; serialNo: string | null }[]
): { assetId: string; serialNo: string; others: string[] }[] {
  const groups = new Map<string, { assetId: string; serialNo: string }[]>();
  for (const r of rows) {
    const key = normSerial(r.serialNo);
    if (!key) continue;
    const arr = groups.get(key) ?? [];
    arr.push({ assetId: r.assetId, serialNo: (r.serialNo ?? "").trim() });
    groups.set(key, arr);
  }
  const out: { assetId: string; serialNo: string; others: string[] }[] = [];
  for (const arr of groups.values()) {
    if (arr.length < 2) continue;
    for (const item of arr) {
      out.push({
        assetId: item.assetId,
        serialNo: item.serialNo,
        others: arr.filter((x) => x.assetId !== item.assetId).map((x) => x.assetId),
      });
    }
  }
  return out;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all predicate tests green.

- [ ] **Step 6: Commit**

```bash
git add src/lib/data-quality/types.ts src/lib/data-quality/predicates.ts src/lib/data-quality/predicates.test.ts
git commit -m "feat(health): rule-engine types + pure predicates with tests

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 2: Health Score (with tests)

**Files:**
- Create: `src/lib/data-quality/score.ts`
- Test: `src/lib/data-quality/score.test.ts`

**Interfaces:**
- Consumes: `Severity`, `SEVERITY_WEIGHT` from `./types`.
- Produces:
  - `computeHealthScore(input: { issuesBySeverity: Record<Severity, number>; assetBase: number; ruleSeverities: Severity[] }): number` — integer 0–100. `weighted = Σ count[sev]*weight[sev]`; `denom = assetBase * Σ weight[ruleSev]`; `score = round(100 * (1 - min(1, weighted/denom)))`. If `denom === 0` → return `100`.
  - `scoreBand(score: number): "good" | "warn" | "bad"` — `≥90 good`, `70–89 warn`, `<70 bad`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/data-quality/score.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeHealthScore, scoreBand } from "./score";

test("ไม่มี issue → 100", () => {
  assert.equal(
    computeHealthScore({ issuesBySeverity: { critical: 0, warning: 0, info: 0 }, assetBase: 100, ruleSeverities: ["critical", "warning", "info"] }),
    100
  );
});

test("assetBase 0 → 100 (กันหารศูนย์)", () => {
  assert.equal(
    computeHealthScore({ issuesBySeverity: { critical: 5, warning: 5, info: 5 }, assetBase: 0, ruleSeverities: ["critical"] }),
    100
  );
});

test("ถ่วงน้ำหนัก critical หนักกว่า info", () => {
  const base = { assetBase: 100, ruleSeverities: ["critical", "warning", "info"] as const };
  const crit = computeHealthScore({ ...base, issuesBySeverity: { critical: 5, warning: 0, info: 0 } });
  const info = computeHealthScore({ ...base, issuesBySeverity: { critical: 0, warning: 0, info: 5 } });
  assert.ok(crit < info, "critical ต้องดึงคะแนนลงมากกว่า info");
});

test("weighted เกิน denom → clamp ที่ 0", () => {
  assert.equal(
    computeHealthScore({ issuesBySeverity: { critical: 1000, warning: 0, info: 0 }, assetBase: 1, ruleSeverities: ["info"] }),
    0
  );
});

test("scoreBand", () => {
  assert.equal(scoreBand(95), "good");
  assert.equal(scoreBand(90), "good");
  assert.equal(scoreBand(80), "warn");
  assert.equal(scoreBand(70), "warn");
  assert.equal(scoreBand(69), "bad");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — cannot find module `./score`.

- [ ] **Step 3: Create the score file**

Create `src/lib/data-quality/score.ts`:

```ts
import { type Severity, SEVERITY_WEIGHT } from "./types";

/**
 * Heuristic health score 0–100 — ให้ "รู้สึกได้ว่าดีขึ้น/แย่ลง" ไม่ใช่ตัวเลขทางบัญชี
 * weighted = Σ count[sev]*weight[sev]
 * denom    = assetBase * Σ weight ของกฎทุกข้อ (worst case: ทุก asset ผิดทุกกฎ)
 */
export function computeHealthScore(input: {
  issuesBySeverity: Record<Severity, number>;
  assetBase: number;
  ruleSeverities: Severity[];
}): number {
  const weighted =
    input.issuesBySeverity.critical * SEVERITY_WEIGHT.critical +
    input.issuesBySeverity.warning * SEVERITY_WEIGHT.warning +
    input.issuesBySeverity.info * SEVERITY_WEIGHT.info;
  const perAssetMax = input.ruleSeverities.reduce((s, sev) => s + SEVERITY_WEIGHT[sev], 0);
  const denom = input.assetBase * perAssetMax;
  if (denom === 0) return 100;
  const ratio = Math.min(1, weighted / denom);
  return Math.round(100 * (1 - ratio));
}

export function scoreBand(score: number): "good" | "warn" | "bad" {
  if (score >= 90) return "good";
  if (score >= 70) return "warn";
  return "bad";
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/data-quality/score.ts src/lib/data-quality/score.test.ts
git commit -m "feat(health): weighted Health Score + band with tests

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: Critical rules

**Files:**
- Create: `src/lib/data-quality/rules/orphan-owner.ts`
- Create: `src/lib/data-quality/rules/impossible-dates.ts`
- Create: `src/lib/data-quality/rules/duplicate-serial.ts`
- Create: `src/lib/data-quality/rules/active-no-owner.ts`

**Interfaces:**
- Consumes: `Rule`, `Issue` from `../types`; `dateProblems`, `findDuplicateSerials` from `../predicates`; `prisma` from `@/lib/prisma`.
- Produces: four `Rule` objects (default export each). Rule ids: `orphan-owner`, `impossible-dates`, `duplicate-serial`, `active-no-owner`.

Each rule file returns Issues with `href: \`/assets/item/${assetId}\``. A shared label helper is defined inline per file (small, DRY within file).

- [ ] **Step 1: Create `orphan-owner.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** spare/retired/lost แต่ยังมี assignedTo — ควรถูกคืนไปแล้ว */
const rule: Rule = {
  id: "orphan-owner",
  title: "ครอบครองค้างในของที่เลิกใช้",
  description: "อุปกรณ์สถานะสำรอง/ชำรุด/สูญหาย แต่ยังผูกผู้ถือครองอยู่ (ควรคืนแล้ว)",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["spare", "retired", "lost"] }, assignedTo: { not: null } },
      select: { assetId: true, deviceName: true, brand: true, status: true, assignedEmployee: { select: { fullName: true } } },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: `สถานะ ${a.status} แต่ยังถือครองโดย ${a.assignedEmployee?.fullName ?? "-"}`,
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
```

- [ ] **Step 2: Create `impossible-dates.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";
import { dateProblems } from "../predicates";

/** วันที่ที่เป็นไปไม่ได้ เช่น ประกันหมดก่อนรับเข้า / จ่ายก่อนรับเข้า */
const rule: Rule = {
  id: "impossible-dates",
  title: "วันที่ขัดแย้งกันเอง",
  description: "วันหมดประกันหรือวันจ่ายอยู่ก่อนวันรับเข้า",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, dateAdded: { not: null } },
      select: { assetId: true, deviceName: true, brand: true, dateAdded: true, warrantyEnd: true, assignedDate: true },
      orderBy: { assetId: "asc" },
    });
    const out = [];
    for (const a of rows) {
      const probs = dateProblems({ dateAdded: a.dateAdded, warrantyEnd: a.warrantyEnd, assignedDate: a.assignedDate });
      if (probs.length === 0) continue;
      out.push({
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: probs.join(" · "),
        href: `/assets/item/${a.assetId}`,
      });
    }
    return out;
  },
};
export default rule;
```

- [ ] **Step 3: Create `duplicate-serial.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";
import { findDuplicateSerials } from "../predicates";

/** serial ซ้ำข้าม asset (ไม่นับ null/ว่าง) */
const rule: Rule = {
  id: "duplicate-serial",
  title: "Serial ซ้ำ",
  description: "หมายเลขซีเรียลเดียวกันถูกใช้กับอุปกรณ์มากกว่า 1 ตัว",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, serialNo: { not: null } },
      select: { assetId: true, serialNo: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    const dups = findDuplicateSerials(rows);
    const nameOf = new Map(rows.map((r) => [r.assetId, r.deviceName ?? r.brand ?? "-"]));
    return dups.map((d) => ({
      assetId: d.assetId,
      label: `${d.assetId} · ${nameOf.get(d.assetId) ?? "-"}`,
      detail: `Serial "${d.serialNo}" ซ้ำกับ ${d.others.join(", ")}`,
      href: `/assets/item/${d.assetId}`,
    }));
  },
};
export default rule;
```

- [ ] **Step 4: Create `active-no-owner.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** active แต่ไม่มีผู้ถือครอง (ผิด Business Rule 2). alerts.ts มี logic นี้อยู่แล้ว — ที่นี่ให้ลิงก์ไปจัดการต่อ */
const rule: Rule = {
  id: "active-no-owner",
  title: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง",
  description: "อุปกรณ์สถานะ active แต่ไม่มี assigned_to (ผิดกฎ) — ดูรวมที่หน้าการแจ้งเตือน",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: "active", assignedTo: null },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: "active แต่ไม่มีผู้ถือครอง",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
```

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors in `src/lib/data-quality/rules/*`.

- [ ] **Step 6: Commit**

```bash
git add src/lib/data-quality/rules/orphan-owner.ts src/lib/data-quality/rules/impossible-dates.ts src/lib/data-quality/rules/duplicate-serial.ts src/lib/data-quality/rules/active-no-owner.ts
git commit -m "feat(health): critical data-quality rules

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: Warning + info rules

**Files:**
- Create: `src/lib/data-quality/rules/missing-serial.ts`
- Create: `src/lib/data-quality/rules/missing-price-source.ts`
- Create: `src/lib/data-quality/rules/missing-dateadded.ts`
- Create: `src/lib/data-quality/rules/missing-assignment-active.ts`
- Create: `src/lib/data-quality/rules/invalid-asset-id.ts`
- Create: `src/lib/data-quality/rules/no-image.ts`
- Create: `src/lib/data-quality/rules/unlinked-ups.ts`
- Create: `src/lib/data-quality/rules/no-warranty-info.ts`

**Interfaces:**
- Consumes: `Rule` from `../types`; `isValidAssetId` from `../predicates`; `prisma`.
- Produces: eight `Rule` default exports. Ids: `missing-serial`, `missing-price-source`, `missing-dateadded`, `missing-assignment-active`, `invalid-asset-id`, `no-image`, `unlinked-ups`, `no-warranty-info`.

Shared constant used by serial/UPS rules: categories where a serial is expected = codes `["01","02","05","14","13"]`.

- [ ] **Step 1: Create `missing-serial.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

const SERIAL_CATEGORIES = ["01", "02", "05", "14", "13"]; // computer, monitor, ups, printer, network

/** ไม่มี serial ในหมวดที่ควรมี */
const rule: Rule = {
  id: "missing-serial",
  title: "ไม่มี Serial",
  description: "อุปกรณ์ในหมวดที่ควรมีซีเรียล (คอม/จอ/UPS/ปรินเตอร์/เครือข่าย) แต่เว้นว่าง",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: { in: ["active", "spare"] },
        category: { code: { in: SERIAL_CATEGORIES } },
        OR: [{ serialNo: null }, { serialNo: "" }],
      },
      select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
      detail: "ไม่มีหมายเลขซีเรียล",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
```

- [ ] **Step 2: Create `missing-price-source.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** ไม่มีราคาซื้อ หรือ วิธีได้มา — กระทบ Lifecycle/งบประมาณเฟสถัดไป */
const rule: Rule = {
  id: "missing-price-source",
  title: "ไม่มีราคา/แหล่งที่มา",
  description: "ไม่มีราคาซื้อ (purchase_price) หรือวิธีได้มา (acquisition_source) — จำเป็นต่อการคิดค่าเสื่อม/งบ",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: { in: ["active", "spare"] },
        OR: [{ purchasePrice: null }, { acquisitionSource: null }],
      },
      select: { assetId: true, deviceName: true, brand: true, purchasePrice: true, acquisitionSource: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => {
      const missing = [
        a.purchasePrice == null ? "ราคาซื้อ" : null,
        a.acquisitionSource == null ? "วิธีได้มา" : null,
      ].filter(Boolean);
      return {
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: `ไม่มี: ${missing.join(", ")}`,
        href: `/assets/item/${a.assetId}`,
      };
    });
  },
};
export default rule;
```

- [ ] **Step 3: Create `missing-dateadded.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** ไม่มีวันรับเข้า — กระทบทุกอย่างที่คิดตามอายุ */
const rule: Rule = {
  id: "missing-dateadded",
  title: "ไม่มีวันรับเข้า",
  description: "ไม่มี date_added — คำนวณอายุ/ค่าเสื่อม/รอบเปลี่ยนไม่ได้",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, dateAdded: null },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: "ไม่มีวันรับเข้า (date_added)",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
```

- [ ] **Step 4: Create `missing-assignment-active.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** active แต่ไม่มีแผนก/สถานที่ */
const rule: Rule = {
  id: "missing-assignment-active",
  title: "ใช้งานอยู่แต่ไม่ระบุแผนก/ที่ตั้ง",
  description: "อุปกรณ์ active ที่ไม่มี department หรือ location",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: "active",
        OR: [{ departmentId: null }, { location: null }, { location: "" }],
      },
      select: { assetId: true, deviceName: true, brand: true, departmentId: true, location: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => {
      const missing = [
        a.departmentId == null ? "แผนก" : null,
        !a.location ? "ที่ตั้ง" : null,
      ].filter(Boolean);
      return {
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: `ไม่ระบุ: ${missing.join(", ")}`,
        href: `/assets/item/${a.assetId}`,
      };
    });
  },
};
export default rule;
```

- [ ] **Step 5: Create `invalid-asset-id.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";
import { isValidAssetId } from "../predicates";

/** asset_id ผิดฟอร์แมต SSCCNNNN */
const rule: Rule = {
  id: "invalid-asset-id",
  title: "รหัสอุปกรณ์ผิดฟอร์แมต",
  description: "asset_id ไม่ตรงรูปแบบ SSCCNNNN (ตัวเลขล้วนอย่างน้อย 6 หลัก)",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] } },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows
      .filter((a) => !isValidAssetId(a.assetId))
      .map((a) => ({
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: "รหัสไม่ตรงรูปแบบ SSCCNNNN",
        href: `/assets/item/${a.assetId}`,
      }));
  },
};
export default rule;
```

- [ ] **Step 6: Create `no-image.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** ไม่มีรูป */
const rule: Rule = {
  id: "no-image",
  title: "ไม่มีรูปอุปกรณ์",
  description: "อุปกรณ์ที่ยังไม่มีรูป (image_url)",
  severity: "info",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, OR: [{ imageUrl: null }, { imageUrl: "" }] },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: "ยังไม่มีรูป",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
```

- [ ] **Step 7: Create `unlinked-ups.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** คอมพิวเตอร์ (หมวด 01) active ที่ไม่มี UPS (หมวด 05) ผูกเป็นลูก */
const rule: Rule = {
  id: "unlinked-ups",
  title: "คอมพิวเตอร์ไม่ผูก UPS",
  description: "เครื่องคอมพิวเตอร์ที่ใช้งานอยู่ แต่ไม่มีเครื่องสำรองไฟ (UPS) ผูกไว้",
  severity: "info",
  scope: "computer",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: "active",
        category: { code: "01" },
        linkedChildren: { none: { category: { code: "05" } } },
      },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "คอมพิวเตอร์"}`,
      detail: "ไม่มี UPS ผูกกับเครื่องนี้",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
```

- [ ] **Step 8: Create `no-warranty-info.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** ไม่มีทั้งวันหมดประกันและหมายเหตุประกัน */
const rule: Rule = {
  id: "no-warranty-info",
  title: "ไม่มีข้อมูลประกัน",
  description: "ไม่มีทั้งวันหมดประกัน (warranty_end) และหมายเหตุประกัน (warranty_advice)",
  severity: "info",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: { in: ["active", "spare"] },
        warrantyEnd: null,
        OR: [{ warrantyAdvice: null }, { warrantyAdvice: "" }],
      },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: "ไม่มีข้อมูลประกันเลย",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
```

- [ ] **Step 9: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors. (If Prisma relation-filter names like `linkedChildren` differ, fix per `schema.prisma` — verified name is `linkedChildren`.)

- [ ] **Step 10: Commit**

```bash
git add src/lib/data-quality/rules/
git commit -m "feat(health): warning + info data-quality rules

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 5: Registry + runner

**Files:**
- Create: `src/lib/data-quality/registry.ts`
- Create: `src/lib/data-quality/run.ts`

**Interfaces:**
- Consumes: all 12 rule default exports; `Rule`, `RuleResult`, `Severity` from `./types`; `computeHealthScore` from `./score`; `prisma`.
- Produces:
  - `const RULES: Rule[]`
  - `type DataQualityReport = { score: number; results: RuleResult[]; counts: Record<Severity, number>; totalIssues: number; assetBase: number }`
  - `runDataQuality(): Promise<DataQualityReport>` — runs every rule with per-rule try/catch, tallies issue counts by severity (ok rules only), computes score with `assetBase` = count of `active`+`spare` assets and `ruleSeverities` = severity of every rule.

- [ ] **Step 1: Create `registry.ts`**

```ts
import type { Rule } from "./types";
import orphanOwner from "./rules/orphan-owner";
import impossibleDates from "./rules/impossible-dates";
import duplicateSerial from "./rules/duplicate-serial";
import activeNoOwner from "./rules/active-no-owner";
import missingSerial from "./rules/missing-serial";
import missingPriceSource from "./rules/missing-price-source";
import missingDateAdded from "./rules/missing-dateadded";
import missingAssignmentActive from "./rules/missing-assignment-active";
import invalidAssetId from "./rules/invalid-asset-id";
import noImage from "./rules/no-image";
import unlinkedUps from "./rules/unlinked-ups";
import noWarrantyInfo from "./rules/no-warranty-info";

/** กฎทั้งหมด เรียงตามความรุนแรง (critical → warning → info) */
export const RULES: Rule[] = [
  orphanOwner,
  impossibleDates,
  duplicateSerial,
  activeNoOwner,
  missingSerial,
  missingPriceSource,
  missingDateAdded,
  missingAssignmentActive,
  invalidAssetId,
  noImage,
  unlinkedUps,
  noWarrantyInfo,
];
```

- [ ] **Step 2: Create `run.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { RULES } from "./registry";
import { computeHealthScore } from "./score";
import type { RuleResult, Severity } from "./types";

export type DataQualityReport = {
  score: number;
  results: RuleResult[];
  counts: Record<Severity, number>;
  totalIssues: number;
  assetBase: number;
};

export async function runDataQuality(): Promise<DataQualityReport> {
  const [assetBase, results] = await Promise.all([
    prisma.asset.count({ where: { status: { in: ["active", "spare"] } } }),
    Promise.all<RuleResult>(
      RULES.map(async (rule) => {
        try {
          const issues = await rule.run();
          return { rule, ok: true, issues };
        } catch (e) {
          return { rule, ok: false, error: (e as Error).message };
        }
      })
    ),
  ]);

  const counts: Record<Severity, number> = { critical: 0, warning: 0, info: 0 };
  for (const r of results) {
    if (r.ok) counts[r.rule.severity] += r.issues.length;
  }
  const totalIssues = counts.critical + counts.warning + counts.info;

  const score = computeHealthScore({
    issuesBySeverity: counts,
    assetBase,
    ruleSeverities: RULES.map((r) => r.severity),
  });

  return { score, results, counts, totalIssues, assetBase };
}
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/data-quality/registry.ts src/lib/data-quality/run.ts
git commit -m "feat(health): rule registry + parallel runner with error isolation

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 6: `/health` page + components

**Files:**
- Create: `src/app/(main)/health/page.tsx`
- Create: `src/components/health/health-summary.tsx`
- Create: `src/components/health/rule-group.tsx`

**Interfaces:**
- Consumes: `runDataQuality`, `DataQualityReport` from `@/lib/data-quality/run`; `scoreBand` from `@/lib/data-quality/score`; `requireStaff` from `@/lib/actions/_session`; `downloadCsv` from `@/lib/export/csv`; `TopBar`, `Card`.
- Produces: default page component at route `/health`.

The page splits results into "active+spare" (the score set — all our rules already scope to active/spare or asset-wide) and shows them; a `retired`-scoped set is out-of-score. **Note:** all 12 rules query `active`/`spare` already, so the retired/lost tab is populated by a single extra query rule set in this task — see Step 3. Keep it a lightweight, non-scored inline query, not part of `RULES`.

- [ ] **Step 1: Create `health-summary.tsx` (client — score card + severity chips that scroll to a group)**

```tsx
"use client";

import { Card } from "@/components/ui/card";
import { ShieldCheck, AlertTriangle, Info, AlertOctagon } from "lucide-react";

const BAND_STYLE: Record<string, string> = {
  good: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10",
  warn: "text-amber-400 border-amber-500/30 bg-amber-500/10",
  bad: "text-red-400 border-red-500/30 bg-red-500/10",
};
const BAND_LABEL: Record<string, string> = { good: "ดี", warn: "ควรปรับปรุง", bad: "ต้องแก้ด่วน" };

export function HealthSummary({
  score, band, counts,
}: {
  score: number;
  band: "good" | "warn" | "bad";
  counts: { critical: number; warning: number; info: number };
}) {
  const chips = [
    { key: "critical", label: "รุนแรง", n: counts.critical, icon: AlertOctagon, cls: "text-red-400" },
    { key: "warning", label: "เตือน", n: counts.warning, icon: AlertTriangle, cls: "text-amber-400" },
    { key: "info", label: "ควรเก็บให้ครบ", n: counts.info, icon: Info, cls: "text-sky-400" },
  ] as const;

  return (
    <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
      <Card className={`flex flex-col items-center justify-center rounded-[22px] border p-6 ${BAND_STYLE[band]}`}>
        <ShieldCheck className="mb-1 h-5 w-5" aria-hidden />
        <span className="font-manrope text-4xl font-bold tabular-nums">{score}%</span>
        <span className="mt-1 text-xs font-semibold">สุขภาพข้อมูล · {BAND_LABEL[band]}</span>
      </Card>
      <div className="grid grid-cols-3 gap-3">
        {chips.map((c) => (
          <a key={c.key} href={`#sev-${c.key}`} className="surface surface-interactive flex flex-col justify-center rounded-[22px] p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            <span className={`flex items-center gap-1.5 text-xs font-medium ${c.cls}`}>
              <c.icon className="h-4 w-4" aria-hidden /> {c.label}
            </span>
            <span className="mt-1 font-manrope text-2xl font-bold tabular-nums text-foreground">{c.n.toLocaleString()}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create `rule-group.tsx` (client — one accordion group with issue table + CSV export)**

```tsx
"use client";

import { useState } from "react";
import { ChevronDown, AlertOctagon, AlertTriangle, Info, Download, ExternalLink } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import { cn } from "@/lib/utils";

export type RuleGroupData = {
  id: string;
  title: string;
  description: string;
  severity: "critical" | "warning" | "info";
  ok: boolean;
  error?: string;
  issues: { assetId?: string; label: string; detail: string; href: string }[];
};

const SEV_ICON = { critical: AlertOctagon, warning: AlertTriangle, info: Info } as const;
const SEV_CLS = { critical: "text-red-400", warning: "text-amber-400", info: "text-sky-400" } as const;

export function RuleGroup({ data }: { data: RuleGroupData }) {
  const [open, setOpen] = useState(false);
  const Icon = SEV_ICON[data.severity];
  const count = data.issues.length;

  function exportCsv() {
    downloadCsv(
      `health-${data.id}`,
      ["asset_id", "รายการ", "รายละเอียด"],
      data.issues.map((i) => [i.assetId ?? "", i.label, i.detail])
    );
  }

  return (
    <div className="surface rounded-[22px] overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <Icon className={cn("h-5 w-5 shrink-0", SEV_CLS[data.severity])} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{data.title}</p>
          <p className="truncate text-xs text-muted-foreground">{data.description}</p>
        </div>
        <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-sm font-semibold tabular-nums text-foreground">
          {data.ok ? count.toLocaleString() : "!"}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="border-t border-border p-4">
          {!data.ok ? (
            <p className="text-sm text-red-400">กฎนี้เช็คไม่สำเร็จ: {data.error}</p>
          ) : count === 0 ? (
            <p className="text-sm text-emerald-400">ข้อมูลสะอาด 🎉</p>
          ) : (
            <>
              <div className="mb-3 flex justify-end">
                <button onClick={exportCsv} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium">
                  <Download className="h-3.5 w-3.5" aria-hidden /> Export CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">รายการ</th>
                      <th className="py-2 pr-3 font-medium">รายละเอียด</th>
                      <th className="py-2 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.issues.map((i, idx) => (
                      <tr key={`${i.assetId ?? i.label}-${idx}`} className="border-b border-border/50">
                        <td className="py-2 pr-3 font-medium text-foreground">{i.label}</td>
                        <td className="py-2 pr-3 text-muted-foreground">{i.detail}</td>
                        <td className="py-2">
                          <a href={i.href} className="inline-flex items-center gap-1 text-primary hover:underline">
                            เปิด <ExternalLink className="h-3 w-3" aria-hidden />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Create the page `page.tsx`**

```tsx
export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { requireStaff } from "@/lib/actions/_session";
import { runDataQuality } from "@/lib/data-quality/run";
import { scoreBand } from "@/lib/data-quality/score";
import { HealthSummary } from "@/components/health/health-summary";
import { RuleGroup, type RuleGroupData } from "@/components/health/rule-group";
import { prisma } from "@/lib/prisma";

const SEV_ORDER = { critical: 0, warning: 1, info: 2 } as const;

async function getRetiredWithOwner(): Promise<RuleGroupData> {
  // ตัวอย่างรายการนอกคะแนน: retired/lost ที่ยังมีข้อมูลค้าง (ดูอย่างเดียว)
  const rows = await prisma.asset.findMany({
    where: { status: { in: ["retired", "lost"] } },
    select: { assetId: true, deviceName: true, brand: true, status: true, assignedTo: true, serialNo: true },
    orderBy: { assetId: "asc" },
  });
  return {
    id: "retired-overview",
    title: "อุปกรณ์ชำรุด/สูญหาย (ไม่คิดคะแนน)",
    description: "รายการเพื่อดูภาพรวม ไม่กระทบ Health Score",
    severity: "info",
    ok: true,
    issues: rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: `สถานะ ${a.status}${a.assignedTo ? " · ยังมีผู้ถือครอง" : ""}${!a.serialNo ? " · ไม่มี serial" : ""}`,
      href: `/assets/item/${a.assetId}`,
    })),
  };
}

export default async function HealthPage() {
  await requireStaff();
  const [report, retired] = await Promise.all([runDataQuality(), getRetiredWithOwner()]);
  const band = scoreBand(report.score);

  const groups: RuleGroupData[] = report.results
    .map((r) => ({
      id: r.rule.id,
      title: r.rule.title,
      description: r.rule.description,
      severity: r.rule.severity,
      ok: r.ok,
      error: r.ok ? undefined : r.error,
      issues: r.ok ? r.issues : [],
    }))
    .sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);

  const bySev = {
    critical: groups.filter((g) => g.severity === "critical"),
    warning: groups.filter((g) => g.severity === "warning"),
    info: groups.filter((g) => g.severity === "info"),
  };

  return (
    <div className="flex flex-col">
      <TopBar title="สุขภาพข้อมูล" subtitle="ตรวจความถูกต้องและความครบถ้วนของข้อมูลทรัพย์สิน" />
      <div className="flex-1 space-y-7 p-6">
        <HealthSummary score={report.score} band={band} counts={report.counts} />

        {(["critical", "warning", "info"] as const).map((sev) => (
          <section key={sev} id={`sev-${sev}`} className="scroll-mt-20 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {sev === "critical" ? "รุนแรง" : sev === "warning" ? "เตือน" : "ควรเก็บให้ครบ"}
            </h2>
            <div className="space-y-3">
              {bySev[sev].map((g) => (
                <RuleGroup key={g.id} data={g} />
              ))}
            </div>
          </section>
        ))}

        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">นอกคะแนน (retired/lost)</h2>
          <RuleGroup data={retired} />
        </section>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Verify the page renders**

Run: `npm run dev`, log in as staff/admin, open `http://localhost:3000/health`.
Expected: Health Score card + severity sections + accordions expand; clicking a chip scrolls to its section; expanding a group shows a table with working "เปิด" links; "Export CSV" downloads a UTF-8 CSV that opens Thai correctly in Excel; the retired/lost section renders separately.

- [ ] **Step 5: Commit**

```bash
git add src/app/(main)/health/page.tsx src/components/health/
git commit -m "feat(health): /health page — summary, rule accordions, drill-down, CSV export

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 7: Sidebar nav + dashboard badge

**Files:**
- Modify: `src/components/layout/sidebar.tsx` (navGroups "ภาพรวม")
- Modify: `src/app/(main)/dashboard/page.tsx`

**Interfaces:**
- Consumes: `runDataQuality` (dashboard badge); `scoreBand`.
- Produces: nav link `/health`; a Health Score badge card on the dashboard.

- [ ] **Step 1: Add the nav item**

In `src/components/layout/sidebar.tsx`, add to the "ภาพรวม" group's `items` array (after the `/alerts` item), and add `HeartPulse` to the `lucide-react` import:

```tsx
{ href: "/health", label: "สุขภาพข้อมูล", icon: HeartPulse },
```

- [ ] **Step 2: Add the dashboard badge**

In `src/app/(main)/dashboard/page.tsx`:

1. Add imports near the top:

```tsx
import { runDataQuality } from "@/lib/data-quality/run";
import { scoreBand } from "@/lib/data-quality/score";
import { HeartPulse } from "lucide-react";
```

2. In `DashboardPage`, extend the top `Promise.all` to also fetch the report:

```tsx
  const [{ statusMap, categoryData, warrantyAlerts, recentMovements, total, reportedTotal, reportedDone, reportedOpen }, alerts, op, dq] =
    await Promise.all([getDashboardData(), getAlerts(), getOperator(), runDataQuality()]);
  const dqBand = scoreBand(dq.score);
  const dqChip =
    dqBand === "good" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
    : dqBand === "warn" ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
    : "border-red-500/30 bg-red-500/10 text-red-400";
```

3. Add a badge card just above the "ต้องดำเนินการ" section (inside the outer `space-y-7` container, before that `<section>`):

```tsx
        <Link href="/health" className={ACTION_STYLE}>
          <div className="flex items-center gap-3">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${dqChip}`}>
              <HeartPulse className="h-[18px] w-[18px]" />
            </span>
            <span className="text-xs font-medium text-foreground">สุขภาพข้อมูล</span>
          </div>
          <div className="flex flex-col items-end">
            <span className="font-manrope text-2xl font-bold tabular-nums text-foreground">{dq.score}%</span>
            <span className="mt-0.5 text-2xs tabular-nums text-muted-foreground">{dq.totalIssues.toLocaleString()} รายการต้องตรวจ</span>
          </div>
        </Link>
```

- [ ] **Step 3: Verify**

Run: `npm run dev`. Dashboard shows a "สุขภาพข้อมูล NN%" card linking to `/health`; sidebar "ภาพรวม" group shows the new link; active state highlights correctly on `/health`.

- [ ] **Step 4: Full check + commit**

Run: `npm test` (predicate + score tests pass) and `npx tsc --noEmit` (clean).

```bash
git add src/components/layout/sidebar.tsx src/app/(main)/dashboard/page.tsx
git commit -m "feat(health): sidebar link + dashboard Health Score badge

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage:**
- Rule engine layered (`types`/`predicates`/`score`/`rules`/`registry`/`run`) → Tasks 1–5. ✓
- 12 rules of catalog (§4) → Tasks 3–4 (4 critical + 5 warning + 3 info = 12). ✓
- Health Score weighted 5/2/1 + band + badge → Tasks 2, 7. ✓
- `/health` 3-layer UI (summary / accordion / drill-down) + CSV export → Task 6. ✓
- active+spare scored; retired/lost separate non-scored section → Tasks 3–4 (queries scope to active/spare) + Task 6 retired section. ✓
- No alerts.ts duplication (`active-no-owner` links, no deadline logic) → Task 3. ✓
- Per-rule error isolation → Task 5 (`runDataQuality` try/catch) + Task 6 (RuleGroup renders error). ✓
- Permissions via RBAC → Task 6 `requireStaff()`. ✓
- Unit tests for pure logic (predicates, score) → Tasks 1–2. ✓
- Dashboard badge → Task 7. ✓

**Placeholder scan:** No TBD/TODO; every code step has full code. ✓

**Type consistency:** `Issue`/`Rule`/`RuleResult`/`Severity` defined in Task 1 and consumed unchanged; `RuleGroupData` (Task 6) mirrors `Issue` fields; `computeHealthScore` signature identical in Tasks 2 and 5; `runDataQuality`/`DataQualityReport` identical in Tasks 5, 6, 7. ✓

**Note for implementer:** The `retired/lost` overview (Task 6, Step 3) is intentionally a lightweight inline query, NOT a registered rule — it must never affect the score.
