"use client";

import { FileSpreadsheet, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";

type Sheet = { name: string; rows: Record<string, string | number>[] };

function toCSV(rows: Record<string, string | number>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v: string | number) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** ปุ่มส่งออกงบ — CSV ต่อ section (UTF-8 BOM เปิด Excel ไทยได้) + Excel รวมทุก sheet */
export function BudgetExport({ sheets, fileBase }: { sheets: Sheet[]; fileBase: string }) {
  function csv(sheet: Sheet) {
    download(new Blob(["﻿" + toCSV(sheet.rows)], { type: "text/csv;charset=utf-8;" }), `${fileBase}-${sheet.name}.csv`);
  }
  async function excel() {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s.rows), s.name.slice(0, 31));
    XLSX.writeFile(wb, `${fileBase}.xlsx`);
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
