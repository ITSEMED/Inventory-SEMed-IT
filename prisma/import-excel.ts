/**
 * Import Excel → Supabase
 * Usage:
 *   tsx prisma/import-excel.ts              # import all sheets
 *   tsx prisma/import-excel.ts --dry-run    # preview without writing
 *   tsx prisma/import-excel.ts --sheet=01   # import one sheet only
 */

import * as XLSX from "xlsx";
import { PrismaClient, AssetStatus, OsLicenseType } from "@prisma/client";
import path from "path";
import { encrypt } from "../src/lib/crypto";

/** Encrypt a value for storage, tolerating empty. */
function enc(v: unknown): string | null {
  const str = s(v);
  return str ? encrypt(str) : null;
}

// Use DIRECT_URL (Session Pooler) to avoid pgBouncer prepared-statement issues
const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY_RUN = process.argv.includes("--dry-run");
const SHEET_ARG = process.argv.find((a) => a.startsWith("--sheet="))?.replace("--sheet=", "");

/** Auto-detect the FM-IT-18 workbook (prefer the "(1)" version if present). */
function resolveExcelPath(): string {
  const fs = require("fs") as typeof import("fs");
  const explicit = path.join(process.cwd(), "FM-IT-18 ทะเบียนอุปกรณ์สารสนเทศ 2568-2569.xlsx");
  if (fs.existsSync(explicit)) return explicit;
  const candidates = fs.readdirSync(process.cwd()).filter((f: string) => f.startsWith("FM-IT-18") && f.endsWith(".xlsx"));
  const preferred = candidates.find((c: string) => c.includes("(1)")) ?? candidates[0];
  return preferred ? path.join(process.cwd(), preferred) : explicit;
}

const EXCEL_PATH = resolveExcelPath();

// ─── COUNTERS ─────────────────────────────────────────────────────────────────

const stats: Record<string, { imported: number; skipped: number; error: number }> = {};
function initStat(sheet: string) {
  stats[sheet] = { imported: 0, skipped: 0, error: 0 };
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function s(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

function n(v: unknown): number | null {
  if (v == null || v === "") return null;
  const num = Number(String(v).replace(/,/g, ""));
  return isNaN(num) ? null : num;
}

/** Parse date from Excel serial, JS Date, or string in many formats */
function parseDate(v: unknown): Date | null {
  if (v == null || v === "" || v === "-") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return null;
    return new Date(d.y, d.m - 1, d.d);
  }
  const str = String(v).trim();
  if (!str || str === "-") return null;

  // "EXP DD/MM/YYYY" or "EXP DD/MM/YY"
  const expMatch = str.match(/EXP\s+(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/i);
  if (expMatch) {
    let year = parseInt(expMatch[3]);
    if (year > 2400) year -= 543;
    else if (year < 100) year += 1957; // ปีสองหลัก = พ.ศ. (2500+YY) → ค.ศ. (−543) เช่น 68 → 2568 → 2025
    return new Date(year, parseInt(expMatch[2]) - 1, parseInt(expMatch[1]));
  }

  // Warranty strings like "2beshop (DELL) 11/2025" → extract last MM/YYYY
  const mmyyyy = str.match(/(\d{1,2})\/(\d{4})\s*$/);
  if (mmyyyy) {
    let year = parseInt(mmyyyy[2]);
    if (year > 2400) year -= 543;
    return new Date(year, parseInt(mmyyyy[1]) - 1, 1);
  }

  // DD/MM/YYYY or DD/MM/YY
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    let year = parseInt(dmy[3]);
    if (year > 2400) year -= 543;
    else if (year < 100) year += 1957; // ปีสองหลัก = พ.ศ. (2500+YY) → ค.ศ. (−543) เช่น 68 → 2568 → 2025
    return new Date(year, parseInt(dmy[2]) - 1, parseInt(dmy[1]));
  }

  // YYYY-MM-DD (ISO)
  const ymd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (ymd) {
    let year = parseInt(ymd[1]);
    if (year > 2400) year -= 543;
    return new Date(year, parseInt(ymd[2]) - 1, parseInt(ymd[3]));
  }

  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

/** Map Thai/English status strings to AssetStatus enum */
function parseStatus(v: unknown): AssetStatus {
  const raw = s(v).toLowerCase();
  if (!raw || raw === "-") return "spare";
  if (raw.includes("ใช้งานได้") || raw.includes("ใช้งานปกติ") || raw.includes("ใช้งานอยู่") || raw === "active" || raw === "y" || raw === "ok") return "active";
  if (raw.includes("ใช้งาน") && !raw.includes("ไม่")) return "active";
  if (raw.includes("สำรอง") || raw === "spare" || raw.includes("รอจ่าย")) return "spare";
  if (raw.includes("รอซ่อม") || raw.includes("ส่งซ่อม") || raw === "repair") return "repair";
  if (raw.includes("ยกเลิก") || raw.includes("ชำรุด") || raw === "retired" || raw === "retire") return "retired";
  if (raw.includes("สูญหาย") || raw === "lost") return "lost";
  return "spare";
}

/** Map OS license string to OsLicenseType enum */
function parseOsLicense(v: unknown): OsLicenseType | null {
  const raw = s(v).toUpperCase().replace(/\s+/g, " ").trim();
  if (!raw || raw === "-" || raw === "N" || raw === "N/A") return "NONE";
  if (raw.includes("LINUX") || raw.includes("UBUNTU")) return "LINUX";
  if (raw.includes("HOME") && raw.includes("OEM")) return "HOME_OEM";
  if (raw.includes("HOME") && raw.includes("FPP")) return "FPP";
  if (raw.includes("HOME")) return "HOME";
  if (raw.includes("Y OEM") || raw.includes("Y_OEM") || raw === "OEM") return "OEM";
  if (raw.includes("Y FPP") || raw.includes("Y_FPP") || raw === "FPP") return "FPP";
  if (raw.includes("PRO") || raw.includes("10 PRO") || raw.includes("11 PRO")) return "PRO";
  if (raw.includes("VOLUME") || raw.includes("KMS")) return "VOLUME";
  if (raw.startsWith("Y")) return "OEM"; // generic genuine
  return null;
}

/** Detect site code from asset_id prefix */
function parseSiteCode(assetId: string): string {
  const prefix = assetId.substring(0, 2);
  if (prefix === "12") return "123";
  if (prefix === "13") return "111";
  return "115"; // default 115
}

// ─── LOOKUP CACHES ────────────────────────────────────────────────────────────

const siteCache = new Map<string, number>();    // code → id
const deptCache = new Map<string, number>();    // name → id
const employeeCache = new Map<string, number>(); // fullName → id
const vendorCache = new Map<string, number>();   // name → id
const categoryCache = new Map<string, number>(); // code → id

async function loadLookups() {
  const [sites, depts, employees, vendors, categories] = await Promise.all([
    prisma.site.findMany(),
    prisma.department.findMany(),
    prisma.employee.findMany(),
    prisma.vendor.findMany(),
    prisma.assetCategory.findMany(),
  ]);
  sites.forEach((s) => siteCache.set(s.code, s.id));
  depts.forEach((d) => deptCache.set(d.name.trim(), d.id));
  employees.forEach((e) => employeeCache.set(e.fullName.trim(), e.id));
  vendors.forEach((v) => vendorCache.set(v.name.trim(), v.id));
  categories.forEach((c) => categoryCache.set(c.code, c.id));
}

// Unique, short (≤10 char) auto code for departments not present in the seed.
// Department.code is VarChar(10) and @unique, so we must keep it short AND unique.
let autoDeptSeq = 0;
function nextAutoDeptCode(): string {
  const base = Date.now().toString(36).slice(-5); // 5 chars, varies per run
  const seq = (autoDeptSeq++).toString(36);        // unique within a run
  return `A${base}${seq}`.slice(0, 10);
}

async function getOrCreateDept(name: string): Promise<number | null> {
  if (!name) return null;
  if (deptCache.has(name)) return deptCache.get(name)!;
  if (DRY_RUN) return null;
  const dept = await prisma.department.create({ data: { code: nextAutoDeptCode(), name } });
  deptCache.set(name, dept.id);
  return dept.id;
}

async function getOrCreateEmployee(fullName: string, deptId?: number | null): Promise<number | null> {
  if (!fullName || fullName === "-") return null;
  if (employeeCache.has(fullName)) return employeeCache.get(fullName)!;
  if (DRY_RUN) return null;
  const emp = await prisma.employee.create({ data: { fullName, departmentId: deptId ?? null } });
  employeeCache.set(fullName, emp.id);
  return emp.id;
}

async function getOrCreateVendor(name: string): Promise<number | null> {
  if (!name || name === "-") return null;
  if (vendorCache.has(name)) return vendorCache.get(name)!;
  if (DRY_RUN) return null;
  const vendor = await prisma.vendor.create({ data: { name } });
  vendorCache.set(name, vendor.id);
  return vendor.id;
}

// ─── SHEET READER ─────────────────────────────────────────────────────────────

type Row = (unknown)[];

/**
 * Read a sheet and return normalized data rows (skipping header rows).
 * Auto-detects a leading "No" column and strips it so column 0 is always asset_id.
 * Returns rows where column 0 is a valid asset_id.
 */
function readSheet(workbook: XLSX.WorkBook, sheetName: string): Row[] {
  const ws = workbook.Sheets[sheetName];
  if (!ws) return [];
  const raw: Row[] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, dateNF: "YYYY-MM-DD" });
  if (raw.length === 0) return [];

  // Detect header row: first row with string values in the first columns
  const header = raw[0];
  const firstCell = s(header[0]).toLowerCase();

  // If first column is "no" / sequential number column → strip it
  const hasNoCol = firstCell === "no" || firstCell === "ลำดับ" || firstCell === "#";
  const dataRows = raw.slice(1); // skip header row

  const normalized = hasNoCol
    ? dataRows.map((row) => row.slice(1)) // strip first column
    : dataRows;

  // Keep rows where col 0 looks like an asset_id (starts with digit, min 3 chars)
  return normalized.filter((row) => {
    const id = s(row[0]);
    return id.length >= 3 && /^\d/.test(id);
  });
}

/** Return the header row for a sheet, with the leading "No" column stripped
 * (so indices align with rows returned by readSheet). */
function readStrippedHeader(workbook: XLSX.WorkBook, sheetName: string): string[] {
  const ws = workbook.Sheets[sheetName];
  if (!ws) return [];
  const raw: Row[] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
  const header = (raw[0] ?? []).map((c) => s(c));
  const firstCell = header[0]?.toLowerCase();
  const hasNoCol = firstCell === "no" || firstCell === "ลำดับ" || firstCell === "#";
  return hasNoCol ? header.slice(1) : header;
}

/** Build a case-insensitive header→index resolver. First match wins on duplicates. */
function makeResolver(header: string[]) {
  const map = new Map<string, number>();
  header.forEach((h, i) => {
    const k = h.toLowerCase();
    if (k && !map.has(k)) map.set(k, i);
  });
  return (fallback: number, ...names: string[]): number => {
    for (const n of names) {
      const i = map.get(n.toLowerCase());
      if (i !== undefined) return i;
    }
    return fallback;
  };
}

// Header resolver for the computer sheet (set in main() before importComputers).
let computerCol: ReturnType<typeof makeResolver> = makeResolver([]);

// ─── UPSERT ASSET ─────────────────────────────────────────────────────────────

async function upsertAsset(data: {
  assetId: string;
  categoryCode: string;
  assetCode?: string;
  itemType?: string;
  screenSize?: string;
  deviceName?: string;
  brand?: string;
  series?: string;
  serialNo?: string;
  departmentName?: string;
  location?: string;
  siteCode?: string;
  userName?: string;
  dateAdded?: Date | null;
  warrantyEnd?: Date | null;
  warrantyAdvice?: string;
  purchasePrice?: number | null;
  vendorName?: string;
  status?: AssetStatus;
  remark?: string;
}) {
  const categoryId = categoryCache.get(data.categoryCode);
  if (!categoryId) throw new Error(`Category not found: ${data.categoryCode}`);

  const siteCode = data.siteCode ?? parseSiteCode(data.assetId);
  const siteId = siteCache.get(siteCode) ?? null;
  const deptId = data.departmentName ? await getOrCreateDept(data.departmentName) : null;
  const employeeId = data.userName ? await getOrCreateEmployee(data.userName, deptId) : null;
  const vendorId = data.vendorName ? await getOrCreateVendor(data.vendorName) : null;

  if (DRY_RUN) return null;

  return prisma.asset.upsert({
    where: { assetId: data.assetId },
    create: {
      assetId: data.assetId,
      assetCode: data.assetCode,
      categoryId,
      itemType: data.itemType || null,
      screenSize: data.screenSize || null,
      deviceName: data.deviceName || null,
      brand: data.brand || null,
      series: data.series || null,
      serialNo: data.serialNo || null,
      departmentId: deptId,
      location: data.location || null,
      siteId,
      assignedTo: employeeId,
      dateAdded: data.dateAdded,
      warrantyEnd: data.warrantyEnd,
      warrantyAdvice: data.warrantyAdvice || null,
      purchasePrice: data.purchasePrice ?? null,
      vendorId,
      status: data.status ?? "spare",
      remark: data.remark || null,
    },
    update: {
      assetCode: data.assetCode,
      categoryId,
      itemType: data.itemType || null,
      screenSize: data.screenSize || null,
      deviceName: data.deviceName || null,
      brand: data.brand || null,
      series: data.series || null,
      serialNo: data.serialNo || null,
      departmentId: deptId,
      location: data.location || null,
      siteId,
      assignedTo: employeeId,
      dateAdded: data.dateAdded,
      warrantyEnd: data.warrantyEnd,
      warrantyAdvice: data.warrantyAdvice || null,
      purchasePrice: data.purchasePrice ?? null,
      vendorId,
      status: data.status ?? "spare",
      remark: data.remark || null,
    },
  });
}

// ─── SHEET IMPORTERS ──────────────────────────────────────────────────────────

/**
 * 01-COMPUTER — actual column map (after stripping "No" column):
 * [0] Asset ID  [1] Department  [2] Location  [3] Device Name  [4] User
 * [5] Type  [6] Brand  [7] Series  [8] Serial NO.  [9] CPU  [10] Ram
 * [11] VGA  [12] Monitor  [13] License  [14] EDR  [15] UPS(Y/N)
 * [16] UPS ID  [17] UPS Battery EXP  [18] Date Add  [19] Warranty End
 * [20] Warranty Advice  [21] Remark  [22] Product Key  [23] Date Add(purchase)
 * [24] Serial Number  [25] Price  [26] สถานะ  [27] Vendor
 * [29] MS Product Key  [32] Inspection 2567  [33] Inspection 2568
 * [34] AnyDesk ID  [35] AnyDesk Pass  [36] Ubuntu ID  [37] Ubuntu Pass
 * [38] OM ID  [39] OM Pass
 */
async function importComputers(rows: Row[]) {
  initStat("01");
  const c = computerCol; // header-name resolver (falls back to legacy indices)
  // Resolve column indices once (name → legacy fallback index)
  const IDX = {
    dept: c(1, "Department"),
    loc: c(2, "Location"),
    device: c(3, "Device Name"),
    user: c(4, "User"),
    type: c(5, "Type"),
    brand: c(6, "Brand"),
    series: c(7, "Series"),
    serial: c(8, "Serial NO.", "Serial No."),
    cpu: c(9, "CPU"),
    ram: c(10, "Ram", "RAM"),
    vga: c(11, "Graphic Card (VGA)", "VGA"),
    monitor: c(12, "Monitor"),
    license: c(13, "License"),
    edr: c(14, "EDR"),
    upsBattery: c(17, "UPS Battery EXP"),
    dateAdd: c(23, "Date Add"),
    warranty: c(19, "Warranty End"),
    advice: c(20, "Warranty Advice"),
    remark: c(21, "Remark"),
    productKey: c(22, "Product Key"),
    price: c(25, "Price", "ราคา"),
    status: c(26, "สถานะ"),
    vendor: c(27, "ผู้ส่งมอบอุปกรณ์", "Vendor"),
    msKey: c(29, "Microsoft Product key แถมมากับเครื่อง", "MS Product Key"),
    insp2567: c(32, "ตรวจสภาพเครื่องปี 2567"),
    insp2568: c(33, "ตรวจสภาพเครื่องปี 2568"),
    anydeskId: c(34, "anydesk ID"),
    anydeskPass: c(35, "anydesk Pass"),
    ubuntuId: c(36, "ubuntu ID"),
    ubuntuPass: c(37, "ubuntu Pass"),
    omId: c(38, "OM ID"),
    omPass: c(39, "OM PASS", "OM Pass"),
  };
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["01"].skipped++; continue; }
    try {
      const asset = await upsertAsset({
        assetId,
        categoryCode: "01",
        itemType: s(row[IDX.type]),
        departmentName: s(row[IDX.dept]),
        location: s(row[IDX.loc]),
        deviceName: s(row[IDX.device]),
        userName: s(row[IDX.user]),
        brand: s(row[IDX.brand]),
        series: s(row[IDX.series]),
        serialNo: s(row[IDX.serial]),
        dateAdded: parseDate(row[IDX.dateAdd]),
        warrantyEnd: parseDate(row[IDX.warranty]),
        warrantyAdvice: s(row[IDX.advice]),
        purchasePrice: n(row[IDX.price]),
        vendorName: s(row[IDX.vendor]),
        status: parseStatus(row[IDX.status]),
        remark: s(row[IDX.remark]),
      });
      if (!DRY_RUN && asset) {
        const edrVal = s(row[IDX.edr]).toLowerCase();
        const specData = {
          deviceType: s(row[IDX.type]) || null,
          cpu: s(row[IDX.cpu]) || null,
          ram: s(row[IDX.ram]) || null,
          vga: s(row[IDX.vga]) || null,
          monitorInfo: s(row[IDX.monitor]) || null,
          osLicenseType: parseOsLicense(row[IDX.license]),
          osGenuine: s(row[IDX.license]).toUpperCase().startsWith("Y"),
          edrInstalled: ["y", "yes", "true", "1"].includes(edrVal),
          upsBatteryExp: parseDate(row[IDX.upsBattery]),
          osProductKey: enc(row[IDX.productKey]),
          msProductKey: enc(row[IDX.msKey]),
          inspection2567: s(row[IDX.insp2567]) || null,
          inspection2568: s(row[IDX.insp2568]) || null,
          anyDeskId: s(row[IDX.anydeskId]) || null,
          anyDeskPass: enc(row[IDX.anydeskPass]),
          ubuntuId: s(row[IDX.ubuntuId]) || null,
          ubuntuPass: enc(row[IDX.ubuntuPass]),
          omId: enc(row[IDX.omId]),
          omPass: enc(row[IDX.omPass]),
        };
        await prisma.assetComputerSpec.upsert({
          where: { assetId: asset.id },
          create: { assetId: asset.id, upsAssetId: null, ...specData },
          update: specData,
        });
      }
      stats["01"].imported++;
    } catch (e) {
      stats["01"].error++;
      console.error(`  ❌ [01] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 02-MONITOR (13 columns) */
async function importMonitors(rows: Row[]) {
  initStat("02");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["02"].skipped++; continue; }
    try {
      await upsertAsset({
        assetId, categoryCode: "02",
        departmentName: s(row[1]), location: s(row[2]), userName: s(row[3]),
        brand: s(row[4]), series: s(row[5]), serialNo: s(row[6]),
        screenSize: s(row[7]), // ขนาดหน้าจอ (แยกจากหมายเหตุ)
        dateAdded: parseDate(row[8]),
        warrantyEnd: parseDate(row[9]),
        warrantyAdvice: s(row[10]),
        purchasePrice: n(row[11]),
        status: parseStatus(row[12]),
      });
      stats["02"].imported++;
    } catch (e) {
      stats["02"].error++;
      console.error(`  ❌ [02] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 03-KEYBOARD, MOUSE (16 columns) */
async function importPeripherals(rows: Row[]) {
  initStat("03");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["03"].skipped++; continue; }
    try {
      await upsertAsset({
        assetId, categoryCode: "03", itemType: s(row[1]),
        departmentName: s(row[2]), location: s(row[3]), userName: s(row[4]),
        brand: s(row[5]), series: s(row[6]), serialNo: s(row[7]),
        dateAdded: parseDate(row[8]),
        warrantyEnd: parseDate(row[9]),
        warrantyAdvice: s(row[10]),
        status: parseStatus(row[14]),
        remark: s(row[15]),
      });
      stats["03"].imported++;
    } catch (e) {
      stats["03"].error++;
      console.error(`  ❌ [03] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 04-ACCESSORIES (18 columns) */
async function importAccessories(rows: Row[]) {
  initStat("04");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["04"].skipped++; continue; }
    try {
      await upsertAsset({
        assetId, categoryCode: "04", itemType: s(row[1]),
        departmentName: s(row[2]), location: s(row[3]),
        brand: s(row[4]), series: s(row[5]), serialNo: s(row[6]),
        dateAdded: parseDate(row[7]),
        warrantyEnd: parseDate(row[8]),
        warrantyAdvice: s(row[9]),
        purchasePrice: n(row[10]),
        remark: s(row[11]),
        status: parseStatus(row[16]),
      });
      stats["04"].imported++;
    } catch (e) {
      stats["04"].error++;
      console.error(`  ❌ [04] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/**
 * 05-UPS — actual column map:
 * [0] Asset ID  [1] Type  [2] Department  [3] User  [4] Location
 * [5] Brand  [6] Series  [7] Serial NO. (original)  [8] Serial No. ใหม่ (after claim)
 * [9] จำนวนครั้งที่เปลี่ยนแบต  [10] วันเคลม/ที่ได้ของ  [11] Add Date
 * [12] Warranty End  [13] Warranty Advice  [14] Remark  [15] Status
 * [16] เปลี่ยนแบตล่าสุด  [17] วันที่แบตหมดอายุ (+- 2ปี)
 */
async function importUps(rows: Row[]) {
  initStat("05");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["05"].skipped++; continue; }
    try {
      // Use current battery serial (col 8 if exists, else col 7)
      const currentSerial = s(row[8]) || s(row[7]);
      const asset = await upsertAsset({
        assetId, categoryCode: "05",
        departmentName: s(row[2]), userName: s(row[3]), location: s(row[4]),
        brand: s(row[5]), series: s(row[6]), serialNo: currentSerial,
        dateAdded: parseDate(row[11]),
        warrantyEnd: parseDate(row[12]),
        warrantyAdvice: s(row[13]),
        remark: s(row[14]),
        status: parseStatus(row[15]),
      });
      if (!DRY_RUN && asset) {
        const battCount = n(row[9]);
        await prisma.assetUpsDetail.upsert({
          where: { assetId: asset.id },
          create: {
            assetId: asset.id,
            upsType: s(row[1]) || null,
            batterySerialNo: s(row[8]) || null,
            batteryReplacementCount: battCount ?? 0,
            lastBatteryChangeDate: parseDate(row[16]),
            nextBatteryChangeDate: parseDate(row[17]),
          },
          update: {
            upsType: s(row[1]) || null,
            batterySerialNo: s(row[8]) || null,
            batteryReplacementCount: battCount ?? 0,
            lastBatteryChangeDate: parseDate(row[16]),
            nextBatteryChangeDate: parseDate(row[17]),
          },
        });
      }
      stats["05"].imported++;
    } catch (e) {
      stats["05"].error++;
      console.error(`  ❌ [05] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 06-PHONE (8 columns) */
async function importPhones(rows: Row[]) {
  initStat("06");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["06"].skipped++; continue; }
    try {
      const asset = await upsertAsset({
        assetId, categoryCode: "06",
        departmentName: s(row[2]), userName: s(row[3]),
        brand: s(row[4]), series: s(row[5]), serialNo: s(row[6]),
        warrantyEnd: parseDate(row[7]),
        status: "active",
      });
      if (!DRY_RUN && asset) {
        await prisma.assetPhoneDetail.upsert({
          where: { assetId: asset.id },
          create: { assetId: asset.id, phoneNumber: s(row[1]) || null },
          update: { phoneNumber: s(row[1]) || null },
        });
      }
      stats["06"].imported++;
    } catch (e) {
      stats["06"].error++;
      console.error(`  ❌ [06] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 07-TABLET (16 columns) */
async function importTablets(rows: Row[]) {
  initStat("07");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["07"].skipped++; continue; }
    try {
      const asset = await upsertAsset({
        assetId, categoryCode: "07",
        departmentName: s(row[3]), userName: s(row[4]),
        brand: s(row[5]), series: s(row[6]),
        serialNo: s(row[7]), // imei used as serial
        warrantyEnd: parseDate(row[8]),
        status: parseStatus(row[14]),
        remark: s(row[15]),
      });
      if (!DRY_RUN && asset) {
        await prisma.assetMobileDetail.upsert({
          where: { assetId: asset.id },
          create: {
            assetId: asset.id,
            phoneNumber: s(row[2]) || null,
            imei: s(row[7]) || null,
            simExpiry: parseDate(row[9]),
            registerOrg: s(row[10]) || null,
            softwareVersion: s(row[11]) || null,
            mdmEnrolled: ["y","yes","true","1"].includes(s(row[12]).toLowerCase()),
            numberLabel: s(row[1]) || null,
          },
          update: {
            phoneNumber: s(row[2]) || null,
            imei: s(row[7]) || null,
            simExpiry: parseDate(row[9]),
            registerOrg: s(row[10]) || null,
            softwareVersion: s(row[11]) || null,
            mdmEnrolled: ["y","yes","true","1"].includes(s(row[12]).toLowerCase()),
            numberLabel: s(row[1]) || null,
          },
        });
      }
      stats["07"].imported++;
    } catch (e) {
      stats["07"].error++;
      console.error(`  ❌ [07] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 08-TV (8 columns) */
async function importTvs(rows: Row[]) {
  initStat("08");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["08"].skipped++; continue; }
    try {
      const asset = await upsertAsset({
        assetId, categoryCode: "08",
        departmentName: s(row[1]),
        brand: s(row[3]), series: s(row[5]), serialNo: s(row[6]),
        warrantyEnd: parseDate(row[7]),
        status: "active",
      });
      if (!DRY_RUN && asset) {
        await prisma.assetTvDetail.upsert({
          where: { assetId: asset.id },
          create: { assetId: asset.id, sizeInch: n(row[4]) ?? null, locationDesc: s(row[2]) || null },
          update: { sizeInch: n(row[4]) ?? null, locationDesc: s(row[2]) || null },
        });
      }
      stats["08"].imported++;
    } catch (e) {
      stats["08"].error++;
      console.error(`  ❌ [08] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/**
 * 09-MOBILE PHONE — actual column map:
 * [0] Asset ID  [1] เบอร์โทรศัพท์  [2] เครื่อข่าย(boolean)  [3] แพ็คเกจ(price)
 * [4] โปรโมชั่น  [5] ผู้ใช้  [6] เครื่องที่ใช้(ส่วนตัว/บริษัท)
 * [7] ยี่ห้อ  [8] รุ่น  [9] รหัสเครื่อง(SN)  [10] IMEI
 * [11] ประกัน(warranty end)  [12] advice warranty  [13] หัวชาร์จ  [14] สายชาร์จ
 * [15] หมายเหตุ  [16] ผู้เบิก  [17] แผนก  [18] วันที่เบิก
 */
async function importMobiles(rows: Row[]) {
  initStat("09");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["09"].skipped++; continue; }
    try {
      const deviceType = s(row[6]);
      const companyOwned = !deviceType.includes("ส่วนตัว");
      const asset = await upsertAsset({
        assetId, categoryCode: "09",
        departmentName: s(row[17]), userName: s(row[5]),
        brand: s(row[7]), series: s(row[8]), serialNo: s(row[9]),
        warrantyEnd: parseDate(row[11]),
        warrantyAdvice: s(row[12]),
        remark: s(row[15]),
        status: "active",
      });
      if (!DRY_RUN && asset) {
        await prisma.assetMobileDetail.upsert({
          where: { assetId: asset.id },
          create: {
            assetId: asset.id,
            phoneNumber: s(row[1]) || null,
            companyOwned,
            imei: s(row[10]) || null,
            simPackage: s(row[4]) || null,
            simPackagePrice: n(row[3]),
            simType: typeof row[2] === "boolean" ? (row[2] ? "AIS" : null) : s(row[2]) || null,
          },
          update: {
            phoneNumber: s(row[1]) || null,
            companyOwned,
            imei: s(row[10]) || null,
            simPackage: s(row[4]) || null,
            simPackagePrice: n(row[3]),
          },
        });
      }
      stats["09"].imported++;
    } catch (e) {
      stats["09"].error++;
      console.error(`  ❌ [09] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 10-ACCESS CONTROL (14 columns) */
async function importAccessControl(rows: Row[]) {
  initStat("10");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["10"].skipped++; continue; }
    try {
      const siteCode = s(row[2]);
      const asset = await upsertAsset({
        assetId, categoryCode: "10", itemType: s(row[6]),
        siteCode: siteCode || undefined,
        location: s(row[2]), // site → สถานที่ (ตามที่ผู้ใช้ต้องการ)
        brand: s(row[4]), series: s(row[5]), serialNo: s(row[3]),
        dateAdded: parseDate(row[10]),
        warrantyEnd: parseDate(row[11]),
        remark: s(row[12]),
        status: parseStatus(row[13]),
      });
      if (!DRY_RUN && asset) {
        await prisma.assetNetworkDetail.upsert({
          where: { assetId: asset.id },
          create: {
            assetId: asset.id,
            label: s(row[1]) || null,
            ipAddress: s(row[7]) || null,
            port: n(row[8]) ?? null,
            deviceNumber: n(row[9]) ?? null,
          },
          update: {
            label: s(row[1]) || null,
            ipAddress: s(row[7]) || null,
            port: n(row[8]) ?? null,
            deviceNumber: n(row[9]) ?? null,
          },
        });
      }
      stats["10"].imported++;
    } catch (e) {
      stats["10"].error++;
      console.error(`  ❌ [10] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 11-ACCESS POINT (10 columns) */
async function importAccessPoints(rows: Row[]) {
  initStat("11");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["11"].skipped++; continue; }
    try {
      const asset = await upsertAsset({
        assetId, categoryCode: "11",
        siteCode: s(row[1]) || undefined,
        brand: s(row[3]), series: s(row[4]),
        deviceName: s(row[5]),
        serialNo: s(row[2]),
        warrantyEnd: parseDate(row[8]),
        dateAdded: parseDate(row[9]),
        status: "active",
      });
      if (!DRY_RUN && asset) {
        await prisma.assetNetworkDetail.upsert({
          where: { assetId: asset.id },
          create: { assetId: asset.id, ipAddress: s(row[7]) || null },
          update: { ipAddress: s(row[7]) || null },
        });
      }
      stats["11"].imported++;
    } catch (e) {
      stats["11"].error++;
      console.error(`  ❌ [11] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 12-CCTV (8 columns) */
async function importCctv(rows: Row[]) {
  initStat("12");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["12"].skipped++; continue; }
    try {
      await upsertAsset({
        assetId, categoryCode: "12",
        departmentName: s(row[2]), location: s(row[3]),
        brand: s(row[4]), series: s(row[5]), serialNo: s(row[6]),
        warrantyEnd: parseDate(row[7]),
        status: "active",
      });
      stats["12"].imported++;
    } catch (e) {
      stats["12"].error++;
      console.error(`  ❌ [12] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 13-NETWORK ITEM (12 columns) */
async function importNetwork(rows: Row[]) {
  initStat("13");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["13"].skipped++; continue; }
    try {
      const asset = await upsertAsset({
        assetId, categoryCode: "13", itemType: s(row[1]),
        departmentName: s(row[2]), location: s(row[3]),
        brand: s(row[4]), series: s(row[5]), serialNo: s(row[6]),
        warrantyEnd: parseDate(row[7]),
        dateAdded: parseDate(row[8]),
        warrantyAdvice: s(row[9]),
        status: "active",
      });
      if (!DRY_RUN && asset) {
        await prisma.assetNetworkDetail.upsert({
          where: { assetId: asset.id },
          create: {
            assetId: asset.id,
            simNumber: s(row[10]) || null,
            simRenewalDate: parseDate(row[11]),
          },
          update: {
            simNumber: s(row[10]) || null,
            simRenewalDate: parseDate(row[11]),
          },
        });
      }
      stats["13"].imported++;
    } catch (e) {
      stats["13"].error++;
      console.error(`  ❌ [13] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 14-PRINTER (12 columns) */
async function importPrinters(rows: Row[]) {
  initStat("14");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["14"].skipped++; continue; }
    try {
      const asset = await upsertAsset({
        assetId, categoryCode: "14", itemType: s(row[1]),
        departmentName: s(row[2]), location: s(row[3]),
        brand: s(row[4]), series: s(row[5]), serialNo: s(row[6]),
        dateAdded: parseDate(row[8]),
        warrantyEnd: parseDate(row[9]),
        warrantyAdvice: s(row[10]),
        status: parseStatus(row[11]),
      });
      if (!DRY_RUN && asset) {
        await prisma.assetPrinterDetail.upsert({
          where: { assetId: asset.id },
          create: {
            assetId: asset.id,
            printerType: s(row[1]) || null,
            tonerCartridges: s(row[7]) || null,
          },
          update: {
            printerType: s(row[1]) || null,
            tonerCartridges: s(row[7]) || null,
          },
        });
      }
      stats["14"].imported++;
    } catch (e) {
      stats["14"].error++;
      console.error(`  ❌ [14] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

/** 15-SOFTWARE (4 columns) */
async function importSoftware(rows: Row[]) {
  initStat("15");
  for (const row of rows) {
    const assetId = s(row[0]);
    if (!assetId) { stats["15"].skipped++; continue; }
    try {
      await upsertAsset({
        assetId, categoryCode: "15",
        departmentName: s(row[3]),
        status: "active",
      });
      // license_key stored in remark for now (encrypt before real use)
      stats["15"].imported++;
    } catch (e) {
      stats["15"].error++;
      console.error(`  ❌ [15] ${assetId}: ${(e as any).code ? "["+(e as any).code+"] " : ""}${(e as Error).message || String(e)}`);
    }
  }
}

// ─── SHEET MAP ────────────────────────────────────────────────────────────────

const SHEET_HANDLERS: Record<string, (rows: Row[]) => Promise<void>> = {
  "01": importComputers,
  "02": importMonitors,
  "03": importPeripherals,
  "04": importAccessories,
  "05": importUps,
  "06": importPhones,
  "07": importTablets,
  "08": importTvs,
  "09": importMobiles,
  "10": importAccessControl,
  "11": importAccessPoints,
  "12": importCctv,
  "13": importNetwork,
  "14": importPrinters,
  "15": importSoftware,
};

// Map Excel sheet names to category codes
function detectCategoryCode(sheetName: string): string | null {
  const prefix = sheetName.substring(0, 2).replace(/^0/, "0");
  // Try to find by first 2 chars
  const match = sheetName.match(/^(\d{2})/);
  return match ? match[1] : null;
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n${"─".repeat(60)}`);
  console.log(`  Excel → Supabase Import`);
  console.log(`  Mode: ${DRY_RUN ? "🔍 DRY RUN (no writes)" : "✍️  LIVE (writing to DB)"}`);
  if (SHEET_ARG) console.log(`  Sheet filter: ${SHEET_ARG}`);
  console.log(`${"─".repeat(60)}\n`);

  // Verify file exists
  const fs = await import("fs");
  if (!fs.existsSync(EXCEL_PATH)) {
    console.error(`❌ File not found: ${EXCEL_PATH}`);
    process.exit(1);
  }

  console.log("📂 Reading Excel file...");
  const workbook = XLSX.readFile(EXCEL_PATH, {
    cellDates: true,
    cellNF: false,
    cellText: false,
    codepage: 65001, // UTF-8
  });
  console.log(`   Sheets found: ${workbook.SheetNames.join(", ")}\n`);

  console.log("🗄️  Loading lookup tables from DB...");
  await loadLookups();
  console.log(`   Sites: ${siteCache.size}, Depts: ${deptCache.size}, Categories: ${categoryCache.size}\n`);

  // Process each sheet
  for (const sheetName of workbook.SheetNames) {
    const code = detectCategoryCode(sheetName);
    if (!code) { console.log(`⏩ Skip: "${sheetName}" (no category code detected)`); continue; }
    if (SHEET_ARG && code !== SHEET_ARG) continue;
    if (!SHEET_HANDLERS[code]) { console.log(`⏩ Skip: "${sheetName}" (no handler for code ${code})`); continue; }

    const rows = readSheet(workbook, sheetName);
    console.log(`📋 Sheet "${sheetName}" — ${rows.length} data rows`);

    // Computer sheet uses header-name resolution (its columns shifted between file versions)
    if (code === "01") {
      computerCol = makeResolver(readStrippedHeader(workbook, sheetName));
    }

    await SHEET_HANDLERS[code](rows);

    const st = stats[code];
    if (st) {
      const icon = st.error > 0 ? "⚠️ " : "✅";
      console.log(`   ${icon} Imported: ${st.imported}  Skipped: ${st.skipped}  Errors: ${st.error}`);
    }
  }

  // Summary
  console.log(`\n${"─".repeat(60)}`);
  console.log("  SUMMARY");
  console.log(`${"─".repeat(60)}`);
  let totalImported = 0, totalErrors = 0;
  for (const [code, st] of Object.entries(stats)) {
    console.log(`  [${code}]  imported: ${String(st.imported).padStart(4)}  errors: ${st.error}`);
    totalImported += st.imported;
    totalErrors += st.error;
  }
  console.log(`${"─".repeat(60)}`);
  console.log(`  Total imported: ${totalImported}  Total errors: ${totalErrors}`);
  if (DRY_RUN) console.log("\n  ⚠️  DRY RUN — ไม่มีข้อมูลถูกบันทึกจริง");
  console.log(`${"─".repeat(60)}\n`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
