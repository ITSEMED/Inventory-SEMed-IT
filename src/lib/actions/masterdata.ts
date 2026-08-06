"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap, requireStaff } from "./_session";
import { logAudit } from "./audit";
import { purgeMedia } from "@/lib/storage-cleanup";
import { TH_TIME_ZONE } from "@/lib/utils";

type ActionResult = { ok: boolean; error?: string };

// ── Employees ──
export async function listEmployees() {
  await requireStaff();
  return prisma.employee.findMany({
    where: { deletedAt: null },
    include: { department: { select: { name: true } }, _count: { select: { assignedAssets: true } } },
    orderBy: { fullName: "asc" },
  });
}

export async function renameEmployee(input: { id: number; fullName: string }): Promise<ActionResult> {
  try {
    await requireCap("masterdata:write");
    await prisma.employee.update({ where: { id: input.id }, data: { fullName: input.fullName.trim() } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** รวมพนักงานซ้ำ: ย้ายทุกอย่างจาก fromId → toId แล้วลบ fromId */
export async function mergeEmployees(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละคน" };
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
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function createEmployee(input: {
  fullName: string; employeeCode?: string | null; email?: string | null; departmentId?: number | null; phone?: string | null; jobTitle?: string | null; nickname?: string | null; m365Plan?: string | null;
}): Promise<ActionResult & { id?: number }> {
  try {
    await requireCap("masterdata:write");
    if (!input.fullName.trim()) return { ok: false, error: "ต้องระบุชื่อ" };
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
      },
    });
    revalidatePath("/settings");
    revalidatePath("/software"); // m365Plan กระทบการนับ seat ฝั่ง software
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function updateEmployee(input: {
  id: number; fullName: string; employeeCode?: string | null; email?: string | null; departmentId?: number | null; isActive?: boolean; phone?: string | null; jobTitle?: string | null; nickname?: string | null; m365Plan?: string | null;
}): Promise<ActionResult> {
  try {
    await requireCap("masterdata:write");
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
        ...(input.m365Plan !== undefined ? { m365Plan: input.m365Plan || null } : {}),
        ...(input.isActive != null ? { isActive: input.isActive } : {}),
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
    revalidatePath("/settings");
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
    await requireCap("masterdata:write");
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

export async function setEmployeeActive(id: number, isActive: boolean): Promise<ActionResult> {
  try {
    await requireCap("masterdata:write");
    await prisma.employee.update({ where: { id }, data: { isActive } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/**
 * คืนอุปกรณ์ที่พนักงานถืออยู่เข้าคลังอัตโนมัติ (บันทึก movement "return" ต่อชิ้น) แล้วค่อย soft-delete
 * พนักงาน — จุดเดียวที่ใช้ร่วมกันทั้งลบพนักงานเดี่ยวจากหน้าตั้งค่า และ bulk import
 * (เดิมบล็อกการลบถ้ายังถือของอยู่ ผู้ใช้ขอให้เปลี่ยนเป็นคืนอัตโนมัติแทนการบล็อก)
 */
export async function unassignAndSoftDeleteEmployee(
  tx: Prisma.TransactionClient | typeof prisma,
  id: number,
  performedByEmail: string | null
): Promise<void> {
  const held = await tx.asset.findMany({
    where: { assignedTo: id },
    select: { id: true, departmentId: true, location: true },
  });
  for (const a of held) {
    await tx.assetMovement.create({
      data: {
        assetId: a.id,
        movementType: "return",
        fromEmployeeId: id,
        fromDepartmentId: a.departmentId,
        fromLocation: a.location,
        toLocation: "คลัง IT",
        movementDate: new Date(),
        performedByEmail,
        notes: "คืนอัตโนมัติเพราะพนักงานลาออก",
      },
    });
  }
  if (held.length > 0) {
    await tx.asset.updateMany({
      where: { assignedTo: id },
      data: { assignedTo: null, assignedDate: null, status: "spare" },
    });
  }
  // soft-delete: ซ่อน + ปิดใช้งาน (ให้ picker ที่กรอง isActive ตัดออกด้วย) — กู้คืนได้จากถังขยะ
  await tx.employee.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
}

export async function deleteEmployee(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("masterdata:write");
    await prisma.$transaction((tx) => unassignAndSoftDeleteEmployee(tx, id, email));
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** นำเข้าพนักงานจาก Excel — จับคู่แผนกตามชื่อ, ข้ามชื่อ/รหัสที่ซ้ำ */
export async function importEmployees(
  rows: { fullName: string; employeeCode?: string | null; email?: string | null; department?: string | null }[]
): Promise<{ ok: boolean; created?: number; skipped?: number; error?: string }> {
  try {
    await requireCap("masterdata:write");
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
    revalidatePath("/settings");
    return { ok: true, created, skipped };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── Departments ──
export async function listDepartments() {
  await requireStaff();
  return prisma.department.findMany({
    where: { deletedAt: null },
    include: { _count: { select: { assets: true, employees: true } } },
    orderBy: { name: "asc" },
  });
}

export async function renameDepartment(input: { id: number; name: string; code?: string }): Promise<ActionResult> {
  try {
    await requireCap("masterdata:write");
    await prisma.department.update({ where: { id: input.id }, data: { name: input.name.trim(), ...(input.code ? { code: input.code.trim() } : {}) } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "รหัสแผนกนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function createDepartment(input: { name: string; code: string; siteId?: number | null }): Promise<ActionResult> {
  try {
    await requireCap("masterdata:write");
    const name = input.name.trim();
    const code = input.code.trim();
    if (!name || !code) return { ok: false, error: "ต้องระบุชื่อและรหัสแผนก" };
    await prisma.department.create({ data: { name, code, siteId: input.siteId ?? null } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "รหัสแผนกนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteDepartment(id: number): Promise<ActionResult> {
  try {
    await requireCap("masterdata:manage");
    const dep = await prisma.department.findUnique({
      where: { id },
      include: { _count: { select: { assets: true, employees: true } } },
    });
    if (!dep) return { ok: false, error: "ไม่พบแผนก" };
    if (dep._count.assets > 0 || dep._count.employees > 0)
      return { ok: false, error: "ลบไม่ได้เพราะมีอุปกรณ์/พนักงานผูกอยู่ — ใช้ “รวมแผนก” แทน" };
    // soft-delete: ซ่อน (กู้คืนได้จากถังขยะ)
    await prisma.department.update({ where: { id }, data: { deletedAt: new Date() } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function mergeDepartments(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละแผนก" };
    await prisma.$transaction([
      prisma.asset.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.employee.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.assetMovement.updateMany({ where: { fromDepartmentId: input.fromId }, data: { fromDepartmentId: input.toId } }),
      prisma.assetMovement.updateMany({ where: { toDepartmentId: input.fromId }, data: { toDepartmentId: input.toId } }),
      prisma.stockTransaction.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.softwareLicense.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.repairRequest.updateMany({ where: { departmentId: input.fromId }, data: { departmentId: input.toId } }),
      prisma.department.delete({ where: { id: input.fromId } }),
    ]);
    await logAudit({ entity: "department", entityId: input.toId, action: "update", byEmail: op.email, summary: "รวมแผนกซ้ำ" });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── Vendors ──
export async function listVendors() {
  await requireStaff();
  return prisma.vendor.findMany({ include: { _count: { select: { assets: true } } }, orderBy: { name: "asc" } });
}
export async function renameVendor(input: {
  id: number; name: string;
  contact?: string | null; phone?: string | null; website?: string | null;
  rating?: number | null; email?: string | null; taxId?: string | null; address?: string | null; serviceType?: string | null;
}): Promise<ActionResult> {
  try {
    await requireCap("masterdata:write");
    if (!input.name.trim()) return { ok: false, error: "ต้องระบุชื่อผู้จำหน่าย" };
    if (input.rating != null && (input.rating < 1 || input.rating > 5)) return { ok: false, error: "คะแนนต้องอยู่ระหว่าง 1-5" };
    await prisma.vendor.update({
      where: { id: input.id },
      data: {
        name: input.name.trim(),
        ...(input.contact !== undefined ? { contact: input.contact?.trim() || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
        ...(input.website !== undefined ? { website: input.website?.trim() || null } : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.email !== undefined ? { email: input.email?.trim() || null } : {}),
        ...(input.taxId !== undefined ? { taxId: input.taxId?.trim() || null } : {}),
        ...(input.address !== undefined ? { address: input.address?.trim() || null } : {}),
        ...(input.serviceType !== undefined ? { serviceType: input.serviceType?.trim() || null } : {}),
      },
    });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ผู้จำหน่ายโผล่ในหลายหน้า — ต้อง revalidate ให้ครบ ไม่งั้น dropdown ค้างค่าเก่า */
function revalidateVendors() {
  revalidatePath("/settings");
  revalidatePath("/assets", "layout"); // หน้ารายละเอียดอุปกรณ์ (BOM/UPS) ใช้รายชื่อนี้
  revalidatePath("/repairs");
  revalidatePath("/contracts", "layout"); // หน้ารายชื่อ/รายละเอียดผู้ให้บริการ
}

export async function createVendor(input: { name: string; contact?: string | null; phone?: string | null; website?: string | null }): Promise<ActionResult & { id?: number }> {
  try {
    await requireCap("masterdata:write");
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อผู้จำหน่าย" };
    // Vendor.name ไม่ได้ตั้ง unique ใน schema — กันชื่อซ้ำที่ชั้นนี้แทน
    // (ที่ผ่านมาไม่มีอะไรกัน จึงมีชื่อสะกดต่างกันนิดเดียวปนกันอยู่จริง)
    const dup = await prisma.vendor.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
    if (dup) return { ok: false, error: `มี “${name}” อยู่แล้ว` };
    const row = await prisma.vendor.create({
      data: { name, contact: input.contact?.trim() || null, phone: input.phone?.trim() || null, website: input.website?.trim() || null },
    });
    revalidateVendors();
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** จำนวนที่อ้างถึงผู้จำหน่ายรายนี้ — ใช้ทั้งตอนโชว์ในตารางและตอนกันลบ */
export async function vendorUsage(id: number) {
  await requireStaff();
  const [assets, repairs, components, batteries, expenses] = await Promise.all([
    prisma.asset.count({ where: { vendorId: id } }),
    prisma.repairTicket.count({ where: { vendorId: id } }),
    prisma.assetComponent.count({ where: { vendorId: id } }),
    prisma.upsBatteryReplacement.count({ where: { vendorId: id } }),
    prisma.expense.count({ where: { vendorId: id } }),
  ]);
  return { assets, repairs, components, batteries, expenses, total: assets + repairs + components + batteries + expenses };
}

export async function deleteVendor(id: number): Promise<ActionResult> {
  try {
    await requireCap("masterdata:manage");
    const u = await vendorUsage(id);
    // Vendor ไม่มี deletedAt (ไม่ใช่ soft-delete) การลบทั้งที่ยังมีของผูกอยู่จะทำให้ FK พัง
    if (u.total > 0) {
      const parts = [
        u.assets && `${u.assets} อุปกรณ์`, u.repairs && `${u.repairs} ใบซ่อม`,
        u.components && `${u.components} ชิ้นส่วน`, u.batteries && `${u.batteries} แบต UPS`,
        u.expenses && `${u.expenses} รายจ่าย`,
      ].filter(Boolean).join(" · ");
      return { ok: false, error: `ลบไม่ได้ ยังผูกอยู่กับ ${parts} — ใช้ “รวม” แทน` };
    }
    await prisma.vendor.delete({ where: { id } });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** รวมผู้จำหน่ายซ้ำ — ย้าย FK ทั้ง 5 ทางไปปลายทางแล้วลบต้นทาง */
export async function mergeVendors(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละราย" };
    const to = await prisma.vendor.findUnique({ where: { id: input.toId }, select: { name: true } });
    if (!to) return { ok: false, error: "ไม่พบผู้จำหน่ายปลายทาง" };
    await prisma.$transaction([
      prisma.asset.updateMany({ where: { vendorId: input.fromId }, data: { vendorId: input.toId } }),
      prisma.repairTicket.updateMany({ where: { vendorId: input.fromId }, data: { vendorId: input.toId } }),
      prisma.assetComponent.updateMany({ where: { vendorId: input.fromId }, data: { vendorId: input.toId } }),
      prisma.upsBatteryReplacement.updateMany({ where: { vendorId: input.fromId }, data: { vendorId: input.toId } }),
      // Expense เก็บชื่อซ้ำไว้แบบ denormalize ด้วย ต้องอัปเดตชื่อตามไม่งั้นจะโชว์ชื่อเก่าที่ถูกลบไปแล้ว
      prisma.expense.updateMany({ where: { vendorId: input.fromId }, data: { vendorId: input.toId, vendorName: to.name } }),
      prisma.vendor.delete({ where: { id: input.fromId } }),
    ]);
    await logAudit({ entity: "vendor", entityId: input.toId, action: "update", byEmail: op.email, summary: "รวมผู้จำหน่ายซ้ำ" });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
