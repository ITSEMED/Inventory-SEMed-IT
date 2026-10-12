"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, GripVertical, Search, X, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  COLUMN_DEFS, COLUMN_GROUPS, NUMERIC_FIELDS, OPERATORS, STATUS_LABEL,
  type ColumnKey, type FilterRow, type MatchMode, type PageOpts, type ViewMode,
} from "./report-columns";
import { REPORT_FONT_PT_MAX as FONT_PT_MAX, REPORT_FONT_PT_MIN as FONT_PT_MIN } from "@/lib/export/report-font";

const inputCls = "h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none";

interface Props {
  open: boolean;
  onClose: () => void;
  view: ViewMode;
  selected: ColumnKey[];
  onToggleColumn: (k: ColumnKey) => void;
  onMoveColumn: (from: number, to: number) => void;
  filters: FilterRow[];
  matchMode: MatchMode;
  onAddFilter: () => void;
  onUpdateFilter: (id: number, patch: Partial<FilterRow>) => void;
  onRemoveFilter: (id: number) => void;
  onMatchModeChange: (m: MatchMode) => void;
  optionsForField: (field: ColumnKey) => string[] | null;
  page: PageOpts;
  onPageChange: (p: PageOpts) => void;
}

/** แผงเงื่อนไขขั้นสูง + เลือก/จัดลำดับคอลัมน์ + ตั้งค่า PDF — เปิดเป็น drawer ด้านขวา
 * ไม่บังตารางเหมือนแผงคงที่ 340px แบบเดิม, งานส่วนใหญ่ (ค้นหา/เรียง/กรองเร็ว) อยู่ในแถบบนแล้ว
 * หน้าเป็นธีม nx แล้ว: ต้อง portal ไป body เพราะราก .nxr ของหน้าเป็น container (position: fixed ข้างในจะยึดกับกล่องนั้น ไม่ใช่จอ)
 * และปุ่ม Tailwind ใต้ .nasx เสียพื้น/ขอบ — แผงใส่คลาส dialog-content / dialog-overlay ให้กฎกลางท้าย nx-theme.css ตั้งสีให้ ตัวควบคุมข้างในคงเดิม */
export function ReportFilterDrawer({
  open, onClose, view,
  selected, onToggleColumn, onMoveColumn,
  filters, matchMode, onAddFilter, onUpdateFilter, onRemoveFilter, onMatchModeChange, optionsForField,
  page, onPageChange,
}: Props) {
  const [colSearch, setColSearch] = useState("");
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const activeColumns = selected.map((k) => ({ key: k, label: COLUMN_DEFS[k] }));
  const colMatch = (k: ColumnKey) => COLUMN_DEFS[k].toLowerCase().includes(colSearch.trim().toLowerCase()) || k.toLowerCase().includes(colSearch.trim().toLowerCase());

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ตัวกรองขั้นสูง" className="fixed inset-0 z-[90] print:hidden">
      <div className="dialog-overlay absolute inset-0 bg-background/75 backdrop-blur-md" onClick={onClose} />
      <div className="dialog-content absolute inset-y-0 right-0 flex w-full max-w-sm flex-col overflow-y-auto border-l border-border bg-background p-4 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-manrope text-sm font-semibold text-foreground">ตัวกรองขั้นสูง</h2>
          <button onClick={onClose} aria-label="ปิด" className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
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
                      onDrop={() => { if (dragIdx != null && dragIdx !== i) onMoveColumn(dragIdx, i); setDragIdx(null); }}
                      className={cn("flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-2 py-1.5 text-xs", dragIdx === i && "opacity-50")}>
                      <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-muted-foreground" />
                      <span className="flex-1 truncate text-foreground">{c.label}</span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button type="button" onClick={() => i > 0 && onMoveColumn(i, i - 1)} disabled={i === 0} aria-label={`ย้าย ${c.label} ขึ้น`}
                          className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30">▲</button>
                        <button type="button" onClick={() => i < activeColumns.length - 1 && onMoveColumn(i, i + 1)} disabled={i === activeColumns.length - 1} aria-label={`ย้าย ${c.label} ลง`}
                          className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30">▼</button>
                      </div>
                      <button onClick={() => onToggleColumn(c.key)} aria-label={`เอา ${c.label} ออก`} className="rounded p-0.5 text-muted-foreground hover:text-destructive"><X className="h-3.5 w-3.5" /></button>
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
                              <input type="checkbox" className="sr-only" checked={checked} onChange={() => onToggleColumn(k)} />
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

          {/* Advanced filters */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-manrope text-sm font-semibold text-foreground">เงื่อนไขขั้นสูง</h3>
              <Button variant="outline" size="sm" onClick={onAddFilter}><Plus className="h-3.5 w-3.5" /> เพิ่ม</Button>
            </div>
            {filters.length > 1 && (
              <div className="mb-3 flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-1 text-xs">
                <span className="px-1.5 text-muted-foreground">ตรงกับ</span>
                {(["all", "any"] as MatchMode[]).map((m) => (
                  <button key={m} onClick={() => onMatchModeChange(m)} className={cn("flex-1 rounded-md px-2 py-1 font-medium transition-colors", matchMode === m ? "bg-primary text-background" : "text-muted-foreground hover:text-foreground")}>
                    {m === "all" ? "ทุกเงื่อนไข (AND)" : "อย่างน้อยหนึ่ง (OR)"}
                  </button>
                ))}
              </div>
            )}
            {filters.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted-foreground">ยังไม่มีเงื่อนไขเพิ่มเติม — ใช้ช่องค้นหา/ตัวกรองด้านบนได้เลย</p>
            ) : (
              <div className="space-y-2.5">
                {filters.map((f) => {
                  const opts = optionsForField(f.field); const numeric = NUMERIC_FIELDS.has(f.field);
                  return (
                    <div key={f.id} className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5">
                      <div className="flex items-center gap-2">
                        <Select className={cn(inputCls, "flex-1")} value={f.field} onChange={(e) => onUpdateFilter(f.id, { field: e.target.value as ColumnKey, value: "" })} aria-label="ฟิลด์เงื่อนไข">
                          {(Object.keys(COLUMN_DEFS) as ColumnKey[]).map((k) => <option key={k} value={k}>{COLUMN_DEFS[k]}</option>)}
                        </Select>
                        <button type="button" onClick={() => onRemoveFilter(f.id)} title="ลบเงื่อนไข" aria-label="ลบเงื่อนไข" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground hover:border-destructive/50 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                      <div className="flex items-center gap-2">
                        <Select className={cn(inputCls, "w-28 shrink-0")} value={f.operator} onChange={(e) => onUpdateFilter(f.id, { operator: e.target.value as FilterRow["operator"] })} aria-label="ตัวดำเนินการ">
                          {OPERATORS.map((op) => <option key={op.value} value={op.value}>{op.label}</option>)}
                        </Select>
                        {opts ? (
                          <Select className={cn(inputCls, "flex-1")} value={f.value} onChange={(e) => onUpdateFilter(f.id, { value: e.target.value })} aria-label="ค่าเงื่อนไข">
                            <option value="">— เลือก —</option>
                            {opts.map((o) => <option key={o} value={o}>{f.field === "status" ? STATUS_LABEL[o] ?? o : o}</option>)}
                          </Select>
                        ) : (
                          <input type={numeric ? "number" : "text"} className={cn(inputCls, "flex-1")} placeholder={f.field === "ram" ? "GB เช่น 8" : "ค่า..."} value={f.value} onChange={(e) => onUpdateFilter(f.id, { value: e.target.value })} aria-label="ค่าเงื่อนไข" />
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
                <Select className={cn(inputCls, "w-full")} value={page.size} onChange={(e) => onPageChange({ ...page, size: e.target.value as PageOpts["size"] })} aria-label="ขนาดกระดาษ"><option value="A4">A4</option><option value="A5">A5</option></Select>
              </label>
              <label className="space-y-1"><span className="text-muted-foreground">แนวกระดาษ</span>
                <Select className={cn(inputCls, "w-full")} value={page.orient} onChange={(e) => onPageChange({ ...page, orient: e.target.value as PageOpts["orient"] })} aria-label="แนวกระดาษ"><option value="portrait">แนวตั้ง</option><option value="landscape">แนวนอน</option></Select>
              </label>
              <label className="col-span-2 space-y-1"><span className="text-muted-foreground">ขนาดตัวอักษรในตาราง {page.fontPt}pt</span>
                <input type="range" min={FONT_PT_MIN} max={FONT_PT_MAX} value={page.fontPt} onChange={(e) => onPageChange({ ...page, fontPt: Number(e.target.value) })} className="w-full accent-[hsl(var(--primary))]" aria-label="ขนาดตัวอักษรในตาราง" />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
