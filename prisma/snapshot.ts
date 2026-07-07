/**
 * Full DB snapshot → local JSON file. Read-only, safe.
 * Captures ALL tables so it can be restored later to undo test changes.
 *   tsx prisma/snapshot.ts [label]
 * Output: prisma/_snapshots/<label|snapshot>-<ISO>.json
 */
import { PrismaClient } from "@prisma/client";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";

const prisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

const label = (process.argv[2] ?? "snapshot").replace(/[^a-zA-Z0-9_-]/g, "");

async function collect() {
  // Sequential to avoid pgbouncer prepared-statement issues on the pooled URL.
  return {
    sites: await prisma.site.findMany(),
    departments: await prisma.department.findMany(),
    employees: await prisma.employee.findMany(),
    vendors: await prisma.vendor.findMany(),
    assetCategories: await prisma.assetCategory.findMany(),
    assets: await prisma.asset.findMany(),
    assetComputerSpecs: await prisma.assetComputerSpec.findMany(),
    assetUpsDetails: await prisma.assetUpsDetail.findMany(),
    assetMobileDetails: await prisma.assetMobileDetail.findMany(),
    assetNetworkDetails: await prisma.assetNetworkDetail.findMany(),
    assetPhoneDetails: await prisma.assetPhoneDetail.findMany(),
    assetTvDetails: await prisma.assetTvDetail.findMany(),
    assetPrinterDetails: await prisma.assetPrinterDetail.findMany(),
    assetMovements: await prisma.assetMovement.findMany(),
    repairTickets: await prisma.repairTicket.findMany(),
    repairAttachments: await prisma.repairAttachment.findMany(),
    repairRequests: await prisma.repairRequest.findMany(),
    appUsers: await prisma.appUser.findMany(),
    auditLogs: await prisma.auditLog.findMany(),
    movementAttachments: await prisma.movementAttachment.findMany(),
    assetInspections: await prisma.assetInspection.findMany(),
    pmSchedules: await prisma.pmSchedule.findMany(),
    pmChecklistItems: await prisma.pmChecklistItem.findMany(),
    alertNotifications: await prisma.alertNotification.findMany(),
    softwareLicenses: await prisma.softwareLicense.findMany(),
    licenseInstallations: await prisma.licenseInstallation.findMany(),
    licenseKeys: await prisma.licenseKey.findMany(),
    upsBatteryReplacements: await prisma.upsBatteryReplacement.findMany(),
    assetComponents: await prisma.assetComponent.findMany(),
    stockItems: await prisma.stockItem.findMany(),
    stockTransactions: await prisma.stockTransaction.findMany(),
    floorPlans: await prisma.floorPlan.findMany(),
    devicePlacements: await prisma.devicePlacement.findMany(),
  };
}

async function main() {
  const data = await collect();
  const counts = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, (v as unknown[]).length])
  );
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const dir = join(process.cwd(), "prisma", "_snapshots");
  mkdirSync(dir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(dir, `${label}-${ts}.json`);

  const json = JSON.stringify(
    { meta: { createdAt: new Date().toISOString(), label, counts, total }, data },
    (_k, v) => (typeof v === "bigint" ? v.toString() : v)
  );
  writeFileSync(path, json);

  console.log("\n📸 Snapshot สำเร็จ");
  console.log("   ไฟล์:", path);
  console.log("   รวม:", total, "แถว");
  for (const [k, c] of Object.entries(counts)) if (c > 0) console.log(`   - ${k}: ${c}`);
  console.log("\n   ใช้ไฟล์นี้กับ restore-snapshot.ts เพื่อย้อนกลับสภาพนี้ภายหลัง\n");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
