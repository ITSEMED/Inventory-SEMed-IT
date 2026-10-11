"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireCap } from "./_session";
import { syncM365Licenses, getM365SkuMapping } from "@/lib/m365-sync";
import { M365_SKU_MAPPING_KEY, type SkuMapping, generateTempPassword } from "@/lib/m365-plan";
import { assignGraphLicense, resetGraphUserPassword, findGraphUserByUpn } from "@/lib/microsoft-graph";
import { logAudit } from "./audit";
import { prisma } from "@/lib/prisma";

type ActionResult = { ok: boolean; error?: string };

/** ปุ่ม "Sync ตอนนี้" — ข้าม debounce 24 ชม. เสมอ (คนกดเองแปลว่าอยากได้เดี๋ยวนี้) */
export async function runM365SyncNow(): Promise<ActionResult & { updated?: number }> {
  // ห่อ try/catch — เดิม error ที่โยนออกมา (สิทธิ์ไม่พอ / Graph ล่ม) หลุดเป็น unhandled rejection หน้าจอค้างไม่มีข้อความ
  try {
    const op = await requireAdmin();
    const r = await syncM365Licenses({ force: true });
    revalidatePath("/settings/m365-sync");
    revalidatePath("/settings");
    if (!r.ok) return { ok: false, error: r.error };
    await logAudit({ entity: "m365_sync", action: "update", byEmail: op.email, summary: `กด sync Microsoft 365 เอง — อัปเดต ${r.updated ?? 0} คน` });
    return { ok: true, updated: r.updated };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** บันทึก mapping ทั้งชุด (แทนที่ทั้งหมด ไม่ merge) — หน้าตั้งค่าส่งค่าที่แก้แล้วทั้งก้อนมาเสมอ */
export async function saveM365SkuMapping(mapping: SkuMapping): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    // เก็บเฉพาะค่าที่รู้จัก และห้ามมี license มากกว่า 1 ตัวต่อแพ็กเกจ — assignM365License หยิบตัวแรกที่เจอ
    // ถ้าจับคู่ซ้ำ ระบบจะผูก license ผิดตัวให้พนักงานโดยไม่มีอะไรบอก
    const clean: SkuMapping = {};
    for (const [sku, plan] of Object.entries(mapping ?? {})) {
      if (typeof sku !== "string" || !sku.trim()) continue;
      if (plan !== "basic" && plan !== "standard" && plan !== "ignore") return { ok: false, error: `ค่าแพ็กเกจของ license ${sku} ไม่ถูกต้อง` };
      clean[sku] = plan;
    }
    for (const plan of ["basic", "standard"] as const) {
      const n = Object.values(clean).filter((p) => p === plan).length;
      if (n > 1) return { ok: false, error: `จับคู่ license ${n} ตัวเป็น "${plan === "basic" ? "Basic" : "Standard"}" — เลือกได้ตัวเดียวต่อแพ็กเกจ ตัวที่เหลือตั้งเป็น "ไม่นับ"` };
    }
    await prisma.appSetting.upsert({
      where: { key: M365_SKU_MAPPING_KEY },
      update: { value: JSON.stringify(clean) },
      create: { key: M365_SKU_MAPPING_KEY, value: JSON.stringify(clean) },
    });
    const count = (p: string) => Object.values(clean).filter((v) => v === p).length;
    await logAudit({ entity: "app_setting", entityRef: M365_SKU_MAPPING_KEY, action: "update", byEmail: op.email, summary: `จับคู่ license M365: Basic ${count("basic")} · Standard ${count("standard")} · ไม่นับ ${count("ignore")}` });
    revalidatePath("/settings/m365-sync");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** หา userPrincipalName ที่ระบบสร้างไว้ให้ใบนี้ (phase="issued") */
async function issuedUpnFor(requestId: number): Promise<string | null> {
  const row = await prisma.accessRequestAccount.findFirst({
    where: { requestId, phase: "issued" },
    select: { username: true },
  });
  return row?.username ?? null;
}

/**
 * ผูก license ตามแพ็กเกจที่ IT เลือก — แยกจากขั้นสร้างบัญชีเพราะฟอร์มสาธารณะไม่มีช่องให้ผู้ขอ
 * เลือก Basic/Standard (เป็นเรื่องงบประมาณที่ IT ตัดสิน) สำเร็จแล้วติ๊กงาน m365Plan ให้เอง
 */
export async function assignM365License(input: {
  requestId: number;
  plan: "basic" | "standard";
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireCap("access:provision");
    const upn = await issuedUpnFor(input.requestId);
    if (!upn) return { ok: false, error: "ใบนี้ยังไม่มีบัญชี M365 ที่ระบบสร้างไว้" };

    const mapping = await getM365SkuMapping();
    const skuId = Object.entries(mapping).find(([, plan]) => plan === input.plan)?.[0];
    if (!skuId) return { ok: false, error: `ยังไม่ได้ตั้งค่าว่า license ตัวไหนคือ "${input.plan}" — ตั้งที่ ตั้งค่า › เชื่อม Microsoft 365` };

    const user = await findGraphUserByUpn(upn);
    if (!user) return { ok: false, error: `ไม่พบบัญชี ${upn} ใน Microsoft 365` };

    const r = await assignGraphLicense(user.id, skuId);
    if (!r.ok) return { ok: false, error: r.error };

    const req = await prisma.accessRequest.findUnique({ where: { id: input.requestId }, select: { employeeId: true } });
    // ผูก license ใน M365 สำเร็จไปแล้ว (เรียก Graph ไปแล้วด้านบน) แต่ถ้าใบนี้ไม่ผูกกับพนักงาน
    // ไม่มีที่ให้เขียน m365Plan ลง — ห้ามติ๊กงาน "employee.m365Plan" ว่าเสร็จทั้งที่ไม่มีการเขียนจริง
    // (เลียนแบบกติกาเดียวกับ toggleProvisionTask ใน access-requests.ts ที่ doneAt ต้องคู่กับ field เขียนจริงเสมอ)
    if (!req?.employeeId) {
      return { ok: false, error: "ผูก license ใน Microsoft 365 สำเร็จแล้ว แต่ใบคำขอนี้ยังไม่ได้ผูกกับพนักงานในทะเบียน — ผูกพนักงานก่อนแล้วค่อยลองใหม่" };
    }
    const employeeId = req.employeeId;
    await prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: employeeId },
        // มาจาก Graph จริง ไม่ใช่คนพิมพ์ → manualOverride คง false ให้ sync ดูแลต่อได้
        data: { m365Plan: input.plan, m365PlanManualOverride: false },
      });
      await tx.accessProvisionTask.updateMany({
        where: { requestId: input.requestId, writesBackTo: "employee.m365Plan", doneAt: null },
        data: { doneAt: new Date(), doneByEmail: op.email },
      });
    });

    await logAudit({
      entity: "access_request", entityId: input.requestId, action: "update",
      summary: `ผูก Microsoft 365 ${input.plan} ให้ ${upn}`, byEmail: op.email,
    });
    revalidatePath(`/access-requests/${input.requestId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ออกรหัสผ่านใหม่แล้วคืนกลับไปโชว์ครั้งเดียว — **ไม่บันทึกลง DB ทุกกรณี**
 * กดซ้ำได้เสมอถ้าทำรหัสหาย (ได้รหัสใหม่ทับ ไม่ใช่ดูรหัสเดิม ซึ่งระบบไม่มีทางรู้อยู่แล้ว)
 */
export async function issueM365Password(input: {
  requestId: number;
}): Promise<{ ok: boolean; error?: string; password?: string }> {
  try {
    const op = await requireCap("access:provision");
    const upn = await issuedUpnFor(input.requestId);
    if (!upn) return { ok: false, error: "ใบนี้ยังไม่มีบัญชี M365 ที่ระบบสร้างไว้" };

    const user = await findGraphUserByUpn(upn);
    if (!user) return { ok: false, error: `ไม่พบบัญชี ${upn} ใน Microsoft 365` };

    const password = generateTempPassword();
    const r = await resetGraphUserPassword(user.id, password);
    if (!r.ok) return { ok: false, error: r.error };

    await logAudit({
      entity: "access_request", entityId: input.requestId, action: "update",
      summary: `ออกรหัสผ่านใหม่ให้ ${upn}`, byEmail: op.email,
    });
    return { ok: true, password };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
