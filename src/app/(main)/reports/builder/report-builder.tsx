"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Printer, FileSpreadsheet, FileText, GripVertical, Search, Save, FolderOpen, X, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

export interface ReportRow {
  assetId: string; deviceName: string; brand: string; series: string; serialNo: string;
  category: string; department: string; site: string; location: string; assignedTo: string;
  status: string; purchasePrice: number | null; vendor: string; warrantyEnd: string; dateAdded: string; remark: string;
}

type ColumnKey = keyof ReportRow;

const COLUMN_DEFS: Record<ColumnKey, string> = {
  assetId: "รหัสทรัพย์สิน", deviceName: "ชื่ออุปกรณ์", brand: "ยี่ห้อ", series: "รุ่น/ซีรีส์", serialNo: "Serial No.",
  category: "ประเภท", status: "สถานะ", department: "แผนก", site: "อาคาร", location: "สถานที่", assignedTo: "ผู้ครอบครอง",
  purchasePrice: "ราคาซื้อ", vendor: "ผู้ขาย", warrantyEnd: "หมดประกัน", dateAdded: "วันที่รับเข้า", remark: "หมายเหตุ",
};

const COLUMN_GROUPS: { title: string; keys: ColumnKey[] }[] = [
  { title: "ข้อมูลหลัก", keys: ["assetId", "deviceName", "brand", "series", "serialNo", "category", "status"] },
  { title: "สังกัด / ที่ตั้ง", keys: ["department", "site", "location", "assignedTo"] },
  { title: "การเงิน / จัดซื้อ", keys: ["purchasePrice", "vendor"] },
  { title: "ประกัน / วันที่", keys: ["warrantyEnd", "dateAdded"] },
  { title: "อื่นๆ", keys: ["remark"] },
];

const DEFAULT_COLUMNS: ColumnKey[] = ["assetId", "deviceName", "category", "department", "assignedTo", "status"];

const STATUS_OPTIONS = ["active", "spare", "repair", "retired", "lost"];
const STATUS_LABEL: Record<string, string> = { active: "ใช้งานอยู่", spare: "สำรอง", repair: "ส่งซ่อม", retired: "ชำรุด/ยกเลิก", lost: "สูญหาย" };

type Operator = "eq" | "ne" | "contains" | "gt" | "lt";
const OPERATORS: { value: Operator; label: string }[] = [
  { value: "eq", label: "เท่ากับ" }, { value: "ne", label: "ไม่เท่ากับ" }, { value: "contains", label: "มีคำว่า" },
  { value: "gt", label: "มากกว่า" }, { value: "lt", label: "น้อยกว่า" },
];

interface FilterRow { id: number; field: ColumnKey; operator: Operator; value: string; }
type MatchMode = "all" | "any";
type Preset = { name: string; columns: ColumnKey[]; filters: FilterRow[]; matchMode: MatchMode };
type PageOpts = { size: "A4" | "A5"; orient: "portrait" | "landscape"; fontPt: number };

const PRESET_KEY = "report:presets";
const inputCls = "h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none";

function cellValue(row: ReportRow, key: ColumnKey): string {
  const raw = row[key];
  if (key === "purchasePrice") return raw == null ? "" : formatCurrency(raw as number);
  if (key === "warrantyEnd" || key === "dateAdded") return raw ? formatDate(raw as string) : "";
  if (key === "status") return STATUS_LABEL[raw as string] ?? String(raw);
  return raw == null ? "" : String(raw);
}

function testFilter(row: ReportRow, f: FilterRow): boolean {
  const raw = row[f.field];
  if (f.field === "purchasePrice") {
    const cell = raw == null ? null : Number(raw); const cmp = Number(f.value);
    if (Number.isNaN(cmp)) return true;
    switch (f.operator) {
      case "eq": return cell === cmp; case "ne": return cell !== cmp;
      case "gt": return cell != null && cell > cmp; case "lt": return cell != null && cell < cmp;
      case "contains": return cell != null && String(cell).includes(f.value);
    }
  }
  const cell = String(raw ?? "").toLowerCase(); const val = f.value.toLowerCase();
  switch (f.operator) {
    case "eq": return cell === val; case "ne": return cell !== val;
    case "contains": return cell.includes(val); case "gt": return cell > val; case "lt": return cell < val;
  }
  return true;
}

interface Props { rows: ReportRow[]; categories: string[]; departments: string[]; sites: string[]; }

export function ReportBuilder({ rows, categories, departments, sites }: Props) {
  const [selected, setSelected] = useState<ColumnKey[]>(DEFAULT_COLUMNS);
  const [filters, setFilters] = useState<FilterRow[]>([]);
  const [matchMode, setMatchMode] = useState<MatchMode>("all");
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

  // คอลัมน์ในลำดับที่ผู้ใช้จัด (ไม่ใช่ลำดับ COLUMN_DEFS)
  const activeColumns = selected.map((k) => ({ key: k, label: COLUMN_DEFS[k] }));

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
    if (field === "department") return departments; if (field === "site") return sites; return null;
  }

  const filteredRows = useMemo(() => {
    const active = filters.filter((f) => f.value !== "");
    if (active.length === 0) return rows;
    return rows.filter((row) => matchMode === "all" ? active.every((f) => testFilter(row, f)) : active.some((f) => testFilter(row, f)));
  }, [rows, filters, matchMode]);

  // ── Presets ──
  function savePreset() {
    const name = presetName.trim(); if (!name) return;
    const p: Preset = { name, columns: selected, filters, matchMode };
    persistPresets([...presets.filter((x) => x.name !== name), p]);
    setPresetName("");
  }
  function loadPreset(name: string) {
    const p = presets.find((x) => x.name === name); if (!p) return;
    setSelected(p.columns); setFilters(p.filters); setMatchMode(p.matchMode);
    setNextId(Math.max(0, ...p.filters.map((f) => f.id)) + 1);
  }
  function deletePreset(name: string) { persistPresets(presets.filter((x) => x.name !== name)); }

  // ── Export ──
  function exportRows(): Record<string, string>[] {
    return filteredRows.map((row) => { const o: Record<string, string> = {}; for (const c of activeColumns) o[c.label] = cellValue(row, c.key); return o; });
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  }
  function exportCSV() {
    if (!activeColumns.length) return;
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [activeColumns.map((c) => esc(c.label)).join(",")];
    for (const row of filteredRows) lines.push(activeColumns.map((c) => esc(cellValue(row, c.key))).join(","));
    triggerDownload(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" }), `report-${stamp()}.csv`);
  }
  async function exportExcel() {
    if (!activeColumns.length) return;
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(exportRows()); const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report"); XLSX.writeFile(wb, `report-${stamp()}.xlsx`);
  }

  const colMatch = (k: ColumnKey) => COLUMN_DEFS[k].toLowerCase().includes(colSearch.trim().toLowerCase()) || k.toLowerCase().includes(colSearch.trim().toLowerCase());

  return (
    <div className="flex-1 space-y-5 p-6">
      {/* dynamic print CSS */}
      <style media="print">{`@page { size: ${page.size} ${page.orient}; margin: 12mm; } .rpt-print { font-size: ${page.fontPt}pt; }`}</style>

      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-muted-foreground">
          แสดง <span className="font-semibold text-foreground tabular-nums">{filteredRows.length}</span> จาก <span className="font-semibold text-foreground tabular-nums">{rows.length}</span> รายการ · <span className="tabular-nums">{activeColumns.length}</span> คอลัมน์
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={!activeColumns.length}><FileText className="h-3.5 w-3.5" /> CSV</Button>
          <Button variant="outline" size="sm" onClick={exportExcel} disabled={!activeColumns.length}><FileSpreadsheet className="h-3.5 w-3.5" /> Excel</Button>
          <Button variant="primary" size="sm" onClick={() => window.print()} disabled={!activeColumns.length}><Printer className="h-3.5 w-3.5" /> พิมพ์ / PDF</Button>
        </div>
      </div>

      {/* ── Preset bar ── */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 print:hidden">
        <FolderOpen className="h-4 w-4 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">รายงานที่บันทึก:</span>
        {presets.length === 0 && <span className="text-[11px] text-muted-foreground/70">— ยังไม่มี —</span>}
        {presets.map((p) => (
          <span key={p.name} className="group inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 py-1 pl-2.5 pr-1 text-[11px]">
            <button onClick={() => loadPreset(p.name)} className="text-foreground hover:text-primary">{p.name}</button>
            <button onClick={() => deletePreset(p.name)} aria-label="ลบ preset" className="rounded p-0.5 text-muted-foreground opacity-60 hover:text-destructive group-hover:opacity-100"><X className="h-3 w-3" /></button>
          </span>
        ))}
        <div className="ml-auto flex items-center gap-1.5">
          <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="ตั้งชื่อรายงาน..." className={cn(inputCls, "w-40")} onKeyDown={(e) => e.key === "Enter" && savePreset()} />
          <Button variant="outline" size="sm" onClick={savePreset} disabled={!presetName.trim()}><Save className="h-3.5 w-3.5" /> บันทึก</Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        {/* ── Config panel ── */}
        <div className="space-y-4 print:hidden">
          {/* Selected order (drag) */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-2.5 font-manrope text-sm font-semibold text-foreground">ลำดับคอลัมน์ <span className="text-[11px] font-normal text-muted-foreground">(ลากเพื่อจัดลำดับ)</span></h3>
            {activeColumns.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-muted-foreground">ยังไม่เลือกคอลัมน์</p>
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

          {/* Column picker (grouped + search) */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-2.5 font-manrope text-sm font-semibold text-foreground">เลือกคอลัมน์</h3>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input value={colSearch} onChange={(e) => setColSearch(e.target.value)} placeholder="ค้นหาคอลัมน์..." className={cn(inputCls, "w-full pl-8")} />
            </div>
            <div className="space-y-3">
              {COLUMN_GROUPS.map((g) => {
                const keys = g.keys.filter(colMatch);
                if (keys.length === 0) return null;
                return (
                  <div key={g.title}>
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{g.title}</p>
                    <div className="grid grid-cols-2 gap-1">
                      {keys.map((k) => {
                        const checked = selected.includes(k);
                        return (
                          <label key={k} className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-muted/50", checked ? "text-foreground" : "text-muted-foreground")}>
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

          {/* Filters (AND/OR) */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-manrope text-sm font-semibold text-foreground">เงื่อนไข</h3>
              <Button variant="outline" size="sm" onClick={addFilter}><Plus className="h-3.5 w-3.5" /> เพิ่ม</Button>
            </div>
            {filters.length > 1 && (
              <div className="mb-3 flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-1 text-[11px]">
                <span className="px-1.5 text-muted-foreground">ตรงกับ</span>
                {(["all", "any"] as MatchMode[]).map((m) => (
                  <button key={m} onClick={() => setMatchMode(m)} className={cn("flex-1 rounded-md px-2 py-1 font-medium transition-colors", matchMode === m ? "bg-primary text-background" : "text-muted-foreground hover:text-foreground")}>
                    {m === "all" ? "ทุกเงื่อนไข (AND)" : "อย่างน้อยหนึ่ง (OR)"}
                  </button>
                ))}
              </div>
            )}
            {filters.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-muted-foreground">ยังไม่มีเงื่อนไข — แสดงทุกรายการ</p>
            ) : (
              <div className="space-y-2.5">
                {filters.map((f) => {
                  const opts = optionsForField(f.field); const numeric = f.field === "purchasePrice";
                  return (
                    <div key={f.id} className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5">
                      <div className="flex items-center gap-2">
                        <select className={cn(inputCls, "flex-1")} value={f.field} onChange={(e) => updateFilter(f.id, { field: e.target.value as ColumnKey, value: "" })}>
                          {(Object.keys(COLUMN_DEFS) as ColumnKey[]).map((k) => <option key={k} value={k}>{COLUMN_DEFS[k]}</option>)}
                        </select>
                        <button type="button" onClick={() => removeFilter(f.id)} title="ลบเงื่อนไข" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground hover:border-destructive/50 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                      <div className="flex items-center gap-2">
                        <select className={cn(inputCls, "w-28 shrink-0")} value={f.operator} onChange={(e) => updateFilter(f.id, { operator: e.target.value as Operator })}>
                          {OPERATORS.map((op) => <option key={op.value} value={op.value}>{op.label}</option>)}
                        </select>
                        {opts ? (
                          <select className={cn(inputCls, "flex-1")} value={f.value} onChange={(e) => updateFilter(f.id, { value: e.target.value })}>
                            <option value="">— เลือก —</option>
                            {opts.map((o) => <option key={o} value={o}>{f.field === "status" ? STATUS_LABEL[o] ?? o : o}</option>)}
                          </select>
                        ) : (
                          <input type={numeric ? "number" : "text"} className={cn(inputCls, "flex-1")} placeholder="ค่า..." value={f.value} onChange={(e) => updateFilter(f.id, { value: e.target.value })} />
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
                <select className={cn(inputCls, "w-full")} value={page.size} onChange={(e) => setPage((p) => ({ ...p, size: e.target.value as PageOpts["size"] }))}><option value="A4">A4</option><option value="A5">A5</option></select>
              </label>
              <label className="space-y-1"><span className="text-muted-foreground">แนวกระดาษ</span>
                <select className={cn(inputCls, "w-full")} value={page.orient} onChange={(e) => setPage((p) => ({ ...p, orient: e.target.value as PageOpts["orient"] }))}><option value="portrait">แนวตั้ง</option><option value="landscape">แนวนอน</option></select>
              </label>
              <label className="col-span-2 space-y-1"><span className="text-muted-foreground">ขนาดฟอนต์ {page.fontPt}pt</span>
                <input type="range" min={7} max={13} value={page.fontPt} onChange={(e) => setPage((p) => ({ ...p, fontPt: Number(e.target.value) }))} className="w-full accent-[hsl(var(--primary))]" />
              </label>
            </div>
          </div>
        </div>

        {/* ── Preview ── */}
        <div className="min-w-0 rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3 print:hidden">
            <h3 className="font-manrope text-sm font-semibold text-foreground">ตัวอย่างรายงาน</h3>
            <span className="text-[11px] tabular-nums text-muted-foreground">{filteredRows.length} / {rows.length}</span>
          </div>
          {/* print header */}
          <div className="hidden px-4 pt-4 print:block">
            <p className="text-sm font-semibold">รายงานทรัพย์สิน IT · SEMed</p>
            <p className="text-xs text-muted-foreground">พิมพ์เมื่อ {formatDate(new Date().toISOString())} · {filteredRows.length} รายการ</p>
          </div>
          {activeColumns.length === 0 ? (
            <p className="py-16 text-center text-xs text-muted-foreground">เลือกอย่างน้อยหนึ่งคอลัมน์เพื่อแสดงรายงาน</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="rpt-print w-full min-w-max text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    {activeColumns.map((c) => <th key={c.key} className="whitespace-nowrap px-3 py-2.5 font-medium">{c.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr><td colSpan={activeColumns.length} className="py-12 text-center text-muted-foreground">ไม่พบรายการที่ตรงกับเงื่อนไข</td></tr>
                  ) : (
                    filteredRows.map((row) => (
                      <tr key={row.assetId} className="avoid-break border-b border-border/50 text-foreground hover:bg-muted/30">
                        {activeColumns.map((c) => (
                          <td key={c.key} className={cn("whitespace-nowrap px-3 py-2", c.key === "purchasePrice" && "text-right tabular-nums", c.key === "assetId" && "font-mono text-primary")}>
                            {cellValue(row, c.key) || <span className="text-muted-foreground/50">-</span>}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
