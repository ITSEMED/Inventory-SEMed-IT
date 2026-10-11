"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, hasCap } from "./_session";
import { logAudit } from "./audit";
import { ALL_CAPS } from "@/lib/permissions";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import type { AccessApproverKind, AccessRequestKind, AccessStepMode } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };

function revalidate() {
  revalidatePath("/settings/access-approval");
  revalidatePath("/access-requests", "layout");
}

// ── สายอนุมัติ ────────────────────────────────────────────────────────────────

export type TemplateStepInput = {
  stepNo: number;
  label: string;
  approverKind: AccessApproverKind;
  capability?: string | null;
  appUserId?: number | null;
  employeeId?: number | null;
  printedName?: string | null;
  printedTitle?: string | null;
  mode: AccessStepMode;
  allowMagicLink: boolean;
  isActive: boolean;
};

/** บันทึกทั้งสายอนุมัติของ kind หนึ่งในทรานแซกชันเดียว (ลบของเดิมแล้วสร้างใหม่ตามลำดับที่ส่งมา)
 *  บวก version เสมอ — ใบที่ snapshot สายอนุมัติไปแล้วจะไม่เปลี่ยนตาม (ดู AccessRequestStep) */
export async function saveApprovalTemplate(kind: AccessRequestKind, steps: TemplateStepInput[]): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    if (steps.length === 0) return { ok: false, error: "ต้องมีอย่างน้อย 1 ขั้น" };
    // ทุกขั้นปิดหมด = คำขอใหม่ไม่มีใครต้องอนุมัติเลย — ไม่ใช่สิ่งที่ตั้งใจแน่ ๆ
    if (!steps.some((s) => s.isActive)) return { ok: false, error: "ต้องเปิดใช้งานอย่างน้อย 1 ขั้น" };
    for (const s of steps) {
      if (!s.label?.trim()) return { ok: false, error: "กรุณาระบุชื่อขั้นให้ครบทุกขั้น" };
      if (s.approverKind === "capability" && (!s.capability || !ALL_CAPS.includes(s.capability as (typeof ALL_CAPS)[number]))) {
        return { ok: false, error: `ขั้น "${s.label}" ต้องเลือกสิทธิ์ (capability) ที่ถูกต้อง` };
      }
      if (s.approverKind === "app_user" && !s.appUserId) return { ok: false, error: `ขั้น "${s.label}" ต้องเลือกผู้ใช้งาน` };
      if (s.approverKind === "employee" && !s.employeeId) return { ok: false, error: `ขั้น "${s.label}" ต้องเลือกพนักงาน` };
    }
    const seen = new Set<number>();
    for (const s of steps) {
      if (seen.has(s.stepNo)) return { ok: false, error: "ลำดับขั้นซ้ำกัน" };
      seen.add(s.stepNo);
    }

    await prisma.$transaction(async (tx) => {
      const template = await tx.accessApprovalTemplate.upsert({
        where: { kind },
        create: { kind, version: 1, updatedByEmail: op.email },
        update: { version: { increment: 1 }, updatedByEmail: op.email },
      });
      await tx.accessApprovalTemplateStep.deleteMany({ where: { templateId: template.id } });
      await tx.accessApprovalTemplateStep.createMany({
        data: steps.map((s) => ({
          templateId: template.id,
          stepNo: s.stepNo,
          label: s.label.trim(),
          approverKind: s.approverKind,
          capability: s.approverKind === "capability" ? s.capability : null,
          appUserId: s.approverKind === "app_user" ? s.appUserId : null,
          employeeId: s.approverKind === "employee" ? s.employeeId : null,
          printedName: s.printedName?.trim() || null,
          printedTitle: s.printedTitle?.trim() || null,
          mode: s.mode,
          allowMagicLink: s.allowMagicLink,
          isActive: s.isActive,
        })),
      });
    });

    await logAudit({ entity: "access_approval_template", action: "update", summary: `แก้สายอนุมัติ${accessRequestKindLabel(kind)} (${steps.length} ขั้น)`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ── ระบบที่ขอได้ ──────────────────────────────────────────────────────────────

export async function upsertSystemOption(input: {
  id?: number; code: string; nameTh: string; isOther?: boolean; forGrant?: boolean; forModify?: boolean; forRevoke?: boolean; sortOrder?: number; isActive?: boolean;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    if (!input.code?.trim() || !input.nameTh?.trim()) return { ok: false, error: "กรุณาระบุรหัสและชื่อระบบ" };
    const data = {
      code: input.code.trim(), nameTh: input.nameTh.trim(),
      isOther: input.isOther ?? false, forGrant: input.forGrant ?? true, forModify: input.forModify ?? true, forRevoke: input.forRevoke ?? true,
      isActive: input.isActive ?? true,
    };
    // แก้ไขโดยไม่ส่ง sortOrder = คงลำดับเดิม (เดิมเขียน 0 ทับ ติ๊กช่องเดียวแถวเด้งไปบนสุด)
    if (input.id) await prisma.accessSystemOption.update({ where: { id: input.id }, data: { ...data, sortOrder: input.sortOrder } });
    else await prisma.accessSystemOption.create({ data: { ...data, sortOrder: input.sortOrder ?? 0 } });
    await logAudit({ entity: "access_system_option", action: input.id ? "update" : "create", summary: `${input.id ? "แก้ไข" : "เพิ่ม"}ระบบที่ขอได้: ${data.nameTh}`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteSystemOption(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    const row = await prisma.accessSystemOption.delete({ where: { id } });
    await logAudit({ entity: "access_system_option", entityId: id, entityRef: row.code, action: "delete", summary: `ลบระบบที่ขอได้: ${row.nameTh}`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch {
    return { ok: false, error: "ลบไม่ได้ — มีคำขอที่อ้างถึงระบบนี้อยู่ (ปิดใช้งานแทนได้)" };
  }
}

// ── ตัวเลือกย่อยของระบบ (เช่น M365 → Basic/Standard) ──────────────────────────

export async function upsertSystemOptionVariant(input: {
  id?: number; systemOptionId: number; code: string; label: string; sortOrder?: number; isActive?: boolean;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    if (!input.code?.trim() || !input.label?.trim()) return { ok: false, error: "กรุณาระบุรหัสและชื่อตัวเลือกย่อย" };
    const data = {
      systemOptionId: input.systemOptionId, code: input.code.trim(), label: input.label.trim(),
      sortOrder: input.sortOrder ?? 0, isActive: input.isActive ?? true,
    };
    if (input.id) await prisma.accessSystemOptionVariant.update({ where: { id: input.id }, data });
    else await prisma.accessSystemOptionVariant.create({ data });
    await logAudit({ entity: "access_system_option", entityId: input.systemOptionId, action: "update", summary: `${input.id ? "แก้ไข" : "เพิ่ม"}ตัวเลือกย่อย: ${data.label}`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "มีรหัสตัวเลือกย่อยนี้อยู่แล้วในระบบเดียวกัน" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteSystemOptionVariant(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    const row = await prisma.accessSystemOptionVariant.delete({ where: { id } });
    await logAudit({ entity: "access_system_option", entityId: row.systemOptionId, action: "delete", summary: `ลบตัวเลือกย่อย: ${row.label}`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch {
    return { ok: false, error: "ลบไม่ได้ — มีคำขอที่อ้างถึงตัวเลือกย่อยนี้อยู่ (ปิดใช้งานแทนได้)" };
  }
}

// ── เช็คลิสต์งาน IT ──────────────────────────────────────────────────────────

export async function upsertProvisionTaskTemplate(input: {
  id?: number; code: string; label: string; kind: AccessRequestKind; writesBackTo?: string | null; sortOrder?: number; isActive?: boolean;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    if (!input.code?.trim() || !input.label?.trim()) return { ok: false, error: "กรุณาระบุรหัสและชื่องาน" };
    const data = {
      code: input.code.trim(), label: input.label.trim(), kind: input.kind,
      writesBackTo: input.writesBackTo?.trim() || null, isActive: input.isActive ?? true,
    };
    if (input.id) await prisma.accessProvisionTaskTemplate.update({ where: { id: input.id }, data: { ...data, sortOrder: input.sortOrder } });
    else await prisma.accessProvisionTaskTemplate.create({ data: { ...data, sortOrder: input.sortOrder ?? 0 } });
    await logAudit({ entity: "access_provision_task_template", action: input.id ? "update" : "create", summary: `${input.id ? "แก้ไข" : "เพิ่ม"}เช็คลิสต์งาน IT: ${data.label}`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteProvisionTaskTemplate(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    const row = await prisma.accessProvisionTaskTemplate.delete({ where: { id } });
    await logAudit({ entity: "access_provision_task_template", entityId: id, entityRef: row.code, action: "delete", summary: `ลบเช็คลิสต์งาน IT: ${row.label}`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch {
    return { ok: false, error: "ลบไม่ได้ — ปิดใช้งานแทนได้" };
  }
}

// ── หัวหน้าแผนก ──────────────────────────────────────────────────────────────

export async function setDepartmentHead(departmentId: number, employeeId: number | null): Promise<ActionResult> {
  try {
    // แท็บ "หัวหน้าแผนก" อยู่ในหน้าสายอนุมัติ (สิทธิ์ access:template) — เดิมรับแค่ masterdata:update
    // คนที่เปิดหน้านี้ได้แต่ไม่มีสิทธิ์ข้อมูลหลักจึงบันทึกแท็บนี้ไม่ได้ · รับได้ทั้งสองสิทธิ์
    const op = (await hasCap("access:template")) ? await requireCap("access:template") : await requireCap("masterdata:update");
    const dept = await prisma.department.findUnique({ where: { id: departmentId }, select: { name: true } });
    if (!dept) return { ok: false, error: "ไม่พบแผนก" };
    await prisma.department.update({ where: { id: departmentId }, data: { headEmployeeId: employeeId } });
    await logAudit({ entity: "department", entityId: departmentId, entityRef: dept.name, action: "update", summary: employeeId ? "ตั้งหัวหน้าแผนก" : "ยกเลิกหัวหน้าแผนก", byEmail: op.email });
    revalidatePath("/settings");
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
