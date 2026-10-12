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
  // ครอบคลุมทั้ง 58 model ในสคีมา — ต้องตรงกับ INSERT_ORDER ใน restore-snapshot.ts เสมอ
  return {
    sites: await prisma.site.findMany(),
    vendors: await prisma.vendor.findMany(),
    assetCategories: await prisma.assetCategory.findMany(),
    notifyLogs: await prisma.notifyLog.findMany(),
    appSettings: await prisma.appSetting.findMany(),
    ticketFields: await prisma.ticketField.findMany(),
    roles: await prisma.role.findMany(),
    roleCapabilities: await prisma.roleCapability.findMany(),
    userRoleAssignments: await prisma.userRoleAssignment.findMany(),
    budgetCategories: await prisma.budgetCategory.findMany(),
    departments: await prisma.department.findMany(),
    categoryCustomFields: await prisma.categoryCustomField.findMany(),
    categoryFieldDefs: await prisma.categoryFieldDef.findMany(),
    employees: await prisma.employee.findMany(),
    appUsers: await prisma.appUser.findMany(),
    budgetPlans: await prisma.budgetPlan.findMany(),
    budgetProjects: await prisma.budgetProject.findMany(),
    assets: await prisma.asset.findMany(),
    assetComputerSpecs: await prisma.assetComputerSpec.findMany(),
    assetUpsDetails: await prisma.assetUpsDetail.findMany(),
    assetMobileDetails: await prisma.assetMobileDetail.findMany(),
    assetNetworkDetails: await prisma.assetNetworkDetail.findMany(),
    assetPhoneDetails: await prisma.assetPhoneDetail.findMany(),
    assetTvDetails: await prisma.assetTvDetail.findMany(),
    assetPrinterDetails: await prisma.assetPrinterDetail.findMany(),
    assetComponents: await prisma.assetComponent.findMany(),
    assetMovements: await prisma.assetMovement.findMany(),
    movementAttachments: await prisma.movementAttachment.findMany(),
    repairTickets: await prisma.repairTicket.findMany(),
    repairComments: await prisma.repairComment.findMany(),
    repairAttachments: await prisma.repairAttachment.findMany(),
    upsBatteryReplacements: await prisma.upsBatteryReplacement.findMany(),
    upsBatteries: await prisma.upsBattery.findMany(),
    printerTonerReplacements: await prisma.printerTonerReplacement.findMany(),
    assetDisposals: await prisma.assetDisposal.findMany(),
    assetProblemNotes: await prisma.assetProblemNote.findMany(),
    maintenanceVisits: await prisma.maintenanceVisit.findMany(),
    maintenanceVisitRounds: await prisma.maintenanceVisitRound.findMany(),
    maintenanceSigners: await prisma.maintenanceSigner.findMany(),
    maintenanceAttachments: await prisma.maintenanceAttachment.findMany(),
    maintenanceParts: await prisma.maintenancePart.findMany(),
    assetAttachments: await prisma.assetAttachment.findMany(),
    assetInspections: await prisma.assetInspection.findMany(),
    pmChecklistTemplates: await prisma.pmChecklistTemplate.findMany(),
    pmChecklistTemplateItems: await prisma.pmChecklistTemplateItem.findMany(),
    pmBatches: await prisma.pmBatch.findMany(),
    pmSchedules: await prisma.pmSchedule.findMany(),
    pmChecklistItems: await prisma.pmChecklistItem.findMany(),
    pmChecklistItemEvents: await prisma.pmChecklistItemEvent.findMany(),
    stockItems: await prisma.stockItem.findMany(),
    stockTransactions: await prisma.stockTransaction.findMany(),
    alertNotifications: await prisma.alertNotification.findMany(),
    softwareLicenses: await prisma.softwareLicense.findMany(),
    licenseKeys: await prisma.licenseKey.findMany(),
    repairRequests: await prisma.repairRequest.findMany(),
    procurementRequests: await prisma.procurementRequest.findMany(),
    procurementRequestItems: await prisma.procurementRequestItem.findMany(),
    floorPlans: await prisma.floorPlan.findMany(),
    floorRooms: await prisma.floorRoom.findMany(),
    devicePlacements: await prisma.devicePlacement.findMany(),
    floorDesks: await prisma.floorDesk.findMany(),
    floorProps: await prisma.floorProp.findMany(),
    floorOpenings: await prisma.floorOpening.findMany(),
    floorPartitions: await prisma.floorPartition.findMany(),
    campusProps: await prisma.campusProp.findMany(),
    budgetLines: await prisma.budgetLine.findMany(),
    expenses: await prisma.expense.findMany(),
    auditLogs: await prisma.auditLog.findMany(),
    accessSystemOptions: await prisma.accessSystemOption.findMany(),
    accessSystemOptionVariants: await prisma.accessSystemOptionVariant.findMany(),
    accessApprovalTemplates: await prisma.accessApprovalTemplate.findMany(),
    accessApprovalTemplateSteps: await prisma.accessApprovalTemplateStep.findMany(),
    accessProvisionTaskTemplates: await prisma.accessProvisionTaskTemplate.findMany(),
    accessRequests: await prisma.accessRequest.findMany(),
    accessRequestSystems: await prisma.accessRequestSystem.findMany(),
    accessRequestAccounts: await prisma.accessRequestAccount.findMany(),
    accessRequestSteps: await prisma.accessRequestStep.findMany(),
    accessApprovalTokens: await prisma.accessApprovalToken.findMany(),
    accessProvisionTasks: await prisma.accessProvisionTask.findMany(),
    lineLinkCodes: await prisma.lineLinkCode.findMany(),
    accessFormTemplates: await prisma.accessFormTemplate.findMany(),
    accessFormFieldPlacements: await prisma.accessFormFieldPlacement.findMany(),
    nasDevices: (await prisma.nasDevice.findMany()).map((d) => ({ ...d, lastPayload: undefined })),
    nasVolumes: await prisma.nasVolume.findMany(),
    nasVolumeSnapshots: await prisma.nasVolumeSnapshot.findMany(),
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
