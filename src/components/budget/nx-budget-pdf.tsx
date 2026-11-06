"use client";

import { Select } from "@/components/ui/select";
import { useState } from "react";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import type { ReportSpec } from "@/lib/export/report-document";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { REPORT_FONT_PT_CHOICES } from "@/lib/export/report-font";

/**
 * ปุ่มดาวน์โหลด PDF ของหมวดงบในธีม nx — ตรรกะเดียวกับ components/reports/pdf-export-button.tsx ทุกอย่าง
 * (ขนาดตัวอักษรและโหมดสีเก็บใน localStorage ใช้ร่วมทั้งแอป) ต่างกันแค่หน้าตา
 * ต้องอยู่ใต้ .nasx และหน้าที่ใช้ต้อง import nx-budget-money.css (.nxbg-btn, .nxbg-in) + nx-budget-projects.css (.nxbg-pdf)
 * ตัวเดิม (PdfExportButton) เขียนด้วยคลาส Tailwind — วางใต้ .nasx แล้ว reset ของปุ่มในธีมล้างพื้น/ขอบ/สีทิ้ง จึงใช้ที่นี่ไม่ได้
 */
export function NxBudgetPdf({ spec, name, label = "ดาวน์โหลด PDF" }: { spec: ReportSpec; name: string; label?: string }) {
  const [loading, setLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();

  async function onExport() {
    setLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      // page อื่น ๆ (ขนาด/แนวกระดาษ) คงของรายงานนั้นไว้เสมอ — แต่ละรายงานจูนมาเอง
      await downloadReportPdf({ ...spec, inkSaver, page: { ...spec.page, fontPt } }, name.endsWith(".pdf") ? name : `${name}.pdf`);
    } catch (e) {
      console.error("report pdf failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="nxbg-pdf">
      <Select className="nxbg-in" value={String(fontPt)} onChange={(e) => setFontPt(Number(e.target.value))} aria-label="ขนาดตัวอักษรใน PDF" title="ขนาดตัวอักษรในตารางของ PDF">
        {REPORT_FONT_PT_CHOICES.map((c) => <option key={c.pt} value={String(c.pt)}>{`${c.label} ${c.pt}pt`}</option>)}
      </Select>
      <div className="nx-seg" role="group" aria-label="โหมดสีของ PDF" title="โหมดสีของ PDF">
        <button type="button" aria-pressed={!inkSaver} onClick={() => setInkSaver(false)}>สี</button>
        <button type="button" aria-pressed={inkSaver} onClick={() => setInkSaver(true)}>ประหยัดหมึก</button>
      </div>
      <button type="button" className="nxbg-btn" disabled={loading} onClick={onExport}>
        <FileText aria-hidden /> {loading ? "กำลังสร้าง…" : label}
      </button>
    </div>
  );
}
