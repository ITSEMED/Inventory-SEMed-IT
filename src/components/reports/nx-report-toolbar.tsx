"use client";

import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { PERIOD_LABEL } from "@/lib/report-range";
import type { ReportSpec } from "@/lib/export/report-document";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { REPORT_FONT_PT_CHOICES } from "@/lib/export/report-font";

const PERIODS = ["today", "week", "month", "quarter", "year", "fiscal"] as const;

/**
 * ปุ่มออกเอกสารของหน้ารายงานในธีม nx — ตัวเลือก PDF (ขนาดตัวอักษร · สี/ประหยัดหมึก) + พิมพ์ / ดาวน์โหลด PDF
 * ตรรกะเหมือน components/reports/report-toolbar.tsx ทุกอย่าง (เอกสารเดียวกัน) ต่างกันแค่หน้าตา
 * ใช้เดี่ยว ๆ ได้ในหน้าที่ไม่มีช่วงเวลา (เช่นรายงานรายเครื่อง) — วางในกล่อง .nxrp-bar
 * CSS อยู่ที่ components/repairs/nx-repair-report.css (.nxrp-out, .nxrp-sel) — หน้าที่ใช้ต้อง import ไฟล์นั้น
 */
export function NxExcelButton({ rows, name }: { rows: Record<string, unknown>[]; name: string }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    if (!rows.length) return;
    setBusy(true);
    try {
      const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
      await downloadXlsxSingle(name, "report", rows);
    } catch (e) {
      toast.error(`Excel: ${(e as Error).message}`);
    } finally { setBusy(false); }
  }
  return <button type="button" className="nxr-btn" disabled={busy || !rows.length} onClick={run}><FileSpreadsheet aria-hidden="true" />{busy ? "กำลังส่งออก…" : "Excel"}</button>;
}

export function NxPdfActions({ pdfSpec, pdfName, quiet, excelRows, excelName, ctrlP }: {
  pdfSpec: ReportSpec; pdfName: string;
  /**
   * กด Ctrl+P / ⌘P แล้วพิมพ์ PDF ตัวเดียวกับปุ่ม "พิมพ์" แทนการพิมพ์หน้าเว็บ — ผู้ใช้เลือก 2569-10-18 ให้หน้าที่เคยมีสำเนาพิมพ์
   * HTML ซ้ำกับ PDF (ผู้บริหาร PM ผู้ให้บริการ Predictive Showback) เหลือหน้าตาเดียว · เปิดเฉพาะหน้าที่ส่งมา ไม่กระทบหน้าอื่น
   */
  ctrlP?: boolean;
  /** มี = เพิ่มปุ่ม Excel ไว้หน้าปุ่มพิมพ์ (ข้อมูลชุดเดียวกับ ReportToolbar เดิม) */
  excelRows?: Record<string, unknown>[]; excelName?: string;
  /** หน้าที่มีปุ่มหลักของตัวเองอยู่แล้ว (เช่น /defects มีปุ่มแจ้งอุปกรณ์ชำรุด) — ปุ่มดาวน์โหลดเป็นปุ่มโปร่ง หน้าหนึ่งมีปุ่มสีทึบปุ่มเดียว */
  quiet?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();

  const runRef = useRef<(a: "download" | "print") => void>(() => {});
  useEffect(() => {
    if (!ctrlP) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "p") { e.preventDefault(); runRef.current("print"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ctrlP]);

  async function run(action: "download" | "print") {
    setBusy(true);
    try {
      const spec = { ...pdfSpec, inkSaver, page: { ...pdfSpec.page, fontPt } };
      const mod = await import("@/lib/export/report-document");
      if (action === "download") await mod.downloadReportPdf(spec, `${pdfName}.pdf`);
      else await mod.printReportPdf(spec);
    } catch (e) {
      console.error("report pdf failed", e);
      toast.error(`${action === "download" ? "สร้าง PDF ไม่สำเร็จ" : "พิมพ์ PDF ไม่สำเร็จ"}: ${(e as Error).message}`);
    } finally { setBusy(false); }
  }
  // อัปเดตหลัง render (ห้ามเขียน ref ระหว่าง render) — ปุ่มลัดเรียกฟังก์ชันล่าสุดที่เห็น busy/inkSaver/fontPt ปัจจุบัน
  useEffect(() => { runRef.current = (a) => { if (!busy) void run(a); }; });

  return (
    <div className="nxrp-out">
      <Select className="nxrp-sel" value={String(fontPt)} onChange={(e) => setFontPt(Number(e.target.value))} aria-label="ขนาดตัวอักษรใน PDF" title="ขนาดตัวอักษรในตารางของ PDF">
        {REPORT_FONT_PT_CHOICES.map((c) => <option key={c.pt} value={String(c.pt)}>{`ตัวอักษร${c.label} ${c.pt}pt`}</option>)}
      </Select>
      <div className="nx-seg" role="group" aria-label="โหมดสีของ PDF">
        <button type="button" aria-pressed={!inkSaver} onClick={() => setInkSaver(false)}>สี</button>
        <button type="button" aria-pressed={inkSaver} onClick={() => setInkSaver(true)}>ประหยัดหมึก</button>
      </div>
      {excelRows && <NxExcelButton rows={excelRows} name={excelName ?? pdfName} />}
      <button type="button" className="nxr-btn" disabled={busy} onClick={() => run("print")}><Printer aria-hidden="true" />พิมพ์</button>
      <button type="button" className={quiet ? "nxr-btn" : "nxr-btn pri"} disabled={busy} onClick={() => run("download")}><Download aria-hidden="true" />{busy ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}</button>
    </div>
  );
}

/**
 * แถบเครื่องมือของหน้ารายงานที่มีช่วงเวลา — ช่วงเวลา (เปลี่ยนแล้วโหลดหน้าใหม่ผ่าน query เหมือน ReportToolbar เดิม) + NxPdfActions
 */
export function NxReportToolbar({ basePath, period, from, to, pdfSpec, pdfName, keepParams, pdfQuiet, pdfCtrlP, excelRows, excelName }: {
  basePath: string; period: string; from?: string; to?: string;
  /** ไม่ส่ง = หน้านั้นไม่มีเอกสาร PDF (แสดงเฉพาะช่วงเวลา และปุ่ม Excel ถ้ามี) */
  pdfSpec?: ReportSpec; pdfName?: string;
  excelRows?: Record<string, unknown>[]; excelName?: string;
  /** query อื่นที่ต้องคงไว้ตอนเปลี่ยนช่วงเวลา (เช่น ชนิดรายงาน) — รับเป็น prop ไม่อ่าน useSearchParams() เอง เหมือน ReportToolbar เดิม */
  keepParams?: Record<string, string | undefined>;
  /** ส่งต่อเป็น quiet ของ NxPdfActions */
  pdfQuiet?: boolean;
  /** ส่งต่อเป็น ctrlP ของ NxPdfActions — Ctrl+P พิมพ์ PDF แทนหน้าเว็บ */
  pdfCtrlP?: boolean;
}) {
  const router = useRouter();
  const [customOpen, setCustomOpen] = useState(period === "custom");
  const [cf, setCf] = useState(from ?? "");
  const [ct, setCt] = useState(to ?? "");

  const kept = Object.entries(keepParams ?? {}).filter(([, v]) => v).map(([k, v]) => `&${k}=${encodeURIComponent(v as string)}`).join("");
  const go = (p: string, extra = "") => router.push(`${basePath}?period=${p}${extra}${kept}`);
  const customReady = cf !== "" && ct !== "";

  return (
    <>
      <div className="nxrp-bar">
        <div className="nxrp-period" role="group" aria-label="ช่วงเวลาของรายงาน">
          {PERIODS.map((p) => (
            <button key={p} type="button" className="nxr-chip" aria-pressed={period === p && !customOpen} onClick={() => { setCustomOpen(false); go(p); }}>{PERIOD_LABEL[p]}</button>
          ))}
          <button type="button" className="nxr-chip" aria-pressed={customOpen} aria-expanded={customOpen} onClick={() => setCustomOpen((v) => !v)}>กำหนดเอง</button>
        </div>
        {pdfSpec
          ? <NxPdfActions pdfSpec={pdfSpec} pdfName={pdfName ?? excelName ?? "report"} quiet={pdfQuiet} ctrlP={pdfCtrlP} excelRows={excelRows} excelName={excelName} />
          : excelRows && <div className="nxrp-out"><NxExcelButton rows={excelRows} name={excelName ?? "report"} /></div>}
      </div>
      {customOpen && (
        <div className="nxrp-custom nx-still">
          <label>ตั้งแต่วันที่<DatePicker aria-label="ตั้งแต่วันที่" value={cf} onChange={(nv: string) => setCf(nv)} max={ct || undefined} quick="from" /></label>
          <label>ถึงวันที่<DatePicker aria-label="ถึงวันที่" value={ct} onChange={(nv: string) => setCt(nv)} min={cf || undefined} quick="to" /></label>
          <button type="button" className="nxr-btn" disabled={!customReady} title={customReady ? undefined : "กรอกวันที่ให้ครบทั้งสองช่องก่อน"}
            onClick={() => go("custom", `&from=${cf}&to=${ct}`)}>ใช้ช่วงนี้</button>
        </div>
      )}
    </>
  );
}
