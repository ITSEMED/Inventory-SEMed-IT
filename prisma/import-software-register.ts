// prisma/import-software-register.ts
// Import ทะเบียนซอฟต์แวร์ ISO (FM-IT-14) → software_register_entries
// Usage: DATABASE_URL=... DIRECT_URL=... npx tsx prisma/import-software-register.ts [--dry-run]
//
// แหล่งข้อมูล: ชีท "โปรแกรมภายใน" (11 แถว) + "โปรแกรมภายนอก" (66 แถว) = 77 แถว ที่มีเลขทะเบียนอยู่แล้ว
// + "Autodesk" จากชีท Master (ของใหม่จริง ไม่ซ้ำ ไม่มีเลขทะเบียนเดิม → ออกให้ใหม่) = 78 แถวรวม
//
// ไม่ import: ชีท Master ทั้งหมดยกเว้น Autodesk (ซ้ำกับภายใน/ภายนอก 46/50 แถว หรือเป็นชื่อเก่าของ
// รายการที่แยกออกเป็นเลขทะเบียนของตัวเองแล้ว — Adobe รวม, SEMed Fortigate, Foxit pdf)

import * as XLSX from "xlsx";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { mapExcelDeptCode, EXCEL_DEPT_CODES } from "../src/lib/software-register/department-map";
import { nextSoftwareRegisterNo } from "../src/lib/utils/software-register-no";

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY_RUN = process.argv.includes("--dry-run");
const FORCE = process.argv.includes("--force");
const WORKBOOK_PATH = path.join(__dirname, "..", "FM-IT-14-0 แบบฟอร์มทะเบียนซอฟท์แวร์ (1).xlsx");

type Row = {
  registrationNo: string | null; // null = ไม่มีเลขเดิม (Autodesk) → ออกให้ใหม่
  name: string;
  description: string | null;
  licenseType: string | null;
  installedYear: number | null;
  expiryRaw: unknown;
  priceRaw: unknown;
  deptFlags: Record<string, boolean>;
  status: "active" | "cancelled";
  onPc: boolean;
  onCloud: boolean;
  onServer: boolean;
};

function s(v: unknown): string | null {
  const t = String(v ?? "").trim();
  return t ? t : null;
}

function readSheetRows(wb: XLSX.WorkBook, sheetName: string): Row[] {
  const ws = wb.Sheets[sheetName];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true });
  // แถว 4 (0-indexed) คือ header ของคอลัมน์แผนก — คอลัมน์ 8..25 ตามที่ยืนยันตรงกับไฟล์จริง
  const deptHeader = (grid[3] ?? []) as string[];
  const rows: Row[] = [];
  for (let i = 4; i < grid.length; i++) {
    const r = grid[i] as unknown[];
    if (!r || !s(r[2])) continue; // คอลัมน์ C = ชื่อโปรแกรม — ว่าง = แถวไม่มีข้อมูล
    const deptFlags: Record<string, boolean> = {};
    for (let col = 8; col < 26; col++) { // คอลัมน์ 8..25 = แผนก 18 คอลัมน์ (ยืนยันตรงกับ header จริง) — col 26 คือ "สถานะ" ไม่ใช่แผนก
      const code = deptHeader[col];
      if (code) deptFlags[code] = !!s(r[col]);
    }
    rows.push({
      registrationNo: s(r[1]),
      name: s(r[2])!,
      description: s(r[3]),
      licenseType: s(r[4]),
      installedYear: typeof r[5] === "number" ? r[5] : null,
      expiryRaw: r[6],
      priceRaw: r[7],
      deptFlags,
      status: s(r[26]) === "ยกเลิกใช้งาน" ? "cancelled" : "active",
      onPc: !!s(r[27]),
      onCloud: !!s(r[28]),
      onServer: !!s(r[29]),
    });
  }
  return rows;
}

// แปลง Excel serial date number → UTC Date เอง (ไม่พึ่ง XLSX cellDates:true)
// เหตุผล: ทดสอบแล้วพบว่า cellDates:true ของไลบรารี xlsx สร้าง Date โดยอิงโซนเวลาเครื่องที่รัน
// (Node process timezone) แทนที่จะเป็น UTC ล้วนๆ — บนเครื่องที่ตั้งโซน Asia/Bangkok (UTC+7) ผลลัพธ์
// เพี้ยนไปวันนึงเสมอ (เช่น serial 244014 ควรเป็น 2568-01-31 แต่ cellDates:true ให้ 2568-01-30)
// สูตรนี้ (วันตั้งแต่ 1899-12-30, สูตรเดียวกับที่ SheetJS ใช้ภายใน) ให้ผลลัพธ์ตรงกับ UTC เสมอ
// ไม่ขึ้นกับ timezone ของเครื่องที่รันสคริปต์
function excelSerialToUTCDate(serial: number): Date {
  return new Date(Math.round((serial - 25569) * 86400 * 1000));
}

// พบจริงในไฟล์ต้นฉบับ: บางแถวพิมพ์ปี พ.ศ. (เช่น 2568) ลงในช่องวันที่แบบ ค.ศ. ตรงๆ — Excel ไม่ error
// (รองรับปีถึง 9999) เลยเก็บเป็นวันที่ปี ค.ศ. 2568 จริงๆ (ไกลอนาคตผิดปกติ) แทนที่จะเป็นปี ค.ศ. 2025
// ที่ตั้งใจจริง เกณฑ์นี้ใช้แยก: ปีเกิน 2100 ไม่มีทางเป็นวันหมดอายุซอฟต์แวร์จริงในชุดข้อมูลนี้
// → ลบ 543 ปีกลับเป็น ค.ศ. ที่ถูกต้อง (รูปแบบบั๊กเดียวกับปัญหา date BE/CE ที่เคยเจอในโมดูลอื่นของระบบมาก่อน)
const BE_TYPO_YEAR_THRESHOLD = 2100;

function normalizeExpiry(raw: unknown): { expiryDate: Date | null; isPerpetual: boolean } {
  let date: Date | null = null;
  if (raw instanceof Date) {
    date = raw;
  } else if (typeof raw === "number" && Number.isFinite(raw)) {
    date = excelSerialToUTCDate(raw);
  }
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
  // ค่าที่ไม่ว่าง ไม่ใช่ "-" ไม่ใช่วลี perpetual แต่ก็แปลงเป็นวันที่ไม่ได้ (เช่น "1 ปี", "ทุกวันที่ 14",
  // "ทุกสิ้นเดือน") — ข้อความกำกวมจริง ไม่ใช่วันที่ที่หายไปเงียบๆ แต่เตือนไว้เผื่อจริงๆ แล้วเป็นวันที่ที่พลาด
  console.warn(`คำเตือน: ค่าวันหมดอายุ "${str}" แปลงเป็นวันที่ไม่ได้ (ไม่ใช่ "-"/perpetual) — ตรวจสอบด้วยตนเอง`);
  return { expiryDate: null, isPerpetual: false };
}

async function main() {
  // การ์ดกันรันซ้ำ: สคริปต์นี้ import ครั้งเดียว (78 แถว) แล้ว ถ้ารันอีกครั้งโดยไม่ตั้งใจ
  // 77 แถวที่มีเลขทะเบียนเดิมจะชน P2002 เงียบๆ (per-row try/catch ทำให้ดูเหมือน partial failure
  // ปกติ) แต่ Autodesk (ไม่มีเลขทะเบียนเดิม คำนวณใหม่จาก DB lookup) จะได้เลขทะเบียนใหม่ที่ไม่ซ้ำ
  // แล้วถูก insert เป็นรายการซ้ำซ้อนของซอฟต์แวร์เดิม แบบไม่มีคำเตือนแยกจาก P2002 ปกติ 77 ตัว —
  // เช็คก่อนเขียนจริงเท่านั้น (dry-run ยัง preview ได้ตามปกติแม้มีข้อมูลอยู่แล้ว)
  if (!DRY_RUN && !FORCE) {
    const existing = await prisma.softwareRegisterEntry.count();
    if (existing > 0) {
      console.error(`ทะเบียนซอฟต์แวร์มีข้อมูลอยู่แล้ว (${existing} รายการ) — สคริปต์นี้ควร import ครั้งเดียวเท่านั้น ถ้าตั้งใจรันซ้ำจริงๆ ใส่ --force`);
      process.exit(1);
    }
  }

  const wb = XLSX.readFile(WORKBOOK_PATH);
  const internal = readSheetRows(wb, "โปรแกรมภายใน").map((r) => ({ ...r, type: "internal" as const }));
  const external = readSheetRows(wb, "โปรแกรมภายนอก").map((r) => ({ ...r, type: "external" as const }));
  const autodesk: (Row & { type: "external" }) = {
    registrationNo: null, name: "Autodesk", description: null, licenseType: "Free",
    installedYear: null, expiryRaw: "life time", priceRaw: "-",
    deptFlags: {}, status: "active", onPc: true, onCloud: false, onServer: false, type: "external",
  };
  const allRows = [...internal, ...external, autodesk];

  const departments = await prisma.department.findMany({ select: { id: true, name: true } });
  const usedRegNos = new Set<string>();
  const runningByPrefix = new Map<string, number>(); // "external:APP:2569" → last used running (สำหรับ Autodesk)
  let imported = 0;
  let deptWarnings = 0;
  let failed = 0;

  for (const row of allRows) {
    let registrationNo = row.registrationNo;
    let type: "internal" | "external";
    let category: "APP" | "UTL" | "SYS";

    if (registrationNo) {
      const m = registrationNo.match(/^(INT|EXT)-(APP|UTL|SYS)-(\d{4})-(\d{4})$/);
      if (!m) { console.warn(`ข้าม: เลขทะเบียนรูปแบบไม่ตรง "${registrationNo}" (${row.name})`); continue; }
      type = m[1] === "INT" ? "internal" : "external";
      category = m[2] as "APP" | "UTL" | "SYS";
      if (usedRegNos.has(registrationNo)) {
        // เจอเลขซ้ำในไฟล์ต้นฉบับ (พบจริง 1 กรณี: EXT-SYS-2568-0001) — ออกเลขถัดไปให้แทน
        const buddhistYear = Number(m[3]);
        const key = `${type}:${category}:${buddhistYear}`;
        const nextRunning = (runningByPrefix.get(key) ?? Number(m[4])) + 1;
        registrationNo = nextSoftwareRegisterNo(type, category, buddhistYear - 543, nextRunning - 1);
        runningByPrefix.set(key, nextRunning);
        console.warn(`เลขทะเบียนซ้ำในต้นฉบับ — ออกเลขใหม่ "${registrationNo}" ให้ "${row.name}"`);
      } else {
        // ต้อง track ค่า "มากที่สุดที่เคยเจอ" ไม่ใช่ค่าล่าสุด — ชีทต้นฉบับไม่ได้เรียงตามเลข running
        // ภายใน prefix เดียวกัน (พบจริง: EXT-UTL-2566 ไล่ตามลำดับแถวคือ 0001 → 0006 → 0002)
        const key = `${type}:${category}:${m[3]}`;
        runningByPrefix.set(key, Math.max(runningByPrefix.get(key) ?? 0, Number(m[4])));
      }
    } else {
      // Autodesk: ไม่มีเลขเดิม → external/APP ปีปัจจุบัน
      type = "external"; category = "APP";
      const buddhistYear = new Date().getFullYear() + 543;
      const key = `${type}:${category}:${buddhistYear}`;
      const latest = await prisma.softwareRegisterEntry.findFirst({
        where: { type, category, registrationNo: { startsWith: `EXT-APP-${buddhistYear}-` } },
        orderBy: { registrationNo: "desc" }, select: { registrationNo: true },
      });
      const lastRunning = latest ? Number(latest.registrationNo.split("-")[3]) : (runningByPrefix.get(key) ?? 0);
      registrationNo = nextSoftwareRegisterNo(type, category, new Date().getFullYear(), lastRunning);
      runningByPrefix.set(key, lastRunning + 1);
    }
    usedRegNos.add(registrationNo);

    const { expiryDate, isPerpetual } = normalizeExpiry(row.expiryRaw);
    const departmentIds: number[] = [];
    for (const code of Object.keys(row.deptFlags)) {
      if (!row.deptFlags[code]) continue;
      const id = mapExcelDeptCode(code, departments);
      if (id == null) { deptWarnings++; console.warn(`ข้ามคอลัมน์แผนก "${code}" (map ไม่ได้) — ${row.name}`); continue; }
      departmentIds.push(id);
    }

    console.log(`${DRY_RUN ? "[dry-run] " : ""}${registrationNo} — ${row.name} (${departmentIds.length} แผนก)`);
    if (DRY_RUN) { imported++; continue; }

    // แยก try/catch ต่อแถว — แถวเดียวพังไม่ควรทำให้ทั้งสคริปต์ล้มและเหลือ import ค้างครึ่งๆ กลางๆ
    // โดยไม่รู้ว่าแถวไหนสำเร็จ/ไม่สำเร็จบ้าง
    try {
      const created = await prisma.softwareRegisterEntry.create({
        data: {
          registrationNo, type, category, name: row.name, description: row.description, licenseType: row.licenseType,
          installedDate: row.installedYear ? new Date(Date.UTC(row.installedYear - 543, 0, 1)) : null,
          installedDateApprox: !!row.installedYear,
          expiryDate, isPerpetual,
          priceNote: s(row.priceRaw),
          onPc: row.onPc, onCloud: row.onCloud, onServer: row.onServer,
          status: row.status,
        },
      });
      if (departmentIds.length) {
        await prisma.softwareRegisterDepartment.createMany({
          data: departmentIds.map((departmentId) => ({ entryId: created.id, departmentId })),
        });
      }
      imported++;
    } catch (err) {
      failed++;
      console.error(`ล้มเหลว: "${registrationNo}" — ${row.name}:`, err instanceof Error ? err.message : err);
    }
  }

  console.log(`\nนำเข้าแล้ว ${imported} รายการ (คาดหวัง 78) · ล้มเหลว ${failed} รายการ · คำเตือนแผนก map ไม่ได้ ${deptWarnings} ครั้ง`);
  void EXCEL_DEPT_CODES; // เผื่อ debug เทียบ header จริงกับรายการที่รู้จัก
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
