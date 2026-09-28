"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Printer, FileSpreadsheet, FileText } from "lucide-react";
import { PERIOD_LABEL } from "@/lib/report-range";
import { DatePicker } from "@/components/ui/date-picker";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import type { ReportSpec } from "@/lib/export/report-document";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";
import { FontSizePicker } from "@/components/reports/font-size-picker";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";

/** แถบเลือกช่วงเวลา + ปุ่มดาวน์โหลด PDF (react-pdf) / พิมพ์ / Excel (ซ่อนตอนพิมพ์ด้วย .no-print) */
export function ReportToolbar({ basePath, period, from, to, excelRows, excelName, pdfSpec, pdfName, keepParams, showPrint = true }: {
  basePath: string; period: string; from?: string; to?: string;
  excelRows?: Record<string, unknown>[]; excelName?: string;
  /** ส่ง spec เพื่อให้มีปุ่ม "ดาวน์โหลด PDF" ดีไซน์มาตรฐาน (react-pdf) */
  pdfSpec?: ReportSpec; pdfName?: string;
  /**
   * query อื่นที่ต้องคงไว้ตอนกดเปลี่ยนช่วงเวลา (เช่นตัวกรองคน/แผนก)
   *
   * เดิม `go()` สร้าง URL ใหม่เป็น `?period=xxx` เฉย ๆ ทิ้ง query อื่นทั้งหมด — กดเปลี่ยนจาก
   * "เดือนนี้" เป็น "ปีนี้" แล้วตัวกรองคนหลุดทันที
   * รับเป็น prop ไม่อ่าน useSearchParams() เอง เพราะจะพา param ของ DataTableUrlSync
   * จากตารางอื่นในหน้าเดียวกันติดไปด้วยโดยไม่ตั้งใจ
   */
  keepParams?: Record<string, string | undefined>;
  /** ซ่อนปุ่ม "พิมพ์" — ค่าเริ่มต้นแสดงเสมอ แต่ถ้าไม่มี pdfSpec ปุ่มนี้จะพิมพ์หน้าจอดิบผ่าน
   *  window.print() ซึ่งดูแปลกบนหน้าแดชบอร์ด (การ์ด/กราฟ CSS ไม่ได้ออกแบบมาให้พิมพ์) — หน้าที่ไม่มี
   *  pdfSpec ให้ส่ง false เพื่อซ่อนปุ่มนี้ไปเลย แทนที่จะปล่อยให้กดแล้วได้ผลลัพธ์ที่ไม่ตั้งใจ */
  showPrint?: boolean;
}) {
  const router = useRouter();
  const [cf, setCf] = useState(from ?? "");
  const [ct, setCt] = useState(to ?? "");
  const [exporting, setExporting] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();
  const kept = Object.entries(keepParams ?? {})
    .filter(([, v]) => v)
    .map(([k, v]) => `&${k}=${encodeURIComponent(v as string)}`)
    .join("");
  const go = (p: string, extra = "") => router.push(`${basePath}?period=${p}${extra}${kept}`);

  async function exportExcel() {
    if (!excelRows?.length) return;
    setExporting(true);
    try {
      await downloadXlsxSingle(excelName ?? "report", "report", excelRows);
    } finally { setExporting(false); }
  }

  async function exportPdf() {
    if (!pdfSpec) return;
    setPdfLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf({ ...pdfSpec, inkSaver, page: { ...pdfSpec.page, fontPt } }, `${pdfName ?? excelName ?? "report"}.pdf`);
    } catch (e) {
      console.error("report pdf failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally { setPdfLoading(false); }
  }

  // "พิมพ์" = พิมพ์ PDF ตัวเดียวกับปุ่มดาวน์โหลด (เอกสารหน้าตาเดียวกัน); ไม่มี spec → พิมพ์หน้าจอเดิม
  async function printReport() {
    if (!pdfSpec) { window.print(); return; }
    setPdfLoading(true);
    try {
      const { printReportPdf } = await import("@/lib/export/report-document");
      await printReportPdf({ ...pdfSpec, inkSaver, page: { ...pdfSpec.page, fontPt } });
    } catch (e) {
      console.error("report pdf failed", e);
      toast.error("พิมพ์ PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally { setPdfLoading(false); }
  }

  return (
    <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/50 p-3">
      <span className="mr-1 text-xs font-medium text-muted-foreground">ช่วงเวลา</span>
      {/* py-1.5 เดิมสูงจริงแค่ ~37px ต่ำกว่าเป้ากด 44px มือถือ (DESIGN.md §6 / audit 2569-08-22) */}
      {(["today", "week", "month", "quarter", "year", "fiscal"] as const).map((p) => (
        <button key={p} onClick={() => go(p)}
          className={`flex min-h-11 items-center rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${period === p ? "neb-pill-active" : "neb-pill"}`}>
          {PERIOD_LABEL[p]}
        </button>
      ))}
      {/* กลุ่มนี้ไม่มี flex-wrap เดิม แถวนอกครอบด้วย flex-wrap ก็จริง แต่มองกลุ่มนี้เป็นชิ้นเดียว
          ไม่แตกได้ (2 DatePicker กว้าง 144px รวมกัน ~360px) เลยล้นขอบจอ 320px แน่นอน
          เพิ่ม flex-wrap ให้ตกบรรทัดได้เองภายในกลุ่มด้วย */}
      <div className="flex flex-wrap items-center gap-1.5">
        <DatePicker value={cf} onChange={setCf} placeholder="จากวันที่" className="w-36 text-xs" />
        <span className="text-xs text-muted-foreground">–</span>
        <DatePicker value={ct} onChange={setCt} placeholder="ถึงวันที่" className="w-36 text-xs" />
        {/* เดิมเป็นข้อความเปล่า ๆ ไม่มีกรอบ ปนอยู่กับปุ่มชิปที่มีกรอบทั้งแถว เลยดูเหมือนของเสีย
            และกดยากด้วย (py-0.5) — ให้ใช้ทรงชิปเดียวกับปุ่มช่วงเวลาที่เหลือ */}
        {/* เดิมกดได้เสมอแต่เงียบไม่ทำอะไรเลยถ้ากรอกวันที่มาแค่ช่องเดียว — ปิดปุ่ม + บอกเหตุผลผ่าน title
            แทนที่จะให้ผู้ใช้กดแล้วงงว่าทำไมหน้าไม่เปลี่ยน */}
        <button onClick={() => go("custom", `&from=${cf}&to=${ct}`)}
          disabled={!cf || !ct}
          title={!cf || !ct ? "กรอกวันที่ให้ครบทั้งสองช่องก่อน" : undefined}
          className={`tap-target flex min-h-11 items-center rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${period === "custom" ? "neb-pill-active" : "neb-pill"}`}>ใช้</button>
      </div>
      {/* เช่นเดียวกับกลุ่มช่วงวันที่ด้านบน — ไม่มี flex-wrap เดิม 4 ปุ่ม (ประหยัดหมึก/Excel/PDF/พิมพ์)
          รวมกันกว้างเกินจอ 375px ล้นขอบขวาแน่นอน (audit มือถือ 2569-08-24) */}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {pdfSpec && <FontSizePicker value={fontPt} onChange={setFontPt} />}
        {pdfSpec && <InkSaverToggle value={inkSaver} onChange={setInkSaver} />}
        {excelRows && (
          <button onClick={exportExcel} disabled={exporting || !excelRows.length}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
            <FileSpreadsheet className="h-3.5 w-3.5" /> {exporting ? "กำลังส่งออก..." : "Excel"}
          </button>
        )}
        {pdfSpec && (
          <button onClick={exportPdf} disabled={pdfLoading}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-60">
            <FileText className="h-3.5 w-3.5" /> {pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
          </button>
        )}
        {showPrint && (
          <button onClick={printReport} disabled={pdfLoading}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60">
            <Printer className="h-3.5 w-3.5" /> พิมพ์
          </button>
        )}
      </div>
    </div>
  );
}
