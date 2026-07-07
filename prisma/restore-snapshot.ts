/**
 * Restore the DB to a snapshot taken by snapshot.ts.
 * DESTRUCTIVE: wipes ALL current data and rebuilds from the snapshot file.
 * Always takes a safety snapshot of the current state first.
 *
 *   tsx prisma/restore-snapshot.ts <snapshot-file.json> --confirm
 *
 * Without --confirm it only prints what WOULD happen (dry run).
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";

const prisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

const fileArg = process.argv[2];
const confirmed = process.argv.includes("--confirm");

if (!fileArg) {
  console.error("❌ ต้องระบุไฟล์ snapshot: tsx prisma/restore-snapshot.ts <file.json> --confirm");
  process.exit(1);
}

// Insert order: parents before children. Delete = reverse of this.
const INSERT_ORDER = [
  "sites", "vendors", "assetCategories", "appUsers", "auditLogs",
  "departments", "employees", "stockItems", "assets",
  "assetComputerSpecs", "assetUpsDetails", "assetMobileDetails", "assetNetworkDetails",
  "assetPhoneDetails", "assetTvDetails", "assetPrinterDetails",
  "assetMovements", "movementAttachments", "repairTickets", "repairAttachments", "repairRequests",
  "assetInspections", "pmSchedules", "pmChecklistItems", "alertNotifications",
  "softwareLicenses", "licenseInstallations", "upsBatteryReplacements", "assetComponents",
  "stockTransactions", "floorPlans", "devicePlacements", "licenseKeys",
] as const;

type Key = (typeof INSERT_ORDER)[number];

// Map snapshot key → prisma delegate + physical table name (for sequence reset)
const MODELS: Record<Key, { delegate: any; table: string; hasSeq: boolean }> = {
  sites: { delegate: prisma.site, table: "sites", hasSeq: true },
  vendors: { delegate: prisma.vendor, table: "vendors", hasSeq: true },
  assetCategories: { delegate: prisma.assetCategory, table: "asset_categories", hasSeq: true },
  appUsers: { delegate: prisma.appUser, table: "app_users", hasSeq: true },
  auditLogs: { delegate: prisma.auditLog, table: "audit_logs", hasSeq: true },
  departments: { delegate: prisma.department, table: "departments", hasSeq: true },
  employees: { delegate: prisma.employee, table: "employees", hasSeq: true },
  stockItems: { delegate: prisma.stockItem, table: "stock_items", hasSeq: true },
  assets: { delegate: prisma.asset, table: "assets", hasSeq: true },
  assetComputerSpecs: { delegate: prisma.assetComputerSpec, table: "asset_computer_specs", hasSeq: false },
  assetUpsDetails: { delegate: prisma.assetUpsDetail, table: "asset_ups_details", hasSeq: false },
  assetMobileDetails: { delegate: prisma.assetMobileDetail, table: "asset_mobile_details", hasSeq: false },
  assetNetworkDetails: { delegate: prisma.assetNetworkDetail, table: "asset_network_details", hasSeq: false },
  assetPhoneDetails: { delegate: prisma.assetPhoneDetail, table: "asset_phone_details", hasSeq: false },
  assetTvDetails: { delegate: prisma.assetTvDetail, table: "asset_tv_details", hasSeq: false },
  assetPrinterDetails: { delegate: prisma.assetPrinterDetail, table: "asset_printer_details", hasSeq: false },
  assetMovements: { delegate: prisma.assetMovement, table: "asset_movements", hasSeq: true },
  movementAttachments: { delegate: prisma.movementAttachment, table: "movement_attachments", hasSeq: true },
  repairTickets: { delegate: prisma.repairTicket, table: "repair_tickets", hasSeq: true },
  repairAttachments: { delegate: prisma.repairAttachment, table: "repair_attachments", hasSeq: true },
  repairRequests: { delegate: prisma.repairRequest, table: "repair_requests", hasSeq: true },
  assetInspections: { delegate: prisma.assetInspection, table: "asset_inspections", hasSeq: true },
  pmSchedules: { delegate: prisma.pmSchedule, table: "pm_schedules", hasSeq: true },
  pmChecklistItems: { delegate: prisma.pmChecklistItem, table: "pm_checklist_items", hasSeq: true },
  alertNotifications: { delegate: prisma.alertNotification, table: "alert_notifications", hasSeq: true },
  softwareLicenses: { delegate: prisma.softwareLicense, table: "software_licenses", hasSeq: true },
  licenseInstallations: { delegate: prisma.licenseInstallation, table: "license_installations", hasSeq: true },
  upsBatteryReplacements: { delegate: prisma.upsBatteryReplacement, table: "ups_battery_replacements", hasSeq: true },
  assetComponents: { delegate: prisma.assetComponent, table: "asset_components", hasSeq: true },
  stockTransactions: { delegate: prisma.stockTransaction, table: "stock_transactions", hasSeq: true },
  floorPlans: { delegate: prisma.floorPlan, table: "floor_plans", hasSeq: true },
  devicePlacements: { delegate: prisma.devicePlacement, table: "device_placements", hasSeq: true },
  licenseKeys: { delegate: prisma.licenseKey, table: "license_keys", hasSeq: true },
};

async function safetySnapshot() {
  // Re-dump current state so the restore itself is reversible.
  const dir = join(process.cwd(), "prisma", "_snapshots");
  mkdirSync(dir, { recursive: true });
  const data: Record<string, unknown[]> = {};
  for (const key of INSERT_ORDER) data[key] = await MODELS[key].delegate.findMany();
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(dir, `pre-restore-${ts}.json`);
  writeFileSync(path, JSON.stringify({ meta: { createdAt: new Date().toISOString(), label: "pre-restore" }, data }, (_k, v) => typeof v === "bigint" ? v.toString() : v));
  return path;
}

async function main() {
  const raw = JSON.parse(readFileSync(fileArg, "utf-8"));
  const snap: Record<string, any[]> = raw.data;

  console.log(`\n${"─".repeat(56)}`);
  console.log("  RESTORE จาก:", fileArg);
  console.log("  โหมด:", confirmed ? "✍️  LIVE (จะเขียนทับข้อมูลจริง)" : "🔍 DRY RUN");
  console.log(`${"─".repeat(56)}`);
  let total = 0;
  for (const key of INSERT_ORDER) {
    const n = (snap[key] ?? []).length;
    total += n;
    if (n > 0) console.log(`   ${key}: ${n}`);
  }
  console.log(`   รวม: ${total} แถว`);

  if (!confirmed) {
    console.log("\n🔍 DRY RUN — ไม่มีอะไรถูกเขียน ใส่ --confirm เพื่อ restore จริง\n");
    return;
  }

  const safety = await safetySnapshot();
  console.log("\n🛟 เซฟสภาพปัจจุบันไว้ก่อน:", safety);

  // Asset self-reference: insert with parentAssetId=null, then patch afterwards.
  const assetParents: { id: number; parentAssetId: number }[] = [];
  const assetsData = (snap.assets ?? []).map((a) => {
    if (a.parentAssetId != null) assetParents.push({ id: a.id, parentAssetId: a.parentAssetId });
    return { ...a, parentAssetId: null };
  });

  await prisma.$transaction(async (tx) => {
    // Wipe (children first)
    for (let i = INSERT_ORDER.length - 1; i >= 0; i--) {
      const key = INSERT_ORDER[i];
      await (tx as any)[modelProp(key)].deleteMany({});
    }
    // Insert (parents first)
    for (const key of INSERT_ORDER) {
      const rows = key === "assets" ? assetsData : (snap[key] ?? []);
      if (rows.length === 0) continue;
      // chunk to avoid huge single statements
      for (let i = 0; i < rows.length; i += 500) {
        await (tx as any)[modelProp(key)].createMany({ data: rows.slice(i, i + 500) });
      }
    }
    // Patch asset self-references
    for (const p of assetParents) {
      await tx.asset.update({ where: { id: p.id }, data: { parentAssetId: p.parentAssetId } });
    }
  }, { timeout: 180000 });

  // Reset autoincrement sequences to max(id)+1
  for (const key of INSERT_ORDER) {
    const m = MODELS[key];
    if (!m.hasSeq) continue;
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('"${m.table}"', 'id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM "${m.table}"), 1))`
    );
  }

  console.log("\n✅ Restore สำเร็จ — ฐานข้อมูลกลับสู่สภาพในไฟล์ snapshot แล้ว\n");
}

// snapshot key → prisma delegate property name
function modelProp(key: Key): string {
  const map: Record<Key, string> = {
    sites: "site", vendors: "vendor", assetCategories: "assetCategory", appUsers: "appUser",
    auditLogs: "auditLog", departments: "department", employees: "employee", stockItems: "stockItem",
    assets: "asset", assetComputerSpecs: "assetComputerSpec", assetUpsDetails: "assetUpsDetail",
    assetMobileDetails: "assetMobileDetail", assetNetworkDetails: "assetNetworkDetail",
    assetPhoneDetails: "assetPhoneDetail", assetTvDetails: "assetTvDetail", assetPrinterDetails: "assetPrinterDetail",
    assetMovements: "assetMovement", movementAttachments: "movementAttachment", repairTickets: "repairTicket",
    repairAttachments: "repairAttachment",
    repairRequests: "repairRequest", assetInspections: "assetInspection", pmSchedules: "pmSchedule",
    pmChecklistItems: "pmChecklistItem", alertNotifications: "alertNotification", softwareLicenses: "softwareLicense",
    licenseInstallations: "licenseInstallation", upsBatteryReplacements: "upsBatteryReplacement",
    assetComponents: "assetComponent", stockTransactions: "stockTransaction",
    floorPlans: "floorPlan", devicePlacements: "devicePlacement", licenseKeys: "licenseKey",
  };
  return map[key];
}

main().catch((e) => { console.error("❌", e); process.exit(1); }).finally(() => prisma.$disconnect());
