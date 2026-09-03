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

/**
 * ชีตแบบ "วางเซลล์เอง" (array of arrays) — ใช้เมื่อต้องทำหน้าตาให้เหมือนแบบฟอร์มกระดาษ
 *
 * `downloadXlsx()` ข้างบนใช้ `json_to_sheet` ซึ่งบังคับว่าแถวแรกคือหัวตารางที่มาจาก key ของ object
 * ทำหัวใบหลายบรรทัด เซลล์ผสาน หรือบล็อกลงชื่อท้ายใบไม่ได้เลย — ใบบันทึก KPI (FM-MR-16-1)
 * ต้องการทั้งสามอย่าง จึงต้องมีรุ่นนี้คู่กัน (ไม่ได้แทนที่ตัวเดิม หน้าอื่นยังใช้ตัวเดิมตามปกติ)
 */
export type XlsxAoaSheet = {
  name: string;
  /** ตารางเซลล์ตรง ๆ — null/undefined = เซลล์ว่าง */
  rows: (string | number | null | undefined)[][];
  /** ช่วงเซลล์ที่ผสาน (0-based) */
  merges?: { s: { r: number; c: number }; e: { r: number; c: number } }[];
  /** ความกว้างคอลัมน์ (จำนวนตัวอักษร) */
  widths?: number[];
  /** เลขแถว (0-based) ที่ต้องแรเงาพื้นหลัง+ตัวหนา (หัวตาราง) — ใช้กับ downloadXlsxAoaStyled()
   * เท่านั้น (downloadXlsxAoa() ธรรมดาใช้ SheetJS Community ที่เขียนสไตล์เซลล์ไม่ได้เลย ไม่ใช่บั๊ก
   * แต่เป็นข้อจำกัดของไลบรารีรุ่นฟรี — ดูคอมเมนต์ที่ xlsx-styled.ts) */
  headerFillRows?: number[];
  /** เลขแถว (0-based) ที่ต้องแรเงาพื้นหลังโทนต่าง (แถวรวม/เฉลี่ย) — ใช้กับ downloadXlsxAoaStyled() เท่านั้น */
  totalFillRows?: number[];
  /** ช่วงแถว (0-based, inclusive) ที่ต้องมีกรอบเส้นบางรอบทุกเซลล์ (ตารางข้อมูลจริง ไม่รวมแถวหัวใบ/
   * บล็อกลงชื่อท้ายใบ) — ใช้กับ downloadXlsxAoaStyled() เท่านั้น */
  borderRows?: { start: number; end: number };
};

export async function downloadXlsxAoa(filename: string, sheets: XlsxAoaSheet[]) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sh.rows.map((r) => r.map((c) => (c === undefined ? null : c))));
    if (sh.merges?.length) ws["!merges"] = sh.merges;
    if (sh.widths?.length) ws["!cols"] = sh.widths.map((w) => ({ wch: w }));
    // ชื่อชีตใน Excel ห้ามเกิน 31 ตัวอักษรและห้ามมี : \ / ? * [ ]
    const safe = sh.name.replace(/[:\/?*[\]]/g, "-").slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, safe);
  }
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}
