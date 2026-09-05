import type { XlsxAoaSheet } from "./xlsx";

/**
 * ดาวน์โหลดเวิร์กบุ๊ก Excel แบบ "มีสี/กรอบ" — คู่ขนานกับ downloadXlsxAoa() ใน xlsx.ts
 *
 * ทำไมต้องแยกไฟล์/ไลบรารีต่างหาก: `xlsx` (SheetJS) รุ่นฟรี/โอเพนซอร์สที่ระบบนี้ใช้อยู่ **เขียนสี
 * พื้นหลัง/กรอบเซลล์/ตัวหนาลงไฟล์ไม่ได้เลย** เป็นข้อจำกัดของตัวไลบรารีเอง (ความสามารถนี้มีเฉพาะรุ่น
 * Pro ที่เสียเงิน) — ผู้ใช้แจ้ง 2569-09-03 ว่าไฟล์ Excel ของ KPI (FM-MR-16-1) ต้องเอาไปวางบนเซิร์ฟเวอร์
 * กลางขององค์กร จึงต้องหน้าตาเหมือนต้นฉบับจริง (มีสีหัวตาราง/แถวรวม/กรอบเซลล์) ไม่ใช่แค่ตารางข้อมูลดิบ
 *
 * ใช้ `exceljs` เฉพาะจุดนี้จุดเดียว — **ไม่แตะ downloadXlsxAoa()/downloadXlsx() เดิม** เพราะยังมีจุดอื่น
 * ในระบบเรียกใช้อยู่ (ไม่อยากเปลี่ยนพฤติกรรม export ที่ใช้งานปกติอยู่แล้วโดยไม่ตั้งใจ)
 *
 * สีอ้างอิงจากไฟล์ต้นฉบับจริง (`FM-MR-16-1 ใบบันทึก KPI เทคโนโลยีสารสนเทศ.xls`) ที่ผู้ใช้ส่งมาก่อนหน้านี้
 * แกะด้วย SheetJS cellStyles reader: หัวตาราง = CC99FF (ม่วงอ่อน), แถว "รวม/เฉลี่ย" = CCFFFF (ฟ้าอ่อน)
 * — ไฟล์ต้นฉบับเป็น .xls (BIFF เก่า) ตัวอ่านไม่คืนค่า font/border ให้เลย (อาจเพราะต้นฉบับไม่ได้ตั้งกรอบ
 * เอง ใช้แค่เส้น gridline ปกติของ Excel) จึงเพิ่มกรอบเส้นบางเองให้ตารางข้อมูล เป็นค่ามาตรฐานที่สมเหตุผล
 * กับฟอร์ม ISO แบบนี้ ไม่ได้แกะมาจากไฟล์ตรงๆ
 */

const HEADER_FILL = "FFCC99FF"; // ARGB — ExcelJS ต้องมี alpha channel นำหน้าเสมอ (FF = ทึบแสงเต็ม)
const TOTAL_FILL = "FFCCFFFF";
const THIN_BORDER = { style: "thin" as const, color: { argb: "FF000000" } };

export async function downloadXlsxAoaStyled(filename: string, sheets: XlsxAoaSheet[]) {
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  // ชื่อ KPI ซ้ำกันได้จริง (เช่น "การสำรองข้อมูล" ของ legacy_backup กับ q1_backup) — ExcelJS throw
  // "Worksheet name already exists" ทันทีถ้าไม่กันชนเอง (เจอจริงตอนกด "ส่งออกทั้งเล่ม" 2569-09-05)
  const usedNames = new Set<string>();

  for (const sh of sheets) {
    // ชื่อชีตใน Excel ห้ามเกิน 31 ตัวอักษรและห้ามมี : \ / ? * [ ] — กติกาเดียวกับ downloadXlsxAoa()
    let safe = sh.name.replace(/[:\\/?*[\]]/g, "-").slice(0, 31);
    if (usedNames.has(safe)) {
      let n = 2;
      let candidate: string;
      do {
        const suffix = ` (${n})`;
        candidate = safe.slice(0, 31 - suffix.length) + suffix;
        n++;
      } while (usedNames.has(candidate));
      safe = candidate;
    }
    usedNames.add(safe);
    const ws = wb.addWorksheet(safe);

    sh.rows.forEach((row, rIdx) => {
      const wsRow = ws.getRow(rIdx + 1);
      row.forEach((val, cIdx) => {
        wsRow.getCell(cIdx + 1).value = val ?? null;
      });
    });

    for (const m of sh.merges ?? []) {
      ws.mergeCells(m.s.r + 1, m.s.c + 1, m.e.r + 1, m.e.c + 1);
    }

    if (sh.widths?.length) {
      sh.widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    }

    for (const r of sh.headerFillRows ?? []) {
      ws.getRow(r + 1).eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
        cell.font = { bold: true };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      });
    }

    for (const r of sh.totalFillRows ?? []) {
      ws.getRow(r + 1).eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_FILL } };
        cell.font = { bold: true };
      });
    }

    if (sh.borderRows) {
      const maxCol = sh.widths?.length ?? Math.max(0, ...sh.rows.map((r) => r.length));
      for (let r = sh.borderRows.start; r <= sh.borderRows.end; r++) {
        const wsRow = ws.getRow(r + 1);
        for (let c = 1; c <= maxCol; c++) {
          wsRow.getCell(c).border = { top: THIN_BORDER, bottom: THIN_BORDER, left: THIN_BORDER, right: THIN_BORDER };
        }
      }
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
