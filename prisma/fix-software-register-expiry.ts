// prisma/fix-software-register-expiry.ts
// One-off data-fix for Task 7 code-review Finding 1: prisma/import-software-register.ts's
// normalizeExpiry() silently dropped real expiry dates for rows where the source workbook cell
// held an Excel serial-date number (because XLSX.readFile was called with no { cellDates: true }
// and raw serial numbers don't satisfy `raw instanceof Date`). That already-run import wrote 78
// rows to production with `expiry_date = null` for every row that actually had a real date.
//
// This script re-reads the (unchanged) source workbook with the FIXED date-parsing logic
// (copied from the corrected normalizeExpiry in import-software-register.ts) and updates ONLY
// the specific already-written rows (matched by the unique `registration_no`) whose expiry_date
// is wrong. It does not touch any other field and does not re-import/delete/re-create rows.
//
// Usage: npx tsx prisma/fix-software-register-expiry.ts [--dry-run]

import * as XLSX from "xlsx";
import path from "path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY_RUN = process.argv.includes("--dry-run");
const WORKBOOK_PATH = path.join(__dirname, "..", "FM-IT-14-0 แบบฟอร์มทะเบียนซอฟท์แวร์ (1).xlsx");

function s(v: unknown): string | null {
  const t = String(v ?? "").trim();
  return t ? t : null;
}

function excelSerialToUTCDate(serial: number): Date {
  return new Date(Math.round((serial - 25569) * 86400 * 1000));
}
const BE_TYPO_YEAR_THRESHOLD = 2100;

function normalizeExpiry(raw: unknown): { expiryDate: Date | null; isPerpetual: boolean } {
  let date: Date | null = null;
  if (raw instanceof Date) date = raw;
  else if (typeof raw === "number" && Number.isFinite(raw)) date = excelSerialToUTCDate(raw);
  if (date) {
    let y = date.getUTCFullYear();
    const m = date.getUTCMonth();
    const d = date.getUTCDate();
    if (y > BE_TYPO_YEAR_THRESHOLD) y -= 543;
    return { expiryDate: new Date(Date.UTC(y, m, d)), isPerpetual: false };
  }
  const str = s(raw);
  if (!str || str === "-") return { expiryDate: null, isPerpetual: false };
  if (str.includes("life time") || str.includes("ไม่มีหมดอายุ")) return { expiryDate: null, isPerpetual: true };
  console.warn(`คำเตือน: ค่าวันหมดอายุ "${str}" แปลงเป็นวันที่ไม่ได้ (ไม่ใช่ "-"/perpetual) — ตรวจสอบด้วยตนเอง`);
  return { expiryDate: null, isPerpetual: false };
}

function readRows(wb: XLSX.WorkBook, sheetName: string) {
  const ws = wb.Sheets[sheetName];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true });
  const out: { regNo: string | null; name: string; raw: unknown }[] = [];
  for (let i = 4; i < grid.length; i++) {
    const r = grid[i] as unknown[];
    if (!r || !s(r[2])) continue;
    out.push({ regNo: s(r[1]), name: s(r[2])!, raw: r[6] });
  }
  return out;
}

async function main() {
  const wb = XLSX.readFile(WORKBOOK_PATH);
  const rows = [...readRows(wb, "โปรแกรมภายใน"), ...readRows(wb, "โปรแกรมภายนอก")];

  let checked = 0;
  let toFix = 0;
  let fixed = 0;
  let skippedNotFound = 0;

  for (const row of rows) {
    if (!row.regNo) continue; // Autodesk-style rows with no original reg no — not affected by this bug
    const { expiryDate: correct } = normalizeExpiry(row.raw);
    if (!correct) continue; // nothing to fix for this row (null/perpetual/ambiguous text — expected)
    checked++;

    const existing = await prisma.softwareRegisterEntry.findUnique({
      where: { registrationNo: row.regNo },
      select: { id: true, registrationNo: true, name: true, expiryDate: true },
    });
    if (!existing) {
      // Registration numbers can get reassigned by the import script's duplicate-handling logic
      // (see Finding 2) — if this exact regNo isn't in the DB, it's not this script's job to guess
      // which row it became; report and skip rather than silently doing nothing.
      console.warn(`ไม่พบแถวในฐานข้อมูลที่มีเลขทะเบียน "${row.regNo}" (${row.name}) — ข้าม`);
      skippedNotFound++;
      continue;
    }

    const currentIso = existing.expiryDate ? existing.expiryDate.toISOString().slice(0, 10) : "null";
    const correctIso = correct.toISOString().slice(0, 10);
    if (currentIso === correctIso) {
      continue; // already correct, nothing to do
    }

    toFix++;
    console.log(`${DRY_RUN ? "[dry-run] " : ""}${row.regNo} — ${existing.name}: ${currentIso} → ${correctIso}`);
    if (DRY_RUN) continue;

    await prisma.softwareRegisterEntry.update({
      where: { id: existing.id },
      data: { expiryDate: correct },
    });
    fixed++;
  }

  console.log(
    `\nตรวจสอบแล้ว ${checked} แถวที่ควรมีวันหมดอายุจริง · ต้องแก้ ${toFix} แถว · แก้แล้ว ${fixed} แถว · ` +
      `ไม่พบในฐานข้อมูล ${skippedNotFound} แถว`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
