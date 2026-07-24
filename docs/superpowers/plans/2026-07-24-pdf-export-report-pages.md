# PDF Export for Report Pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add a standard "ดาวน์โหลด PDF" button (reusing the existing react-pdf `ReportSpec` system) to 4 report pages — `/health`, `/reports/lifecycle`, `/reports/compliance`, `/reports/acquisitions` — one PDF file per page.

**Architecture:** `ReportSpec` is plain serializable data. Pure builder functions map each page's report data → `ReportSpec`; a small lazy-loading client `PdfExportButton` renders and downloads it (react-pdf loads only on click). `ReportSpec` gains an optional `tables?: TableBlock[]` (backward-compatible) so multi-section reports (compliance) fit one file.

**Tech Stack:** Next.js 15, React, `@react-pdf/renderer` (already installed, CSP already allows `wasm-unsafe-eval`), TypeScript, `node:test` + `tsx`.

## Global Constraints

- **NO Prisma migration / no schema edit.** Read/format only.
- **Backward compatibility:** the existing `ReportSpec.table` field and all current callers (`report-toolbar.tsx`, `reports/maintenance`, `stock/report`, `reports/repair-requests`, `reports/builder`, `software/compliance`) must keep working unchanged. `tables?` is additive.
- **Test runner:** `npm test` = `tsx --test src/**/*.test.ts`; `node:test` + `assert/strict`; no DB / no react-pdf render in unit tests (test the builders' output objects, not PDF rendering).
- **Existing PDF API (verified):** `report-document.tsx` exports `ReportSpec`, `ReportDocument`, `generateReportPdf`, `downloadReportPdf(spec, filename)`, `printReportPdf`. `ReportSpec` = `{ title; org?; generatedAt?; filterSummary?; kpis?: {label,value}[]; barGroups?: {heading, items:{name,count}[]}[]; table?: {heading?, columns:string[], rows:string[][], colFlex?:number[]} }`.
- **Lazy import pattern (verified in `report-toolbar.tsx`):** `const { downloadReportPdf } = await import("@/lib/export/report-document");` inside the click handler, with a loading state and try/catch → `alert`.
- **CRITICAL for subagents — shared git workspace:** never run `git checkout`/`switch`/`branch`/`reset`/`stash`/`clean`. Allowed: `git add <files>`, `git commit`, `git log`, `git status`, `git diff`. Commit trailer: `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.

---

## File Structure

**Create:**
- `src/components/reports/pdf-export-button.tsx` — `"use client"` lazy PDF button.
- `src/lib/export/report-specs.ts` — `buildHealthSpec`, `buildLifecycleSpec`, `buildComplianceSpec`, `buildAcquisitionsSpec`.
- `src/lib/export/report-specs.test.ts`

**Modify:**
- `src/lib/export/report-document.tsx` — add `tables?: TableBlock[]` + render.
- `src/app/(main)/health/page.tsx` — build spec + button.
- `src/app/(main)/reports/lifecycle/page.tsx` — build spec + button.
- `src/app/(main)/reports/compliance/page.tsx` — build spec + button.
- `src/app/(main)/reports/acquisitions/acquisitions-report.tsx` — build spec + button (client, filter-aware).

---

## Task 1: Extend ReportSpec (multi-table) + PdfExportButton

**Files:**
- Modify: `src/lib/export/report-document.tsx`
- Create: `src/components/reports/pdf-export-button.tsx`

**Interfaces produced:**
- `ReportSpec` gains `tables?: TableBlock[]` where `TableBlock = { heading?: string; columns: string[]; rows: string[][]; colFlex?: number[] }`.
- `PdfExportButton({ spec, name, label }: { spec: ReportSpec; name: string; label?: string })`.

- [ ] **Step 1: Add `tables` to the type** — In `src/lib/export/report-document.tsx`, extract a `TableBlock` type and add `tables`. Change the `ReportSpec` type's table area to:

```ts
export type TableBlock = { heading?: string; columns: string[]; rows: string[][]; colFlex?: number[] };
```
and inside `ReportSpec` add after the existing `table?: {...}` line:
```ts
  /** ตารางหลายชุด (สำหรับรายงานหลายส่วน) — render ต่อจาก table เดิม */
  tables?: TableBlock[];
```
(Keep the existing inline `table?: {...}` as-is.)

- [ ] **Step 2: Render `tables`** — In `ReportDocument`, refactor the single-table JSX into a reusable local component and render both `table` and each of `tables`. Add this local component above `ReportDocument`:

```tsx
function TableBlockView({ block, flexFallback }: { block: TableBlock; flexFallback?: number[] }) {
  const flex = block.colFlex ?? flexFallback ?? block.columns.map(() => 1);
  return (
    <>
      <Text style={s.sectionTitle}>{block.heading ?? "รายการ"}</Text>
      <View style={s.table}>
        <View style={s.tHead} fixed>
          {block.columns.map((c, i) => (
            <Text key={i} style={[s.th, { flex: flex[i] ?? 1 }]}>{c}</Text>
          ))}
        </View>
        {block.rows.map((row, ri) => (
          <View key={ri} style={[s.tRow, ri % 2 === 1 ? { backgroundColor: ZEBRA } : {}]} wrap={false}>
            {row.map((cell, ci) => (
              <Text key={ci} style={[s.td, { flex: flex[ci] ?? 1 }]}>{cell}</Text>
            ))}
          </View>
        ))}
      </View>
    </>
  );
}
```

Then replace the existing `{spec.table ? (...) : null}` block in `ReportDocument` with:

```tsx
        {spec.table ? <TableBlockView block={spec.table} /> : null}
        {spec.tables?.map((t, i) => (
          <View key={i} style={{ marginTop: i === 0 && !spec.table ? 0 : 12 }}>
            <TableBlockView block={t} />
          </View>
        ))}
```

- [ ] **Step 3: Create the button** — `src/components/reports/pdf-export-button.tsx`:

```tsx
"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import type { ReportSpec } from "@/lib/export/report-document";

export function PdfExportButton({ spec, name, label }: { spec: ReportSpec; name: string; label?: string }) {
  const [loading, setLoading] = useState(false);
  async function onExport() {
    setLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf(spec, name.endsWith(".pdf") ? name : `${name}.pdf`);
    } catch (e) {
      console.error("report pdf failed", e);
      alert("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <button
      onClick={onExport}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <FileText className="h-3.5 w-3.5" aria-hidden /> {loading ? "กำลังสร้าง…" : (label ?? "ดาวน์โหลด PDF")}
    </button>
  );
}
```

- [ ] **Step 4: Typecheck** — Run: `npx tsc --noEmit` — Expected: 0 errors; existing `table` callers unaffected.

- [ ] **Step 5: Commit**

```bash
git add src/lib/export/report-document.tsx src/components/reports/pdf-export-button.tsx
git commit -m "feat(pdf): multi-table ReportSpec + reusable PdfExportButton

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 2: Spec builders (pure, with tests)

**Files:**
- Create: `src/lib/export/report-specs.ts`
- Test: `src/lib/export/report-specs.test.ts`

**Interfaces consumed:** `ReportSpec` (type) from `./report-document`; `import type` the report types where needed.

**Interfaces produced:**
- `buildHealthSpec(input: HealthSpecInput): ReportSpec`
- `buildLifecycleSpec(report: LifecycleReport, opts?: { generatedAt?: string }): ReportSpec`
- `buildComplianceSpec(report: ComplianceReport, opts?: { generatedAt?: string }): ReportSpec`
- `buildAcquisitionsSpec(input: AcquisitionsSpecInput): ReportSpec`

- [ ] **Step 1: Write the failing test** — `src/lib/export/report-specs.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHealthSpec, buildLifecycleSpec, buildComplianceSpec, buildAcquisitionsSpec } from "./report-specs";

test("health spec: 4 KPIs + flat issue table", () => {
  const spec = buildHealthSpec({
    score: 92, counts: { critical: 1, warning: 2, info: 0 },
    groups: [
      { severity: "critical", title: "Serial ซ้ำ", issues: [{ label: "A1 · PC", detail: "ซ้ำกับ A2" }] },
      { severity: "warning", title: "ไม่มี Serial", issues: [{ label: "B1", detail: "-" }, { label: "B2", detail: "-" }] },
    ],
  });
  assert.equal(spec.kpis?.length, 4);
  assert.equal(spec.kpis?.[0].value, "92%");
  assert.deepEqual(spec.table?.columns, ["ระดับ", "กฎ", "อุปกรณ์", "รายละเอียด"]);
  assert.equal(spec.table?.rows.length, 3); // 1 + 2 issues
  assert.equal(spec.table?.rows[0][1], "Serial ซ้ำ");
});

test("lifecycle spec: KPIs + forecast bars + row table", () => {
  const spec = buildLifecycleSpec({
    rows: [{ assetId: "A1", label: "A1 · PC", categoryCode: "01", categoryNameTh: "คอม", ageYears: 2, usefulLifeYears: 5, purchasePrice: 20000, bookValue: 12000, repairCostTotal: 500, tco: 20500, replacementFiscalYearBE: 2572, href: "/assets/item/A1" }],
    forecastByYear: [{ fiscalYearBE: 2572, count: 3, estimatedCost: 60000 }],
    totals: { assetCount: 1, totalBookValue: 12000, totalTco: 20500 }, ok: true,
  });
  assert.equal(spec.kpis?.length, 3);
  assert.equal(spec.barGroups?.[0].items[0].name, "2572");
  assert.equal(spec.barGroups?.[0].items[0].count, 3);
  assert.equal(spec.table?.rows.length, 1);
  assert.equal(spec.table?.rows[0][0], "A1 · PC");
});

test("compliance spec: KPIs + topUsers bars + 2 tables", () => {
  const spec = buildComplianceSpec({
    fyBE: 2569,
    inspection: { total: 10, inspected: 8, coveragePct: 80, notInspected: [{ assetId: "A1", label: "A1 · PC", href: "#" }], notInspectedTotal: 2 },
    sensitive: [{ ts: "2026-03-01T10:00:00.000Z", byEmail: "u@x.com", entityRef: "A1 · PC", field: "os_product_key" }],
    sensitiveTruncated: false,
    change: { byAction: [{ action: "create", count: 5 }, { action: "update", count: 3 }, { action: "delete", count: 1 }], topUsers: [{ byEmail: "u@x.com", count: 9 }] },
    ok: true,
  });
  assert.equal(spec.filterSummary, "ปีงบ 2569");
  assert.equal(spec.kpis?.[0].value, "80%");
  assert.equal(spec.tables?.length, 2);
  assert.deepEqual(spec.tables?.[1].columns, ["เวลา", "ผู้ใช้", "อุปกรณ์", "ข้อมูล"]);
  assert.equal(spec.tables?.[0].rows.length, 1);
  assert.equal(spec.barGroups?.[0].items[0].count, 9);
});

test("compliance spec: missing action counts default to 0", () => {
  const spec = buildComplianceSpec({
    fyBE: 2569,
    inspection: { total: 0, inspected: 0, coveragePct: 0, notInspected: [], notInspectedTotal: 0 },
    sensitive: [], sensitiveTruncated: false,
    change: { byAction: [], topUsers: [] }, ok: true,
  });
  // create/update/delete KPIs present and 0
  assert.equal(spec.kpis?.find((k) => k.label === "เพิ่ม")?.value, "0");
});

test("acquisitions spec: KPIs + table reflects passed rows", () => {
  const spec = buildAcquisitionsSpec({
    rows: [{ assetId: "A1", name: "PC", categoryLabel: "คอม", sourceLabel: "ซื้อ", dateDisplay: "1 ม.ค. 2569", price: 20000 }],
    totalCount: 1, totalValue: 20000, filterLabel: "ปี 2569",
  });
  assert.equal(spec.filterSummary, "ปี 2569");
  assert.equal(spec.kpis?.length, 2);
  assert.deepEqual(spec.table?.columns, ["Asset ID", "ชื่อ/รุ่น", "หมวด", "วิธีได้มา", "วันที่รับเข้า", "ราคา"]);
  assert.equal(spec.table?.rows[0][0], "A1");
});
```

- [ ] **Step 2: Run test to verify it fails** — Run: `npm test` — Expected: FAIL (cannot find `./report-specs`).

- [ ] **Step 3: Implement** — `src/lib/export/report-specs.ts`:

```ts
import type { ReportSpec } from "./report-document";
import type { LifecycleReport } from "@/lib/lifecycle/report";
import type { ComplianceReport } from "@/lib/compliance/report";

const ORG = "SEMed";
const num = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });
const fmtTs = (iso: string) => new Intl.DateTimeFormat("th-TH", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

const SEV_TH: Record<string, string> = { critical: "รุนแรง", warning: "เตือน", info: "ข้อมูล" };

export type HealthSpecInput = {
  score: number;
  counts: { critical: number; warning: number; info: number };
  groups: { severity: "critical" | "warning" | "info"; title: string; issues: { label: string; detail: string }[] }[];
  generatedAt?: string;
};

export function buildHealthSpec(input: HealthSpecInput): ReportSpec {
  return {
    title: "รายงานสุขภาพข้อมูล (Data Quality)",
    org: ORG,
    generatedAt: input.generatedAt,
    kpis: [
      { label: "Health Score", value: `${input.score}%` },
      { label: "รุนแรง (Critical)", value: num(input.counts.critical) },
      { label: "เตือน (Warning)", value: num(input.counts.warning) },
      { label: "ควรเก็บให้ครบ (Info)", value: num(input.counts.info) },
    ],
    table: {
      heading: "รายการที่ต้องแก้",
      columns: ["ระดับ", "กฎ", "อุปกรณ์", "รายละเอียด"],
      colFlex: [1, 2.5, 2.5, 3.5],
      rows: input.groups.flatMap((g) => g.issues.map((i) => [SEV_TH[g.severity] ?? g.severity, g.title, i.label, i.detail])),
    },
  };
}

export function buildLifecycleSpec(report: LifecycleReport, opts?: { generatedAt?: string }): ReportSpec {
  return {
    title: "รายงานค่าเสื่อม & แผนเปลี่ยนเครื่อง",
    org: ORG,
    generatedAt: opts?.generatedAt,
    kpis: [
      { label: "จำนวนเครื่อง", value: num(report.totals.assetCount) },
      { label: "มูลค่าคงเหลือรวม", value: num(report.totals.totalBookValue) },
      { label: "TCO รวม", value: num(report.totals.totalTco) },
    ],
    barGroups: [{
      heading: "แผนเปลี่ยนเครื่องต่อปีงบ",
      items: report.forecastByYear.map((f) => ({ name: String(f.fiscalYearBE), count: f.count })),
    }],
    table: {
      heading: "รายเครื่อง",
      columns: ["อุปกรณ์", "อายุ/ใช้งาน", "มูลค่าคงเหลือ", "ค่าซ่อมสะสม", "TCO", "เปลี่ยนปีงบ"],
      colFlex: [3, 1.2, 1.4, 1.4, 1.4, 1.1],
      rows: report.rows.map((r) => [
        r.label,
        `${r.ageYears == null ? "-" : r.ageYears.toFixed(1)}/${r.usefulLifeYears}`,
        num(r.bookValue), num(r.repairCostTotal), num(r.tco),
        r.replacementFiscalYearBE?.toString() ?? "-",
      ]),
    },
  };
}

export function buildComplianceSpec(report: ComplianceReport, opts?: { generatedAt?: string }): ReportSpec {
  const cnt = (a: string) => report.change.byAction.find((x) => x.action === a)?.count ?? 0;
  return {
    title: "รายงานตรวจสอบ & ISO Compliance",
    org: ORG,
    generatedAt: opts?.generatedAt,
    filterSummary: `ปีงบ ${report.fyBE}`,
    kpis: [
      { label: "การตรวจประจำปี", value: `${report.inspection.coveragePct}%` },
      { label: "เพิ่ม", value: num(cnt("create")) },
      { label: "แก้ไข", value: num(cnt("update")) },
      { label: "ลบ", value: num(cnt("delete")) },
    ],
    barGroups: [{
      heading: "ผู้ใช้ที่เปลี่ยนแปลงมากสุด",
      items: report.change.topUsers.map((u) => ({ name: u.byEmail ?? "(ไม่ระบุ)", count: u.count })),
    }],
    tables: [
      {
        heading: `ยังไม่ตรวจ (${report.inspection.notInspectedTotal})`,
        columns: ["Asset ID", "อุปกรณ์"], colFlex: [1, 3],
        rows: report.inspection.notInspected.map((r) => [r.assetId, r.label]),
      },
      {
        heading: "การเข้าถึงข้อมูลอ่อนไหว",
        columns: ["เวลา", "ผู้ใช้", "อุปกรณ์", "ข้อมูล"], colFlex: [1.6, 2, 2, 1.6],
        rows: report.sensitive.map((r) => [fmtTs(r.ts), r.byEmail ?? "-", r.entityRef ?? "-", r.field]),
      },
    ],
  };
}

export type AcquisitionsSpecInput = {
  rows: { assetId: string; name: string; categoryLabel: string; sourceLabel: string; dateDisplay: string; price: number | null }[];
  totalCount: number; totalValue: number; filterLabel: string; generatedAt?: string;
};

export function buildAcquisitionsSpec(input: AcquisitionsSpecInput): ReportSpec {
  return {
    title: "รายงานครุภัณฑ์รับเข้า",
    org: ORG,
    generatedAt: input.generatedAt,
    filterSummary: input.filterLabel,
    kpis: [
      { label: "จำนวนรับเข้า", value: `${num(input.totalCount)} ตัว` },
      { label: "มูลค่ารวม", value: num(input.totalValue) },
    ],
    table: {
      heading: "รายการ",
      columns: ["Asset ID", "ชื่อ/รุ่น", "หมวด", "วิธีได้มา", "วันที่รับเข้า", "ราคา"],
      colFlex: [1.2, 2.5, 1.5, 1.5, 1.3, 1.1],
      rows: input.rows.map((r) => [r.assetId, r.name || "-", r.categoryLabel, r.sourceLabel, r.dateDisplay, r.price != null ? num(r.price) : "-"]),
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass** — Run: `npm test` — Expected: PASS (6 report-specs tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/export/report-specs.ts src/lib/export/report-specs.test.ts
git commit -m "feat(pdf): pure ReportSpec builders for 4 report pages with tests

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: Wire PDF button into the 3 new server pages

**Files:**
- Modify: `src/app/(main)/health/page.tsx`
- Modify: `src/app/(main)/reports/lifecycle/page.tsx`
- Modify: `src/app/(main)/reports/compliance/page.tsx`

**Interfaces consumed:** `buildHealthSpec`/`buildLifecycleSpec`/`buildComplianceSpec` from `@/lib/export/report-specs`; `PdfExportButton` from `@/components/reports/pdf-export-button`.

Shared helper for each page — a generated-at string:
```ts
const generatedAt = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date());
```

- [ ] **Step 1: Health page** — In `src/app/(main)/health/page.tsx`, add imports:

```tsx
import { buildHealthSpec } from "@/lib/export/report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
```

After `const band = scoreBand(report.score);` (and after `groups` is computed), build the spec (reuse the already-computed `groups` array which has `{severity, title, issues}` per rule — note `groups` items already carry `severity`, `title`, and `issues`):

```tsx
  const pdfSpec = buildHealthSpec({
    score: report.score,
    counts: report.counts,
    groups: groups.filter((g) => g.ok).map((g) => ({ severity: g.severity, title: g.title, issues: g.issues })),
    generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date()),
  });
```

Then render the button next to the summary — replace the `<HealthSummary .../>` line with a wrapper that puts the button on the right:

```tsx
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1"><HealthSummary score={report.score} band={band} counts={report.counts} /></div>
          <PdfExportButton spec={pdfSpec} name={`health-report`} />
        </div>
```

(If `HealthSummary` already fills width, keeping it inside a flex child with `min-w-0` is fine.)

- [ ] **Step 2: Lifecycle page** — In `src/app/(main)/reports/lifecycle/page.tsx`, add imports:

```tsx
import { buildLifecycleSpec } from "@/lib/export/report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
```

In the `report.ok` branch, build the spec after `const report = await getLifecycleReport();`:

```tsx
  const pdfSpec = report.ok ? buildLifecycleSpec(report, { generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date()) }) : null;
```

Add the button in the header area — put it just inside the top of the content, e.g. right after `<TopBar .../>`'s content block. Inside the `<div className="flex-1 space-y-7 p-6">`, as the first child add:

```tsx
        {pdfSpec && (
          <div className="flex justify-end"><PdfExportButton spec={pdfSpec} name="lifecycle-report" /></div>
        )}
```

- [ ] **Step 3: Compliance page** — In `src/app/(main)/reports/compliance/page.tsx`, add imports:

```tsx
import { buildComplianceSpec } from "@/lib/export/report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
```

After `const report = await getComplianceReport(fyBE);` build:

```tsx
  const pdfSpec = report.ok ? buildComplianceSpec(report, { generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date()) }) : null;
```

Place the button next to the `<FySelector .../>` — change the FySelector line to a flex row:

```tsx
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FySelector value={fyBE} years={years} />
          {pdfSpec && <PdfExportButton spec={pdfSpec} name={`compliance-fy${fyBE}`} />}
        </div>
```

- [ ] **Step 4: Typecheck** — Run: `npx tsc --noEmit` — Expected: 0 errors. Confirm `groups` in health page has fields `ok`, `severity`, `title`, `issues` (it is `RuleGroupData[]` — verify the shape; `issues` is `{assetId?,label,detail,href}[]`, assignable to the builder's `{label,detail}[]`).

- [ ] **Step 5: Commit**

```bash
git add src/app/\(main\)/health/page.tsx src/app/\(main\)/reports/lifecycle/page.tsx src/app/\(main\)/reports/compliance/page.tsx
git commit -m "feat(pdf): PDF export button on health, lifecycle, compliance pages

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: Wire PDF button into acquisitions (client, filter-aware)

**Files:**
- Modify: `src/app/(main)/reports/acquisitions/acquisitions-report.tsx`

**Interfaces consumed:** `buildAcquisitionsSpec` from `@/lib/export/report-specs`; `downloadReportPdf` (lazy).

- [ ] **Step 1: Add PDF export** — In `src/app/(main)/reports/acquisitions/acquisitions-report.tsx`:

1. Add imports at top:
```tsx
import { FileText } from "lucide-react";
import { buildAcquisitionsSpec } from "@/lib/export/report-specs";
```
2. Add a loading state near the other hooks (after `const [month, setMonth] = ...`):
```tsx
  const [pdfLoading, setPdfLoading] = useState(false);
```
3. Add an export handler next to `exportXlsx` (builds the spec from the current `filtered`/`summary`, reflecting the active filter):
```tsx
  async function exportPdf() {
    setPdfLoading(true);
    try {
      const label = year === "all" ? "ทั้งหมด" : `${month === "all" ? "" : TH_MONTHS[month] + " "}${year}`;
      const spec = buildAcquisitionsSpec({
        rows: filtered.map((r) => ({
          assetId: r.assetId, name: r.name, categoryLabel: r.categoryLabel,
          sourceLabel: r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ",
          dateDisplay: formatDate(r.dateAdded), price: r.price,
        })),
        totalCount, totalValue, filterLabel: `ครุภัณฑ์รับเข้า · ${label}`,
        generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date()),
      });
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf(spec, `acquisitions-${label}.pdf`);
    } catch (e) {
      console.error("acquisitions pdf failed", e);
      alert("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setPdfLoading(false);
    }
  }
```
4. Add the button right after the Export Excel button (inside the same filter row, after the `exportXlsx` button):
```tsx
        <button onClick={exportPdf} disabled={pdfLoading || filtered.length === 0}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <FileText className="h-3.5 w-3.5" aria-hidden /> {pdfLoading ? "กำลังสร้าง…" : "PDF"}
        </button>
```
(Remove the `ml-auto` from the Excel button and instead wrap the two export buttons in a `<div className="ml-auto flex items-center gap-2">…</div>` so they sit together on the right. Keep the Excel button's other classes.)

- [ ] **Step 2: Typecheck** — Run: `npx tsc --noEmit` — Expected: 0 errors. `SOURCE_TH`, `TH_MONTHS`, `formatDate`, `filtered`, `totalCount`, `totalValue` are all already in scope in this file.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(main\)/reports/acquisitions/acquisitions-report.tsx
git commit -m "feat(pdf): filter-aware PDF export on acquisitions report

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage:**
- Multi-table ReportSpec + button → Task 1. ✓
- Pure builders (4) + tests → Task 2. ✓
- Wire 3 new pages → Task 3. ✓
- Wire acquisitions (filter-aware) → Task 4. ✓
- Backward compatibility (existing `table` untouched, additive `tables`) → Task 1. ✓
- No migration → Global Constraints. ✓

**Placeholder scan:** none — full code in every step.

**Type consistency:** `ReportSpec`/`TableBlock` (Task 1) consumed by builders (Task 2) and pages (Tasks 3–4). Builder signatures identical between Task 2 definitions and Task 3/4 call sites. `LifecycleReport`/`ComplianceReport` imported as types only (erased — no server-only runtime pull). Health page's `groups` is `RuleGroupData[]` (`ok`, `severity`, `title`, `issues`) — `.filter(g=>g.ok)` then map to the builder's input shape.

**Notes for implementer:**
- Task 3 Step 1: confirm the health page's `groups` variable name/shape (it maps `report.results` to `RuleGroupData`); if the variable is named differently, adapt.
- The builders must stay pure — no `new Date()` inside them; `generatedAt` is passed in from the caller.
