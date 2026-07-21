"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Printer, FileSpreadsheet, FileText, GripVertical, Search, Save, FolderOpen, X, Settings2, Sparkles, Rows3, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { parseRamGB } from "@/lib/report-fields";
import { downloadCsv } from "@/lib/export/csv";
import { downloadXlsxSingle } from "@/lib/export/xlsx";

export interface ReportRow {
  assetId: string; deviceName: string; brand: string; series: string; serialNo: string;
  category: string; department: string; site: string; location: string; assignedTo: string;
  status: string; purchasePrice: number | null; vendor: string; warrantyEnd: string; dateAdded: string; remark: string;
  itemType: string; ram: string; cpu: string; vga: string; osLicense: string; edr: string;
  ageYears: number | null; warrantyDays: number | null;
}

type ColumnKey = keyof ReportRow;

const COLUMN_DEFS: Record<ColumnKey, string> = {
  assetId: "รหัสทรัพย์สิน", deviceName: "ชื่ออุปกรณ์", brand: "ยี่ห้อ", series: "รุ่น/ซีรีส์", serialNo: "Serial No.",
  category: "ประเภท", itemType: "ชนิด (PC/Notebook)", status: "สถานะ", department: "แผนก", site: "อาคาร", location: "สถานที่", assignedTo: "ผู้ครอบครอง",
  purchasePrice: "ราคาซื้อ", vendor: "ผู้ขาย", warrantyEnd: "หมดประกัน", dateAdded: "วันที่รับเข้า",
  ageYears: "อายุ (ปี)", warrantyDays: "เหลือประกัน (วัน)",
  ram: "RAM", cpu: "CPU", vga: "การ์ดจอ", osLicense: "ลิขสิทธิ์ OS", edr: "EDR", remark: "หมายเหตุ",
};

const COLUMN_GROUPS: { title: string; keys: ColumnKey[] }[] = [
  { title: "ข้อมูลหลัก", keys: ["assetId", "deviceName", "brand", "series", "serialNo", "category", "itemType", "status"] },
  { title: "สังกัด / ที่ตั้ง", keys: ["department", "site", "location", "assignedTo"] },
  { title: "การเงิน / จัดซื้อ", keys: ["purchasePrice", "vendor"] },
  { title: "ประกัน / อายุ", keys: ["warrantyEnd", "warrantyDays", "dateAdded", "ageYears"] },
  { title: "สเปคคอมพิวเตอร์", keys: ["ram", "cpu", "vga", "osLicense", "edr"] },
  { title: "อื่นๆ", keys: ["remark"] },
];

const DEFAULT_COLUMNS: ColumnKey[] = ["assetId", "deviceName", "category", "department", "assignedTo", "status"];
// ฟิลด์ที่เทียบแบบตัวเลข (gt/lt/eq เป็นตัวเลขจริง)
const NUMERIC_FIELDS = new Set<ColumnKey>(["purchasePrice", "ageYears", "warrantyDays", "ram"]);
// ฟิลด์ที่ใช้จัดกลุ่มสรุปได้
const GROUP_FIELDS: ColumnKey[] = ["category", "itemType", "status", "department", "site", "osLicense", "edr"];

const STATUS_OPTIONS = ["active", "spare", "repair", "retired", "lost"];
const STATUS_LABEL: Record<string, string> = { active: "ใช้งานอยู่", spare: "สำรอง", repair: "ส่งซ่อม", retired: "ชำรุด/ยกเลิก", lost: "สูญหาย" };

type Operator = "eq" | "ne" | "contains" | "gt" | "lt";
const OPERATORS: { value: Operator; label: string }[] = [
  { value: "eq", label: "เท่ากับ" }, { value: "ne", label: "ไม่เท่ากับ" }, { value: "contains", label: "มีคำว่า" },
  { value: "gt", label: "มากกว่า" }, { value: "lt", label: "น้อยกว่า" },
];

interface FilterRow { id: number; field: ColumnKey; operator: Operator; value: string; }
type MatchMode = "all" | "any";
type ViewMode = "rows" | "summary";
type Agg = "count" | "sumPrice";
type Preset = { name: string; columns: ColumnKey[]; filters: Omit<FilterRow, "id">[]; matchMode: MatchMode; view?: ViewMode; groupBy?: ColumnKey; agg?: Agg };
type PageOpts = { size: "A4" | "A5"; orient: "portrait" | "landscape"; fontPt: number };

const PRESET_KEY = "report:presets";
const PREVIEW_CAP = 200; // แสดงบนจอสูงสุด (export/print ใช้ครบ)
const inputCls = "h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none";

/** ค่าตัวเลขของฟิลด์ (สำหรับ filter/aggregate) */
function numOf(row: ReportRow, field: ColumnKey): number | null {
  if (field === "ram") return parseRamGB(row.ram);
  const v = row[field];
  return typeof v === "number" ? v : v == null || v === "" ? null : Number(v);
}

function cellValue(row: ReportRow, key: ColumnKey): string {
  const raw = row[key];
  if (key === "purchasePrice") return raw == null ? "" : formatCurrency(raw as number);
  if (key === "warrantyEnd" || key === "dateAdded") return raw ? formatDate(raw as string) : "";
  if (key === "status") return STATUS_LABEL[raw as string] ?? String(raw);
  if (key === "ageYears") return raw == null ? "" : `${raw} ปี`;
  if (key === "warrantyDays") return raw == null ? "" : (raw as number) < 0 ? "หมดแล้ว" : `${raw} วัน`;
  return raw == null ? "" : String(raw);
}

function testFilter(row: ReportRow, f: FilterRow): boolean {
  if (NUMERIC_FIELDS.has(f.field)) {
    const cell = numOf(row, f.field); const cmp = Number(f.value);
    if (Number.isNaN(cmp)) return true;
    switch (f.operator) {
      case "eq": return cell === cmp; case "ne": return cell !== cmp;
      case "gt": return cell != null && cell > cmp; case "lt": return cell != null && cell < cmp;
      case "contains": return cell != null && String(cell).includes(f.value);
    }
  }
  const cell = String(row[f.field] ?? "").toLowerCase(); const val = f.value.toLowerCase();
  switch (f.operator) {
    case "eq": return cell === val; case "ne": return cell !== val;
    case "contains": return cell.includes(val); case "gt": return cell > val; case "lt": return cell < val;
  }
  return true;
}

// ── รายงานสำเร็จรูป (built-in) ──
const BUILTINS: (Preset & { desc: string })[] = [
  { name: "นับตามประเภท", desc: "จำนวนอุปกรณ์แต่ละประเภท (network/AP/คอม/…)", columns: DEFAULT_COLUMNS, filters: [], matchMode: "all", view: "summary", groupBy: "category", agg: "count" },
  { name: "คอมแยกตาม RAM", desc: "นับเครื่องตามขนาด RAM", columns: ["assetId", "deviceName", "ram", "cpu", "assignedTo"], filters: [{ field: "ram", operator: "gt", value: "0" }], matchMode: "all", view: "summary", groupBy: "ram", agg: "count" },
  { name: "RAM ≤ 8GB (เสนออัปเกรด)", desc: "เครื่องที่ RAM ไม่เกิน 8GB", columns: ["assetId", "deviceName", "ram", "cpu", "department", "assignedTo"], filters: [{ field: "ram", operator: "lt", value: "9" }, { field: "ram", operator: "gt", value: "0" }], matchMode: "all", view: "rows" },
  { name: "อายุเกิน 6 ปี", desc: "อุปกรณ์เก่าควรทดแทน", columns: ["assetId", "deviceName", "category", "ageYears", "dateAdded", "assignedTo"], filters: [{ field: "ageYears", operator: "gt", value: "6" }], matchMode: "all", view: "rows" },
  { name: "ประกันหมดใน 90 วัน", desc: "เตรียมต่อประกัน", columns: ["assetId", "deviceName", "category", "warrantyEnd", "warrantyDays", "assignedTo"], filters: [{ field: "warrantyDays", operator: "lt", value: "90" }, { field: "warrantyDays", operator: "gt", value: "0" }], matchMode: "all", view: "rows" },
  { name: "ยังไม่ติดตั้ง EDR", desc: "ความปลอดภัย endpoint", columns: ["assetId", "deviceName", "edr", "department", "assignedTo"], filters: [{ field: "edr", operator: "eq", value: "ยังไม่ติดตั้ง" }], matchMode: "all", view: "rows" },
  { name: "มูลค่าตามแผนก", desc: "รวมราคาซื้อแยกแผนก", columns: DEFAULT_COLUMNS, filters: [], matchMode: "all", view: "summary", groupBy: "department", agg: "sumPrice" },
  { name: "อุปกรณ์สำรอง (ว่าง)", desc: "ยังไม่ได้จ่ายออก", columns: ["assetId", "deviceName", "category", "status"], filters: [{ field: "status", operator: "eq", value: "spare" }], matchMode: "all", view: "rows" },
];

interface Props { rows: ReportRow[]; categories: string[]; departments: string[]; sites: string[]; }

export function ReportBuilder({ rows, categories, departments, sites }: Props) {
  const [selected, setSelected] = useState<ColumnKey[]>(DEFAULT_COLUMNS);
  const [filters, setFilters] = useState<FilterRow[]>([]);
  const [matchMode, setMatchMode] = useState<MatchMode>("all");
  const [view, setView] = useState<ViewMode>("rows");
  const [groupBy, setGroupBy] = useState<ColumnKey>("category");
  const [agg, setAgg] = useState<Agg>("count");
  const [nextId, setNextId] = useState(1);
  const [colSearch, setColSearch] = useState("");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [page, setPage] = useState<PageOpts>({ size: "A4", orient: "landscape", fontPt: 9 });
  const [presets, setPresets] = useState<Preset[]>([]);
  const [presetName, setPresetName] = useState("");

  useEffect(() => {
    try { const raw = localStorage.getItem(PRESET_KEY); if (raw) setPresets(JSON.parse(raw) as Preset[]); } catch {}
  }, []);
  function persistPresets(next: Preset[]) { setPresets(next); try { localStorage.setItem(PRESET_KEY, JSON.stringify(next)); } catch {} }

  const activeColumns = selected.map((k) => ({ key: k, label: COLUMN_DEFS[k] }));

  // ตัวเลือก dropdown สำหรับ itemType/os (ดึงจากข้อมูลจริง)
  const distinctItemTypes = useMemo(() => Array.from(new Set(rows.map((r) => r.itemType).filter(Boolean))).sort(), [rows]);
  const distinctOs = useMemo(() => Array.from(new Set(rows.map((r) => r.osLicense).filter(Boolean))).sort(), [rows]);

  function toggleColumn(key: ColumnKey) {
    setSelected((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]);
  }
  function moveColumn(from: number, to: number) {
    setSelected((prev) => { const next = [...prev]; const [m] = next.splice(from, 1); next.splice(to, 0, m); return next; });
  }
  function addFilter() { setFilters((p) => [...p, { id: nextId, field: "status", operator: "eq", value: "" }]); setNextId((n) => n + 1); }
  function updateFilter(id: number, patch: Partial<FilterRow>) { setFilters((p) => p.map((f) => (f.id === id ? { ...f, ...patch } : f))); }
  function removeFilter(id: number) { setFilters((p) => p.filter((f) => f.id !== id)); }
  function optionsForField(field: ColumnKey): string[] | null {
    if (field === "status") return STATUS_OPTIONS; if (field === "category") return categories;
    if (field === "department") return departments; if (field === "site") return sites;
    if (field === "itemType") return distinctItemTypes; if (field === "osLicense") return distinctOs;
    return null;
  }

  const filteredRows = useMemo(() => {
    const active = filters.filter((f) => f.value !== "");
    if (active.length === 0) return rows;
    return rows.filter((row) => matchMode === "all" ? active.every((f) => testFilter(row, f)) : active.some((f) => testFilter(row, f)));
  }, [rows, filters, matchMode]);

  // สรุปเงื่อนไขที่ใช้ (โชว์ในหัว PDF)
  const activeFilterSummary = filters
    .filter((f) => f.value !== "")
    .map((f) => `${COLUMN_DEFS[f.field]} ${OPERATORS.find((o) => o.value === f.operator)?.label ?? ""} ${f.value}`)
    .join(matchMode === "all" ? " และ " : " หรือ ");

  // ── สรุปแบบจัดกลุ่ม ──
  const summary = useMemo(() => {
    const m = new Map<string, { count: number; sum: number }>();
    for (const row of filteredRows) {
      const key = cellValue(row, groupBy) || "— ไม่ระบุ —";
      const cur = m.get(key) ?? { count: 0, sum: 0 };
      cur.count += 1; cur.sum += row.purchasePrice ?? 0;
      m.set(key, cur);
    }
    const arr = [...m.entries()].map(([label, v]) => ({ label, count: v.count, sum: v.sum }));
    arr.sort((a, b) => (agg === "sumPrice" ? b.sum - a.sum : b.count - a.count));
    return arr;
  }, [filteredRows, groupBy, agg]);
  const summaryTotal = useMemo(() => ({ count: summary.reduce((s, g) => s + g.count, 0), sum: summary.reduce((s, g) => s + g.sum, 0) }), [summary]);

  // ── Presets ──
  function applyPreset(p: Preset) {
    // preset ที่เป็น summary จะ unmount แผงเลือกคอลัมน์ → หน้าเตี้ยลง สกอร์ลเด้งขึ้นบน
    // เก็บตำแหน่งสกอร์ลไว้แล้วคืนหลัง DOM อัปเดต กันการเด้ง
    const y = typeof window !== "undefined" ? window.scrollY : 0;
    setSelected(p.columns.length ? p.columns : DEFAULT_COLUMNS);
    setFilters(p.filters.map((f, i) => ({ ...f, id: i + 1 })));
    setNextId(p.filters.length + 1);
    setMatchMode(p.matchMode);
    setView(p.view ?? "rows");
    if (p.groupBy) setGroupBy(p.groupBy);
    if (p.agg) setAgg(p.agg);
    if (typeof window !== "undefined") requestAnimationFrame(() => window.scrollTo({ top: y }));
  }
  function savePreset() {
    const name = presetName.trim(); if (!name) return;
    const p: Preset = { name, columns: selected, filters: filters.map((f) => ({ field: f.field, operator: f.operator, value: f.value })), matchMode, view, groupBy, agg };
    persistPresets([...presets.filter((x) => x.name !== name), p]);
    setPresetName("");
  }
  function deletePreset(name: string) { persistPresets(presets.filter((x) => x.name !== name)); }

  // ── Export ── (helper กลาง lib/export — รูปแบบเดียวกับทั้งเว็บ)
  const [pdfLoading, setPdfLoading] = useState(false);
  const stamp = () => new Date().toISOString().slice(0, 10);
  /** ตาราง export ปัจจุบัน (rows หรือ summary) → header[] + rows[][] */
  function exportTable(): { header: string[]; body: string[][] } {
    if (view === "summary") {
      return {
        header: [COLUMN_DEFS[groupBy], "จำนวน", "มูลค่ารวม"],
        body: summary.map((g) => [g.label, String(g.count), g.sum ? formatCurrency(g.sum) : "-"]),
      };
    }
    return {
      header: activeColumns.map((c) => c.label),
      body: filteredRows.map((row) => activeColumns.map((c) => cellValue(row, c.key))),
    };
  }
  function exportCSV() {
    const { header, body } = exportTable(); if (!header.length) return;
    downloadCsv(`report-${stamp()}`, header, body);
  }
  function exportExcel() {
    const { header, body } = exportTable(); if (!header.length) return;
    const objRows = body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
    downloadXlsxSingle(`report-${stamp()}`, "Report", objRows);
  }
  function builderSpec(header: string[], body: string[][]) {
    return {
      title: "รายงานกำหนดเอง",
      org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Report Builder",
      generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeStyle: "short" }).format(new Date()),
      table: { heading: `รายการ (${body.length})`, columns: header, rows: body },
    };
  }
  async function exportPdf() {
    const { header, body } = exportTable(); if (!header.length) return;
    setPdfLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf(builderSpec(header, body), `report-${stamp()}.pdf`);
    } finally { setPdfLoading(false); }
  }
  async function printPdf() {
    const { header, body } = exportTable(); if (!header.length) return;
    setPdfLoading(true);
    try {
      const { printReportPdf } = await import("@/lib/export/report-document");
      await printReportPdf(builderSpec(header, body));
    } finally { setPdfLoading(false); }
  }

  const colMatch = (k: ColumnKey) => COLUMN_DEFS[k].toLowerCase().includes(colSearch.trim().toLowerCase()) || k.toLowerCase().includes(colSearch.trim().toLowerCase());
  const canExport = view === "summary" ? summary.length > 0 : activeColumns.length > 0;

  return (
    <div className="flex-1 space-y-5 p-6">
      <style media="print">{`@page { size: ${page.size} ${page.orient}; margin: 12mm; }
        .rpt-print { font-size: ${page.fontPt}pt; }
        .rpt-print td, .rpt-print th { white-space: normal !important; word-break: break-word; max-width: none !important; }
        .rpt-scroll { max-height: none !important; overflow: visible !important; }
        .rpt-print tbody tr:nth-child(even) { background: #f4f7f5; }
        .rpt-brand { display: block !important; }`}</style>

      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-muted-foreground">
          แสดง <span className="font-semibold text-foreground tabular-nums">{filteredRows.length}</span> จาก <span className="font-semibold text-foreground tabular-nums">{rows.length}</span> รายการ
          {view === "summary" && <> · จัดกลุ่มเป็น <span className="font-semibold text-foreground tabular-nums">{summary.length}</span> กลุ่ม</>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {/* view toggle */}
          <div className="flex items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5">
            <button onClick={() => setView("rows")} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs", view === "rows" ? "bg-primary text-background" : "text-muted-foreground hover:text-foreground")}><Rows3 className="h-3.5 w-3.5" /> รายการ</button>
            <button onClick={() => setView("summary")} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs", view === "summary" ? "bg-primary text-background" : "text-muted-foreground hover:text-foreground")}><LayoutGrid className="h-3.5 w-3.5" /> สรุป</button>
          </div>
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={!canExport}><FileText className="h-3.5 w-3.5" /> CSV</Button>
          <Button variant="outline" size="sm" onClick={exportExcel} disabled={!canExport}><FileSpreadsheet className="h-3.5 w-3.5" /> Excel</Button>
          <Button variant="outline" size="sm" onClick={printPdf} disabled={!canExport || pdfLoading}><Printer className="h-3.5 w-3.5" /> พิมพ์</Button>
          <Button variant="primary" size="sm" onClick={exportPdf} disabled={!canExport || pdfLoading}><FileText className="h-3.5 w-3.5" /> {pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}</Button>
        </div>
      </div>

      {/* ── Built-in presets ── */}
      <div className="rounded-xl border border-border bg-card p-3 print:hidden">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground"><Sparkles className="h-4 w-4 text-primary" /> รายงานแนะนำ (กดใช้ทันที)</p>
        <div className="flex flex-wrap gap-2">
          {BUILTINS.map((b) => (
            <button key={b.name} onClick={() => applyPreset(b)} title={b.desc}
              className="rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-left text-xs transition-colors hover:border-primary/40 hover:bg-primary/5">
              <span className="font-medium text-foreground">{b.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Saved preset bar ── */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 print:hidden">
        <FolderOpen className="h-4 w-4 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">รายงานที่บันทึก:</span>
        {presets.length === 0 && <span className="text-xs text-muted-foreground/70">— ยังไม่มี —</span>}
        {presets.map((p) => (
          <span key={p.name} className="group inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 py-1 pl-2.5 pr-1 text-xs">
            <button onClick={() => applyPreset(p)} className="text-foreground hover:text-primary">{p.name}</button>
            <button onClick={() => deletePreset(p.name)} aria-label="ลบ preset" className="rounded p-0.5 text-muted-foreground opacity-60 hover:text-destructive group-hover:opacity-100"><X className="h-3 w-3" /></button>
          </span>
        ))}
        <div className="ml-auto flex items-center gap-1.5">
          <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="ตั้งชื่อรายงาน..." aria-label="ชื่อรายงานที่จะบันทึก" className={cn(inputCls, "w-40")} onKeyDown={(e) => e.key === "Enter" && savePreset()} />
          <Button variant="outline" size="sm" onClick={savePreset} disabled={!presetName.trim()}><Save className="h-3.5 w-3.5" /> บันทึก</Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        {/* ── Config panel ── */}
        <div className="space-y-4 print:hidden">
          {/* Summary group config (only in summary view) */}
          {view === "summary" && (
            <div className="rounded-xl border border-primary/30 bg-primary/[0.04] p-4">
              <h3 className="mb-2.5 font-manrope text-sm font-semibold text-foreground">การจัดกลุ่มสรุป</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1"><span className="text-muted-foreground">จัดกลุ่มตาม</span>
                  <Select className={cn(inputCls, "w-full")} value={groupBy} onChange={(e) => setGroupBy(e.target.value as ColumnKey)} aria-label="จัดกลุ่มตาม">
                    {[...GROUP_FIELDS, "ram" as ColumnKey].map((k) => <option key={k} value={k}>{COLUMN_DEFS[k]}</option>)}
                  </Select>
                </label>
                <label className="space-y-1"><span className="text-muted-foreground">แสดงค่า</span>
                  <Select className={cn(inputCls, "w-full")} value={agg} onChange={(e) => setAgg(e.target.value as Agg)} aria-label="ค่าที่แสดง">
                    <option value="count">จำนวน (นับ)</option><option value="sumPrice">มูลค่ารวม (ราคา)</option>
                  </Select>
                </label>
              </div>
            </div>
          )}

          {/* Selected order (drag) — rows view only */}
          {view === "rows" && (
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-2.5 font-manrope text-sm font-semibold text-foreground">ลำดับคอลัมน์ <span className="text-xs font-normal text-muted-foreground">(ลากเพื่อจัดลำดับ)</span></h3>
            {activeColumns.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted-foreground">ยังไม่เลือกคอลัมน์</p>
            ) : (
              <div className="space-y-1">
                {activeColumns.map((c, i) => (
                  <div key={c.key} draggable onDragStart={() => setDragIdx(i)} onDragOver={(e) => e.preventDefault()}
                    onDrop={() => { if (dragIdx != null && dragIdx !== i) moveColumn(dragIdx, i); setDragIdx(null); }}
                    className={cn("flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-2 py-1.5 text-xs", dragIdx === i && "opacity-50")}>
                    <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-muted-foreground" />
                    <span className="flex-1 truncate text-foreground">{c.label}</span>
                    <button onClick={() => toggleColumn(c.key)} aria-label="เอาออก" className="rounded p-0.5 text-muted-foreground hover:text-destructive"><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}

          {/* Column picker */}
          {view === "rows" && (
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-2.5 font-manrope text-sm font-semibold text-foreground">เลือกคอลัมน์</h3>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input value={colSearch} onChange={(e) => setColSearch(e.target.value)} placeholder="ค้นหาคอลัมน์..." aria-label="ค้นหาคอลัมน์" className={cn(inputCls, "w-full pl-8")} />
            </div>
            <div className="space-y-3">
              {COLUMN_GROUPS.map((g) => {
                const keys = g.keys.filter(colMatch);
                if (keys.length === 0) return null;
                return (
                  <div key={g.title}>
                    <p className="mb-1 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{g.title}</p>
                    <div className="grid grid-cols-2 gap-1">
                      {keys.map((k) => {
                        const checked = selected.includes(k);
                        return (
                          <label key={k} className={cn("relative flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-muted/50", checked ? "text-foreground" : "text-muted-foreground")}>
                            <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors", checked ? "border-primary bg-primary text-background" : "border-border bg-muted/50")}>
                              {checked && <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none"><path d="M2.5 6.5L5 9L9.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                            </span>
                            <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggleColumn(k)} />
                            <span className="truncate">{COLUMN_DEFS[k]}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Filters */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-manrope text-sm font-semibold text-foreground">เงื่อนไข</h3>
              <Button variant="outline" size="sm" onClick={addFilter}><Plus className="h-3.5 w-3.5" /> เพิ่ม</Button>
            </div>
            {filters.length > 1 && (
              <div className="mb-3 flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-1 text-xs">
                <span className="px-1.5 text-muted-foreground">ตรงกับ</span>
                {(["all", "any"] as MatchMode[]).map((m) => (
                  <button key={m} onClick={() => setMatchMode(m)} className={cn("flex-1 rounded-md px-2 py-1 font-medium transition-colors", matchMode === m ? "bg-primary text-background" : "text-muted-foreground hover:text-foreground")}>
                    {m === "all" ? "ทุกเงื่อนไข (AND)" : "อย่างน้อยหนึ่ง (OR)"}
                  </button>
                ))}
              </div>
            )}
            {filters.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted-foreground">ยังไม่มีเงื่อนไข — แสดงทุกรายการ</p>
            ) : (
              <div className="space-y-2.5">
                {filters.map((f) => {
                  const opts = optionsForField(f.field); const numeric = NUMERIC_FIELDS.has(f.field);
                  return (
                    <div key={f.id} className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5">
                      <div className="flex items-center gap-2">
                        <Select className={cn(inputCls, "flex-1")} value={f.field} onChange={(e) => updateFilter(f.id, { field: e.target.value as ColumnKey, value: "" })} aria-label="ฟิลด์เงื่อนไข">
                          {(Object.keys(COLUMN_DEFS) as ColumnKey[]).map((k) => <option key={k} value={k}>{COLUMN_DEFS[k]}</option>)}
                        </Select>
                        <button type="button" onClick={() => removeFilter(f.id)} title="ลบเงื่อนไข" aria-label="ลบเงื่อนไข" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground hover:border-destructive/50 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                      <div className="flex items-center gap-2">
                        <Select className={cn(inputCls, "w-28 shrink-0")} value={f.operator} onChange={(e) => updateFilter(f.id, { operator: e.target.value as Operator })} aria-label="ตัวดำเนินการ">
                          {OPERATORS.map((op) => <option key={op.value} value={op.value}>{op.label}</option>)}
                        </Select>
                        {opts ? (
                          <Select className={cn(inputCls, "flex-1")} value={f.value} onChange={(e) => updateFilter(f.id, { value: e.target.value })} aria-label="ค่าเงื่อนไข">
                            <option value="">— เลือก —</option>
                            {opts.map((o) => <option key={o} value={o}>{f.field === "status" ? STATUS_LABEL[o] ?? o : o}</option>)}
                          </Select>
                        ) : (
                          <input type={numeric ? "number" : "text"} className={cn(inputCls, "flex-1")} placeholder={f.field === "ram" ? "GB เช่น 8" : "ค่า..."} value={f.value} onChange={(e) => updateFilter(f.id, { value: e.target.value })} aria-label="ค่าเงื่อนไข" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* PDF layout */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-2.5 flex items-center gap-1.5 font-manrope text-sm font-semibold text-foreground"><Settings2 className="h-4 w-4 text-muted-foreground" /> รูปแบบ PDF / พิมพ์</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1"><span className="text-muted-foreground">ขนาดกระดาษ</span>
                <Select className={cn(inputCls, "w-full")} value={page.size} onChange={(e) => setPage((p) => ({ ...p, size: e.target.value as PageOpts["size"] }))} aria-label="ขนาดกระดาษ"><option value="A4">A4</option><option value="A5">A5</option></Select>
              </label>
              <label className="space-y-1"><span className="text-muted-foreground">แนวกระดาษ</span>
                <Select className={cn(inputCls, "w-full")} value={page.orient} onChange={(e) => setPage((p) => ({ ...p, orient: e.target.value as PageOpts["orient"] }))} aria-label="แนวกระดาษ"><option value="portrait">แนวตั้ง</option><option value="landscape">แนวนอน</option></Select>
              </label>
              <label className="col-span-2 space-y-1"><span className="text-muted-foreground">ขนาดฟอนต์ {page.fontPt}pt</span>
                <input type="range" min={7} max={13} value={page.fontPt} onChange={(e) => setPage((p) => ({ ...p, fontPt: Number(e.target.value) }))} className="w-full accent-[hsl(var(--primary))]" aria-label="ขนาดฟอนต์" />
              </label>
            </div>
          </div>
        </div>

        {/* ── Preview ── */}
        <div className="min-w-0 rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3 print:hidden">
            <h3 className="font-manrope text-sm font-semibold text-foreground">{view === "summary" ? "สรุปแบบจัดกลุ่ม" : "ตัวอย่างรายงาน"}</h3>
            <span className="text-xs tabular-nums text-muted-foreground">{filteredRows.length} / {rows.length}</span>
          </div>
          {/* หัวรายงานแบรนด์ (เฉพาะตอนพิมพ์ PDF) */}
          <div className="rpt-brand hidden px-4 pt-4 print:block">
            <div className="mb-3 flex items-start justify-between border-b-2 border-primary/50 pb-2">
              <div>
                <p className="font-manrope text-base font-bold">รายงานทรัพย์สินสารสนเทศ (IT)</p>
                <p className="text-xs text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · SEMed IT Inventory</p>
              </div>
              <div className="text-right text-2xs text-muted-foreground">
                <p className="text-xs font-semibold text-foreground">{view === "summary" ? `สรุปตาม${COLUMN_DEFS[groupBy]}` : "รายการอุปกรณ์"}</p>
                <p>พิมพ์เมื่อ {formatDate(new Date().toISOString())}</p>
                <p>ทั้งหมด {filteredRows.length.toLocaleString("th-TH")} รายการ{activeFilterSummary ? ` · กรอง: ${activeFilterSummary}` : ""}</p>
              </div>
            </div>
          </div>

          {view === "summary" ? (
            summary.length === 0 ? (
              <p className="py-16 text-center text-xs text-muted-foreground">ไม่พบรายการ</p>
            ) : (
              <div className="space-y-4 p-4">
                {/* tiles */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 print:hidden">
                  {summary.slice(0, 8).map((g) => (
                    <div key={g.label} className="rounded-xl border border-border bg-muted/20 p-3">
                      <p className="truncate text-xs text-muted-foreground" title={g.label}>{g.label}</p>
                      <p className="mt-0.5 font-manrope text-lg font-bold tabular-nums text-foreground">{agg === "sumPrice" ? formatCurrency(g.sum) : g.count.toLocaleString("th-TH")}</p>
                      {agg === "count" && g.sum > 0 && <p className="text-2xs text-muted-foreground">{formatCurrency(g.sum)}</p>}
                    </div>
                  ))}
                </div>
                {/* table */}
                <table className="rpt-print w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="px-3 py-2 font-medium">{COLUMN_DEFS[groupBy]}</th>
                      <th className="px-3 py-2 text-right font-medium">จำนวน</th>
                      <th className="px-3 py-2 text-right font-medium">มูลค่ารวม</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.map((g) => (
                      <tr key={g.label} className="avoid-break border-b border-border/50 text-foreground">
                        <td className="px-3 py-2">{g.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{g.count.toLocaleString("th-TH")}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{g.sum ? formatCurrency(g.sum) : "-"}</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-border font-semibold text-foreground">
                      <td className="px-3 py-2">รวม</td>
                      <td className="px-3 py-2 text-right tabular-nums">{summaryTotal.count.toLocaleString("th-TH")}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{summaryTotal.sum ? formatCurrency(summaryTotal.sum) : "-"}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )
          ) : activeColumns.length === 0 ? (
            <p className="py-16 text-center text-xs text-muted-foreground">เลือกอย่างน้อยหนึ่งคอลัมน์เพื่อแสดงรายงาน</p>
          ) : (
            <>
              {filteredRows.length > PREVIEW_CAP && (
                <div className="border-b border-amber-500/20 bg-amber-500/[0.06] px-4 py-2 text-xs text-amber-600 dark:text-amber-400 print:hidden">
                  แสดง {PREVIEW_CAP} จาก {filteredRows.length.toLocaleString("th-TH")} รายการบนจอ — กด “Excel/CSV” หรือ “พิมพ์” เพื่อดู/บันทึกครบทุกรายการ
                </div>
              )}
              <div className="rpt-scroll max-h-[65vh] overflow-auto print:max-h-none print:overflow-visible">
                <table className="rpt-print w-full min-w-max text-xs">
                  <thead className="sticky top-0 z-10 bg-card">
                    <tr className="border-b border-border text-left text-muted-foreground">
                      {activeColumns.map((c) => <th key={c.key} className="whitespace-nowrap bg-card px-3 py-2.5 font-medium">{c.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.length === 0 ? (
                      <tr><td colSpan={activeColumns.length} className="py-12 text-center text-muted-foreground">ไม่พบรายการที่ตรงกับเงื่อนไข</td></tr>
                    ) : (
                      filteredRows.slice(0, PREVIEW_CAP).map((row) => (
                        <tr key={row.assetId} className="avoid-break border-b border-border/50 text-foreground hover:bg-muted/30">
                          {activeColumns.map((c) => (
                            <td key={c.key} title={cellValue(row, c.key)} className={cn("max-w-[240px] truncate px-3 py-2 print:max-w-none print:whitespace-normal", c.key === "purchasePrice" && "text-right tabular-nums", c.key === "assetId" && "font-mono text-primary")}>
                              {cellValue(row, c.key) || <span className="text-muted-foreground/50">-</span>}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
