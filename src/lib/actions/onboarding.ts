"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { issueAsset } from "./assets";
import { loadOnboardingOptions, loadOnboardingRows, type OnboardingOptions, type OnboardingBoardRow } from "@/lib/onboarding/load";
import { ONBOARDING_CATEGORY_CODES } from "@/lib/onboarding/progress.pure";

/**
 * รับพนักงานใหม่ — แบบที่ผู้ใช้เลือก docs/mockups/it-gaps-5-7.html ส่วนที่ 5 · ตาราง OnboardingPlan/OnboardingReservation
 * เริ่มแผน = สร้างทะเบียนพนักงาน (มีวันเริ่มงาน) + ผูกใบ FM-IT-01 (ถ้าเลือก) + จองเครื่องสำรอง
 * ส่งมอบ = จ่ายเครื่องที่จองผ่าน issueAsset ตัวเดียวกับปุ่ม "เบิก" (ลงประวัติเครื่อง + audit ครบ) แล้วล้างการจอง
 */

type Result = { ok: boolean; error?: string; errors?: Partial<Record<"fullName" | "startDate" | "assets", string>> };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function getOnboardingOptions(): Promise<{ ok: boolean; error?: string; options?: OnboardingOptions }> {
  try {
    await requireCap("masterdata:create");
    return { ok: true, options: await loadOnboardingOptions() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "โหลดตัวเลือกไม่สำเร็จ" };
  }
}

export async function startOnboarding(input: {
  fullName: string; nickname?: string | null; jobTitle?: string | null; departmentId?: number | null;
  startDate: string; accessRequestId?: number | null; assetIds: number[];
}): Promise<Result & { employeeId?: number }> {
  try {
    const op = await requireCap("masterdata:create");
    await requireCap("asset:update"); // การจองเครื่องกันคนอื่นเบิก — ต้องมีสิทธิ์จ่ายเครื่องด้วย
    const fullName = String(input.fullName ?? "").trim().replace(/\s+/g, " ");
    const startDate = String(input.startDate ?? "");
    const assetIds = [...new Set((Array.isArray(input.assetIds) ? input.assetIds : []).map(Number).filter(Number.isInteger))];
    const errors: Result["errors"] = {};
    if (!fullName) errors.fullName = "ใส่ชื่อ-นามสกุล";
    else if (fullName.length > 100) errors.fullName = "ชื่อยาวเกิน 100 ตัวอักษร";
    if (!ISO.test(startDate) || new Date(`${startDate}T00:00:00Z`).toISOString().slice(0, 10) !== startDate) errors.startDate = "เลือกวันเริ่มงาน";
    if (assetIds.length > 8) errors.assets = "จองได้ไม่เกิน 8 ชิ้นต่อคน";
    if (Object.keys(errors).length) return { ok: false, error: "ข้อมูลยังไม่ครบ", errors };

    const result = await prisma.$transaction(async (tx) => {
      // เครื่องต้องเป็นสำรอง ไม่มีผู้ถือครอง ไม่ถูกจอง และอยู่ในหมวดที่หน้าต่างให้เลือก (ไม่เชื่อค่าจากเบราว์เซอร์)
      const assets = assetIds.length ? await tx.asset.findMany({
        where: { id: { in: assetIds } },
        select: { id: true, assetId: true, status: true, assignedTo: true, onboardingReservation: { select: { id: true } }, category: { select: { code: true } } },
      }) : [];
      for (const id of assetIds) {
        const a = assets.find((x) => x.id === id);
        if (!a) throw new Error("ไม่พบอุปกรณ์ที่เลือก — รีเฟรชหน้าแล้วลองใหม่");
        if (a.status !== "spare" || a.assignedTo != null) throw new Error(`${a.assetId} ไม่ใช่เครื่องสำรองแล้ว — มีคนจ่ายไปก่อน`);
        if (a.onboardingReservation) throw new Error(`${a.assetId} ถูกจองให้คนอื่นไปแล้ว`);
        if (!(ONBOARDING_CATEGORY_CODES as readonly string[]).includes(a.category?.code ?? "")) throw new Error(`${a.assetId} ไม่อยู่ในหมวดที่จองได้`);
      }
      let accessRequestId: number | null = null;
      if (input.accessRequestId != null) {
        const ar = await tx.accessRequest.findUnique({ where: { id: Number(input.accessRequestId) }, select: { id: true, kind: true, employeeId: true, deletedAt: true, requestNo: true } });
        if (!ar || ar.deletedAt || ar.kind !== "grant") throw new Error("ไม่พบใบขอสิทธิ์ FM-IT-01 ที่เลือก");
        if (ar.employeeId != null) throw new Error(`ใบ ${ar.requestNo} ผูกกับพนักงานคนอื่นไปแล้ว`);
        accessRequestId = ar.id;
      }
      const emp = await tx.employee.create({
        data: {
          fullName, nickname: input.nickname?.trim() || null, jobTitle: input.jobTitle?.trim() || null,
          departmentId: input.departmentId ?? null, hireDate: new Date(`${startDate}T00:00:00Z`),
        },
        select: { id: true },
      });
      if (accessRequestId) await tx.accessRequest.update({ where: { id: accessRequestId }, data: { employeeId: emp.id } });
      await tx.onboardingPlan.create({
        data: {
          employeeId: emp.id, startDate: new Date(`${startDate}T00:00:00Z`), accessRequestId, createdByEmail: op.email ?? "unknown",
          reservations: { create: assetIds.map((assetId) => ({ assetId })) },
        },
      });
      return { employeeId: emp.id, codes: assets.map((a) => a.assetId) };
    });

    await logAudit({
      entity: "employee", entityId: result.employeeId, entityRef: fullName, action: "create", byEmail: op.email,
      summary: `รับพนักงานใหม่ ${fullName} เริ่มงาน ${startDate}${result.codes.length ? ` · จอง ${result.codes.join(", ")}` : ""}${input.accessRequestId ? " · ผูกใบขอสิทธิ์" : ""}`,
    });
    revalidatePath("/settings");
    revalidatePath("/access-requests");
    return { ok: true, employeeId: result.employeeId };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, error: "มีเครื่องที่เลือกถูกจองไปพร้อมกัน — รีเฟรชแล้วเลือกใหม่" };
    return { ok: false, error: e instanceof Error ? e.message : "เริ่มรับพนักงานใหม่ไม่สำเร็จ" };
  }
}

/** ส่งมอบเครื่องที่จองไว้ (วันเริ่มงาน) — จ่ายทีละเครื่องผ่าน issueAsset · เครื่องที่จ่ายไม่ผ่านคงการจองไว้ให้ลองใหม่ */
export async function handOverOnboarding(planId: number): Promise<{ ok: boolean; error?: string; handed?: number }> {
  try {
    const op = await requireCap("asset:update");
    const plan = await prisma.onboardingPlan.findUnique({
      where: { id: Number(planId) },
      select: { id: true, cancelledAt: true, handedOverAt: true, employeeId: true, employee: { select: { fullName: true, departmentId: true } }, reservations: { select: { id: true, assetId: true } } },
    });
    if (!plan || plan.cancelledAt) return { ok: false, error: "ไม่พบแผนรับพนักงานใหม่" };
    const failed: string[] = [];
    let handed = 0;
    for (const r of plan.reservations) {
      const res = await issueAsset({ assetId: r.assetId, toEmployeeId: plan.employeeId, toDepartmentId: plan.employee.departmentId, note: "ส่งมอบให้พนักงานใหม่", requireUnassigned: true });
      if (!res.ok) { failed.push(res.error ?? `เครื่อง #${r.assetId}`); continue; }
      await prisma.onboardingReservation.delete({ where: { id: r.id } });
      handed++;
    }
    if (failed.length === 0) await prisma.onboardingPlan.update({ where: { id: plan.id }, data: { handedOverAt: new Date(), handedOverByEmail: op.email } });
    await logAudit({ entity: "employee", entityId: plan.employeeId, entityRef: plan.employee.fullName, action: "update", byEmail: op.email, summary: `ส่งมอบอุปกรณ์ให้พนักงานใหม่ ${handed} ชิ้น${failed.length ? ` · ไม่สำเร็จ ${failed.length}` : ""}` });
    revalidatePath("/settings");
    if (failed.length) return { ok: false, handed, error: `ส่งมอบได้ ${handed} ชิ้น · ไม่สำเร็จ: ${failed.join(" / ")}` };
    return { ok: true, handed };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "ส่งมอบไม่สำเร็จ" };
  }
}

/** ยกเลิกแผน (เช่น ไม่มาทำงาน) — คืนเครื่องที่จองกลับเป็นสำรองที่ใครก็จ่ายได้ · ทะเบียนพนักงานคงอยู่ (ตั้งลาออกแยกเอง) */
export async function cancelOnboarding(planId: number): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireCap("masterdata:update");
    const plan = await prisma.onboardingPlan.findUnique({ where: { id: Number(planId) }, select: { id: true, employeeId: true, cancelledAt: true, employee: { select: { fullName: true } }, _count: { select: { reservations: true } } } });
    if (!plan || plan.cancelledAt) return { ok: false, error: "ไม่พบแผนรับพนักงานใหม่" };
    await prisma.$transaction([
      prisma.onboardingReservation.deleteMany({ where: { planId: plan.id } }),
      prisma.onboardingPlan.update({ where: { id: plan.id }, data: { cancelledAt: new Date() } }),
    ]);
    await logAudit({ entity: "employee", entityId: plan.employeeId, entityRef: plan.employee.fullName, action: "update", byEmail: op.email, summary: `ยกเลิกแผนรับพนักงานใหม่ · คืนการจอง ${plan._count.reservations} ชิ้น` });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "ยกเลิกไม่สำเร็จ" };
  }
}

/** แถบ "พนักงานใหม่ที่ยังเตรียมไม่ครบ" ในหน้าพนักงาน — แผนที่ครบทุกขั้นแล้วไม่ส่งมา */
export async function listOnboardingBoard(): Promise<{ ok: boolean; error?: string; rows?: OnboardingBoardRow[] }> {
  try {
    await requireCap("masterdata:view");
    return { ok: true, rows: await loadOnboardingRows() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ" };
  }
}
