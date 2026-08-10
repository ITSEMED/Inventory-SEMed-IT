"use client";

import { Printer, FileSpreadsheet, FileText, Loader2, Sparkles, Rows3, LayoutGrid, SlidersHorizontal, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BUILTINS, type Preset, type ViewMode } from "./report-columns";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";

interface Props {
  view: ViewMode;
  onViewChange: (v: ViewMode) => void;
  filteredCount: number;
  totalCount: number;
  activePresetName: string | null;
  onApplyPreset: (p: Preset & { desc: string }) => void;
  advancedFilterCount: number;
  onOpenDrawer: () => void;
  breadcrumb?: { label: string; onClick?: () => void }[];
  canExport: boolean;
  pdfLoading: boolean;
  inkSaver: boolean;
  onInkSaverChange: (v: boolean) => void;
  onExportCSV: () => void;
  onExportExcel: () => void;
  onPrint: () => void;
  onExportPdf: () => void;
}

/** แถบบนของ Report Builder — เดิมอยู่ในแผงคงที่ 340px, ย้ายมาไว้บนเพื่อให้ตารางได้จอเต็ม */
export function ReportFilterBar({
  view, onViewChange, filteredCount, totalCount, activePresetName, onApplyPreset,
  advancedFilterCount, onOpenDrawer, breadcrumb, canExport, pdfLoading, inkSaver, onInkSaverChange,
  onExportCSV, onExportExcel, onPrint, onExportPdf,
}: Props) {
  return (
    <div className="space-y-3 print:hidden">
      {breadcrumb && breadcrumb.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          {breadcrumb.map((b, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="h-3 w-3" />}
              {b.onClick ? (
                <button onClick={b.onClick} className="text-primary hover:underline">{b.label}</button>
              ) : (
                <span className="font-medium text-foreground">{b.label}</span>
              )}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          แสดง <span className="font-semibold text-foreground tabular-nums">{filteredCount}</span> จาก <span className="font-semibold text-foreground tabular-nums">{totalCount}</span> รายการ
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5">
            <button onClick={() => onViewChange("rows")} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs", view === "rows" ? "bg-primary text-background" : "text-muted-foreground hover:text-foreground")}><Rows3 className="h-3.5 w-3.5" /> รายการ</button>
            <button onClick={() => onViewChange("summary")} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs", view === "summary" ? "bg-primary text-background" : "text-muted-foreground hover:text-foreground")}><LayoutGrid className="h-3.5 w-3.5" /> สรุป</button>
          </div>
          <button
            onClick={onOpenDrawer}
            className={cn("flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors",
              advancedFilterCount > 0 ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-card/50 text-muted-foreground hover:text-foreground")}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> ตัวกรองขั้นสูง
            {advancedFilterCount > 0 && <span className="rounded-md bg-primary/20 px-1.5 py-0.5 text-2xs tabular-nums">{advancedFilterCount}</span>}
          </button>
          <InkSaverToggle value={inkSaver} onChange={onInkSaverChange} />
          <Button variant="outline" size="sm" onClick={onExportCSV} disabled={!canExport}><FileText className="h-3.5 w-3.5" /> CSV</Button>
          <Button variant="outline" size="sm" onClick={onExportExcel} disabled={!canExport}><FileSpreadsheet className="h-3.5 w-3.5" /> Excel</Button>
          <Button variant="outline" size="sm" onClick={onPrint} disabled={!canExport || pdfLoading}><Printer className="h-3.5 w-3.5" /> พิมพ์</Button>
          <Button variant="primary" size="sm" onClick={onExportPdf} disabled={!canExport || pdfLoading}>
            {pdfLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} {pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-3">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground"><Sparkles className="h-4 w-4 text-primary" /> รายงานแนะนำ (กดใช้ทันที)</p>
        <div className="flex flex-wrap gap-2">
          {BUILTINS.map((b) => {
            const active = activePresetName === b.name;
            return (
              <button key={b.name} onClick={() => onApplyPreset(b)}
                className={cn("max-w-[220px] rounded-lg border px-3 py-1.5 text-left text-xs transition-colors",
                  active ? "border-primary/50 bg-primary/10" : "border-border bg-muted/40 hover:border-primary/40 hover:bg-primary/5")}>
                <span className={cn("block font-medium", active ? "text-primary" : "text-foreground")}>{b.name}</span>
                <span className="block truncate text-2xs text-muted-foreground">{b.desc}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
