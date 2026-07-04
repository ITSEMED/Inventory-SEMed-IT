/**
 * Backfill already-imported data:
 *   tsx prisma/backfill.ts --links     # set parentAssetId from computer sheet Monitor ID / UPS ID
 *   tsx prisma/backfill.ts --types     # set itemType from Type column (sheets 03/04/13/14)
 *   tsx prisma/backfill.ts --encrypt   # encrypt plaintext sensitive fields (idempotent)
 *   tsx prisma/backfill.ts --all       # all of the above
 *   add --dry-run to preview without writing
 *
 * Uses header-name detection (not fixed indices) so it tolerates column shifts
 * between Excel versions.
 */
import * as XLSX from "xlsx";
import { PrismaClient } from "@prisma/client";
import path from "path";
import fs from "fs";
import { encrypt, isEncrypted } from "../src/lib/crypto";

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY = process.argv.includes("--dry-run");
const ALL = process.argv.includes("--all");
const DO_LINKS = ALL || process.argv.includes("--links");
const DO_TYPES = ALL || process.argv.includes("--types");
const DO_ENCRYPT = ALL || process.argv.includes("--encrypt");

function findExcel(): string {
  const candidates = fs.readdirSync(process.cwd()).filter((f) => f.startsWith("FM-IT-18") && f.endsWith(".xlsx"));
  if (candidates.length === 0) throw new Error("ไม่พบไฟล์ Excel FM-IT-18*.xlsx");
  // Prefer the "(1)" version if present, else first
  const preferred = candidates.find((c) => c.includes("(1)")) ?? candidates[0];
  return path.join(process.cwd(), preferred);
}

function s(v: unknown): string { return v == null ? "" : String(v).trim(); }

/** Map header label → column index (case-insensitive, trimmed). */
function headerMap(headerRow: unknown[]): Map<string, number> {
  const m = new Map<string, number>();
  headerRow.forEach((h, i) => {
    const key = s(h).toLowerCase();
    if (key && !m.has(key)) m.set(key, i);
  });
  return m;
}

function col(map: Map<string, number>, ...names: string[]): number | undefined {
  for (const n of names) {
    const i = map.get(n.toLowerCase());
    if (i !== undefined) return i;
  }
  return undefined;
}

/** Split a cell that may contain multiple asset ids. */
function splitIds(v: unknown): string[] {
  return s(v)
    .split(/[,\s;/]+/)
    .map((x) => x.trim())
    .filter((x) => /^\d{3,}$/.test(x));
}

async function backfillLinks(wb: XLSX.WorkBook) {
  const sheet = wb.SheetNames.find((n) => n.startsWith("01"));
  if (!sheet) { console.log("⏩ links: ไม่พบชีท 01"); return; }
  const rows: unknown[][] = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, defval: null });
  const hdr = headerMap(rows[0] ?? []);
  const cAsset = col(hdr, "Asset ID");
  const cMonitor = col(hdr, "Monitor ID");
  const cUps = col(hdr, "UPS ID");
  console.log(`   คอลัมน์: Asset ID=${cAsset}, Monitor ID=${cMonitor}, UPS ID=${cUps}`);
  if (cAsset === undefined) { console.log("⏩ links: ไม่พบคอลัมน์ Asset ID"); return; }

  // cache assetId(string) → id(int)
  const assets = await prisma.asset.findMany({ select: { id: true, assetId: true } });
  const byAssetId = new Map(assets.map((a) => [a.assetId, a.id]));

  let linked = 0, missing = 0;
  for (const row of rows.slice(1)) {
    const compAssetId = s(row[cAsset]);
    if (!/^\d{3,}$/.test(compAssetId)) continue;
    const compId = byAssetId.get(compAssetId);
    if (!compId) continue;
    const childIds = [
      ...(cMonitor !== undefined ? splitIds(row[cMonitor]) : []),
      ...(cUps !== undefined ? splitIds(row[cUps]) : []),
    ];
    for (const childAssetId of childIds) {
      const childId = byAssetId.get(childAssetId);
      if (!childId) { missing++; continue; }
      if (childId === compId) continue;
      if (!DRY) {
        await prisma.asset.update({ where: { id: childId }, data: { parentAssetId: compId } });
      }
      linked++;
    }
  }
  console.log(`   ✅ links: ผูก ${linked} รายการ, อ้างถึง asset ที่ไม่พบ ${missing} รายการ`);
}

async function backfillTypes(wb: XLSX.WorkBook) {
  const sheetCfg = [
    { prefix: "03" }, { prefix: "04" }, { prefix: "13" }, { prefix: "14" },
  ];
  const assets = await prisma.asset.findMany({ select: { id: true, assetId: true } });
  const byAssetId = new Map(assets.map((a) => [a.assetId, a.id]));

  let updated = 0;
  for (const cfg of sheetCfg) {
    const sheet = wb.SheetNames.find((n) => n.startsWith(cfg.prefix));
    if (!sheet) continue;
    const rows: unknown[][] = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, defval: null });
    const hdr = headerMap(rows[0] ?? []);
    const cAsset = col(hdr, "Asset ID");
    const cType = col(hdr, "Type", "ประเภท");
    if (cAsset === undefined || cType === undefined) continue;
    for (const row of rows.slice(1)) {
      const aid = s(row[cAsset]);
      const type = s(row[cType]);
      if (!/^\d{3,}$/.test(aid) || !type) continue;
      const id = byAssetId.get(aid);
      if (!id) continue;
      if (!DRY) await prisma.asset.update({ where: { id }, data: { itemType: type } });
      updated++;
    }
  }
  console.log(`   ✅ types: อัปเดต itemType ${updated} รายการ`);
}

async function backfillEncrypt() {
  const specs = await prisma.assetComputerSpec.findMany();
  const fields = ["osProductKey", "msProductKey", "anyDeskPass", "ubuntuPass", "omId", "omPass"] as const;
  let changed = 0;
  for (const spec of specs) {
    const data: Record<string, string> = {};
    for (const f of fields) {
      const val = (spec as Record<string, unknown>)[f];
      if (typeof val === "string" && val && !isEncrypted(val)) {
        data[f] = encrypt(val)!;
      }
    }
    if (Object.keys(data).length > 0) {
      if (!DRY) await prisma.assetComputerSpec.update({ where: { assetId: spec.assetId }, data });
      changed++;
    }
  }
  // SoftwareLicense keys
  const lics = await prisma.softwareLicense.findMany();
  let licChanged = 0;
  for (const l of lics) {
    if (l.licenseKey && !isEncrypted(l.licenseKey)) {
      if (!DRY) await prisma.softwareLicense.update({ where: { id: l.id }, data: { licenseKey: encrypt(l.licenseKey) } });
      licChanged++;
    }
  }
  console.log(`   ✅ encrypt: computer specs ${changed} แถว, license ${licChanged} แถว`);
}

async function main() {
  console.log(`\n─ Backfill ${DRY ? "(DRY RUN)" : "(LIVE)"} ─`);
  if (!DO_LINKS && !DO_TYPES && !DO_ENCRYPT) {
    console.log("ระบุอย่างน้อยหนึ่ง flag: --links --types --encrypt --all");
    return;
  }
  const needExcel = DO_LINKS || DO_TYPES;
  let wb: XLSX.WorkBook | null = null;
  if (needExcel) {
    const p = findExcel();
    console.log(`📂 อ่าน ${path.basename(p)}`);
    wb = XLSX.readFile(p, { cellDates: true, codepage: 65001 });
  }
  if (DO_LINKS && wb) { console.log("🔗 links..."); await backfillLinks(wb); }
  if (DO_TYPES && wb) { console.log("🏷️  types..."); await backfillTypes(wb); }
  if (DO_ENCRYPT) { console.log("🔒 encrypt..."); await backfillEncrypt(); }
  console.log("─ เสร็จ ─\n");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
