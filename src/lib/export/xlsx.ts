/**
 * Export helper กลาง — Excel (.xlsx)
 * มาตรฐานเดียวกันทุกหน้า: header จาก key ของ object, ความกว้างคอลัมน์อัตโนมัติ, autofilter บนหัวตาราง
 * โหลด `xlsx` แบบ dynamic (ลด bundle) แทนโค้ด book_new/writeFile ที่เคยซ้ำหลายไฟล์
 */

export type XlsxSheet = {
  name: string;
  rows: Record<string, unknown>[];
  /** กำหนดความกว้างคอลัมน์เอง (จำนวนตัวอักษร) — ไม่ใส่ = คำนวณอัตโนมัติ */
  widths?: number[];
};

/** ดาวน์โหลดเวิร์กบุ๊ก Excel (รองรับหลายชีต) */
export async function downloadXlsx(filename: string, sheets: XlsxSheet[]) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();

  for (const sh of sheets) {
    const ws = XLSX.utils.json_to_sheet(sh.rows);
    if (sh.rows.length) {
      const keys = Object.keys(sh.rows[0]);
      // ความกว้างคอลัมน์: ใช้ที่กำหนด หรือคำนวณจากความยาวเนื้อหา (คุมช่วง 10–60)
      ws["!cols"] = sh.widths
        ? sh.widths.map((w) => ({ wch: w }))
        : keys.map((k) => {
            const maxLen = Math.max(k.length, ...sh.rows.map((r) => String(r[k] ?? "").length));
            return { wch: Math.min(60, Math.max(10, maxLen + 2)) };
          });
      // autofilter บนแถวหัวตาราง — กรอง/เรียงได้ทันทีใน Excel
      ws["!autofilter"] = {
        ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: sh.rows.length, c: keys.length - 1 } }),
      };
    }
    XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  }

  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

/** ทางลัดชีตเดียว */
export function downloadXlsxSingle(filename: string, sheetName: string, rows: Record<string, unknown>[], widths?: number[]) {
  return downloadXlsx(filename, [{ name: sheetName, rows, widths }]);
}
