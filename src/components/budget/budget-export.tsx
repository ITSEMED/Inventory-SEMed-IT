"use client";

import { FileSpreadsheet, Download } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import { downloadXlsx } from "@/lib/export/xlsx";

type Sheet = { name: string; rows: Record<string, string | number>[] };

/**
 * ปุ่มส่งออกงบ — CSV ต่อ section (UTF-8 BOM เปิด Excel ไทยได้) + Excel รวมทุก sheet
 * หน้าตาธีม nx: ต้องอยู่ใต้ .nasx และหน้าที่ใช้ต้อง import nx-budget-money.css (.nxbg-btn) + nx-budget-projects.css (.nxrb-dl)
 * ปุ่ม Excel ทั้งเล่มเป็นปุ่มสีทึบปุ่มเดียวของหน้ารายงาน
 */
export function BudgetExport({ sheets, fileBase }: { sheets: Sheet[]; fileBase: string }) {
  function csv(sheet: Sheet) {
    const headers = sheet.rows.length ? Object.keys(sheet.rows[0]) : [];
    downloadCsv(`${fileBase}-${sheet.name}`, headers, sheet.rows.map((r) => headers.map((h) => r[h])));
  }
  async function excel() {
    await downloadXlsx(fileBase, sheets);
  }
  return (
    <div className="nxrb-dl">
      <button type="button" className="nxbg-btn solid" onClick={excel}>
        <FileSpreadsheet aria-hidden /> ดาวน์โหลด Excel ทั้งเล่ม ({sheets.length} ชีต)
      </button>
      {sheets.map((s) => (
        <button key={s.name} type="button" className="nxbg-btn" onClick={() => csv(s)} disabled={!s.rows.length}>
          <Download aria-hidden /> CSV {s.name}
        </button>
      ))}
    </div>
  );
}
