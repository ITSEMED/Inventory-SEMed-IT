import "server-only";
import { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import JSZip from "jszip";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSignedUrls } from "@/lib/media";
import { postDiscord, postTelegram } from "@/lib/notify";

export const BACKUP_BUCKET = "db-backups";
export const BACKUP_VERSION = 1;

/**
 * เก็บ backup ย้อนหลังกี่วัน — นับ "อายุ" ไม่ใช่ "จำนวนไฟล์"
 *
 * เดิมเป็น RETENTION_COUNT = 30 (นับไฟล์) ซึ่งมีบั๊ก: pruneOldBackups() ถูกเรียกจาก createBackup()
 * ทุกครั้งรวมทั้งตอนกดปุ่มสำรองเอง — กด 30 ครั้ง backup อัตโนมัติรายวันหายเกลี้ยงทั้งเดือน
 * ตอนนี้แยกสองอย่าง: ลบตามอายุ และไฟล์ที่กดเองมีอายุสั้นกว่า ไม่ไปเบียดของอัตโนมัติ
 */
export const BACKUP_RETENTION_DAYS = 7;
/** ไฟล์ที่กดสำรองเอง — เก็บสั้นกว่าเพราะมักเป็นการทดสอบ/สำรองก่อนแก้ของ ไม่ใช่ประวัติที่ต้องเก็บยาว */
export const MANUAL_BACKUP_RETENTION_DAYS = 2;
/** ชื่อไฟล์ที่กดเองมี -manual ต่อท้าย เพื่อให้แยก retention ได้จากชื่อโดยไม่ต้องโหลดไฟล์มาอ่าน meta */
const MANUAL_SUFFIX = "-manual";

/** รายชื่อ key ทุกตารางที่ createBackup() ต้อง dump — คู่กับ return ของ collectAllTables() ห้ามให้เพี้ยนกัน */
export const EXPECTED_BACKUP_TABLE_KEYS = [
  "sites", "vendors", "assetCategories", "notifyLogs", "appSettings", "ticketFields",
  "budgetCategories", "departments", "categoryCustomFields", "categoryFieldDefs", "employees", "appUsers",
  "budgetPlans", "budgetProjects", "assets", "assetComputerSpecs", "assetUpsDetails", "assetMobileDetails",
  "assetNetworkDetails", "assetPhoneDetails", "assetTvDetails", "assetPrinterDetails", "assetComponents",
  "assetMovements", "movementAttachments", "repairTickets", "repairComments", "repairAttachments",
  "upsBatteryReplacements", "upsBatteries", "printerTonerReplacements", "assetDisposals", "assetProblemNotes",
  "maintenanceVisits", "maintenanceVisitRounds", "maintenanceSigners", "maintenanceAttachments", "maintenanceParts", "assetAttachments",
  "assetInspections", "pmChecklistTemplates", "pmChecklistTemplateItems", "pmBatches", "pmSchedules", "pmChecklistItems", "pmChecklistItemEvents", "stockItems", "stockTransactions",
  "alertNotifications", "softwareLicenses", "licenseKeys", "repairRequests",
  "procurementRequests", "procurementRequestItems", "floorPlans", "floorRooms", "devicePlacements", "floorDesks", "floorProps", "floorOpenings", "floorPartitions", "campusProps",
  "budgetLines", "expenses", "auditLogs",
  "accessSystemOptions", "accessSystemOptionVariants", "accessApprovalTemplates", "accessApprovalTemplateSteps",
  "accessProvisionTaskTemplates", "accessRequests",
  "accessRequestSystems", "accessRequestAccounts", "accessRequestSteps", "accessApprovalTokens",
  "accessProvisionTasks", "lineLinkCodes", "accessFormTemplates", "accessFormFieldPlacements",
  "requestStreams", "kpiMetrics", "kpiMetricInputs", "kpiEntries", "kpiPeriodNotes", "kpiPeriodLocks",
  "kpiFormTemplates", "kpiFormFieldPlacements", "kpiPrintArchives", "systemIncidents", "orgHolidays",
  "designRequests", "designRequestPauses",
  // เดิมมีแค่ budgetProjects (ตัวแม่) — ตารางลูก 4 ตัวนี้ไม่เคยอยู่ใน backup เลยตั้งแต่สร้างโมดูล
  // โครงการงบประมาณ (feat(budget) 8a5b72e7) restore แล้วได้โครงการเปล่า กิจกรรม/ผลงานรายสัปดาห์
  // ทั้งปี/ปัญหา/คำขอแก้ไข หายเกลี้ยง — พบตอน audit โมดูลนี้ 2569-09-05
  "budgetProjectActivities", "budgetProjectWeeks", "budgetProjectIssues", "budgetProjectChangeRequests",
  "budgetProjectAttachments",
  // ตารางใหม่จาก wayfinder ticket #13 (เอกสารการเงินหลังอนุมัติ) — คำขอแก้ไขแผนงบรายปี
  "budgetPlanChangeRequests",
  // คลังไอเดียปรับปรุงพัฒนาระบบ (T-K/#40) — ImprovementIdea ไม่มีไฟล์แนบ (T-G ตัดช่องแนบไฟล์ออก)
  "improvementIdeas", "ideaSupporters",
  "roles", "roleCapabilities", "userRoleAssignments",
  // API key ภายนอก + log การเรียก (AK3) — ExternalApiKey ไม่เคยอยู่ใน backup มาก่อน (เก็บเฉพาะ hash ไม่ใช่ key จริง)
  "externalApiKeys", "externalApiCalls",
  // RCA + CAPA — ตารางใหม่พร้อมตัวคอมมิตแรก (ไม่ซ้ำรอยโมดูลเก่าที่ backup ตกหล่นตอนสร้าง)
  "rcaCases", "capaActions", "capaAttachments", "fmeaItems",
  // เครื่องมือเปรียบเทียบราคา (ADR 0022) — ตารางใหม่พร้อมตัวคอมมิตแรก (ใบเสนอราคา/ราคาที่ร้านเสนอ/ผลเลือกผู้ชนะ เป็นหลักฐานประกอบการตัดสินใจซื้อ)
  "priceComparisons", "priceComparisonItems", "priceQuotes", "priceQuoteLines", "priceQuoteAttachments",
  // ยกเครื่องโมดูล vendor/contract (2569-09-23) — 4 ตารางนี้ไม่เคยอยู่ใน backup เลยตั้งแต่สร้าง
  // ตอนนี้ VendorContact เป็นแหล่งเดียวของผู้ติดต่อร้าน (แทน Vendor.contact/phone/email ที่ backup
  // อยู่แล้วผ่าน "vendors" ข้างบน) — ถ้าไม่เพิ่มตรงนี้ก่อน แปลว่าย้ายข้อมูลจากตารางที่ backup อยู่
  // ไปตารางที่ไม่เคย backup เลย restore ครั้งถัดไปจะได้ร้านที่ไม่มีผู้ติดต่อเหมือนก่อนแก้บั๊กนี้
  "vendorContacts", "contracts", "contractAssets", "contractAttachments",
  // ติดตามสถานะ NAS — ตัวเครื่อง (ไม่รวม lastPayload ดิบ) + วอลุ่ม + ประวัติพื้นที่รายวัน (เติมกลับเองไม่ได้)
  // ดิสก์/pool ไม่ backup: รายงานรอบถัดไปจาก NAS สร้างใหม่ทั้งชุดอยู่แล้ว
  "nasDevices", "nasVolumes", "nasVolumeSnapshots",
] as const;

// Backups issue ~24 sequential queries. The pooled DATABASE_URL (pgbouncer
// transaction mode, port 6543) doesn't reliably hold prepared statements across
// that many round trips — use the direct/session connection instead, same fix
// as prisma/import-excel.ts.
const backupPrisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

/**
 * Every table in the schema, in FK-safe restore order (parents before children — same order
 * prisma/restore-snapshot.ts uses to wipe+reinsert). Sequential — see note above.
 * ครอบคลุมทั้ง 58 model ในสคีมา (เดิมมีแค่ 25 — ตารางที่ backup ไม่เคยดั๊มพ์ เช่น pmSchedules/floorPlans/
 * assetComponents จะหายไปเงียบๆ ตอน restore เพราะสคริปต์ restore ลบทุกตารางใน INSERT_ORDER ก่อนเสมอ
 * แล้วไม่มีข้อมูลมาเติมกลับให้ — ตอนนี้แก้ให้ backup ครอบคลุมเท่ากับที่ restore คาดหวังแล้ว)
 */
async function collectAllTables() {
  const sites = await backupPrisma.site.findMany();
  const vendors = await backupPrisma.vendor.findMany();
  const assetCategories = await backupPrisma.assetCategory.findMany();
  const notifyLogs = await backupPrisma.notifyLog.findMany();
  const appSettings = await backupPrisma.appSetting.findMany();
  const ticketFields = await backupPrisma.ticketField.findMany();
  const budgetCategories = await backupPrisma.budgetCategory.findMany();
  const departments = await backupPrisma.department.findMany();
  const categoryCustomFields = await backupPrisma.categoryCustomField.findMany();
  const categoryFieldDefs = await backupPrisma.categoryFieldDef.findMany();
  const employees = await backupPrisma.employee.findMany();
  const appUsers = await backupPrisma.appUser.findMany();
  const budgetPlans = await backupPrisma.budgetPlan.findMany();
  const budgetProjects = await backupPrisma.budgetProject.findMany();
  const assets = await backupPrisma.asset.findMany();
  const assetComputerSpecs = await backupPrisma.assetComputerSpec.findMany();
  const assetUpsDetails = await backupPrisma.assetUpsDetail.findMany();
  const assetMobileDetails = await backupPrisma.assetMobileDetail.findMany();
  const assetNetworkDetails = await backupPrisma.assetNetworkDetail.findMany();
  const assetPhoneDetails = await backupPrisma.assetPhoneDetail.findMany();
  const assetTvDetails = await backupPrisma.assetTvDetail.findMany();
  const assetPrinterDetails = await backupPrisma.assetPrinterDetail.findMany();
  const assetComponents = await backupPrisma.assetComponent.findMany();
  const assetMovements = await backupPrisma.assetMovement.findMany();
  const movementAttachments = await backupPrisma.movementAttachment.findMany();
  const repairTickets = await backupPrisma.repairTicket.findMany();
  const repairComments = await backupPrisma.repairComment.findMany();
  const repairAttachments = await backupPrisma.repairAttachment.findMany();
  const upsBatteryReplacements = await backupPrisma.upsBatteryReplacement.findMany();
  const upsBatteries = await backupPrisma.upsBattery.findMany();
  const printerTonerReplacements = await backupPrisma.printerTonerReplacement.findMany();
  const assetDisposals = await backupPrisma.assetDisposal.findMany();
  const assetProblemNotes = await backupPrisma.assetProblemNote.findMany();
  const maintenanceVisits = await backupPrisma.maintenanceVisit.findMany();
  const maintenanceVisitRounds = await backupPrisma.maintenanceVisitRound.findMany();
  const maintenanceSigners = await backupPrisma.maintenanceSigner.findMany();
  const maintenanceAttachments = await backupPrisma.maintenanceAttachment.findMany();
  const maintenanceParts = await backupPrisma.maintenancePart.findMany();
  const assetAttachments = await backupPrisma.assetAttachment.findMany();
  const assetInspections = await backupPrisma.assetInspection.findMany();
  const pmChecklistTemplates = await backupPrisma.pmChecklistTemplate.findMany();
  const pmChecklistTemplateItems = await backupPrisma.pmChecklistTemplateItem.findMany();
  const pmBatches = await backupPrisma.pmBatch.findMany();
  const pmSchedules = await backupPrisma.pmSchedule.findMany();
  const pmChecklistItems = await backupPrisma.pmChecklistItem.findMany();
  const pmChecklistItemEvents = await backupPrisma.pmChecklistItemEvent.findMany();
  const stockItems = await backupPrisma.stockItem.findMany();
  const stockTransactions = await backupPrisma.stockTransaction.findMany();
  const alertNotifications = await backupPrisma.alertNotification.findMany();
  const softwareLicenses = await backupPrisma.softwareLicense.findMany();
  const licenseKeys = await backupPrisma.licenseKey.findMany();
  const repairRequests = await backupPrisma.repairRequest.findMany();
  const procurementRequests = await backupPrisma.procurementRequest.findMany();
  const procurementRequestItems = await backupPrisma.procurementRequestItem.findMany();
  const floorPlans = await backupPrisma.floorPlan.findMany();
  const floorRooms = await backupPrisma.floorRoom.findMany();
  const devicePlacements = await backupPrisma.devicePlacement.findMany();
  const floorDesks = await backupPrisma.floorDesk.findMany();
  const floorProps = await backupPrisma.floorProp.findMany();
  const floorOpenings = await backupPrisma.floorOpening.findMany();
  const floorPartitions = await backupPrisma.floorPartition.findMany();
  const campusProps = await backupPrisma.campusProp.findMany();
  const budgetLines = await backupPrisma.budgetLine.findMany();
  const expenses = await backupPrisma.expense.findMany();
  const auditLogs = await backupPrisma.auditLog.findMany();
  const accessSystemOptions = await backupPrisma.accessSystemOption.findMany();
  const accessSystemOptionVariants = await backupPrisma.accessSystemOptionVariant.findMany();
  const accessApprovalTemplates = await backupPrisma.accessApprovalTemplate.findMany();
  const accessApprovalTemplateSteps = await backupPrisma.accessApprovalTemplateStep.findMany();
  const accessProvisionTaskTemplates = await backupPrisma.accessProvisionTaskTemplate.findMany();
  const accessRequests = await backupPrisma.accessRequest.findMany();
  const accessRequestSystems = await backupPrisma.accessRequestSystem.findMany();
  const accessRequestAccounts = await backupPrisma.accessRequestAccount.findMany();
  const accessRequestSteps = await backupPrisma.accessRequestStep.findMany();
  const accessApprovalTokens = await backupPrisma.accessApprovalToken.findMany();
  const accessProvisionTasks = await backupPrisma.accessProvisionTask.findMany();
  const lineLinkCodes = await backupPrisma.lineLinkCode.findMany();
  const accessFormTemplates = await backupPrisma.accessFormTemplate.findMany();
  const accessFormFieldPlacements = await backupPrisma.accessFormFieldPlacement.findMany();
  // ตารางที่เพิ่มเข้ามาทีหลังแล้วไม่เคยถูก backup มาก่อน (ช่องโหว่เดิม เจอตอนต่อโมดูล RequestStream
  // 2569-09-04) — กู้คืนก่อนหน้านี้จะเสียตัวเลข KPI/เหตุขัดข้อง/วันหยุดองค์กรทั้งหมดเงียบๆ
  const requestStreams = await backupPrisma.requestStream.findMany();
  const kpiMetrics = await backupPrisma.kpiMetric.findMany();
  const kpiMetricInputs = await backupPrisma.kpiMetricInput.findMany();
  const kpiEntries = await backupPrisma.kpiEntry.findMany();
  const kpiPeriodNotes = await backupPrisma.kpiPeriodNote.findMany();
  const kpiPeriodLocks = await backupPrisma.kpiPeriodLock.findMany();
  const kpiFormTemplates = await backupPrisma.kpiFormTemplate.findMany();
  const kpiFormFieldPlacements = await backupPrisma.kpiFormFieldPlacement.findMany();
  const kpiPrintArchives = await backupPrisma.kpiPrintArchive.findMany();
  const systemIncidents = await backupPrisma.systemIncident.findMany();
  const orgHolidays = await backupPrisma.orgHoliday.findMany();
  const designRequests = await backupPrisma.designRequest.findMany();
  const designRequestPauses = await backupPrisma.designRequestPause.findMany();
  const budgetProjectActivities = await backupPrisma.budgetProjectActivity.findMany();
  const budgetProjectWeeks = await backupPrisma.budgetProjectWeek.findMany();
  const budgetProjectIssues = await backupPrisma.budgetProjectIssue.findMany();
  const budgetProjectChangeRequests = await backupPrisma.budgetProjectChangeRequest.findMany();
  const budgetProjectAttachments = await backupPrisma.budgetProjectAttachment.findMany();
  const budgetPlanChangeRequests = await backupPrisma.budgetPlanChangeRequest.findMany();
  const improvementIdeas = await backupPrisma.improvementIdea.findMany();
  const ideaSupporters = await backupPrisma.ideaSupporter.findMany();
  const roles = await backupPrisma.role.findMany();
  const roleCapabilities = await backupPrisma.roleCapability.findMany();
  const userRoleAssignments = await backupPrisma.userRoleAssignment.findMany();
  const externalApiKeys = await backupPrisma.externalApiKey.findMany();
  const externalApiCalls = await backupPrisma.externalApiCall.findMany();
  const rcaCases = await backupPrisma.rcaCase.findMany();
  const capaActions = await backupPrisma.capaAction.findMany();
  const capaAttachments = await backupPrisma.capaAttachment.findMany();
  const fmeaItems = await backupPrisma.fmeaItem.findMany();
  const priceComparisons = await backupPrisma.priceComparison.findMany();
  const priceComparisonItems = await backupPrisma.priceComparisonItem.findMany();
  const priceQuotes = await backupPrisma.priceQuote.findMany();
  const priceQuoteLines = await backupPrisma.priceQuoteLine.findMany();
  const priceQuoteAttachments = await backupPrisma.priceQuoteAttachment.findMany();
  const vendorContacts = await backupPrisma.vendorContact.findMany();
  const contracts = await backupPrisma.contract.findMany();
  const contractAssets = await backupPrisma.contractAsset.findMany();
  const contractAttachments = await backupPrisma.contractAttachment.findMany();
  // lastPayload = JSON ดิบก้อนใหญ่ที่รายงานรอบถัดไปเขียนทับ — ตัดออก (undefined หายไปเองตอน JSON.stringify)
  const nasDevices = (await backupPrisma.nasDevice.findMany()).map((d) => ({ ...d, lastPayload: undefined }));
  const nasVolumes = await backupPrisma.nasVolume.findMany();
  const nasVolumeSnapshots = await backupPrisma.nasVolumeSnapshot.findMany();

  return {
    sites, vendors, assetCategories, notifyLogs, appSettings, ticketFields, budgetCategories,
    departments, categoryCustomFields, categoryFieldDefs, employees, appUsers, budgetPlans, budgetProjects,
    assets, assetComputerSpecs, assetUpsDetails, assetMobileDetails, assetNetworkDetails, assetPhoneDetails,
    assetTvDetails, assetPrinterDetails, assetComponents, assetMovements, movementAttachments,
    repairTickets, repairComments, repairAttachments, upsBatteryReplacements, upsBatteries, printerTonerReplacements,
    assetDisposals, assetProblemNotes, maintenanceVisits, maintenanceVisitRounds, maintenanceSigners, maintenanceAttachments, maintenanceParts,
    assetAttachments, assetInspections, pmChecklistTemplates, pmChecklistTemplateItems, pmBatches, pmSchedules, pmChecklistItems, pmChecklistItemEvents,
    stockItems, stockTransactions, alertNotifications, softwareLicenses, licenseKeys,
    repairRequests, procurementRequests, procurementRequestItems, floorPlans, floorRooms, devicePlacements, floorDesks, floorProps, floorOpenings, floorPartitions, campusProps,
    budgetLines, expenses, auditLogs,
    accessSystemOptions, accessSystemOptionVariants, accessApprovalTemplates, accessApprovalTemplateSteps, accessProvisionTaskTemplates,
    accessRequests, accessRequestSystems, accessRequestAccounts,
    accessRequestSteps, accessApprovalTokens, accessProvisionTasks, lineLinkCodes,
    accessFormTemplates, accessFormFieldPlacements,
    requestStreams, kpiMetrics, kpiMetricInputs, kpiEntries, kpiPeriodNotes, kpiPeriodLocks,
    kpiFormTemplates, kpiFormFieldPlacements, kpiPrintArchives, systemIncidents, orgHolidays,
    designRequests, designRequestPauses,
    budgetProjectActivities, budgetProjectWeeks, budgetProjectIssues, budgetProjectChangeRequests,
    budgetProjectAttachments, budgetPlanChangeRequests,
    improvementIdeas, ideaSupporters, roles, roleCapabilities, userRoleAssignments,
    externalApiKeys, externalApiCalls,
    rcaCases, capaActions, capaAttachments, fmeaItems,
    priceComparisons, priceComparisonItems, priceQuotes, priceQuoteLines, priceQuoteAttachments,
    vendorContacts, contracts, contractAssets, contractAttachments,
    nasDevices, nasVolumes, nasVolumeSnapshots,
  };
}

export interface BackupFile {
  name: string;
  size: number | null;
  createdAt: string | null;
}

/** Build the backup JSON and upload it to Supabase Storage. Returns the storage path. */
export async function createBackup(trigger: "manual" | "scheduled"): Promise<{ path: string; tableCounts: Record<string, number>; mirrored?: boolean }> {
  const tables = await collectAllTables();
  const tableCounts = Object.fromEntries(
    Object.entries(tables).map(([k, v]) => [k, (v as unknown[]).length])
  );

  const payload = {
    meta: {
      version: BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      trigger,
      tableCounts,
    },
    data: tables,
  };

  const json = JSON.stringify(payload, (_key, value) =>
    typeof value === "bigint" ? value.toString() : value
  );

  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const path = `backup-${ts}${trigger === "manual" ? MANUAL_SUFFIX : ""}.json`;

  const admin = createAdminClient();
  const { error } = await admin.storage.from(BACKUP_BUCKET).upload(path, json, {
    contentType: "application/json",
    upsert: false,
  });
  if (error) {
    // ❗ ต้องแจ้งเตือน "ตอนพัง" ให้ได้ ไม่งั้น backup หยุดไปเงียบ ๆ แล้วไม่มีใครรู้จนถึงวันที่ต้องใช้จริง
    // (เดิมแจ้งเฉพาะตอนสำเร็จ — cron คืน 500 อยู่ฝั่งเดียวไม่มีใครเห็น)
    await notifyBackupFailure(path, error.message);
    throw new Error(`อัปโหลด backup ล้มเหลว: ${error.message}`);
  }

  await pruneOldBackups();

  // สำเนาที่ 2 + แจ้งเตือน — เฉพาะรอบอัตโนมัติรายวัน (ไม่ทำตอนกดมือ กันสแปม Discord ทุกครั้งที่ทดสอบ)
  // ห่อ try/catch แยกทั้งก้อน — พังแล้วต้องไม่กระทบ backup หลักที่อัปโหลดสำเร็จไปแล้ว
  let mirrored = false;
  if (trigger === "scheduled") {
    try {
      const mirrorResult = await mirrorBackupToSecondaryS3(path, json);
      mirrored = mirrorResult.mirrored;
      await notifyBackupCopy(path, tableCounts, mirrored);
    } catch (e) {
      console.error("backup second-destination step failed:", (e as Error).message);
    }
  }

  return { path, tableCounts, mirrored: trigger === "scheduled" ? mirrored : undefined };
}

/**
 * สำเนาที่ 2 นอก Supabase — no-op เงียบๆ ถ้ายังไม่ตั้ง env (ไม่ throw, ไม่กระทบ backup หลัก)
 * ใช้ S3-compatible endpoint ใดก็ได้ (Cloudflare R2 / Backblaze B2 / AWS S3 / MinIO)
 */
async function mirrorBackupToSecondaryS3(path: string, json: string): Promise<{ mirrored: boolean; error?: string }> {
  const endpoint = process.env.BACKUP_MIRROR_S3_ENDPOINT;
  const bucket = process.env.BACKUP_MIRROR_S3_BUCKET;
  const accessKeyId = process.env.BACKUP_MIRROR_S3_ACCESS_KEY;
  const secretAccessKey = process.env.BACKUP_MIRROR_S3_SECRET_KEY;
  const region = process.env.BACKUP_MIRROR_S3_REGION || "auto";
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return { mirrored: false }; // ยังไม่ได้ตั้งค่า — ไม่ใช่ error รอผู้ใช้เพิ่ม credential ทีหลังได้
  }
  try {
    const client = new S3Client({ region, endpoint, credentials: { accessKeyId, secretAccessKey } });
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: path, Body: json, ContentType: "application/json" }));
    return { mirrored: true };
  } catch (e) {
    console.error("mirrorBackupToSecondaryS3 failed:", (e as Error).message);
    return { mirrored: false, error: (e as Error).message };
  }
}

/** ส่งลิงก์ backup วันนี้เข้า Discord/Telegram — audit trail นอกระบบ (ไฟล์ยังอยู่ Supabase เดิม ไม่ใช่ redundancy จริง) */
async function notifyBackupCopy(path: string, tableCounts: Record<string, number>, mirrored: boolean): Promise<void> {
  try {
    const url = await getBackupDownloadUrl(path);
    const totalRows = Object.values(tableCounts).reduce((s, n) => s + n, 0);
    const mirrorNote = mirrored ? "✅ สำรองสำเนาที่ 2 (นอก Supabase) สำเร็จ" : "⚠️ ยังไม่ได้ตั้งค่าสำเนาที่ 2 นอก Supabase";
    const text = `🗄️ Backup รายวันสำเร็จ — ${path}\nรวม ${totalRows.toLocaleString("th-TH")} แถว\n${mirrorNote}${url ? `\n${url}` : ""}`;
    await Promise.allSettled([
      postDiscord({ content: text }, "backup"),
      postTelegram(text),
    ]);
  } catch (e) {
    console.error("notifyBackupCopy failed:", (e as Error).message);
  }
}

/** แจ้งเตือนเมื่อ backup ล้มเหลว — สำคัญกว่าตอนสำเร็จ เพราะคือกรณีที่ต้องมีคนไปแก้ */
async function notifyBackupFailure(path: string, reason: string): Promise<void> {
  try {
    const text = `🔴 Backup ล้มเหลว — ${path}\nสาเหตุ: ${reason}\nระบบสำรองข้อมูลหยุดทำงาน กรุณาตรวจสอบด่วน`;
    await Promise.allSettled([postDiscord({ content: text }, "backup"), postTelegram(text)]);
  } catch (e) {
    console.error("notifyBackupFailure failed:", (e as Error).message);
  }
}

/**
 * ลบ backup ที่เกินอายุที่กำหนด — แยกเกณฑ์ระหว่างไฟล์อัตโนมัติกับไฟล์ที่กดเอง
 * ไฟล์ที่กดเองจึงไม่ไปเบียดประวัติรายวันออก (บั๊กเดิมของการนับจำนวนไฟล์)
 */
async function pruneOldBackups() {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("", {
    limit: 1000,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error || !data) return;

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const toDelete = data
    // กรองให้ตรงกับ listBackups() — ไฟล์แปลกปลอมที่ไม่ใช่ .json ไม่ควรถูกนับหรือถูกลบโดยกลไกนี้
    .filter((f) => f.name.endsWith(".json"))
    .filter((f) => {
      const created = f.created_at ? new Date(f.created_at).getTime() : NaN;
      if (Number.isNaN(created)) return false; // ไม่รู้อายุ = ไม่กล้าลบ
      const maxDays = f.name.includes(MANUAL_SUFFIX) ? MANUAL_BACKUP_RETENTION_DAYS : BACKUP_RETENTION_DAYS;
      return now - created > maxDays * dayMs;
    })
    .map((f) => f.name);

  if (toDelete.length > 0) {
    await admin.storage.from(BACKUP_BUCKET).remove(toDelete);
  }
}

export async function listBackups(): Promise<BackupFile[]> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("", {
    limit: 100,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error || !data) return [];
  return data
    .filter((f) => f.name.endsWith(".json"))
    .map((f) => ({
      name: f.name,
      size: f.metadata?.size ?? null,
      createdAt: f.created_at ?? null,
    }));
}

export async function getBackupDownloadUrl(name: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.storage.from(BACKUP_BUCKET).createSignedUrl(name, 300);
  return data?.signedUrl ?? null;
}

/** ดาวน์โหลดเนื้อไฟล์ backup ตรง ๆ (ไม่ผ่าน signed URL) — ใช้สำหรับตรวจสอบความสมบูรณ์ไฟล์ */
export async function getBackupFileContents(name: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(name);
  if (error || !data) return null;
  return await data.text();
}

export async function deleteBackup(name: string): Promise<void> {
  const admin = createAdminClient();
  await admin.storage.from(BACKUP_BUCKET).remove([name]);
}

export interface CategoryBreakdownRow {
  categoryCode: string;
  categoryName: string;
  count: number;
}

/** Asset counts grouped by category — for the backup summary UI. */
export async function getCategoryBreakdown(): Promise<CategoryBreakdownRow[]> {
  // ใช้ prisma ตัวหลัก (pooled/transaction mode) ไม่ใช่ backupPrisma — แค่ 2 query สั้น ๆ ไม่ต้องใช้
  // session connection ซึ่งจำกัดแค่ 15 ช่อง (EMAXCONNSESSION) ใช้ร่วมกับ dev server ทุกเครื่อง
  // เดิมใช้ backupPrisma ทำให้หน้า /settings/backup พังเป็นพัก ๆ ตอนช่องเต็ม (เจอจริง 2569-09-26)
  const [categories, grouped] = await Promise.all([
    prisma.assetCategory.findMany(),
    prisma.asset.groupBy({ by: ["categoryId"], _count: { categoryId: true } }),
  ]);
  const byId = new Map(categories.map((c) => [c.id, c]));
  return grouped
    .map((g) => {
      const cat = byId.get(g.categoryId);
      return {
        categoryCode: cat?.code ?? "-",
        categoryName: cat?.nameTh ?? "ไม่ระบุ",
        count: g._count.categoryId,
      };
    })
    .sort((a, b) => b.count - a.count);
}

/**
 * Full backup: same table data as createBackup(), plus a manifest of signed
 * URLs for every asset photo, bundled into a downloadable ZIP. Images are
 * referenced by signed URL (not embedded as bytes) to keep the ZIP small and
 * fast — matches the "ZIP + Image URLs" pattern, not a full binary image dump.
 */
export async function buildFullBackupZip(): Promise<Buffer> {
  const tables = await collectAllTables();
  const tableCounts = Object.fromEntries(
    Object.entries(tables).map(([k, v]) => [k, (v as unknown[]).length])
  );

  const imagePaths = tables.assets
    .map((a) => a.imageUrl)
    .filter((url): url is string => Boolean(url));
  const signedMap = await getSignedUrls(imagePaths);
  const imagesManifest = tables.assets
    .filter((a) => a.imageUrl)
    .map((a) => ({
      assetId: a.assetId,
      deviceName: a.deviceName,
      imageUrl: signedMap[a.imageUrl!] ?? null,
    }));

  const payload = {
    meta: {
      version: BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      trigger: "manual-full" as const,
      tableCounts,
    },
    data: tables,
  };

  const json = JSON.stringify(payload, (_key, value) =>
    typeof value === "bigint" ? value.toString() : value
  );

  const zip = new JSZip();
  zip.file("data.json", json);
  zip.file(
    "images-manifest.json",
    JSON.stringify(
      {
        note: "Signed URLs valid for 1 hour from generation time. Re-export if expired.",
        generatedAt: new Date().toISOString(),
        images: imagesManifest,
      },
      null,
      2
    )
  );

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
