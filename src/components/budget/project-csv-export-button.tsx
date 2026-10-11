"use client";

import { Download } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";

export type ProjectCsvRow = {
  name: string; picEmail: string | null; startDate: string; targetDate: string;
  planPct: number; actualPct: number; statusLabel: string;
};

const HEADER = ["กิจกรรม", "P.I.C", "วันเริ่ม", "วันเป้าหมาย", "%Plan", "%Result", "สถานะ"];

/** ปุ่ม CSV ด่วนของหน้ารายละเอียดโครงการ — คู่กับปุ่ม PDF (NxBudgetPdf) ในแถบบนของหน้า
    ต้นแบบ Obeya มีปุ่ม "CSV" แยกจาก PDF ไว้มุมขวาบนของหน้า KPI Board · ต้องอยู่ใต้ .nasx (ปุ่ม .nxbg-btn) */
export function ProjectCsvExportButton({ projectName, rows }: { projectName: string; rows: ProjectCsvRow[] }) {
  function onExport() {
    downloadCsv(
      `budget-project-${projectName}-activities`,
      HEADER,
      rows.map((r) => [r.name, r.picEmail ?? "-", r.startDate, r.targetDate, `${r.planPct}%`, `${r.actualPct}%`, r.statusLabel]),
    );
  }
  return (
    // "ดาวน์โหลด CSV" ไม่ใช่แค่ "CSV" ล้วน ๆ — ให้ตรงกับ verb ของปุ่ม PDF ข้าง ๆ กัน
    // ("ดาวน์โหลด PDF") เดิมสองปุ่ม export คู่กันใช้รูปประโยคคนละแบบ (audit เชิง consistency 2569-08-22)
    <button type="button" className="nxbg-btn" onClick={onExport} disabled={rows.length === 0}>
      <Download aria-hidden /> ดาวน์โหลด CSV
    </button>
  );
}
