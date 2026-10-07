"use client";
import { TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";

import { Suspense, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/ui/data-table";
import { downloadCsv } from "@/lib/export/csv";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { ReportFilterBar } from "./report-filter-bar";
import { ReportFilterDrawer } from "./report-filter-drawer";
import { ReportSummary } from "./report-summary";
import { ReportUrlSync } from "./report-url-sync";
import { buildExportTable, buildBuilderReportSpec } from "./report-export";
import {
  COLUMN_DEFS, NUMERIC_FIELDS, STATUS_OPTIONS, cellValue, numOf, testFilter,
  type ColumnKey, type FilterRow, type Operator, type Preset, type ReportRow,
} from "./report-columns";
import { DEFAULT_BUILDER_STATE, type BuilderUrlState } from "./report-url-state";
import { useInkSaver } from "@/lib/export/use-ink-saver";

interface Props { rows: ReportRow[]; categories: string[]; departments: string[]; sites: string[]; }

const SEARCHABLE = (r: ReportRow) =>
  [r.assetId, r.deviceName, r.brand, r.series, r.serialNo, r.department, r.site, r.location, r.assignedTo, r.vendor, r.category, r.remark].join(" ");

export function ReportBuilder({ rows, categories, departments, sites }: Props) {
  const router = useRouter();

  const [selected, setSelected] = useState<ColumnKey[]>(DEFAULT_BUILDER_STATE.columns);
  const [filters, setFilters] = useState<FilterRow[]>([]);
  const [matchMode, setMatchMode] = useState(DEFAULT_BUILDER_STATE.matchMode);
  const [view, setView] = useState(DEFAULT_BUILDER_STATE.view);
  const [groupBy, setGroupBy] = useState(DEFAULT_BUILDER_STATE.groupBy);
  const [agg, setAgg] = useState(DEFAULT_BUILDER_STATE.agg);
  const [page, setPage] = useState(DEFAULT_BUILDER_STATE.page);
  const [nextId, setNextId] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activePresetName, setActivePresetName] = useState<string | null>(null);
  const [drillLabel, setDrillLabel] = useState<string | null>(null);
  const [tableFilteredRows, setTableFilteredRows] = useState<ReportRow[]>(rows);

  // ── ซิงก์กับ URL ──
  const urlSnapshot: BuilderUrlState = { columns: selected, filters: filters.map((f) => ({ field: f.field, operator: f.operator, value: f.value })), matchMode, view, groupBy, agg, page };
  const restoreFromUrl = useCallback((s: BuilderUrlState) => {
    setSelected(s.columns);
    setFilters(s.filters.map((f, i) => ({ ...f, id: i + 1 })));
    setNextId(s.filters.length + 1);
    setMatchMode(s.matchMode);
    setView(s.view);
    setGroupBy(s.groupBy);
    setAgg(s.agg);
    setPage(s.page);
    setActivePresetName(null);
    setDrillLabel(null);
  }, []);

  const activeColumns = useMemo(() => selected.map((k) => ({ key: k, label: COLUMN_DEFS[k] })), [selected]);
  const distinctItemTypes = useMemo(() => Array.from(new Set(rows.map((r) => r.itemType).filter(Boolean))).sort(), [rows]);
  const distinctOs = useMemo(() => Array.from(new Set(rows.map((r) => r.osLicense).filter(Boolean))).sort(), [rows]);

  function optionsForField(field: ColumnKey): string[] | null {
    if (field === "status") return STATUS_OPTIONS; if (field === "category") return categories;
    if (field === "department") return departments; if (field === "site") return sites;
    if (field === "itemType") return distinctItemTypes; if (field === "osLicense") return distinctOs;
    return null;
  }

  // ── เงื่อนไขขั้นสูง (AND/OR + ตัวดำเนินการตัวเลข) — กรองก่อนส่งเข้า DataTable/สรุป ──
  const advancedFiltered = useMemo(() => {
    const active = filters.filter((f) => f.value !== "");
    if (active.length === 0) return rows;
    return rows.filter((row) => matchMode === "all" ? active.every((f) => testFilter(row, f)) : active.some((f) => testFilter(row, f)));
  }, [rows, filters, matchMode]);

  const activeFilterSummary = filters
    .filter((f) => f.value !== "")
    .map((f) => `${COLUMN_DEFS[f.field]} ${OP_LABEL[f.operator]} ${f.field === "status" ? f.value : f.value}`)
    .join(matchMode === "all" ? " และ " : " หรือ ");

  // ── ตัวจัดการคอลัมน์/เงื่อนไข (แก้ด้วยมือ = เลิกเป็น preset/ผล drill-down เดิม) ──
  function mutate<T>(setter: (v: T) => void) {
    return (v: T) => { setActivePresetName(null); setDrillLabel(null); setter(v); };
  }
  const toggleColumn = mutate<ColumnKey>((k) => setSelected((prev) => prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  const moveColumn = mutate<{ from: number; to: number }>(({ from, to }) => setSelected((prev) => { const next = [...prev]; const [m] = next.splice(from, 1); next.splice(to, 0, m); return next; }));
  const addFilter = mutate<void>(() => { setFilters((p) => [...p, { id: nextId, field: "status", operator: "eq", value: "" }]); setNextId((n) => n + 1); });
  const updateFilter = mutate<{ id: number; patch: Partial<FilterRow> }>(({ id, patch }) => setFilters((p) => p.map((f) => (f.id === id ? { ...f, ...patch } : f))));
  const removeFilter = mutate<number>((id) => setFilters((p) => p.filter((f) => f.id !== id)));
  const changeMatchMode = mutate<"all" | "any">(setMatchMode);
  const changeGroupBy = mutate<ColumnKey>(setGroupBy);
  const changeAgg = mutate<"count" | "sumPrice">(setAgg);
  const changeView = mutate<"rows" | "summary">(setView);

  function applyPreset(p: Preset & { desc: string }) {
    setSelected(p.columns.length ? p.columns : DEFAULT_BUILDER_STATE.columns);
    setFilters(p.filters.map((f, i) => ({ ...f, id: i + 1 })));
    setNextId(p.filters.length + 1);
    setMatchMode(p.matchMode);
    setView(p.view ?? "rows");
    if (p.groupBy) setGroupBy(p.groupBy);
    if (p.agg) setAgg(p.agg);
    setActivePresetName(p.name);
    setDrillLabel(null);
  }

  /** กดแถวในมุมมองสรุป — แทนเงื่อนไขทั้งหมดด้วย eq เดียวของกลุ่มนั้น แล้วสลับไปมุมมองรายการ */
  function drillInto(field: ColumnKey, rawValue: string) {
    const id = nextId;
    setFilters([{ id, field, operator: "eq", value: rawValue }]);
    setNextId(id + 1);
    setMatchMode("all");
    setView("rows");
    setActivePresetName(null);
    setDrillLabel(cellValue(rows.find((r) => String(r[field] ?? "") === rawValue) ?? rows[0], field) || rawValue);
  }
  function backToSummary() {
    setFilters([]);
    setView("summary");
    setDrillLabel(null);
  }

  // ── ตาราง (มุมมองรายการ) ──
  const dtColumns: Column<ReportRow>[] = useMemo(() => selected.map((key) => ({
    key,
    label: COLUMN_DEFS[key],
    sortable: true,
    sortValue: (r: ReportRow) => (NUMERIC_FIELDS.has(key) ? numOf(r, key) ?? -Infinity : cellValue(r, key)),
    filterText: (r: ReportRow) => cellValue(r, key),
    render: (r: ReportRow) => cellValue(r, key) || <span className="text-muted-foreground">-</span>,
    className: key === "purchasePrice" ? "text-right tabular-nums" : key === "assetId" ? "font-mono text-primary" : undefined,
  })), [selected]);

  const onFilteredChange = useCallback((rs: ReportRow[]) => setTableFilteredRows(rs), []);

  // ── ส่งออก (CSV/Excel/PDF/พิมพ์) — ใช้ชุดข้อมูลที่กรองแล้วครบทุกแถว ไม่ใช่แค่หน้าที่เห็น ──
  const exportRows = view === "summary" ? advancedFiltered : tableFilteredRows;
  const filteredCount = exportRows.length;
  const canExport = view === "summary" ? advancedFiltered.length > 0 : activeColumns.length > 0;

  const [pdfLoading, setPdfLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const stamp = () => todayISOInThailand();

  function exportCSV() {
    const { header, body } = buildExportTable({ view, rows: exportRows, activeColumns, groupBy, agg });
    if (!header.length) return;
    downloadCsv(`report-${stamp()}`, header, body);
  }
  function exportExcel() {
    const { header, body } = buildExportTable({ view, rows: exportRows, activeColumns, groupBy, agg });
    if (!header.length) return;
    const objRows = body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
    downloadXlsxSingle(`report-${stamp()}`, "Report", objRows);
  }
  async function exportPdf() {
    setPdfLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      const spec = buildBuilderReportSpec({
        view, rows: exportRows, activeColumns, groupBy, agg, filterSummary: activeFilterSummary, page,
        generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "long", timeStyle: "short" }).format(new Date()),
      });
      await downloadReportPdf({ ...spec, inkSaver }, `report-${stamp()}.pdf`);
    } catch (e) {
      toast.error(`สร้าง PDF ไม่สำเร็จ: ${(e as Error).message}`);
    } finally { setPdfLoading(false); }
  }
  async function printPdf() {
    setPdfLoading(true);
    try {
      const { printReportPdf } = await import("@/lib/export/report-document");
      const spec = buildBuilderReportSpec({
        view, rows: exportRows, activeColumns, groupBy, agg, filterSummary: activeFilterSummary, page,
        generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "long", timeStyle: "short" }).format(new Date()),
      });
      await printReportPdf({ ...spec, inkSaver });
    } catch (e) {
      toast.error(`สร้าง PDF ไม่สำเร็จ: ${(e as Error).message}`);
    } finally { setPdfLoading(false); }
  }

  const breadcrumb = drillLabel
    ? [{ label: `สรุปตาม${COLUMN_DEFS[groupBy]}`, onClick: backToSummary }, { label: drillLabel }]
    : undefined;

  return (
    <div className="flex-1 space-y-5 p-6">
      {/* useSearchParams ต้องมี Suspense ครอบ ไม่งั้น next build ล้มในหน้าที่ยัง prerender ได้ — ดู DataTable */}
      <Suspense fallback={null}>
        <ReportUrlSync state={urlSnapshot} onRestore={restoreFromUrl} />
      </Suspense>
      <style media="print">{`@page { size: ${page.size} ${page.orient}; margin: 12mm; }
        .rpt-print { font-size: ${page.fontPt}pt; }
        .rpt-print td, .rpt-print th { white-space: normal !important; word-break: break-word; max-width: none !important; }
        .rpt-scroll { max-height: none !important; overflow: visible !important; }
        .rpt-print tbody tr:nth-child(even) { background: #f4f7f5; }
        .rpt-brand { display: block !important; }`}</style>

      <ReportFilterBar
        view={view} onViewChange={changeView}
        filteredCount={filteredCount} totalCount={rows.length}
        activePresetName={activePresetName} onApplyPreset={applyPreset}
        advancedFilterCount={filters.filter((f) => f.value !== "").length}
        onOpenDrawer={() => setDrawerOpen(true)}
        breadcrumb={breadcrumb}
        canExport={canExport} pdfLoading={pdfLoading} inkSaver={inkSaver} onInkSaverChange={setInkSaver}
        onExportCSV={exportCSV} onExportExcel={exportExcel} onPrint={printPdf} onExportPdf={exportPdf}
      />

      {view === "summary" ? (
        <ReportSummary
          rows={advancedFiltered} groupBy={groupBy} agg={agg}
          onGroupByChange={changeGroupBy} onAggChange={changeAgg}
          onDrill={drillInto} filterSummary={activeFilterSummary}
        />
      ) : activeColumns.length === 0 ? (
        <div className="rounded-xl border border-border bg-card py-16 text-center text-xs text-muted-foreground">
          เลือกอย่างน้อยหนึ่งคอลัมน์เพื่อแสดงรายงาน — เปิด &quot;ตัวกรองขั้นสูง&quot; เพื่อเลือกคอลัมน์
        </div>
      ) : (
        <DataTable
          data={advancedFiltered}
          columns={dtColumns}
          getRowKey={(r) => r.assetId}
          searchText={SEARCHABLE}
          searchPlaceholder="ค้นหารหัส/ชื่อ/ยี่ห้อ/ผู้ใช้งาน/แผนก..."
          onRowClick={(r) => router.push(`/assets/item/${r.assetId}`)}
          emptyText="ไม่พบรายการที่ตรงกับเงื่อนไข"
          perPage={50}
          tableId="report-builder"
          urlState
          onFilteredChange={onFilteredChange}
        />
      )}

      <ReportFilterDrawer
        open={drawerOpen} onClose={() => setDrawerOpen(false)} view={view}
        selected={selected} onToggleColumn={toggleColumn} onMoveColumn={(from, to) => moveColumn({ from, to })}
        filters={filters} matchMode={matchMode}
        onAddFilter={addFilter} onUpdateFilter={(id, patch) => updateFilter({ id, patch })} onRemoveFilter={removeFilter}
        onMatchModeChange={changeMatchMode} optionsForField={optionsForField}
        page={page} onPageChange={mutate(setPage)}
      />
    </div>
  );
}

const OP_LABEL: Record<Operator, string> = { eq: "เท่ากับ", ne: "ไม่เท่ากับ", contains: "มีคำว่า", gt: "มากกว่า", lt: "น้อยกว่า" };
