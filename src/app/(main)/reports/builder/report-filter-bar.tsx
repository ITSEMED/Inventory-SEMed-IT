"use client";

import { Printer, FileSpreadsheet, FileText, Download, Rows3, LayoutGrid, SlidersHorizontal, ChevronRight, Check } from "lucide-react";
import { BUILTINS, type Preset, type ViewMode } from "./report-columns";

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

/** แถบบนของ Report Builder (ธีม nx) — จำนวนที่แสดง · สลับมุมมอง · เปิดตัวกรองขั้นสูง · ส่งออก · รายงานแนะนำ
 *  ปุ่มสีทึบของหน้ามีปุ่มเดียวคือ "ดาวน์โหลด PDF" · ตัวเลือกสี/ประหยัดหมึกเป็นแบบเดียวกับ NxPdfActions */
export function ReportFilterBar({
  view, onViewChange, filteredCount, totalCount, activePresetName, onApplyPreset,
  advancedFilterCount, onOpenDrawer, breadcrumb, canExport, pdfLoading, inkSaver, onInkSaverChange,
  onExportCSV, onExportExcel, onPrint, onExportPdf,
}: Props) {
  return (
    <div className="nxbd-top no-print">
      {breadcrumb && breadcrumb.length > 0 && (
        <nav className="nxbd-crumb" aria-label="ทางกลับไปมุมมองสรุป">
          {breadcrumb.map((b, i) => (
            <span key={i}>
              {i > 0 && <ChevronRight aria-hidden="true" />}
              {b.onClick ? <button type="button" onClick={b.onClick}>{b.label}</button> : <b>{b.label}</b>}
            </span>
          ))}
        </nav>
      )}

      <div className="nxrp-bar">
        <div className="nxbd-left">
          <p className="nxbd-count">
            แสดง <b>{filteredCount}</b> จาก <b>{totalCount}</b> รายการ
          </p>
          <div className="nx-seg" role="group" aria-label="มุมมองของรายงาน">
            <button type="button" aria-pressed={view === "rows"} onClick={() => onViewChange("rows")}><Rows3 aria-hidden="true" />รายการ</button>
            <button type="button" aria-pressed={view === "summary"} onClick={() => onViewChange("summary")}><LayoutGrid aria-hidden="true" />สรุป</button>
          </div>
          <button type="button" className="nxr-btn" data-on={advancedFilterCount > 0} onClick={onOpenDrawer} aria-haspopup="dialog">
            <SlidersHorizontal aria-hidden="true" />ตัวกรองขั้นสูง
            {advancedFilterCount > 0 && <b aria-label={`${advancedFilterCount} เงื่อนไข`}>{advancedFilterCount}</b>}
          </button>
        </div>
        <div className="nxrp-out">
          <div className="nx-seg" role="group" aria-label="โหมดสีของ PDF" title="โหมดสีของ PDF">
            <button type="button" aria-pressed={!inkSaver} onClick={() => onInkSaverChange(false)}>สี</button>
            <button type="button" aria-pressed={inkSaver} onClick={() => onInkSaverChange(true)}>ประหยัดหมึก</button>
          </div>
          <button type="button" className="nxr-btn" onClick={onExportCSV} disabled={!canExport}><FileText aria-hidden="true" />CSV</button>
          <button type="button" className="nxr-btn" onClick={onExportExcel} disabled={!canExport}><FileSpreadsheet aria-hidden="true" />Excel</button>
          <button type="button" className="nxr-btn" onClick={onPrint} disabled={!canExport || pdfLoading}><Printer aria-hidden="true" />พิมพ์</button>
          <button type="button" className="nxr-btn pri" onClick={onExportPdf} disabled={!canExport || pdfLoading}>
            <Download aria-hidden="true" />{pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
          </button>
        </div>
      </div>

      <section className="nxdm-sec">
        <h2>รายงานแนะนำ (กดใช้ทันที)</h2>
        <div className="nxbd-presets">
          {BUILTINS.map((b) => {
            const active = activePresetName === b.name;
            return (
              <button key={b.name} type="button" className="nxbd-preset" aria-pressed={active} onClick={() => onApplyPreset(b)}>
                <b>{b.name}</b>
                {active && <em><Check aria-hidden="true" />ใช้อยู่</em>}
                <small>{b.desc}</small>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
