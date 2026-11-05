"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { hasCap, requireCap } from "./_session";
import { assertNotProtectedUser } from "@/lib/roles";
import { logAudit } from "./audit";
import { purgeMedia } from "@/lib/storage-cleanup";
import { unassignAndSoftDeleteEmployee } from "@/lib/employees/unassign";
import {
  loadOffboardingInfo, returnOffboardingItems, deactivateEmployeeLogin, removeEmployeeM365License, type OffboardingInfo,
} from "@/lib/employees/offboard";
import { createRevokeFromGrant } from "./access-requests";
import { LOOKUP_TAGS } from "@/lib/lookups";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { TH_TIME_ZONE, parseDateInput, todayISOInThailand } from "@/lib/utils";
import { getM365SkuMapping, getM365VanishedAccounts } from "@/lib/m365-sync";
import { resolvePlanFromLicenses } from "@/lib/m365-plan";
import { findGraphUserByUpn } from "@/lib/microsoft-graph";

type ActionResult = { ok: boolean; error?: string };

/**
 * ล้าง cache ของข้อมูล dropdown ที่ใช้ซ้ำทั้งระบบ (ดู src/lib/lookups.ts)
 * เรียกคู่กับ revalidatePath("/settings") ทุกจุดที่เขียน แผนก/ผู้ขาย/พนักงาน —
 * ไม่งั้นผู้ใช้เพิ่มของใหม่แล้วยังไม่โผล่ใน dropdown จนกว่า TTL 60 วิจะหมด
 */
function revalidateLookups() {
  for (const tag of Object.values(LOOKUP_TAGS)) updateTag(tag);
}

/** จุดที่แก้ผู้ถือครอง/แผนกของอุปกรณ์ (คืนของพนักงานที่ลบ, รวมพนักงาน/แผนก) — ตารางอุปกรณ์ครอบ unstable_cache
 *  revalidatePath อย่างเดียวไม่ล้าง ต้อง updateTag คู่กัน */
function revalidateAssetPages() {
  revalidatePath("/assets", "layout");
  updateTag(PAGE_CACHE_TAGS.assets);
}

// ── Employees ──
export async function listEmployees() {
  await requireCap("masterdata:update");
  return prisma.employee.findMany({
    where: { deletedAt: null },
    include: { department: { select: { name: true } }, _count: { select: { assignedAssets: true } } },
    orderBy: { fullName: "asc" },
  });
}

export async function renameEmployee(input: { id: number; fullName: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    await assertNotProtectedUser(prisma, { employeeId: input.id }, op.email);
    await prisma.employee.update({ where: { id: input.id }, data: { fullName: input.fullName.trim() } });
    await logAudit({ entity: "employee", entityId: input.id, entityRef: input.fullName.trim(), action: "update", byEmail: op.email, summary: `เปลี่ยนชื่อพนักงานเป็น "${input.fullName.trim()}"` });
    revalidatePath("/settings"); revalidateLookups();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** รวมพนักงานซ้ำ: ย้ายทุกอย่างจาก fromId → toId แล้วลบ fromId */
export async function mergeEmployees(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละคน" };
    // รวมแล้วลบระเบียนฝั่ง from และย้ายบัญชีที่ผูกไปอีกคน — ห้ามทำกับระเบียนของ Super admin ทั้งสองฝั่ง
    await assertNotProtectedUser(prisma, { employeeId: input.fromId }, op.email, { ownerToo: true });
    await assertNotProtectedUser(prisma, { employeeId: input.toId }, op.email);
    // ถ้าทั้งสองฝั่งมีบัญชีผู้ใช้ผูกอยู่ → ห้าม merge เงียบ (จะทำให้บัญชีหนึ่งหลุด)
    const [fromUser, toUser] = await Promise.all([
      prisma.appUser.findFirst({ where: { employeeId: input.fromId }, select: { id: true } }),
      prisma.appUser.findFirst({ where: { employeeId: input.toId }, select: { id: true } }),
    ]);
    if (fromUser && toUser) {
      return { ok: false, error: "ทั้งสองโปรไฟล์มีบัญชีผู้ใช้ผูกอยู่ — โปรดยกเลิกการผูกบัญชีหนึ่งก่อนรวม" };
    }
    const fromEmp = await prisma.employee.findUnique({ where: { id: input.fromId }, select: { photoPath: true } });
    await prisma.$transaction([
      // ย้ายบัญชีผู้ใช้ที่ผูกกับ from → to ก่อนลบ employee (ไม่งั้น FK ON DELETE SET NULL จะทำให้ user กำพร้า)
      prisma.appUser.updateMany({ where: { employeeId: input.fromId }, data: { employeeId: input.toId } }),
      prisma.asset.updateMany({ where: { assignedTo: input.fromId }, data: { assignedTo: input.toId } }),
      prisma.assetMovement.updateMany({ where: { fromEmployeeId: input.fromId }, data: { fromEmployeeId: input.toId } }),
      prisma.assetMovement.updateMany({ where: { toEmployeeId: input.fromId }, data: { toEmployeeId: input.toId } }),
      prisma.assetMovement.updateMany({ where: { performedBy: input.fromId }, data: { performedBy: input.toId } }),
      prisma.assetInspection.updateMany({ where: { inspectedBy: input.fromId }, data: { inspectedBy: input.toId } }),
      prisma.stockTransaction.updateMany({ where: { employeeId: input.fromId }, data: { employeeId: input.toId } }),
      prisma.stockTransaction.updateMany({ where: { performedBy: input.fromId }, data: { performedBy: input.toId } }),
      prisma.stockTransaction.updateMany({ where: { approvedBy: input.fromId }, data: { approvedBy: input.toId } }),
      prisma.upsBatteryReplacement.updateMany({ where: { performedBy: input.fromId }, data: { performedBy: input.toId } }),
      prisma.pmSchedule.updateMany({ where: { assignedToId: input.fromId }, data: { assignedToId: input.toId } }),
      prisma.employee.delete({ where: { id: input.fromId } }),
    ]);
    // ลบรูปของโปรไฟล์ที่ถูกรวม (from) ถ้าไม่ถูกใช้ร่วมกับบัญชีผู้ใช้ (กันไฟล์กำพร้า)
    if (fromEmp?.photoPath) {
      const shared = await prisma.appUser.count({ where: { photoPath: fromEmp.photoPath } });
      if (shared === 0) await purgeMedia([fromEmp.photoPath]);
    }
    await logAudit({ entity: "employee", entityId: input.toId, action: "update", byEmail: op.email, summary: "รวมพนักงานซ้ำ" });
    revalidatePath("/settings"); revalidateLookups(); revalidateAssetPages();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** เช็คว่าวันที่พ้นสภาพต้องไม่มาก่อนวันที่เริ่มงาน — ใช้ทั้ง createEmployee/updateEmployee */
function validateHireResignOrder(hireDate: Date | null, resignDate: Date | null): string | null {
  if (hireDate && resignDate && resignDate.getTime() < hireDate.getTime()) {
    return "วันที่พ้นสภาพต้องไม่ก่อนวันที่เริ่มงาน";
  }
  return null;
}

export async function createEmployee(input: {
  fullName: string; employeeCode?: string | null; email?: string | null; departmentId?: number | null; phone?: string | null; jobTitle?: string | null; nickname?: string | null; m365Plan?: string | null;
  hireDate?: string | null; resignDate?: string | null;
}): Promise<ActionResult & { id?: number }> {
  try {
    const op = await requireCap("masterdata:create");
    if (!input.fullName.trim()) return { ok: false, error: "ต้องระบุชื่อ" };
    const hireDate = parseDateInput(input.hireDate);
    const resignDate = parseDateInput(input.resignDate);
    const orderError = validateHireResignOrder(hireDate, resignDate);
    if (orderError) return { ok: false, error: orderError };
    const row = await prisma.employee.create({
      data: {
        fullName: input.fullName.trim(),
        employeeCode: input.employeeCode?.trim() || null,
        email: input.email?.trim() || null,
        departmentId: input.departmentId ?? null,
        phone: input.phone?.trim() || null,
        jobTitle: input.jobTitle?.trim() || null,
        nickname: input.nickname?.trim() || null,
        // "" = ยังไม่ระบุ → null · "none" = ยืนยันแล้วว่าไม่มี → เก็บสตริงไว้ (คนละความหมายกัน)
        m365Plan: input.m365Plan || null,
        hireDate, resignDate,
      },
    });
    await logAudit({ entity: "employee", entityId: row.id, entityRef: row.fullName, action: "create", byEmail: op.email, summary: `เพิ่มพนักงาน "${row.fullName}"` });
    revalidatePath("/settings"); revalidateLookups();
    revalidatePath("/software"); // m365Plan กระทบการนับ seat ฝั่ง software
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/**
 * สร้างโปรไฟล์พนักงานใหม่จากบัญชี Microsoft 365 ที่หาคนตรงกันในระบบไม่เจอ
 * (ปุ่ม "สร้างโปรไฟล์พนักงาน" ทั้งทีละคนและติ๊กหลายคนในลิสต์ unmatched ของหน้า /settings/m365-sync
 * — ทั้งสองปุ่มเรียก bulkCreateEmployeesFromM365 ผ่านหน้าต่างเดียวกันที่บังคับเลือกแผนก/ตำแหน่ง)
 *
 * ตั้งใจให้ IT กดยืนยันเอง ไม่ auto-create ทั้งก้อนตอน sync — ลิสต์ unmatched มีทั้งคนจริงที่ยัง
 * ไม่เคยเพิ่มในระบบ และเมลกลาง/mailbox ที่ไม่ใช่คน (เช่น academic2@, securesupport@ ดู CLAUDE.md
 * หัวข้อ "เติม M365 seat ที่หายไป") ให้แอดมินเห็นชื่อ+อีเมลก่อนกดสร้างจริงทุกครั้ง
 *
 * ดึงข้อมูลจาก Graph สดอีกครั้ง (ไม่เชื่อ mail/plan ที่ client ส่งมา) กัน mapping ฝั่ง client
 * ไม่ตรงกับที่เซิร์ฟเวอร์คำนวณจริง ณ ตอนกด — ถ้า Graph หาไม่เจอ/license ไม่แม็ปแล้ว ก็ไม่ควรสร้าง
 *
 * แผนกและตำแหน่งที่เลือกให้แต่ละคน — jobTitle ต้องเป็นชื่อในตาราง Position
 */
export type M365Placement = { departmentId: number; jobTitle: string };

/** ผลของ action แบบหลายรายการ — ทำได้กี่รายการ และรายการที่ไม่ผ่านพร้อมเหตุผลรายคน (ไม่ล้มทั้งชุดเพราะคนเดียว) */
export type BulkResult = { ok: boolean; done: number; failed: { key: string; name: string; error: string }[]; error?: string };

/** จำนวนสูงสุดต่อครั้ง — แต่ละคนเรียก Graph/เขียน DB ทีละราย ก้อนใหญ่เกินจะชน timeout ของ request */
const BULK_MAX = 50;

/**
 * แกนของ "สร้างโปรไฟล์พนักงานจากบัญชี M365" — ใช้ร่วมกันทั้งปุ่มทีละคนและปุ่มหลายคน
 * ผู้เรียกตรวจสิทธิ์และ revalidate เอง (ไม่ revalidate ที่นี่ จะได้ไม่ล้างแคชซ้ำต่อคนตอนทำหลายคน)
 */
async function createEmployeeFromM365Mail(mail: string, placement: M365Placement, byEmail: string | null): Promise<ActionResult & { id?: number }> {
  {
    const normalized = mail.trim().toLowerCase();
    if (!normalized) return { ok: false, error: "ไม่มีอีเมลให้สร้างโปรไฟล์" };
    // แผนกและตำแหน่งบังคับเลือกตอนสร้าง (ผู้ใช้สั่ง 2569-10-17) — ไม่ต้องไปแก้ซ้ำที่ทะเบียนพนักงานทีหลัง
    const departmentId = Number(placement?.departmentId);
    const jobTitle = String(placement?.jobTitle ?? "").trim();
    if (!Number.isInteger(departmentId) || departmentId <= 0) return { ok: false, error: "ยังไม่ได้เลือกแผนก" };
    if (!jobTitle) return { ok: false, error: "ยังไม่ได้เลือกตำแหน่งงาน" };
    const [dept, position] = await Promise.all([
      prisma.department.findFirst({ where: { id: departmentId, deletedAt: null }, select: { id: true } }),
      prisma.position.findUnique({ where: { name: jobTitle }, select: { name: true } }),
    ]);
    if (!dept) return { ok: false, error: "ไม่พบแผนกที่เลือก (อาจถูกลบไปแล้ว) — โหลดหน้าใหม่" };
    if (!position) return { ok: false, error: `ไม่พบตำแหน่ง "${jobTitle}" ในรายการตำแหน่งงาน — โหลดหน้าใหม่` };

    const existing = await prisma.employee.findFirst({
      where: { deletedAt: null, OR: [{ email: { equals: normalized, mode: "insensitive" } }, { m365Mail: { equals: normalized, mode: "insensitive" } }] },
      select: { id: true, fullName: true },
    });
    if (existing) return { ok: false, error: `มีพนักงาน "${existing.fullName}" ใช้อีเมลนี้อยู่แล้วในระบบ — เช็คว่าเป็นคนเดียวกันไหมที่ทะเบียนพนักงาน` };

    const graphUser = await findGraphUserByUpn(normalized);
    if (!graphUser) return { ok: false, error: `ไม่พบบัญชี ${normalized} ใน Microsoft 365 แล้ว (อาจถูกลบ/เปลี่ยนอีเมลไปแล้ว) — ลอง sync ใหม่` };

    const mapping = await getM365SkuMapping();
    const plan = resolvePlanFromLicenses(graphUser.assignedLicenses, mapping);

    const row = await prisma.employee.create({
      data: {
        fullName: graphUser.displayName?.trim() || normalized,
        email: normalized,
        departmentId: dept.id,
        jobTitle: position.name,
        m365Mail: normalized,
        m365Plan: plan,
        m365PlanManualOverride: false, // มาจาก Graph จริง ไม่ใช่คนพิมพ์ → sync ดูแลต่อได้ปกติ
        m365LastSyncAt: new Date(),
      },
    });

    await logAudit({
      entity: "employee", entityId: row.id, action: "create",
      summary: `สร้างโปรไฟล์พนักงานจากบัญชี Microsoft 365 ที่หาคนตรงกันไม่เจอ (${normalized})`, byEmail: byEmail,
    });
    return { ok: true, id: row.id };
  }
}

/** ผลรวมของรอบ bulk — ok = ทำสำเร็จอย่างน้อยหนึ่งรายการ (รายการที่ล้มอยู่ใน failed) */
function bulkResult(done: number, failed: BulkResult["failed"]): BulkResult {
  return { ok: failed.length === 0 || done > 0, done, failed };
}

/** สร้างโปรไฟล์พนักงานจากบัญชี M365 ที่ไม่เจอคนในระบบ หลายบัญชีในครั้งเดียว (ปุ่มติ๊กเลือกที่ /settings/m365-sync) */
export async function bulkCreateEmployeesFromM365(items: ({ mail: string } & M365Placement)[]): Promise<BulkResult> {
  try {
    const { email: byEmail } = await requireCap("masterdata:create");
    const byMail = new Map<string, M365Placement>();
    for (const it of items ?? []) {
      const m = String(it?.mail ?? "").trim().toLowerCase();
      if (m && !byMail.has(m)) byMail.set(m, { departmentId: it.departmentId, jobTitle: it.jobTitle });
    }
    const list = [...byMail.keys()];
    if (list.length === 0) return { ok: false, done: 0, failed: [], error: "ยังไม่ได้เลือกบัญชี" };
    if (list.length > BULK_MAX) return { ok: false, done: 0, failed: [], error: `เลือกได้ครั้งละไม่เกิน ${BULK_MAX} บัญชี` };
    let done = 0;
    const failed: BulkResult["failed"] = [];
    // ทีละคน ไม่ขนาน — แต่ละคนยิง Graph สดเพื่อยืนยันก่อนสร้าง (ขนานจะชน rate limit และรหัสพนักงานแย่งกัน)
    for (const mail of list) {
      const r = await createEmployeeFromM365Mail(mail, byMail.get(mail)!, byEmail);
      if (r.ok) done++; else failed.push({ key: mail, name: mail, error: r.error ?? "สร้างไม่สำเร็จ" });
    }
    revalidatePath("/settings"); revalidateLookups();
    revalidatePath("/settings/m365-sync");
    revalidatePath("/software");
    return bulkResult(done, failed);
  } catch (e) { return { ok: false, done: 0, failed: [], error: (e as Error).message }; }
}

/**
 * กรองเหลือเฉพาะพนักงานที่ "บัญชี M365 หายไปจริง" ตามรายการที่ sync บันทึกไว้ — ปุ่มปิดใช้งาน/ลบหลายคนของหน้า
 * M365 ต้องไม่ใช้กับ id อะไรก็ได้ที่ client ส่งมา (กันลบคนที่ยังมีบัญชีอยู่ถ้ารายการค้างเก่าหรือมีคนยิงตรง)
 */
async function pickVanished(ids: number[]): Promise<{ ok: { id: number; name: string }[]; failed: BulkResult["failed"] }> {
  const vanished = new Map((await getM365VanishedAccounts()).map((v) => [v.employeeId, v.fullName]));
  const ok: { id: number; name: string }[] = [];
  const failed: BulkResult["failed"] = [];
  for (const id of new Set(ids)) {
    const name = vanished.get(id);
    if (name === undefined) failed.push({ key: String(id), name: `พนักงาน #${id}`, error: "ไม่อยู่ในรายการบัญชี M365 ที่ถูกลบแล้ว (อาจจัดการไปแล้ว หรือบัญชีกลับมา) — โหลดหน้าใหม่" });
    else ok.push({ id, name });
  }
  return { ok, failed };
}

/** ปิดใช้งานพนักงานหลายคนที่บัญชี M365 ถูกลบแล้ว — วันที่พ้นสภาพวันเดียวกันทั้งชุด */
export async function bulkDeactivateVanishedEmployees(ids: number[], resignDate?: string | null): Promise<BulkResult> {
  try {
    const { email } = await requireCap("masterdata:update");
    const wanted = (ids ?? []).filter((n) => Number.isInteger(n));
    if (wanted.length === 0) return { ok: false, done: 0, failed: [], error: "ยังไม่ได้เลือกพนักงาน" };
    if (wanted.length > BULK_MAX) return { ok: false, done: 0, failed: [], error: `เลือกได้ครั้งละไม่เกิน ${BULK_MAX} คน` };
    const { ok, failed } = await pickVanished(wanted);
    let done = 0;
    for (const p of ok) {
      const r = await setEmployeeActiveCore(p.id, false, resignDate, email);
      if (r.ok) done++; else failed.push({ key: String(p.id), name: p.name, error: r.error ?? "ปิดใช้งานไม่สำเร็จ" });
    }
    revalidatePath("/settings"); revalidateLookups();
    revalidatePath("/settings/m365-sync");
    return bulkResult(done, failed);
  } catch (e) { return { ok: false, done: 0, failed: [], error: (e as Error).message }; }
}

/** ลบพนักงานหลายคนที่บัญชี M365 ถูกลบแล้วลงถังขยะ (คืนอุปกรณ์ที่ถือเข้าคลังให้ทุกคน) */
export async function bulkDeleteVanishedEmployees(ids: number[]): Promise<BulkResult> {
  try {
    const { email } = await requireCap("masterdata:delete");
    const wanted = (ids ?? []).filter((n) => Number.isInteger(n));
    if (wanted.length === 0) return { ok: false, done: 0, failed: [], error: "ยังไม่ได้เลือกพนักงาน" };
    if (wanted.length > BULK_MAX) return { ok: false, done: 0, failed: [], error: `เลือกได้ครั้งละไม่เกิน ${BULK_MAX} คน` };
    const { ok, failed } = await pickVanished(wanted);
    let done = 0;
    for (const p of ok) {
      try {
        // ธุรกรรมแยกต่อคน — คนหนึ่งล้มไม่ดึงคนอื่นย้อนกลับ · คืนอุปกรณ์ต่อชิ้นอาจหลายสิบแถว จึงขยาย timeout
        await prisma.$transaction((tx) => unassignAndSoftDeleteEmployee(tx, p.id, email), { timeout: 60_000, maxWait: 15_000 });
        await logAudit({ entity: "employee", entityId: p.id, entityRef: p.name, action: "delete", byEmail: email, summary: `ลบพนักงาน "${p.name}" (ย้ายไปถังขยะ) — บัญชี Microsoft 365 ถูกลบแล้ว` });
        done++;
      } catch (e) { failed.push({ key: String(p.id), name: p.name, error: (e as Error).message }); }
    }
    revalidatePath("/settings"); revalidateLookups(); revalidateAssetPages();
    revalidatePath("/settings/m365-sync");
    return bulkResult(done, failed);
  } catch (e) { return { ok: false, done: 0, failed: [], error: (e as Error).message }; }
}

export async function updateEmployee(input: {
  id: number; fullName: string; employeeCode?: string | null; email?: string | null; departmentId?: number | null; isActive?: boolean; phone?: string | null; jobTitle?: string | null; nickname?: string | null; m365Plan?: string | null;
  hireDate?: string | null; resignDate?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    await assertNotProtectedUser(prisma, { employeeId: input.id }, op.email);
    let hireDate: Date | null | undefined;
    let resignDate: Date | null | undefined;
    let current: { hireDate: Date | null; resignDate: Date | null; m365Plan: string | null } | null = null;
    if (input.hireDate !== undefined || input.resignDate !== undefined) {
      // ต้องเทียบกับค่าที่มีอยู่แล้วถ้าฝั่ง caller ส่งมาแค่ฟิลด์เดียว (ไม่งั้นเทียบกับ undefined เพี้ยน)
      current = await prisma.employee.findUnique({ where: { id: input.id }, select: { hireDate: true, resignDate: true, m365Plan: true } });
      hireDate = input.hireDate !== undefined ? parseDateInput(input.hireDate) : current?.hireDate ?? null;
      resignDate = input.resignDate !== undefined ? parseDateInput(input.resignDate) : current?.resignDate ?? null;
      const orderError = validateHireResignOrder(hireDate, resignDate);
      if (orderError) return { ok: false, error: orderError };
    }
    // ฟอร์มแก้โปรไฟล์ (people-directory.tsx) ส่ง m365Plan มาด้วยทุกครั้งที่กด Save เสมอ (prefill จาก
    // ค่าปัจจุบัน) ไม่ใช่แค่ตอนแอดมินตั้งใจแก้ช่องนี้จริงๆ — ถ้าตั้ง manualOverride แค่เพราะ "มีค่าส่งมา"
    // (input.m365Plan !== undefined) จะกลายเป็นว่าแก้เบอร์โทร/ตำแหน่งเฉยๆ ก็ทำให้ syncM365Licenses()
    // หยุด sync ให้คนนั้นถาวรโดยไม่ตั้งใจ (มัน skip ทุกคนที่ manualOverride=true) ต้องเทียบกับค่าที่เก็บ
    // ไว้จริงในฐานข้อมูลก่อน ตั้ง override เฉพาะตอนค่าต่างจริงเท่านั้น
    let m365PlanManualOverride = false;
    if (input.m365Plan !== undefined) {
      if (!current) {
        current = await prisma.employee.findUnique({ where: { id: input.id }, select: { hireDate: true, resignDate: true, m365Plan: true } });
      }
      m365PlanManualOverride = (input.m365Plan || null) !== (current?.m365Plan ?? null);
    }
    await prisma.employee.update({
      where: { id: input.id },
      data: {
        fullName: input.fullName.trim(),
        employeeCode: input.employeeCode?.trim() || null,
        email: input.email?.trim() || null,
        departmentId: input.departmentId ?? null,
        ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
        ...(input.jobTitle !== undefined ? { jobTitle: input.jobTitle?.trim() || null } : {}),
        ...(input.nickname !== undefined ? { nickname: input.nickname?.trim() || null } : {}),
        // แก้ผ่านฟอร์มนี้ = คนตั้งใจกรอกเอง → กัน sync จาก M365 มาเขียนทับตลอดไป
        // (การเขียนกลับจาก Graph เองใช้ path อื่นและตั้ง manualOverride=false ไว้แล้ว)
        // ตั้ง manualOverride=true เฉพาะตอนค่าที่ส่งมาต่างจากค่าเดิมจริง (ดูคอมเมนต์ด้านบน) — ถ้าค่าเท่าเดิม
        // (กรณีปกติ: แก้ช่องอื่นแล้วฟอร์มแนบ m365Plan เดิมมาด้วย) เขียน m365Plan ทับตัวเอง (no-op) แต่ไม่แตะ flag
        ...(input.m365Plan !== undefined ? { m365Plan: input.m365Plan || null, ...(m365PlanManualOverride ? { m365PlanManualOverride: true } : {}) } : {}),
        ...(input.isActive != null ? { isActive: input.isActive } : {}),
        ...(input.hireDate !== undefined ? { hireDate } : {}),
        ...(input.resignDate !== undefined ? { resignDate } : {}),
      },
    });
    // ซิงก์ชื่อ/ตำแหน่ง/เบอร์กลับไปยังผู้ใช้ที่ผูกกัน (กันข้อมูล drift)
    const linkedUser = await prisma.appUser.findFirst({ where: { employeeId: input.id }, select: { id: true } });
    if (linkedUser) {
      const parts = input.fullName.trim().split(/\s+/);
      const firstName = parts[0] ?? null;
      const lastName = parts.slice(1).join(" ") || null;
      await prisma.appUser.update({
        where: { id: linkedUser.id },
        data: {
          fullName: input.fullName.trim(), firstName, lastName,
          ...(input.jobTitle !== undefined ? { jobTitle: input.jobTitle?.trim() || null } : {}),
          ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
        },
      }).catch(() => {});
    }
    await logAudit({ entity: "employee", entityId: input.id, entityRef: input.fullName.trim(), action: "update", byEmail: op.email, summary: `แก้ไขข้อมูลพนักงาน "${input.fullName.trim()}"` });
    revalidatePath("/settings"); revalidateLookups();
    revalidatePath("/software"); // m365Plan กระทบการนับ seat ฝั่ง software
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "รหัสพนักงานหรืออีเมลนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

/** ประวัติเบิก-จ่ายของพนักงาน (สำหรับ drawer โปรไฟล์) */
export async function getEmployeeHistory(employeeId: number): Promise<{ action: string; item: string; date: string }[]> {
  try {
    await requireCap("masterdata:update");
    const moves = await prisma.assetMovement.findMany({
      where: { OR: [{ toEmployeeId: employeeId }, { fromEmployeeId: employeeId }] },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: [{ movementDate: "desc" }, { id: "desc" }],
      take: 40,
    });
    const LABEL: Record<string, string> = { assign: "เบิก", return: "คืน", receive: "รับเข้า", transfer: "โอนย้าย", lost: "สูญหาย", repair_out: "ส่งซ่อม", repair_in: "รับจากซ่อม", retire: "ปลดระวาง" };
    return moves.map((m) => ({
      action: LABEL[m.movementType] ?? m.movementType,
      item: [m.asset.assetId, m.asset.deviceName ?? m.asset.brand].filter(Boolean).join(" · "),
      date: m.movementDate ? new Date(m.movementDate).toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "numeric", timeZone: TH_TIME_ZONE }) : "",
    }));
  } catch { return []; }
}

/**
 * เปิด/ปิดใช้งานพนักงาน — ปิด (isActive=false) ต้องมาพร้อมวันที่พ้นสภาพเสมอ (ดีฟอลต์วันนี้ ตั้งจากฝั่ง UI
 * ที่ถามผู้ใช้ก่อนเรียก ไม่ใช่ default เงียบ ๆ ที่นี่) เปิดคืนจะล้าง resignDate ทิ้งเสมอ (รับกลับเข้าทำงาน)
 */
export async function setEmployeeActive(id: number, isActive: boolean, resignDate?: string | null): Promise<ActionResult> {
  try {
    const { email } = await requireCap("masterdata:update");
    const r = await setEmployeeActiveCore(id, isActive, resignDate, email);
    if (!r.ok) return r;
    revalidatePath("/settings"); revalidateLookups();
    return r;
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ข้อมูลของหน้าต่างลาออก — ของที่ถือ บัญชี และสิทธิ์ (lib/employees/offboard.ts) */
export async function getOffboardingInfo(employeeId: number): Promise<{ ok: boolean; error?: string; info?: OffboardingInfo }> {
  try {
    await requireCap("masterdata:update");
    const info = await loadOffboardingInfo(employeeId);
    return info ? { ok: true, info } : { ok: false, error: "ไม่พบพนักงาน" };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/**
 * ตั้งพนักงานเป็นลาออก พร้อมเก็บของ/ปิดสิทธิ์ที่ติ๊กไว้ (แบบที่ผู้ใช้เลือก: docs/mockups/employee-offboarding.html)
 *
 * ทำตามลำดับ: ตั้งวันพ้นสภาพ → คืนอุปกรณ์/ซิมที่ติ๊ก (ที่ไม่ติ๊ก = ยังไม่ได้ของคืน ค้างผูกกับคนนี้และขึ้นแจ้งเตือน)
 * → ปิดบัญชีเข้าระบบถ้าถึงวันแล้ว (วันข้างหน้า = cron /api/cron/notify ปิดให้) → ใบ FM-IT-10 → ถอด M365
 * ขั้นหลังวันพ้นสภาพพลาดได้โดยไม่ย้อนขั้นก่อน — คืน `warnings` ให้หน้าจอบอกว่าข้อไหนยังไม่สำเร็จ
 */
export async function offboardEmployee(input: {
  employeeId: number;
  resignDate: string;
  returnAssetIds: number[];
  returnSimIds: number[];
  createRevoke: boolean;
  removeM365: boolean;
}): Promise<{ ok: boolean; error?: string; warnings?: string[] }> {
  try {
    const { email } = await requireCap("masterdata:update");
    // ตรวจสิทธิ์ของทุกขั้นที่ติ๊กไว้ก่อนเริ่มเขียน — ไม่ให้ตั้งลาออกไปแล้วค่อยมาติดสิทธิ์ครึ่งทาง
    if ((input.returnAssetIds.length || input.returnSimIds.length) && !(await hasCap("asset:update"))) {
      return { ok: false, error: "บัญชีนี้ไม่มีสิทธิ์คืนอุปกรณ์ (asset:update) — เอาติ๊กอุปกรณ์ออกก่อน หรือให้ผู้มีสิทธิ์ทำ" };
    }
    if (input.createRevoke && !(await hasCap("access:create"))) return { ok: false, error: "บัญชีนี้ไม่มีสิทธิ์สร้างใบยกเลิกสิทธิ์ (access:create)" };
    if (input.removeM365 && !(await hasCap("access:provision"))) return { ok: false, error: "บัญชีนี้ไม่มีสิทธิ์ถอดไลเซนส์ M365 (access:provision)" };

    const r = await setEmployeeActiveCore(input.employeeId, false, input.resignDate, email);
    if (!r.ok) return r;

    const warnings: string[] = [];
    const returned = await returnOffboardingItems(input.employeeId, input.returnAssetIds, input.returnSimIds, email);
    for (const tag of returned.assets) {
      await logAudit({ entity: "asset", entityRef: tag, action: "update", byEmail: email, summary: "คืนเข้า คลัง IT (พนักงานลาออก)" });
    }
    for (const phone of returned.sims) {
      await logAudit({ entity: "sim", entityRef: phone, action: "update", byEmail: email, summary: "คืนซิมเป็นสำรอง (พนักงานลาออก)" });
    }
    // returnOffboardingItems (lib/employees/offboard.ts) อยู่นอกไฟล์ action จึงล้างแท็กเองไม่ได้ — ล้างที่นี่
    if (returned.assets.length > 0) revalidateAssetPages();

    // วันพ้นสภาพถึงแล้ว (วันนี้หรือย้อนหลัง) = ปิดบัญชีทันที · วันข้างหน้าให้ cron รายวันปิด
    if (input.resignDate <= todayISOInThailand()) {
      try { await deactivateEmployeeLogin(input.employeeId, email); }
      catch (e) { warnings.push(`ปิดบัญชีเข้าระบบไม่สำเร็จ: ${(e as Error).message}`); }
    }

    if (input.createRevoke) {
      const info = await loadOffboardingInfo(input.employeeId);
      if (info?.grant && !info.grant.existingRevokeNo) {
        const rv = await createRevokeFromGrant(info.grant.id);
        if (!rv.ok) warnings.push(`สร้างใบ FM-IT-10 ไม่สำเร็จ: ${rv.error}`);
      }
    }

    if (input.removeM365) {
      try { await removeEmployeeM365License(input.employeeId, email); }
      catch (e) { warnings.push(`ถอดไลเซนส์ M365 ไม่สำเร็จ: ${(e as Error).message}`); }
    }

    revalidatePath("/settings"); revalidateLookups();
    updateTag("dashboard-alerts");
    return { ok: true, warnings };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** แกนของเปิด/ปิดใช้งาน — ผู้เรียกตรวจสิทธิ์และ revalidate เอง (ใช้ร่วมกับปุ่มปิดใช้งานหลายคน) */
async function setEmployeeActiveCore(id: number, isActive: boolean, resignDate: string | null | undefined, email: string | null): Promise<ActionResult> {
  try {
    // fallback ต้องเป็น "วันนี้ตามเวลาไทย" ไม่ใช่ new Date() ดิบ — Vercel รัน UTC ช่วง 17:00-24:00 น.
    // เวลาไทยจะได้วันย้อนหลังไป 1 วัน (ดู memory `vercel-utc-timezone`)
    // ทางเดียวของ เปิด/ปิดพนักงาน · ปิดหลายคน (M365 หาย) · ลาออก — กัน Super admin ที่จุดนี้จุดเดียว
    await assertNotProtectedUser(prisma, { employeeId: id }, email);
    const parsedResignDate = isActive ? null : (parseDateInput(resignDate) ?? parseDateInput(todayISOInThailand()));
    if (!isActive) {
      const current = await prisma.employee.findUnique({ where: { id }, select: { hireDate: true } });
      const orderError = validateHireResignOrder(current?.hireDate ?? null, parsedResignDate);
      if (orderError) return { ok: false, error: orderError };
    }
    const emp = await prisma.employee.update({
      where: { id },
      data: { isActive, resignDate: parsedResignDate },
      select: { fullName: true },
    });
    await logAudit({
      entity: "employee", entityId: id, entityRef: emp.fullName, action: "update", byEmail: email,
      summary: isActive ? "เปิดใช้งาน" : `ปิดใช้งาน (พ้นสภาพ ${parsedResignDate?.toISOString().slice(0, 10)})`,
    });
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteEmployee(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("masterdata:delete");
    const target = await prisma.employee.findUnique({ where: { id }, select: { fullName: true } });
    // คืนอุปกรณ์ต่อชิ้นอาจหลายสิบแถว — ขยาย timeout เหมือนจุดลบพนักงานพร้อมบัญชี M365 ด้านบน
    await prisma.$transaction((tx) => unassignAndSoftDeleteEmployee(tx, id, email), { timeout: 60_000, maxWait: 15_000 });
    await logAudit({ entity: "employee", entityId: id, entityRef: target?.fullName ?? null, action: "delete", byEmail: email, summary: `ลบพนักงาน "${target?.fullName ?? id}" (ย้ายไปถังขยะ)` });
    revalidatePath("/settings"); revalidateLookups();
    // ชิ้นที่ถูกคืนเข้าคลังต้องไม่ค้างชื่อผู้ถือเดิมในตารางอุปกรณ์ (unstable_cache)
    revalidateAssetPages();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** นำเข้าพนักงานจาก Excel — จับคู่แผนกตามชื่อ, ข้ามชื่อ/รหัสที่ซ้ำ */
export async function importEmployees(
  rows: { fullName: string; employeeCode?: string | null; email?: string | null; department?: string | null }[]
): Promise<{ ok: boolean; created?: number; skipped?: number; error?: string }> {
  try {
    await requireCap("masterdata:create");
    const depts = await prisma.department.findMany({ select: { id: true, name: true } });
    const deptByName = new Map(depts.map((d) => [d.name.trim().toLowerCase(), d.id]));
    const existing = await prisma.employee.findMany({ select: { fullName: true, employeeCode: true } });
    const nameSet = new Set(existing.map((e) => e.fullName.trim().toLowerCase()));
    const codeSet = new Set(existing.map((e) => e.employeeCode?.trim().toLowerCase()).filter(Boolean));

    let created = 0, skipped = 0;
    const toCreate: { fullName: string; employeeCode: string | null; email: string | null; departmentId: number | null }[] = [];
    for (const r of rows) {
      const name = (r.fullName ?? "").trim();
      if (!name) { skipped++; continue; }
      const code = r.employeeCode?.trim() || null;
      if (nameSet.has(name.toLowerCase()) || (code && codeSet.has(code.toLowerCase()))) { skipped++; continue; }
      nameSet.add(name.toLowerCase());
      if (code) codeSet.add(code.toLowerCase());
      toCreate.push({
        fullName: name,
        employeeCode: code,
        email: r.email?.trim() || null,
        departmentId: r.department ? (deptByName.get(r.department.trim().toLowerCase()) ?? null) : null,
      });
      created++;
    }
    if (toCreate.length) {
      // createMany ข้าม unique conflict ที่หลุดรอด (skipDuplicates)
      const res = await prisma.employee.createMany({ data: toCreate, skipDuplicates: true });
      created = res.count;
    }
    revalidatePath("/settings"); revalidateLookups();
    return { ok: true, created, skipped };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── Departments ──
export async function listDepartments() {
  await requireCap("masterdata:update");
  return prisma.department.findMany({
    where: { deletedAt: null },
    include: { _count: { select: { assets: true, employees: true } } },
    orderBy: { name: "asc" },
  });
}

export async function renameDepartment(input: { id: number; name: string; code?: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    const before = await prisma.department.findUnique({ where: { id: input.id }, select: { name: true, code: true } });
    const after = await prisma.department.update({ where: { id: input.id }, data: { name: input.name.trim(), ...(input.code ? { code: input.code.trim() } : {}) } });
    if (before && (before.name !== after.name || before.code !== after.code)) {
      await logAudit({ entity: "department", entityId: input.id, entityRef: after.name, action: "update", byEmail: op.email, summary: `แก้ไขแผนก "${before.name}" (${before.code}) → "${after.name}" (${after.code})` });
    }
    revalidatePath("/settings"); revalidateLookups();
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "รหัสแผนกนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function createDepartment(input: { name: string; code: string; siteId?: number | null }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:create");
    const name = input.name.trim();
    const code = input.code.trim();
    if (!name || !code) return { ok: false, error: "ต้องระบุชื่อและรหัสแผนก" };
    // เช็คชื่อซ้ำในขอบเขตสาขาเดียวกัน (ไม่ใช่แค่รหัสซ้ำ) — เจอ pattern เดียวกันตอนสร้างสาขาซ้ำจริง (ดู sites.ts createSite)
    // จำกัดแค่สาขาเดียวกันเพราะแผนกชื่อเดียวกันมีได้จริงคนละสาขา (เช่น "แผนกบัญชี" แยกต่อคลินิก) ไม่ใช่บั๊กเสมอไป
    const dupName = await prisma.department.findFirst({
      where: { name: { equals: name, mode: "insensitive" }, siteId: input.siteId ?? null, deletedAt: null },
    });
    if (dupName) return { ok: false, error: `มีแผนกชื่อ "${dupName.name}" (รหัส ${dupName.code}) อยู่แล้วในสาขานี้ — ใช้แผนกเดิมแทนการสร้างใหม่` };
    const created = await prisma.department.create({ data: { name, code, siteId: input.siteId ?? null } });
    await logAudit({ entity: "department", entityId: created.id, entityRef: name, action: "create", byEmail: op.email, summary: `เพิ่มแผนก "${name}" (${code})` });
    revalidatePath("/settings"); revalidateLookups();
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "รหัสแผนกนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteDepartment(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    const dep = await prisma.department.findUnique({
      where: { id },
      // นับเฉพาะพนักงานที่ยังไม่ถูกลบ ให้ตรงกับจำนวนที่หน้าตั้งค่าแสดง — เดิมนับรวมคนที่อยู่ในถังขยะ
      // แผนกที่หน้าจอขึ้น 0 คนจึงลบไม่ได้โดยไม่บอกเหตุผลที่ผู้ใช้มองเห็น (การลบแผนกเป็น soft delete แถวที่อ้างถึงยังอยู่ครบ)
      include: { _count: { select: { assets: true, employees: { where: { deletedAt: null } } } } },
    });
    if (!dep) return { ok: false, error: "ไม่พบแผนก" };
    if (dep._count.assets > 0 || dep._count.employees > 0)
      return { ok: false, error: "ลบไม่ได้เพราะมีอุปกรณ์/พนักงานผูกอยู่ — ใช้ “รวมแผนก” แทน" };
    // soft-delete: ซ่อน (กู้คืนได้จากถังขยะ)
    await prisma.department.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "department", entityId: id, entityRef: dep.name, action: "delete", byEmail: op.email, summary: `ลบแผนก "${dep.name}" (ย้ายไปถังขยะ)` });
    revalidatePath("/settings"); revalidateLookups();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function mergeDepartments(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละแผนก" };
    await prisma.$transaction(async (tx) => {
      await Promise.all([
        tx.asset.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.employee.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.assetMovement.updateMany({ where: { fromDepartmentId: input.fromId }, data: { fromDepartmentId: input.toId } }),
        tx.assetMovement.updateMany({ where: { toDepartmentId: input.fromId }, data: { toDepartmentId: input.toId } }),
        tx.stockTransaction.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.softwareLicense.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.repairRequest.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.repairTicket.updateMany({ where: { handedOverDepartmentId: input.fromId }, data: { handedOverDepartmentId: input.toId } }),
        tx.phoneDirectoryEntry.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.assetLoan.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.procurementRequest.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.pmBatch.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.budgetProject.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
        tx.accessRequest.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      ]);
      // มี @@unique([entryId, departmentId]) — ย้ายตรงๆ อาจชนซ้ำ ต้องเช็คทีละแถวก่อน
      const regRows = await tx.softwareRegisterDepartment.findMany({ where: { departmentId: input.fromId } });
      for (const row of regRows) {
        const clash = await tx.softwareRegisterDepartment.findUnique({
          where: { entryId_departmentId: { entryId: row.entryId, departmentId: input.toId } },
        });
        if (clash) await tx.softwareRegisterDepartment.delete({ where: { id: row.id } });
        else await tx.softwareRegisterDepartment.update({ where: { id: row.id }, data: { departmentId: input.toId } });
      }
      await tx.department.delete({ where: { id: input.fromId } });
    });
    await logAudit({ entity: "department", entityId: input.toId, action: "update", byEmail: op.email, summary: "รวมแผนกซ้ำ" });
    revalidatePath("/settings"); revalidateLookups(); revalidateAssetPages();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── Vendors ──
// ย้ายไป ./vendor.ts ทั้งหมดแล้ว (ไฟล์นี้ยาวเกินไป และ vendor โตขึ้นมาก: ผู้ติดต่อหลายคน + สถานะ +
// การรวมร้านที่ต้องย้าย FK ครบ 10 ทาง) — import จาก "@/lib/actions/vendor" โดยตรง
