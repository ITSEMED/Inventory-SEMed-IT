"use client";

import { FileSpreadsheet, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadCsv } from "@/lib/export/csv";
import { downloadXlsx } from "@/lib/export/xlsx";

type Sheet = { name: string; rows: Record<string, string | number>[] };

/** ปุ่มส่งออกงบ — CSV ต่อ section (UTF-8 BOM เปิด Excel ไทยได้) + Excel รวมทุก sheet */
export function BudgetExport({ sheets, fileBase }: { sheets: Sheet[]; fileBase: string }) {
  function csv(sheet: Sheet) {
    const headers = sheet.rows.length ? Object.keys(sheet.rows[0]) : [];
    downloadCsv(`${fileBase}-${sheet.name}`, headers, sheet.rows.map((r) => headers.map((h) => r[h])));
  }
  async function excel() {
    await downloadXlsx(fileBase, sheets);
  }
  return (
    <div className="flex flex-wrap gap-2">
      {sheets.map((s) => (
        <Button key={s.name} variant="outline" size="sm" onClick={() => csv(s)} disabled={!s.rows.length}>
          <FileDown className="h-4 w-4" /> CSV {s.name}
        </Button>
      ))}
      <Button size="sm" onClick={excel}>
        <FileSpreadsheet className="h-4 w-4" /> ดาวน์โหลด Excel ทั้งเล่ม
      </Button>
    </div>
  );
}
