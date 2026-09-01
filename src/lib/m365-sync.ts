import "server-only";
import { prisma } from "@/lib/prisma";
import {
  M365_SKU_MAPPING_KEY, M365_LAST_SYNC_KEY, parseSkuMapping,
  matchEmployees, findOrphanLicenses, isMappingConfigured, type SkuMapping,
} from "@/lib/m365-plan";
import { isGraphConfigured, listGraphUsers, listGraphSkus } from "@/lib/microsoft-graph";

/** ไม่ sync ซ้ำถ้าเพิ่งทำไปภายใน 24 ชม. — หน้าเว็บเรียกทุกครั้งที่โหลด ปุ่ม "Sync ตอนนี้" ข้ามได้ */
const SYNC_DEBOUNCE_MS = 24 * 60 * 60 * 1000;

async function readSetting(key: string): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

async function writeSetting(key: string, value: string): Promise<void> {
  await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

export async function getM365SkuMapping(): Promise<SkuMapping> {
  return parseSkuMapping(await readSetting(M365_SKU_MAPPING_KEY));
}

/**
 * ดึง license จาก M365 มาเขียนทับ Employee.m365Plan
 *
 * เขียนทับเฉพาะคนที่ manualOverride=false — คนที่ IT แก้มือไว้ไม่แตะตลอดไป
 * เรียกจากหน้า /settings/m365-sync (มี debounce) และจาก cron notify รายวัน
 */
export async function syncM365Licenses(
  opts: { force?: boolean } = {},
): Promise<{ ok: boolean; error?: string; updated?: number; skipped?: boolean; unmatched?: { mail: string; plan: string }[] }> {
  if (!isGraphConfigured()) return { ok: false, error: "ยังไม่ได้ตั้งค่าการเชื่อมต่อ Microsoft 365" };
  try {
    const r = await runSync({ writeIfDue: true, force: opts.force ?? false });
    return { ok: true, updated: r.updated, skipped: r.skipped, unmatched: r.unmatched };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * แกนกลางของ sync — ดึงข้อมูลจาก Graph ครั้งเดียวแล้วใช้ทั้งคำนวณ unmatched (สำหรับแสดงผล)
 * และเขียนทับ m365Plan (เฉพาะเมื่อถึงรอบ)
 *
 * ที่ต้องแยก "อ่าน" ออกจาก "เขียน" เพราะหน้าตั้งค่าต้องโชว์ลิสต์ unmatched ได้ทุกครั้งที่เปิด
 * ถ้าปล่อยให้ debounce คุมทั้งก้อน หน้าเว็บจะโชว์ "ไม่มีบัญชีที่จับคู่ไม่ได้" ทั้งที่จริง ๆ แค่ยังไม่ถึง
 * รอบ sync — เป็นการโกหกผู้ใช้ ไม่ใช่การประหยัด
 */
async function runSync(opts: { writeIfDue: boolean; force: boolean }): Promise<{
  updated: number;
  skipped: boolean;
  unmatched: { mail: string; plan: string }[];
}> {
  const mapping = await getM365SkuMapping();
  const [graphUsers, employees, last] = await Promise.all([
    listGraphUsers(),
    prisma.employee.findMany({
      where: { deletedAt: null },
      select: { id: true, email: true, isActive: true, m365Plan: true, m365PlanManualOverride: true, fullName: true },
    }),
    readSetting(M365_LAST_SYNC_KEY),
  ]);

  const { updates, unmatched } = matchEmployees(employees, graphUsers, mapping);
  const due = opts.force || !last || Date.now() - new Date(last).getTime() >= SYNC_DEBOUNCE_MS;
  if (!opts.writeIfDue || !due) return { updated: 0, skipped: true, unmatched };

  // mapping ว่าง (หรือมีแต่ "ignore") = แอดมินยังไม่เคยจับคู่ SKU เลยสักตัว — เขียนตอนนี้จะได้ plan=null
  // ทับทุกคนที่ match อีเมลได้ รวมถึงคนที่เคยกรอกมือไว้แล้ว (manualOverride=false โดยดีไซน์) ห้ามเขียน
  // ไม่นับเป็น "sync แล้ว" ด้วย (ไม่เลื่อน debounce) เพื่อให้ sync จริงเกิดขึ้นทันทีที่แอดมินจับคู่เสร็จ
  // แทนที่จะต้องรอ 24 ชม.ถัดไป
  if (!isMappingConfigured(mapping)) return { updated: 0, skipped: true, unmatched };

  const now = new Date();
  // เขียนทีละคนแทน updateMany เพราะค่าที่เขียนต่างกันรายคน — ข้อมูลระดับร้อยแถว ไม่ใช่คอขวด
  // แต่ละแถวมี data (plan/mail) ไม่เหมือนกัน updateMany ตัวเดียวส่ง payload ต่างกันต่อแถวไม่ได้
  // ใช้ Promise.all ยิง update พร้อมกันแทน for-loop แบบ sequential เพื่อลด latency ตอนถูกเรียก
  // จาก request path จริง (ไม่ใช่แค่ cron background)
  await Promise.all(
    updates.map((u) =>
      prisma.employee.update({
        where: { id: u.employeeId },
        data: { m365Plan: u.plan, m365Mail: u.mail, m365LastSyncAt: now },
      })
    )
  );
  await writeSetting(M365_LAST_SYNC_KEY, now.toISOString());
  return { updated: updates.length, skipped: false, unmatched };
}

/** พนักงานพ้นสภาพที่ยังถือ license — ใช้ทั้งหน้าตั้งค่าและระบบ Alerts (คำนวณจาก DB เราล้วน) */
export async function getM365OrphanLicenses(): Promise<{ employeeId: number; fullName: string; plan: string }[]> {
  const employees = await prisma.employee.findMany({
    where: { deletedAt: null, isActive: false, m365Plan: { in: ["basic", "standard"] } },
    select: { id: true, email: true, isActive: true, m365Plan: true, m365PlanManualOverride: true, fullName: true },
    orderBy: { fullName: "asc" },
  });
  return findOrphanLicenses(employees);
}

export type M365DashboardData = {
  configured: boolean;
  lastSyncAt: string | null;
  mapping: SkuMapping;
  /** true เมื่อจับคู่ SKU เป็น basic/standard ไว้แล้วอย่างน้อย 1 ตัว — false = sync ยังไม่เขียน m365Plan ให้ใครเลย */
  mappingConfigured: boolean;
  skus: { skuId: string; skuPartNumber: string; enabled: number; consumed: number }[];
  skuError: string | null;
  syncError: string | null;
  unmatched: { mail: string; plan: string }[];
  orphans: { employeeId: number; fullName: string; plan: string }[];
};

/**
 * ข้อมูลทั้งหมดของหน้า /settings/m365-sync — sync ให้เองถ้าข้อมูลเก่าเกิน 24 ชม.
 * ดึงรายการ SKU ล้มเหลวไม่ควรทำให้ทั้งหน้าพัง (เก็บเป็น skuError ไปแสดงแทน)
 */
export async function loadM365Dashboard(): Promise<M365DashboardData> {
  const configured = isGraphConfigured();
  if (!configured) {
    return { configured: false, lastSyncAt: null, mapping: {}, mappingConfigured: false, skus: [], skuError: null, syncError: null, unmatched: [], orphans: [] };
  }

  // sync ให้เองถ้าถึงรอบ แต่ลิสต์ unmatched คำนวณสดทุกครั้งไม่ว่าจะถึงรอบหรือไม่
  let unmatched: { mail: string; plan: string }[] = [];
  let syncError: string | null = null;
  try {
    unmatched = (await runSync({ writeIfDue: true, force: false })).unmatched;
  } catch (e) {
    syncError = (e as Error).message;
  }

  const [lastSyncAt, mapping, orphans] = await Promise.all([
    readSetting(M365_LAST_SYNC_KEY),
    getM365SkuMapping(),
    getM365OrphanLicenses(),
  ]);

  let skus: M365DashboardData["skus"] = [];
  let skuError: string | null = null;
  try { skus = await listGraphSkus(); } catch (e) { skuError = (e as Error).message; }

  return { configured: true, lastSyncAt, mapping, mappingConfigured: isMappingConfigured(mapping), skus, skuError, syncError, unmatched, orphans };
}
