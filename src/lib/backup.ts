import "server-only";
import { PrismaClient } from "@prisma/client";
import JSZip from "jszip";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSignedUrls } from "@/lib/media";

export const BACKUP_BUCKET = "db-backups";
const BACKUP_VERSION = 1;
const RETENTION_COUNT = 30; // keep the most recent N backups

// Backups issue ~24 sequential queries. The pooled DATABASE_URL (pgbouncer
// transaction mode, port 6543) doesn't reliably hold prepared statements across
// that many round trips — use the direct/session connection instead, same fix
// as prisma/import-excel.ts.
const backupPrisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

/** Every table included in a full backup, in FK-safe restore order. Sequential — see note above. */
async function collectAllTables() {
  const sites = await backupPrisma.site.findMany();
  const departments = await backupPrisma.department.findMany();
  const employees = await backupPrisma.employee.findMany();
  const vendors = await backupPrisma.vendor.findMany();
  const assetCategories = await backupPrisma.assetCategory.findMany();
  const assets = await backupPrisma.asset.findMany();
  const assetComputerSpecs = await backupPrisma.assetComputerSpec.findMany();
  const assetUpsDetails = await backupPrisma.assetUpsDetail.findMany();
  const assetMobileDetails = await backupPrisma.assetMobileDetail.findMany();
  const assetNetworkDetails = await backupPrisma.assetNetworkDetail.findMany();
  const assetPhoneDetails = await backupPrisma.assetPhoneDetail.findMany();
  const assetTvDetails = await backupPrisma.assetTvDetail.findMany();
  const assetPrinterDetails = await backupPrisma.assetPrinterDetail.findMany();
  const assetMovements = await backupPrisma.assetMovement.findMany();
  const repairTickets = await backupPrisma.repairTicket.findMany();
  const repairRequests = await backupPrisma.repairRequest.findMany();
  const appUsers = await backupPrisma.appUser.findMany();
  const auditLogs = await backupPrisma.auditLog.findMany();
  const movementAttachments = await backupPrisma.movementAttachment.findMany();
  const assetInspections = await backupPrisma.assetInspection.findMany();
  const alertNotifications = await backupPrisma.alertNotification.findMany();
  const softwareLicenses = await backupPrisma.softwareLicense.findMany();
  const licenseInstallations = await backupPrisma.licenseInstallation.findMany();
  const stockItems = await backupPrisma.stockItem.findMany();
  const stockTransactions = await backupPrisma.stockTransaction.findMany();

  return {
    sites, departments, employees, vendors, assetCategories,
    assets, assetComputerSpecs, assetUpsDetails, assetMobileDetails,
    assetNetworkDetails, assetPhoneDetails, assetTvDetails, assetPrinterDetails,
    assetMovements, repairTickets, repairRequests, appUsers, auditLogs,
    movementAttachments, assetInspections, alertNotifications,
    softwareLicenses, licenseInstallations, stockItems, stockTransactions,
  };
}

export interface BackupFile {
  name: string;
  size: number | null;
  createdAt: string | null;
}

/** Build the backup JSON and upload it to Supabase Storage. Returns the storage path. */
export async function createBackup(trigger: "manual" | "scheduled"): Promise<{ path: string; tableCounts: Record<string, number> }> {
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

  return { path, tableCounts };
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
