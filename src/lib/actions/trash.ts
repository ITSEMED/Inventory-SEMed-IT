"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireStaff, requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { purgeMedia } from "@/lib/storage-cleanup";

type ActionResult = { ok: boolean; error?: string };
export type TrashKind = "employee" | "department" | "software" | "request";

/** รายการที่ถูกลบ (soft-delete) แยกตามชนิด */
export async function listTrash() {
  await requireStaff();
  const [employees, departments, software, requests] = await Promise.all([
    prisma.employee.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, fullName: true, employeeCode: true, deletedAt: true, _count: { select: { assignedAssets: true } } },
      orderBy: { deletedAt: "desc" },
    }),
    prisma.department.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, name: true, code: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
    }),
    prisma.softwareLicense.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, softwareName: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
    }),
    prisma.repairRequest.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, requestNo: true, reporterName: true, description: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
    }),
  ]);
  return {
    employees: employees.map((e) => ({ id: e.id, label: e.fullName, sub: [e.employeeCode, e._count.assignedAssets > 0 ? `${e._count.assignedAssets} อุปกรณ์` : null].filter(Boolean).join(" · "), deletedAt: e.deletedAt!.toISOString() })),
    departments: departments.map((d) => ({ id: d.id, label: d.name, sub: d.code, deletedAt: d.deletedAt!.toISOString() })),
    software: software.map((s) => ({ id: s.id, label: s.softwareName ?? `#${s.id}`, sub: "", deletedAt: s.deletedAt!.toISOString() })),
    requests: requests.map((r) => ({
      id: r.id,
      label: r.requestNo,
      sub: [r.reporterName, r.description?.slice(0, 60)].filter(Boolean).join(" · "),
      deletedAt: r.deletedAt!.toISOString(),
    })),
  };
}

export async function restoreItem(kind: TrashKind, id: number): Promise<ActionResult> {
  try {
    const { email } = await requireStaff();
    if (kind === "employee") await prisma.employee.update({ where: { id }, data: { deletedAt: null, isActive: true } });
    else if (kind === "department") await prisma.department.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "request") await prisma.repairRequest.update({ where: { id }, data: { deletedAt: null } });
    else await prisma.softwareLicense.update({ where: { id }, data: { deletedAt: null } });
    await logAudit({ entity: kind, entityId: id, action: "update", byEmail: email, summary: "กู้คืนจากถังขยะ" });
    revalidatePath("/settings"); revalidatePath("/settings/trash"); revalidatePath("/software"); revalidatePath("/repairs/requests");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ลบถาวร (admin เท่านั้น) — ถ้ามีข้อมูลผูกอยู่จะลบไม่ได้ */
export async function purgeItem(kind: TrashKind, id: number): Promise<ActionResult> {
  try {
    const { email } = await requireAdmin();
    if (kind === "employee") {
      // เก็บ path รูปก่อนลบ แล้วลบไฟล์ถ้าไม่ถูกใช้ร่วมกับบัญชีผู้ใช้ (กันไฟล์กำพร้า)
      const emp = await prisma.employee.findUnique({ where: { id }, select: { photoPath: true } });
      await prisma.employee.delete({ where: { id } });
      if (emp?.photoPath) {
        const shared = await prisma.appUser.count({ where: { photoPath: emp.photoPath } });
        if (shared === 0) await purgeMedia([emp.photoPath]);
      }
    }
    else if (kind === "department") await prisma.department.delete({ where: { id } });
    else if (kind === "request") {
      // ไฟล์แนบถูกเก็บไว้ตอน soft-delete (เพื่อให้กู้คืนแล้วรูปยังอยู่) — ลบถาวรค่อยเก็บกวาด
      const req = await prisma.repairRequest.findUnique({ where: { id }, select: { attachments: true, requestNo: true } });
      await prisma.repairRequest.delete({ where: { id } });
      await purgeMedia(req?.attachments ?? []);
    }
    else await prisma.softwareLicense.delete({ where: { id } });
    await logAudit({ entity: kind, entityId: id, action: "delete", byEmail: email, summary: "ลบถาวรจากถังขยะ" });
    revalidatePath("/settings/trash");
    return { ok: true };
  } catch {
    return { ok: false, error: "ลบถาวรไม่ได้ — ยังมีข้อมูล/ประวัติผูกอยู่ (กู้คืนหรือรวมก่อน)" };
  }
}
