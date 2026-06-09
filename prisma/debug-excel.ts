/**
 * Debug: print headers + first 3 data rows of a sheet
 * Usage: tsx prisma/debug-excel.ts "01-COMPUTER"
 */
import * as XLSX from "xlsx";
import path from "path";

const EXCEL_PATH = path.join(
  process.cwd(),
  "FM-IT-18 ทะเบียนอุปกรณ์สารสนเทศ 2568-2569.xlsx"
);

const sheetArg = process.argv[2] ?? "01-COMPUTER";
const wb = XLSX.readFile(EXCEL_PATH, { cellDates: true, cellNF: false });
const ws = wb.Sheets[sheetArg];
if (!ws) { console.log(`Sheet not found. Available: ${wb.SheetNames.join(", ")}`); process.exit(1); }

const raw: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
const header = raw[0] as unknown[];

// Detect "No" column
const hasNoCol = String(header[0] ?? "").toLowerCase() === "no";
const offset = hasNoCol ? 1 : 0;

console.log(`\nSheet: "${sheetArg}"  |  rows: ${raw.length}  |  hasNoCol: ${hasNoCol}`);
console.log("\nColumn map (after offset):");
for (let i = offset; i < Math.min(offset + 40, header.length); i++) {
  if (header[i] != null && header[i] !== "") {
    console.log(`  [${i - offset}] ${JSON.stringify(header[i])}`);
  }
}

console.log("\nFirst 3 data rows:");
for (let r = 1; r <= Math.min(3, raw.length - 1); r++) {
  const row = raw[r];
  const cells: Record<string, unknown> = {};
  for (let c = offset; c < Math.min(offset + 40, row.length); c++) {
    if (row[c] != null && row[c] !== "") {
      const hdr = String(header[c] ?? `col${c - offset}`);
      cells[hdr] = row[c];
    }
  }
  console.log(`  Row ${r}:`, JSON.stringify(cells, null, 0));
}
