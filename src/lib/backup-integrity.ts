import "server-only";
import { prisma } from "@/lib/prisma";
import { postDiscord, postTelegram } from "@/lib/notify";
import {
  BACKUP_VERSION,
  EXPECTED_BACKUP_TABLE_KEYS,
  listBackups,
  getBackupFileContents,
} from "@/lib/backup";

const LAST_RESULT_KEY = "last_restore_drill_result";

/** เกณฑ์เตือนถ้าจำนวนแถวในไฟล์ backup ต่างจาก DB จริงเกินสัดส่วนนี้ */
const DRIFT_THRESHOLD = 0.15;

/** ตารางสำคัญ/เปลี่ยนบ่อยที่เอาไว้เทียบจำนวนแถวกับ DB จริง — ไม่เทียบครบ 58 ตารางเพื่อให้ตรวจสอบเร็ว */
const COUNT_CHECK_TABLES: { key: string; count: () => Promise<number> }[] = [
  { key: "assets", count: () => prisma.asset.count() },
  { key: "employees", count: () => prisma.employee.count() },
  { key: "assetMovements", count: () => prisma.assetMovement.count() },
  { key: "repairTickets", count: () => prisma.repairTicket.count() },
  { key: "stockItems", count: () => prisma.stockItem.count() },
  { key: "stockTransactions", count: () => prisma.stockTransaction.count() },
  { key: "pmSchedules", count: () => prisma.pmSchedule.count() },
  { key: "assetUpsDetails", count: () => prisma.assetUpsDetail.count() },
  { key: "softwareLicenses", count: () => prisma.softwareLicense.count() },
  { key: "accessRequests", count: () => prisma.accessRequest.count() },
];

export interface CountDrift {
  table: string;
  live: number;
  backup: number;
  pct: number;
}

export interface FkViolation {
  relation: string;
  count: number;
  sample: string[];
}

export interface IntegrityCheckResult {
  ok: boolean;
  backupFile: string | null;
  backupCreatedAt: string | null;
  checkedAt: string;
  structuralOk: boolean;
  missingTables: string[];
  truncatedTables: string[];
  countDrift: CountDrift[];
  fkViolations: FkViolation[];
  error?: string;
}

function idSet(rows: unknown[] | undefined, idKey = "id"): Set<string> {
  const set = new Set<string>();
  for (const r of rows ?? []) {
    const v = (r as Record<string, unknown>)?.[idKey];
    if (v !== undefined && v !== null) set.add(String(v));
  }
  return set;
}

/** ตรวจว่าทุกแถวใน `rows` ที่มีค่า `fkField` ไม่ null ต้องชี้ไปยัง id ที่มีอยู่จริงใน `refIds` */
function checkFk(
  relation: string,
  rows: unknown[] | undefined,
  fkField: string,
  refIds: Set<string>,
  labelField = "assetId"
): FkViolation | null {
  const bad: string[] = [];
  for (const r of rows ?? []) {
    const row = r as Record<string, unknown>;
    const fk = row[fkField];
    if (fk === undefined || fk === null) continue;
    if (!refIds.has(String(fk))) {
      bad.push(String(row[labelField] ?? row["id"] ?? fk));
      if (bad.length >= 20) break; // เก็บตัวอย่างพอเป็นหลักฐาน ไม่ต้องไล่ทุกแถว
    }
  }
  if (bad.length === 0) return null;
  return { relation, count: bad.length, sample: bad.slice(0, 5) };
}

/**
 * ตรวจสอบความสมบูรณ์ของไฟล์ backup ล่าสุด — ไม่แตะ/เขียนข้อมูลธุรกิจใด ๆ ใน DB จริง
 * (มีแต่ .count() อ่านอย่างเดียว) ไม่ใช่การกู้คืนจริง แค่ให้ความมั่นใจเชิงโครงสร้างของไฟล์
 */
export async function runBackupIntegrityCheck(): Promise<IntegrityCheckResult> {
  const checkedAt = new Date().toISOString();
  const base: IntegrityCheckResult = {
    ok: false,
    backupFile: null,
    backupCreatedAt: null,
    checkedAt,
    structuralOk: false,
    missingTables: [],
    truncatedTables: [],
    countDrift: [],
    fkViolations: [],
  };

  const backups = await listBackups();
  const latest = backups[0];
  if (!latest) {
    const result = { ...base, error: "no_backup_found" };
    await persistResult(result);
    await notifyIntegrityCheckResult(result);
    return result;
  }
  base.backupFile = latest.name;

  const raw = await getBackupFileContents(latest.name);
  if (!raw) {
    const result = { ...base, error: "download_failed" };
    await persistResult(result);
    await notifyIntegrityCheckResult(result);
    return result;
  }

  let payload: { meta?: Record<string, unknown>; data?: Record<string, unknown[]> };
  try {
    payload = JSON.parse(raw);
  } catch {
    const result = { ...base, error: "corrupt_json" };
    await persistResult(result);
    await notifyIntegrityCheckResult(result);
    return result;
  }

  const meta = payload.meta ?? {};
  const data = payload.data ?? {};
  base.backupCreatedAt = typeof meta.createdAt === "string" ? meta.createdAt : null;

  const tableCounts = (meta.tableCounts as Record<string, number> | undefined) ?? {};
  const missingTables = EXPECTED_BACKUP_TABLE_KEYS.filter((k) => !Array.isArray(data[k]));
  const truncatedTables = EXPECTED_BACKUP_TABLE_KEYS.filter((k) => {
    if (!Array.isArray(data[k])) return false;
    const declared = tableCounts[k];
    return typeof declared === "number" && declared !== data[k].length;
  });
  const structuralOk =
    meta.version === BACKUP_VERSION && missingTables.length === 0 && truncatedTables.length === 0;

  const countDrift: CountDrift[] = [];
  const liveCounts = await Promise.all(
    COUNT_CHECK_TABLES.map(async (t) => ({ key: t.key, live: await t.count() }))
  );
  for (const { key, live } of liveCounts) {
    const backupCount = Array.isArray(data[key]) ? data[key].length : 0;
    const denom = Math.max(live, 1);
    const pct = Math.abs(live - backupCount) / denom;
    if (pct > DRIFT_THRESHOLD) {
      countDrift.push({ table: key, live, backup: backupCount, pct: Math.round(pct * 100) });
    }
  }

  const fkViolations: FkViolation[] = [];
  const employeeIds = idSet(data.employees);
  const departmentIds = idSet(data.departments);
  const categoryIds = idSet(data.assetCategories);
  const assetIds = idSet(data.assets, "id");

  const assignedToCheck = checkFk("Asset.assignedTo → Employee", data.assets, "assignedTo", employeeIds, "assetId");
  if (assignedToCheck) fkViolations.push(assignedToCheck);
  const deptCheck = checkFk("Asset.departmentId → Department", data.assets, "departmentId", departmentIds, "assetId");
  if (deptCheck) fkViolations.push(deptCheck);
  const catCheck = checkFk("Asset.categoryId → AssetCategory", data.assets, "categoryId", categoryIds, "assetId");
  if (catCheck) fkViolations.push(catCheck);
  const upsCheck = checkFk("AssetUpsDetail.assetId → Asset", data.assetUpsDetails, "assetId", assetIds, "assetId");
  if (upsCheck) fkViolations.push(upsCheck);
  const computerCheck = checkFk("AssetComputerSpec.assetId → Asset", data.assetComputerSpecs, "assetId", assetIds, "assetId");
  if (computerCheck) fkViolations.push(computerCheck);
  // AssetUpsDetail/AssetComputerSpec ใช้ assetId (int, ชี้ Asset.id) เป็น PK เอง — labelField เดิมพอสำหรับดูว่า id ไหนพัง

  const ok = structuralOk && countDrift.length === 0 && fkViolations.length === 0;

  const result: IntegrityCheckResult = {
    ...base,
    ok,
    structuralOk,
    missingTables,
    truncatedTables,
    countDrift,
    fkViolations,
  };

  await persistResult(result);
  await notifyIntegrityCheckResult(result);
  return result;
}

async function persistResult(result: IntegrityCheckResult): Promise<void> {
  try {
    await prisma.appSetting.upsert({
      where: { key: LAST_RESULT_KEY },
      update: { value: JSON.stringify(result) },
      create: { key: LAST_RESULT_KEY, value: JSON.stringify(result) },
    });
  } catch (e) {
    console.error("persist restore drill result failed:", (e as Error).message);
  }
}

export async function getLastRestoreDrillResult(): Promise<IntegrityCheckResult | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: LAST_RESULT_KEY } });
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as IntegrityCheckResult;
  } catch {
    return null;
  }
}

async function notifyIntegrityCheckResult(result: IntegrityCheckResult): Promise<void> {
  try {
    const lines: string[] = [];
    lines.push(
      result.ok
        ? `✅ ตรวจสอบความสมบูรณ์ไฟล์สำรอง (Integrity Check) — ${result.backupFile ?? "-"}`
        : `⚠️ ตรวจสอบความสมบูรณ์ไฟล์สำรอง (Integrity Check) — ${result.backupFile ?? "-"}`
    );
    if (result.backupCreatedAt) lines.push(`สร้างเมื่อ: ${result.backupCreatedAt}`);
    lines.push(`ผล: ${result.ok ? "ผ่าน" : "ไม่ผ่าน"}`);

    if (result.error) lines.push(`❌ เหตุผล: ${result.error}`);
    if (result.missingTables.length > 0) lines.push(`❌ ตารางหายไปจากไฟล์สำรอง: ${result.missingTables.join(", ")}`);
    if (result.truncatedTables.length > 0) lines.push(`❌ ตารางที่จำนวนแถวไม่ตรงกับที่ประกาศไว้ (สงสัยไฟล์ถูกตัดตอน): ${result.truncatedTables.join(", ")}`);
    if (result.countDrift.length > 0) {
      lines.push(
        `⚠️ จำนวนแถวต่างจากฐานข้อมูลจริงเกิน ${Math.round(DRIFT_THRESHOLD * 100)}%: ` +
          result.countDrift.map((d) => `${d.table} (live ${d.live}, backup ${d.backup}, ${d.pct}%)`).join(", ")
      );
    }
    if (result.fkViolations.length > 0) {
      lines.push(
        `⚠️ พบ FK อ้างอิงไม่ครบ: ` +
          result.fkViolations.map((v) => `${v.relation}: ${v.count} รายการ`).join(", ")
      );
    }
    if (result.ok) lines.push("ทุกตารางครบถ้วน จำนวนแถวใกล้เคียงฐานข้อมูลจริง ไม่พบ FK ที่ขาดหาย");
    lines.push("หมายเหตุ: นี่คือการตรวจสอบไฟล์สำรองเท่านั้น ไม่ใช่การกู้คืนจริง");

    const text = lines.join("\n");
    await Promise.allSettled([postDiscord({ content: text }, "backup"), postTelegram(text)]);
  } catch (e) {
    console.error("notifyIntegrityCheckResult failed:", (e as Error).message);
  }
}
