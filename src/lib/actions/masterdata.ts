"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireStaff, requireAdmin } from "./_session";
import { logAudit } from "./audit";

type ActionResult = { ok: boolean; error?: string };

// ── Employees ──
export async function listEmployees() {
  return prisma.employee.findMany({
    include: { department: { select: { name: true } }, _count: { select: { assignedAssets: true } } },
    orderBy: { fullName: "asc" },
  });
}

export async function renameEmployee(input: { id: number; fullName: string }): Promise<ActionResult> {
  try {
    await requireStaff();
    await prisma.employee.update({ where: { id: input.id }, data: { fullName: input.fullName.trim() } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** รวมพนักงานซ้ำ: ย้ายทุกอย่างจาก fromId → toId แล้วลบ fromId */
export async function mergeEmployees(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละคน" };
    await prisma.$transaction([
      prisma.asset.updateMany({ where: { assignedTo: input.fromId }, data: { assignedTo: input.toId } }),
      prisma.assetMovement.updateMany({ where: { fromEmployeeId: input.fromId }, data: { fromEmployeeId: input.toId } }),
      prisma.assetMovement.updateMany({ where: { toEmployeeId: input.fromId }, data: { toEmployeeId: input.toId } }),
      prisma.assetMovement.updateMany({ where: { performedBy: input.fromId }, data: { performedBy: input.toId } }),
      prisma.assetInspection.updateMany({ where: { inspectedBy: input.fromId }, data: { inspectedBy: input.toId } }),
      prisma.stockTransaction.updateMany({ where: { employeeId: input.fromId }, data: { employeeId: input.toId } }),
      prisma.stockTransaction.updateMany({ where: { performedBy: input.fromId }, data: { performedBy: input.toId } }),
      prisma.employee.delete({ where: { id: input.fromId } }),
    ]);
    await logAudit({ entity: "employee", entityId: input.toId, action: "update", byEmail: op.email, summary: "รวมพนักงานซ้ำ" });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── Departments ──
export async function listDepartments() {
  return prisma.department.findMany({
    include: { _count: { select: { assets: true, employees: true } } },
    orderBy: { name: "asc" },
  });
}

export async function renameDepartment(input: { id: number; name: string; code?: string }): Promise<ActionResult> {
  try {
    await requireStaff();
    await prisma.department.update({ where: { id: input.id }, data: { name: input.name.trim(), ...(input.code ? { code: input.code.trim() } : {}) } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function mergeDepartments(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละแผนก" };
    await prisma.$transaction([
      prisma.asset.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.employee.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.assetMovement.updateMany({ where: { fromDepartmentId: input.fromId }, data: { fromDepartmentId: input.toId } }),
      prisma.assetMovement.updateMany({ where: { toDepartmentId: input.fromId }, data: { toDepartmentId: input.toId } }),
      prisma.stockTransaction.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.softwareLicense.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.department.delete({ where: { id: input.fromId } }),
    ]);
    await logAudit({ entity: "department", entityId: input.toId, action: "update", byEmail: op.email, summary: "รวมแผนกซ้ำ" });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── Vendors ──
export async function listVendors() {
  return prisma.vendor.findMany({ include: { _count: { select: { assets: true } } }, orderBy: { name: "asc" } });
}
export async function renameVendor(input: { id: number; name: string }): Promise<ActionResult> {
  try {
    await requireStaff();
    await prisma.vendor.update({ where: { id: input.id }, data: { name: input.name.trim() } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
