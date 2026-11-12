"use server";

import { revalidatePath, updateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseDateInput } from "@/lib/utils";
import { findOrCreateVendorId } from "@/lib/vendor-resolve";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { isMonitorCheckType, targetError } from "@/lib/monitor/monitor.pure";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

/**
 * เฝ้าระวังบริการ + ทะเบียนโดเมน (/network/monitor) — หน้าจอ components/network/nx-monitor.tsx · ข้อมูล lib/monitor/load.ts
 * แก้ได้เฉพาะส่วนตั้งค่า — สถานะ/ผลตรวจ/ใบรับรองเขียนโดยผลจากเครื่องตรวจ (/api/agent/monitor) เท่านั้น
 */

type Result = { ok: boolean; error?: string; id?: number };
const PATH = "/network/monitor";

function touched() {
  revalidatePath(PATH);
  updateTag("dashboard-alerts"); // หมวด serviceDown / domainExpiring อยู่ใน getCachedAlerts
  scheduleRefresh("service-monitor");
}

export type MonitorServiceInput = {
  name: string; checkType: string; target: string; slowMs: number;
  contractId: number | null; domainId: number | null; note: string | null; sortOrder: number;
};

function validateService(i: MonitorServiceInput): string | null {
  if (!i.name.trim()) return "กรุณากรอกชื่อบริการ";
  if (i.name.trim().length > 120) return "ชื่อบริการยาวเกิน 120 ตัวอักษร";
  if (!isMonitorCheckType(i.checkType)) return "ชนิดการตรวจไม่ถูกต้อง";
  const t = targetError(i.checkType, i.target);
  if (t) return t;
  if (!Number.isInteger(i.slowMs) || i.slowMs < 200 || i.slowMs > 9000) return "เกณฑ์ช้าต้องอยู่ระหว่าง 200–9,000 มิลลิวินาที (ตรวจรอบละไม่เกิน 10 วินาที)";
  if (!Number.isInteger(i.sortOrder) || i.sortOrder < 0 || i.sortOrder > 9999) return "ลำดับต้องเป็นเลข 0–9999";
  return null;
}

const serviceData = (i: MonitorServiceInput) => ({
  name: i.name.trim(), checkType: i.checkType, target: i.target.trim(), slowMs: i.slowMs,
  contractId: i.contractId, domainId: i.domainId, note: i.note?.trim() || null, sortOrder: i.sortOrder,
});

export async function createMonitorService(input: MonitorServiceInput): Promise<Result> {
  try {
    const op = await requireCap("network:create");
    const err = validateService(input);
    if (err) return { ok: false, error: err };
    const row = await prisma.monitorService.create({ data: serviceData(input) });
    await logAudit({ entity: "monitor_service", entityId: row.id, entityRef: row.name, action: "create", byEmail: op.email, summary: `เพิ่มบริการที่เฝ้าดู ${row.name} (${row.target})` });
    touched();
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateMonitorService(id: number, input: MonitorServiceInput): Promise<Result> {
  try {
    const op = await requireCap("network:update");
    const err = validateService(input);
    if (err) return { ok: false, error: err };
    const before = await prisma.monitorService.findUnique({ where: { id }, select: { name: true, target: true, checkType: true } });
    if (!before) return { ok: false, error: "ไม่พบบริการนี้ (อาจถูกลบไปแล้ว)" };
    const data = serviceData(input);
    // เปลี่ยนที่อยู่/ชนิดการตรวจ = คนละเป้าหมาย ล้างสถานะและใบรับรองเดิม (ประวัติผลตรวจเดิมยังอยู่)
    const reset = before.target !== data.target || before.checkType !== data.checkType;
    await prisma.$transaction(async (tx) => {
      if (reset) await tx.monitorIncident.updateMany({ where: { serviceId: id, endedAt: null }, data: { endedAt: new Date() } });
      await tx.monitorService.update({
        where: { id },
        data: {
          ...data,
          ...(reset ? {
            status: "unknown", statusSince: null, failStreak: 0, failSince: null, lastError: null, lastHttpStatus: null, lastMs: null,
            sslNotBefore: null, sslNotAfter: null, sslIssuer: null, sslSubject: null, sslErrors: null, sslCheckedAt: null,
          } : {}),
        },
      });
    });
    await logAudit({ entity: "monitor_service", entityId: id, entityRef: data.name, action: "update", byEmail: op.email, summary: reset ? `แก้บริการ ${data.name}: ที่อยู่ ${before.target} → ${data.target}` : `แก้ตั้งค่าบริการ ${data.name}` });
    touched();
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteMonitorService(id: number): Promise<Result> {
  try {
    const op = await requireCap("network:delete");
    const row = await prisma.monitorService.delete({ where: { id }, select: { name: true, target: true } });
    await logAudit({ entity: "monitor_service", entityId: id, entityRef: row.name, action: "delete", byEmail: op.email, summary: `ลบบริการที่เฝ้าดู ${row.name} (${row.target}) พร้อมประวัติผลตรวจ` });
    touched();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** หยุดตรวจชั่วคราว (ปิดปรับปรุง/ย้ายโฮสต์) — untilIso = เวลาที่จะกลับมาตรวจเอง · ไม่แจ้งเตือนระหว่างหยุด */
export async function pauseMonitorService(id: number, untilIso: string, reason: string): Promise<Result> {
  try {
    const op = await requireCap("network:update");
    const until = new Date(untilIso);
    const nowMs = Date.now();
    if (!Number.isFinite(until.getTime()) || until.getTime() <= nowMs) return { ok: false, error: "เวลาที่จะกลับมาตรวจต้องอยู่ในอนาคต" };
    if (until.getTime() - nowMs > 30 * 86400_000) return { ok: false, error: "หยุดตรวจได้ครั้งละไม่เกิน 30 วัน" };
    const why = reason.trim();
    if (!why) return { ok: false, error: "กรุณาบอกเหตุผล เช่น ปิดปรับปรุง ย้ายโฮสต์" };
    const row = await prisma.$transaction(async (tx) => {
      await tx.monitorIncident.updateMany({ where: { serviceId: id, endedAt: null }, data: { endedAt: new Date() } });
      return tx.monitorService.update({
        where: { id },
        data: { pausedUntil: until, pauseReason: why.slice(0, 200), status: "unknown", statusSince: null, failStreak: 0, failSince: null },
        select: { name: true },
      });
    });
    await logAudit({ entity: "monitor_service", entityId: id, entityRef: row.name, action: "update", byEmail: op.email, summary: `หยุดตรวจ ${row.name} ถึง ${until.toISOString()} — ${why}` });
    touched();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function resumeMonitorService(id: number): Promise<Result> {
  try {
    const op = await requireCap("network:update");
    const row = await prisma.monitorService.update({ where: { id }, data: { pausedUntil: null, pauseReason: null }, select: { name: true } });
    await logAudit({ entity: "monitor_service", entityId: id, entityRef: row.name, action: "update", byEmail: op.email, summary: `กลับมาตรวจ ${row.name}` });
    touched();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ── โดเมน ───────────────────────────────────────────────────────────────────

export type MonitorDomainInput = {
  name: string; vendorName: string | null; registeredAt: string; expiresAt: string;
  price: number | null; billingCycle: string | null; autoRenew: boolean; nameservers: string | null; note: string | null;
  /** สัญญาค่าจดโดเมน — ผูกแล้ววันหมด/ราคาคัดลอกจากสัญญา (หน้าจอและแจ้งเตือนอ่านจากสัญญาเสมอ) */
  contractId?: number | null;
};

function normDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
}

function validateDomain(i: MonitorDomainInput): string | null {
  const name = normDomain(i.name);
  if (!name) return "กรุณากรอกชื่อโดเมน";
  if (!/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(name)) return "ชื่อโดเมนไม่ถูกต้อง เช่น semed.co.th (โดเมนภาษาไทยให้ใช้แบบ xn--)";
  if (!i.contractId && !parseDateInput(i.expiresAt)) return "กรุณาเลือกวันหมดอายุ";
  if (i.registeredAt && !parseDateInput(i.registeredAt)) return "วันที่จดทะเบียนไม่ถูกต้อง";
  if (i.price != null && (!Number.isFinite(i.price) || i.price < 0 || i.price > 10_000_000)) return "ราคาไม่ถูกต้อง";
  if (i.nameservers && i.nameservers.length > 300) return "Nameserver ยาวเกิน 300 ตัวอักษร";
  return null;
}

const dupDomain = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" ? "มีโดเมนนี้ในทะเบียนแล้ว" : (e as Error).message;

async function domainData(i: MonitorDomainInput) {
  if (i.contractId) {
    const c = await prisma.contract.findFirst({ where: { id: i.contractId, deletedAt: null }, select: { id: true, endDate: true, value: true, billingCycle: true } });
    if (!c) throw new Error("ไม่พบสัญญาที่เลือก (อาจถูกลบไปแล้ว)");
    return {
      name: normDomain(i.name),
      vendorId: await findOrCreateVendorId(prisma, i.vendorName),
      registeredAt: i.registeredAt ? parseDateInput(i.registeredAt) : null,
      expiresAt: c.endDate, price: c.value, billingCycle: c.billingCycle === "yearly" || c.billingCycle === "biennial" ? c.billingCycle : "other", autoRenew: i.autoRenew,
      nameservers: i.nameservers?.trim() || null, note: i.note?.trim() || null, contractId: c.id,
    };
  }
  return {
    contractId: null,
    name: normDomain(i.name),
    vendorId: await findOrCreateVendorId(prisma, i.vendorName),
    registeredAt: i.registeredAt ? parseDateInput(i.registeredAt) : null,
    expiresAt: parseDateInput(i.expiresAt)!,
    price: i.price, billingCycle: i.billingCycle || null, autoRenew: i.autoRenew,
    nameservers: i.nameservers?.trim() || null, note: i.note?.trim() || null,
  };
}

export async function createMonitorDomain(input: MonitorDomainInput): Promise<Result> {
  try {
    const op = await requireCap("network:create");
    const err = validateDomain(input);
    if (err) return { ok: false, error: err };
    const row = await prisma.monitorDomain.create({ data: await domainData(input) });
    await logAudit({ entity: "monitor_domain", entityId: row.id, entityRef: row.name, action: "create", byEmail: op.email, summary: `เพิ่มโดเมน ${row.name} หมดอายุ ${row.expiresAt.toISOString().slice(0, 10)}${row.contractId ? ` (ผูกสัญญา id ${row.contractId})` : ""}` });
    touched();
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: dupDomain(e) };
  }
}

export async function updateMonitorDomain(id: number, input: MonitorDomainInput): Promise<Result> {
  try {
    const op = await requireCap("network:update");
    const err = validateDomain(input);
    if (err) return { ok: false, error: err };
    const before = await prisma.monitorDomain.findUnique({ where: { id }, select: { expiresAt: true, contractId: true } });
    if (!before) return { ok: false, error: "ไม่พบโดเมนนี้ (อาจถูกลบไปแล้ว)" };
    const row = await prisma.monitorDomain.update({ where: { id }, data: await domainData(input) });
    const was = before.expiresAt.toISOString().slice(0, 10);
    const now = row.expiresAt.toISOString().slice(0, 10);
    const link = before.contractId !== row.contractId ? (row.contractId ? ` · ผูกสัญญา id ${row.contractId}` : " · เลิกผูกสัญญา") : "";
    await logAudit({ entity: "monitor_domain", entityId: id, entityRef: row.name, action: "update", byEmail: op.email, summary: (was !== now ? `ต่ออายุ/แก้วันหมดอายุโดเมน ${row.name}: ${was} → ${now}` : `แก้ข้อมูลโดเมน ${row.name}`) + link });
    touched();
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: dupDomain(e) };
  }
}

export async function deleteMonitorDomain(id: number): Promise<Result> {
  try {
    const op = await requireCap("network:delete");
    const row = await prisma.monitorDomain.delete({ where: { id }, select: { name: true } });
    await logAudit({ entity: "monitor_domain", entityId: id, entityRef: row.name, action: "delete", byEmail: op.email, summary: `ลบโดเมน ${row.name} ออกจากทะเบียน` });
    touched();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
