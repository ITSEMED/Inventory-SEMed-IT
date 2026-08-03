import "server-only";
import { PrismaClient } from "@prisma/client";
import JSZip from "jszip";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSignedUrls } from "@/lib/media";
import { postDiscord, postTelegram } from "@/lib/notify";

export const BACKUP_BUCKET = "db-backups";
export const BACKUP_VERSION = 1;
const RETENTION_COUNT = 30; // keep the most recent N backups

/** รายชื่อ key ทุกตารางที่ createBackup() ต้อง dump — คู่กับ return ของ collectAllTables() ห้ามให้เพี้ยนกัน */
export const EXPECTED_BACKUP_TABLE_KEYS = [
  "sites", "vendors", "assetCategories", "notifyLogs", "appSettings", "ticketFields", "rolePermissions",
  "budgetCategories", "departments", "categoryCustomFields", "categoryFieldDefs", "employees", "appUsers",
  "budgetPlans", "budgetProjects", "assets", "assetComputerSpecs", "assetUpsDetails", "assetMobileDetails",
  "assetNetworkDetails", "assetPhoneDetails", "assetTvDetails", "assetPrinterDetails", "assetComponents",
  "assetMovements", "movementAttachments", "repairTickets", "repairComments", "repairAttachments",
  "upsBatteryReplacements", "upsBatteries", "printerTonerReplacements", "assetDisposals", "assetProblemNotes",
  "maintenanceVisits", "maintenanceVisitRounds", "maintenanceSigners", "maintenanceAttachments", "maintenanceParts", "assetAttachments",
  "assetInspections", "pmBatches", "pmSchedules", "pmChecklistItems", "stockItems", "stockTransactions",
  "alertNotifications", "softwareLicenses", "licenseKeys", "licenseInstallations", "repairRequests",
  "procurementRequests", "procurementRequestItems", "floorPlans", "floorRooms", "devicePlacements",
  "budgetLines", "expenses", "auditLogs",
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
  const rolePermissions = await backupPrisma.rolePermission.findMany();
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
  const pmBatches = await backupPrisma.pmBatch.findMany();
  const pmSchedules = await backupPrisma.pmSchedule.findMany();
  const pmChecklistItems = await backupPrisma.pmChecklistItem.findMany();
  const stockItems = await backupPrisma.stockItem.findMany();
  const stockTransactions = await backupPrisma.stockTransaction.findMany();
  const alertNotifications = await backupPrisma.alertNotification.findMany();
  const softwareLicenses = await backupPrisma.softwareLicense.findMany();
  const licenseKeys = await backupPrisma.licenseKey.findMany();
  const licenseInstallations = await backupPrisma.licenseInstallation.findMany();
  const repairRequests = await backupPrisma.repairRequest.findMany();
  const procurementRequests = await backupPrisma.procurementRequest.findMany();
  const procurementRequestItems = await backupPrisma.procurementRequestItem.findMany();
  const floorPlans = await backupPrisma.floorPlan.findMany();
  const floorRooms = await backupPrisma.floorRoom.findMany();
  const devicePlacements = await backupPrisma.devicePlacement.findMany();
  const budgetLines = await backupPrisma.budgetLine.findMany();
  const expenses = await backupPrisma.expense.findMany();
  const auditLogs = await backupPrisma.auditLog.findMany();

  return {
    sites, vendors, assetCategories, notifyLogs, appSettings, ticketFields, rolePermissions, budgetCategories,
    departments, categoryCustomFields, categoryFieldDefs, employees, appUsers, budgetPlans, budgetProjects,
    assets, assetComputerSpecs, assetUpsDetails, assetMobileDetails, assetNetworkDetails, assetPhoneDetails,
    assetTvDetails, assetPrinterDetails, assetComponents, assetMovements, movementAttachments,
    repairTickets, repairComments, repairAttachments, upsBatteryReplacements, upsBatteries, printerTonerReplacements,
    assetDisposals, assetProblemNotes, maintenanceVisits, maintenanceVisitRounds, maintenanceSigners, maintenanceAttachments, maintenanceParts,
    assetAttachments, assetInspections, pmBatches, pmSchedules, pmChecklistItems,
    stockItems, stockTransactions, alertNotifications, softwareLicenses, licenseKeys, licenseInstallations,
    repairRequests, procurementRequests, procurementRequestItems, floorPlans, floorRooms, devicePlacements,
    budgetLines, expenses, auditLogs,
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
  const path = `backup-${ts}.json`;

  const admin = createAdminClient();
  const { error } = await admin.storage.from(BACKUP_BUCKET).upload(path, json, {
    contentType: "application/json",
    upsert: false,
  });
  if (error) throw new Error(`อัปโหลด backup ล้มเหลว: ${error.message}`);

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
      postDiscord({ content: text }),
      postTelegram(text),
    ]);
  } catch (e) {
    console.error("notifyBackupCopy failed:", (e as Error).message);
  }
}

/** Delete backups beyond the retention count (oldest first). */
async function pruneOldBackups() {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).list("", {
    limit: 1000,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error || !data) return;

  const toDelete = data.slice(RETENTION_COUNT).map((f) => f.name);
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
  const [categories, grouped] = await Promise.all([
    backupPrisma.assetCategory.findMany(),
    backupPrisma.asset.groupBy({ by: ["categoryId"], _count: { categoryId: true } }),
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
