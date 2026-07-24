# ISO / Audit Compliance Pack — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** An admin `/reports/compliance` page (fiscal-year selectable) with three audit-ready sections — inspection coverage, sensitive-data access, change accountability — each CSV-exportable, all from existing `AuditLog` + `AssetInspection` data. No schema migration.

**Architecture:** Pure helpers `src/lib/compliance/fiscal.ts` (fiscal-year date range + sensitive-access detection, unit-tested) feed a server aggregation `report.ts`. The page (server, admin-gated) fetches the report for the selected fiscal year and renders it via client components that add per-section CSV export. Fiscal year is a deep-linked `?fy=` query param.

**Tech Stack:** Next.js 15 App Router (server components, `force-dynamic`, `searchParams`), Prisma, TypeScript, Tailwind + `Card`/`TopBar`, `node:test` + `tsx`, existing `downloadCsv`, `currentFiscalYearBE`.

## Global Constraints

- **NO Prisma migration.** Do not edit `prisma/schema.prisma` or `prisma/migrations/`. Read-only over existing tables. A schema change is a plan failure.
- **Test runner:** `npm test` = `tsx --test src/**/*.test.ts`; `node:test` + `assert/strict`; no DB in unit tests.
- **Fiscal year is BE (พ.ศ.).** `AssetInspection.fiscalYear` stores BE (same convention as `currentFiscalYearBE` from `@/lib/utils`). Thai FY starts 1 October.
- **Fiscal-year range (verified formula):** `fiscalYearRange(X)` = `{ start: new Date(X-544, 9, 1), endExclusive: new Date(X-543, 9, 1) }` (month 9 = October, 0-indexed). Consistent with `currentFiscalYearBE` (month>=9 → year+1, +543).
- **Sensitive-access marker (verified in `src/lib/actions/secrets.ts`):** secret reveals are logged as `AuditLog` rows with `action = "view"` and `summary` starting with `"เปิดดูความลับ"` or `"เปิดดูรหัส"`.
- **Auth:** `/reports/compliance` → `requireAdmin()` from `@/lib/actions/_session` (audit data is sensitive; matches existing `/settings/audit-log` admin gate).
- **AuditLog fields:** `entity`, `entityId`, `entityRef`, `action` (enum create/update/delete/view), `summary`, `byEmail`, `createdAt`. **AssetInspection:** `assetId`, `fiscalYear` (Int, BE), `result`, `inspectedBy`; unique `(assetId, fiscalYear)`; relation `asset`.
- **CRITICAL for subagents — shared git workspace:** never run `git checkout`/`switch`/`branch`/`reset`/`stash`/`clean`. Allowed: `git add <files>`, `git commit`, `git log`, `git status`, `git diff`. Commit trailer: `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.

---

## File Structure

**Create:**
- `src/lib/compliance/fiscal.ts` — `fiscalYearRange`, `isSensitiveViewSummary`, `sensitiveFieldLabel`.
- `src/lib/compliance/fiscal.test.ts`
- `src/lib/compliance/report.ts` — `getComplianceReport(fyBE)` + types.
- `src/components/compliance/fy-selector.tsx` — `"use client"` fiscal-year `<select>`.
- `src/components/compliance/compliance-sections.tsx` — `"use client"` 3 sections + CSV export.
- `src/app/(main)/reports/compliance/page.tsx` — server page.

**Modify:**
- `src/components/layout/sidebar.tsx` — add `/reports/compliance` to "รายงาน" group.

---

## Task 1: Fiscal helpers (with tests)

**Files:**
- Create: `src/lib/compliance/fiscal.ts`
- Test: `src/lib/compliance/fiscal.test.ts`

**Interfaces produced:**
- `fiscalYearRange(fyBE: number): { start: Date; endExclusive: Date }`
- `isSensitiveViewSummary(summary: string | null): boolean`
- `sensitiveFieldLabel(summary: string | null): string`

- [ ] **Step 1: Write the failing test** — `src/lib/compliance/fiscal.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fiscalYearRange, isSensitiveViewSummary, sensitiveFieldLabel } from "./fiscal";

test("fiscalYearRange: FY 2569 = 1 ต.ค. 2025 ถึงก่อน 1 ต.ค. 2026", () => {
  const r = fiscalYearRange(2569);
  assert.equal(r.start.getFullYear(), 2025);
  assert.equal(r.start.getMonth(), 9); // ตุลาคม (0-indexed)
  assert.equal(r.start.getDate(), 1);
  assert.equal(r.endExclusive.getFullYear(), 2026);
  assert.equal(r.endExclusive.getMonth(), 9);
});

test("isSensitiveViewSummary: marker ความลับ/รหัส → true", () => {
  assert.equal(isSensitiveViewSummary("เปิดดูความลับ: os_product_key"), true);
  assert.equal(isSensitiveViewSummary("เปิดดูรหัสล็อกอินอุปกรณ์เครือข่าย"), true);
});

test("isSensitiveViewSummary: อื่น ๆ → false", () => {
  assert.equal(isSensitiveViewSummary("แก้ไขอุปกรณ์"), false);
  assert.equal(isSensitiveViewSummary(null), false);
  assert.equal(isSensitiveViewSummary(""), false);
});

test("sensitiveFieldLabel: ดึงหลัง ':'", () => {
  assert.equal(sensitiveFieldLabel("เปิดดูความลับ: os_product_key"), "os_product_key");
});

test("sensitiveFieldLabel: ไม่มี ':' → คืน summary", () => {
  assert.equal(sensitiveFieldLabel("เปิดดูรหัสล็อกอินอุปกรณ์เครือข่าย"), "เปิดดูรหัสล็อกอินอุปกรณ์เครือข่าย");
});

test("sensitiveFieldLabel: null → '—'", () => {
  assert.equal(sensitiveFieldLabel(null), "—");
});
```

- [ ] **Step 2: Run test to verify it fails** — Run: `npm test` — Expected: FAIL (cannot find `./fiscal`).

- [ ] **Step 3: Implement** — `src/lib/compliance/fiscal.ts`:

```ts
/** ช่วงวันที่ของปีงบ (พ.ศ.) — ไทยเริ่ม 1 ต.ค.; คืน [start, endExclusive) */
export function fiscalYearRange(fyBE: number): { start: Date; endExclusive: Date } {
  const greg = fyBE - 543; // ปี ค.ศ. ที่ปีงบสิ้นสุด (30 ก.ย. ปีนี้)
  return {
    start: new Date(greg - 1, 9, 1),        // 1 ต.ค. ปีก่อน
    endExclusive: new Date(greg, 9, 1),     // 1 ต.ค. ปีนี้ (ไม่รวม)
  };
}

const SENSITIVE_PREFIXES = ["เปิดดูความลับ", "เปิดดูรหัส"];

/** true ถ้า summary เป็นการเปิดข้อมูลอ่อนไหว (ตาม marker ใน secrets.ts) */
export function isSensitiveViewSummary(summary: string | null): boolean {
  if (!summary) return false;
  return SENSITIVE_PREFIXES.some((p) => summary.startsWith(p));
}

/** ชื่อข้อมูลที่เปิด — ข้อความหลัง ":" ถ้ามี ไม่งั้นคืน summary; null → "—" */
export function sensitiveFieldLabel(summary: string | null): string {
  if (!summary) return "—";
  const idx = summary.indexOf(":");
  return idx >= 0 ? summary.slice(idx + 1).trim() : summary;
}
```

- [ ] **Step 4: Run tests to verify they pass** — Run: `npm test` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/compliance/fiscal.ts src/lib/compliance/fiscal.test.ts
git commit -m "feat(compliance): fiscal-year range + sensitive-access helpers with tests

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 2: Server aggregation (report.ts)

**Files:**
- Create: `src/lib/compliance/report.ts`

**Interfaces consumed:** `prisma` from `@/lib/prisma`; `fiscalYearRange`, `isSensitiveViewSummary`, `sensitiveFieldLabel` from `./fiscal`.

**Interfaces produced:** types below + `getComplianceReport(fyBE: number): Promise<ComplianceReport>`.

- [ ] **Step 1: Implement** — `src/lib/compliance/report.ts`:

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { fiscalYearRange, isSensitiveViewSummary, sensitiveFieldLabel } from "./fiscal";

export type InspectionCoverage = {
  total: number; inspected: number; coveragePct: number;
  notInspected: { assetId: string; label: string; href: string }[];
  notInspectedTotal: number;
};
export type SensitiveAccessRow = { ts: string; byEmail: string | null; entityRef: string | null; field: string };
export type ChangeAccountability = {
  byAction: { action: string; count: number }[];
  topUsers: { byEmail: string | null; count: number }[];
};
export type ComplianceReport = {
  fyBE: number;
  inspection: InspectionCoverage;
  sensitive: SensitiveAccessRow[];
  change: ChangeAccountability;
  ok: boolean; error?: string;
};

const IN_SERVICE = { in: ["active", "spare"] as const };

export async function getComplianceReport(fyBE: number): Promise<ComplianceReport> {
  try {
    const { start, endExclusive } = fiscalYearRange(fyBE);

    const [total, inspectedRows, notInspectedRows, notInspectedTotal, viewRows, changeByAction, changeByUser] = await Promise.all([
      prisma.asset.count({ where: { status: IN_SERVICE } }),
      // เครื่อง active/spare ที่มี inspection ปีนี้ (นับ)
      prisma.asset.count({ where: { status: IN_SERVICE, inspections: { some: { fiscalYear: fyBE } } } }),
      // เครื่อง active/spare ที่ยังไม่ตรวจปีนี้ (list จำกัด)
      prisma.asset.findMany({
        where: { status: IN_SERVICE, inspections: { none: { fiscalYear: fyBE } } },
        select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } },
        orderBy: { assetId: "asc" }, take: 500,
      }),
      prisma.asset.count({ where: { status: IN_SERVICE, inspections: { none: { fiscalYear: fyBE } } } }),
      // การเปิดดู (view) ในช่วงปีงบ — กรอง sensitive marker ใน JS
      prisma.auditLog.findMany({
        where: { action: "view", createdAt: { gte: start, lt: endExclusive } },
        select: { createdAt: true, byEmail: true, entityRef: true, summary: true },
        orderBy: { createdAt: "desc" }, take: 1000,
      }),
      // นับการเปลี่ยนแปลงแยก action (ไม่รวม view)
      prisma.auditLog.groupBy({
        by: ["action"],
        where: { action: { in: ["create", "update", "delete"] }, createdAt: { gte: start, lt: endExclusive } },
        _count: { action: true },
      }),
      // top users (create/update/delete)
      prisma.auditLog.groupBy({
        by: ["byEmail"],
        where: { action: { in: ["create", "update", "delete"] }, createdAt: { gte: start, lt: endExclusive } },
        _count: { byEmail: true },
      }),
    ]);

    const coveragePct = total > 0 ? Math.round((inspectedRows / total) * 100) : 0;

    const inspection: InspectionCoverage = {
      total, inspected: inspectedRows, coveragePct,
      notInspected: notInspectedRows.map((a) => ({
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
        href: `/assets/item/${a.assetId}`,
      })),
      notInspectedTotal,
    };

    const sensitive: SensitiveAccessRow[] = viewRows
      .filter((r) => isSensitiveViewSummary(r.summary))
      .map((r) => ({ ts: r.createdAt.toISOString(), byEmail: r.byEmail, entityRef: r.entityRef, field: sensitiveFieldLabel(r.summary) }));

    const change: ChangeAccountability = {
      byAction: changeByAction.map((c) => ({ action: c.action, count: c._count.action })),
      topUsers: changeByUser
        .map((c) => ({ byEmail: c.byEmail, count: c._count.byEmail }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
    };

    return { fyBE, inspection, sensitive, change, ok: true };
  } catch (e) {
    return {
      fyBE,
      inspection: { total: 0, inspected: 0, coveragePct: 0, notInspected: [], notInspectedTotal: 0 },
      sensitive: [], change: { byAction: [], topUsers: [] }, ok: false, error: (e as Error).message,
    };
  }
}
```

- [ ] **Step 2: Typecheck** — Run: `npx tsc --noEmit` — Expected: 0 errors from `report.ts`. If a Prisma `groupBy`/relation-filter (`inspections: { some/none }`) type differs, adjust to the generated client (relation name is `inspections`, verified in schema).

- [ ] **Step 3: Commit**

```bash
git add src/lib/compliance/report.ts
git commit -m "feat(compliance): server aggregation — inspection coverage, sensitive access, change accountability

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: Page + components (fy selector, 3 sections, CSV)

**Files:**
- Create: `src/components/compliance/fy-selector.tsx`
- Create: `src/components/compliance/compliance-sections.tsx`
- Create: `src/app/(main)/reports/compliance/page.tsx`

**Interfaces consumed:** `getComplianceReport`, `ComplianceReport` from `@/lib/compliance/report`; `requireAdmin` from `@/lib/actions/_session`; `currentFiscalYearBE` from `@/lib/utils`; `downloadCsv` from `@/lib/export/csv`; `TopBar`; `Card`.

- [ ] **Step 1: Create the fiscal-year selector** — `src/components/compliance/fy-selector.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";

export function FySelector({ value, years }: { value: number; years: number[] }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">ปีงบ</span>
      <select
        value={value}
        onChange={(e) => router.push(`/reports/compliance?fy=${e.target.value}`)}
        className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
  );
}
```

- [ ] **Step 2: Create the sections component** — `src/components/compliance/compliance-sections.tsx`:

```tsx
"use client";

import { Card } from "@/components/ui/card";
import { Download, ExternalLink, ShieldCheck } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { ComplianceReport } from "@/lib/compliance/report";

const ACTION_TH: Record<string, string> = { create: "เพิ่ม", update: "แก้ไข", delete: "ลบ" };
const fmtTs = (iso: string) => new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

function band(pct: number): { cls: string; label: string } {
  if (pct >= 90) return { cls: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10", label: "ครบถ้วนดี" };
  if (pct >= 70) return { cls: "text-amber-400 border-amber-500/30 bg-amber-500/10", label: "ควรเร่งตรวจ" };
  return { cls: "text-red-400 border-red-500/30 bg-red-500/10", label: "ต่ำกว่าเกณฑ์" };
}

export function ComplianceSections({ report }: { report: ComplianceReport }) {
  const b = band(report.inspection.coveragePct);

  function exportInspection() {
    downloadCsv(`compliance-notinspected-fy${report.fyBE}`, ["asset_id", "อุปกรณ์"], report.inspection.notInspected.map((r) => [r.assetId, r.label]));
  }
  function exportSensitive() {
    downloadCsv(`compliance-sensitive-fy${report.fyBE}`, ["เวลา", "ผู้ใช้", "อุปกรณ์", "ข้อมูลที่เปิด"], report.sensitive.map((r) => [fmtTs(r.ts), r.byEmail ?? "", r.entityRef ?? "", r.field]));
  }
  function exportChange() {
    downloadCsv(`compliance-topusers-fy${report.fyBE}`, ["ผู้ใช้", "จำนวนการเปลี่ยนแปลง"], report.change.topUsers.map((r) => [r.byEmail ?? "(ไม่ระบุ)", r.count]));
  }

  return (
    <div className="space-y-7">
      {/* 1 — Inspection coverage */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">การตรวจประจำปี (Inspection Coverage)</h2>
        <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
          <Card className={`flex flex-col items-center justify-center rounded-[22px] border p-6 ${b.cls}`}>
            <ShieldCheck className="mb-1 h-5 w-5" aria-hidden />
            <span className="font-manrope text-4xl font-bold tabular-nums">{report.inspection.coveragePct}%</span>
            <span className="mt-1 text-xs font-semibold">ตรวจแล้ว · {b.label}</span>
            <span className="mt-0.5 text-2xs text-muted-foreground tabular-nums">{report.inspection.inspected}/{report.inspection.total} เครื่อง</span>
          </Card>
          <Card className="rounded-[22px] p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">ยังไม่ตรวจ ({report.inspection.notInspectedTotal.toLocaleString()})</p>
              {report.inspection.notInspected.length > 0 && (
                <button onClick={exportInspection} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download className="h-3.5 w-3.5" aria-hidden /> Export CSV</button>
              )}
            </div>
            {report.inspection.notInspected.length === 0 ? (
              <p className="text-sm text-emerald-400">ตรวจครบทุกเครื่องแล้ว 🎉</p>
            ) : (
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {report.inspection.notInspected.map((r) => (
                      <tr key={r.assetId} className="border-b border-border/50">
                        <td className="py-2 pr-3 text-foreground">{r.label}</td>
                        <td className="py-2 text-right"><a href={r.href} className="inline-flex items-center gap-1 text-primary hover:underline">เปิด <ExternalLink className="h-3 w-3" aria-hidden /></a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </section>

      {/* 2 — Sensitive access */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">การเข้าถึงข้อมูลอ่อนไหว (Sensitive Access)</h2>
          {report.sensitive.length > 0 && (
            <button onClick={exportSensitive} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download className="h-3.5 w-3.5" aria-hidden /> Export CSV</button>
          )}
        </div>
        <Card className="rounded-[22px] p-5">
          {report.sensitive.length === 0 ? (
            <p className="text-sm text-muted-foreground">ไม่มีการเปิดข้อมูลอ่อนไหวในปีงบนี้</p>
          ) : (
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">เวลา</th>
                    <th className="py-2 pr-3 font-medium">ผู้ใช้</th>
                    <th className="py-2 pr-3 font-medium">อุปกรณ์</th>
                    <th className="py-2 font-medium">ข้อมูลที่เปิด</th>
                  </tr>
                </thead>
                <tbody>
                  {report.sensitive.map((r, i) => (
                    <tr key={`${r.ts}-${i}`} className="border-b border-border/50">
                      <td className="py-2 pr-3 tabular-nums text-muted-foreground">{fmtTs(r.ts)}</td>
                      <td className="py-2 pr-3 text-foreground">{r.byEmail ?? "—"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{r.entityRef ?? "—"}</td>
                      <td className="py-2 text-foreground">{r.field}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>

      {/* 3 — Change accountability */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ความรับผิดชอบการเปลี่ยนแปลง (Change Accountability)</h2>
          {report.change.topUsers.length > 0 && (
            <button onClick={exportChange} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download className="h-3.5 w-3.5" aria-hidden /> Export CSV</button>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {["create", "update", "delete"].map((a) => {
            const n = report.change.byAction.find((x) => x.action === a)?.count ?? 0;
            return (
              <Card key={a} className="rounded-[22px] p-5">
                <p className="text-xs text-muted-foreground">{ACTION_TH[a]}</p>
                <p className="font-manrope text-2xl font-bold tabular-nums text-foreground">{n.toLocaleString()}</p>
              </Card>
            );
          })}
        </div>
        {report.change.topUsers.length > 0 && (
          <Card className="rounded-[22px] p-5">
            <p className="mb-2 text-sm font-medium text-foreground">ผู้ใช้ที่เปลี่ยนแปลงมากสุด</p>
            <table className="w-full text-sm">
              <tbody>
                {report.change.topUsers.map((u, i) => (
                  <tr key={`${u.byEmail ?? "n"}-${i}`} className="border-b border-border/50">
                    <td className="py-2 pr-3 text-foreground">{u.byEmail ?? "(ไม่ระบุ)"}</td>
                    <td className="py-2 text-right tabular-nums text-muted-foreground">{u.count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>
    </div>
  );
}
```

- [ ] **Step 3: Create the page** — `src/app/(main)/reports/compliance/page.tsx`:

```tsx
export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/actions/_session";
import { currentFiscalYearBE } from "@/lib/utils";
import { getComplianceReport } from "@/lib/compliance/report";
import { FySelector } from "@/components/compliance/fy-selector";
import { ComplianceSections } from "@/components/compliance/compliance-sections";

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ fy?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const currentBE = currentFiscalYearBE(new Date());
  const parsed = Number(sp.fy);
  const fyBE = Number.isFinite(parsed) && parsed >= currentBE - 10 && parsed <= currentBE ? parsed : currentBE;
  const years = Array.from({ length: 6 }, (_, i) => currentBE - i);

  const report = await getComplianceReport(fyBE);

  return (
    <div className="flex flex-col">
      <TopBar title="ตรวจสอบ & ISO Compliance" subtitle="การตรวจประจำปี · การเข้าถึงข้อมูลอ่อนไหว · ความรับผิดชอบการเปลี่ยนแปลง" />
      <div className="flex-1 space-y-6 p-6">
        <FySelector value={fyBE} years={years} />
        {!report.ok ? (
          <Card className="rounded-[22px] p-5 text-sm text-red-400">โหลดรายงานไม่สำเร็จ: {report.error}</Card>
        ) : (
          <ComplianceSections report={report} />
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Typecheck** — Run: `npx tsc --noEmit` — Expected: 0 new errors. Next 15 `searchParams` is a Promise (awaited) — matches other pages; if the repo's pages type it synchronously, match the existing convention (grep an existing page that uses `searchParams`).

- [ ] **Step 5: Commit**

```bash
git add src/components/compliance/ src/app/\(main\)/reports/compliance/
git commit -m "feat(compliance): /reports/compliance page — fy selector + 3 sections + CSV export

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: Nav link

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Add report link** — In the "รายงาน" group `items` array, add (import `ShieldCheck` — already imported in sidebar per existing icons; if not, add it to the `lucide-react` import):

```tsx
{ href: "/reports/compliance", label: "ตรวจสอบ & ISO", icon: ShieldCheck },
```

- [ ] **Step 2: Typecheck + verify** — Run: `npx tsc --noEmit` (0 errors). Sidebar shows the link; `/reports/compliance` active-highlights. (`ShieldCheck` is already used elsewhere in sidebar for access-control — confirm it's in the import; if it is, no import change needed.)

- [ ] **Step 3: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(compliance): sidebar link for ISO/audit report

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage:**
- Pure fiscal/sensitive helpers + tests → Task 1. ✓
- Server aggregation (3 sections) → Task 2. ✓
- Page: fy selector (deep-link) + 3 sections + CSV + admin gate + error state → Task 3. ✓
- Nav → Task 4. ✓
- No migration → Global Constraints; verify `git diff` prisma/ empty at end. ✓
- Unit tests for pure logic → Task 1. ✓

**Placeholder scan:** none — full code in every step.

**Type consistency:** `ComplianceReport`/`InspectionCoverage`/`SensitiveAccessRow`/`ChangeAccountability` defined in Task 2 and consumed unchanged in Task 3; `fiscalYearRange`/`isSensitiveViewSummary`/`sensitiveFieldLabel` defined Task 1, consumed Task 2. `getComplianceReport(fyBE)` signature identical across Tasks 2, 3.

**Notes for implementer:**
- Before Task 3, grep an existing `(main)` page using `searchParams` to match the Promise-vs-sync convention for this Next version.
- Before Task 4, confirm `ShieldCheck` is already in sidebar's `lucide-react` import (it is used for access-control nav) — avoid a duplicate import.
