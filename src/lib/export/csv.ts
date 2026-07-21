/**
 * Export helper กลาง — CSV (UTF-8 BOM ให้ Excel เปิดภาษาไทยไม่เพี้ยน)
 * แทนโค้ด CSV/anchor-download ที่เคยเขียนซ้ำในหลายไฟล์ ให้ทุกหน้าออกไฟล์รูปแบบเดียวกัน
 */

export type Cell = string | number | null | undefined;

/** trigger ดาวน์โหลด Blob เป็นไฟล์ (ใช้ร่วมกับ CSV/PDF) */
export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const esc = (v: Cell) => `"${String(v ?? "").replace(/"/g, '""')}"`;

/** ดาวน์โหลดตารางเป็น CSV */
export function downloadCsv(filename: string, headers: string[], rows: Cell[][]) {
  const csv = [headers, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  triggerDownload(blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
}
