import "server-only";
import { prisma } from "@/lib/prisma";
import type { AccessApproverKind } from "@prisma/client";

type StepLike = { approverKind: AccessApproverKind; capability: string | null; appUserId: number | null; employeeId: number | null };

/** รวมชื่อหลายคนเป็นข้อความเดียว — เกิน `max` คนตัดเป็น "และอีก N คน" */
export function joinNames(names: string[], max = 2): string {
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} และอีก ${names.length - max} คน`;
}

/**
 * ชื่อผู้ใช้ที่ถือ capability จริง — บทบาทที่ติ๊ก capability นั้นไว้ → ผู้ใช้ที่ยังเปิดใช้งาน
 * ไม่มีใครถือโดยตรงเลยค่อยตกไปที่ผู้ดูแลระบบ (ผู้ดูแลระบบได้ทุกสิทธิ์โดยปริยาย แต่ไม่ใช่คนที่ควรเป็นคนแรกที่ถูกตามหา)
 */
export async function capabilityHolderNames(caps: string[]): Promise<Map<string, string[]>> {
  const uniq = [...new Set(caps.filter(Boolean))];
  const out = new Map<string, string[]>();
  if (uniq.length === 0) return out;
  const [granted, adminRoles] = await Promise.all([
    prisma.roleCapability.findMany({ where: { capability: { in: uniq } }, select: { roleId: true, capability: true } }),
    prisma.role.findMany({ where: { isSystemAdmin: true }, select: { id: true } }),
  ]);
  const adminIds = new Set(adminRoles.map((r) => r.id));
  const roleIds = [...new Set([...granted.map((g) => g.roleId), ...adminIds])];
  const assigns = roleIds.length
    ? await prisma.userRoleAssignment.findMany({
        where: { roleId: { in: roleIds }, user: { isActive: true } },
        select: { roleId: true, user: { select: { fullName: true, email: true } } },
      })
    : [];
  const namesOfRole = new Map<number, string[]>();
  for (const a of assigns) {
    const list = namesOfRole.get(a.roleId) ?? [];
    list.push(a.user.fullName?.trim() || a.user.email);
    namesOfRole.set(a.roleId, list);
  }
  const admins = [...new Set([...adminIds].flatMap((id) => namesOfRole.get(id) ?? []))];
  for (const cap of uniq) {
    const direct = [...new Set(granted.filter((g) => g.capability === cap && !adminIds.has(g.roleId)).flatMap((g) => namesOfRole.get(g.roleId) ?? []))];
    out.set(cap, direct.length > 0 ? direct : admins);
  }
  return out;
}

/**
 * ชื่อ "คนที่ใบนี้กำลังรออยู่" ของแต่ละใบที่รออนุมัติ — id คำขอ → ชื่อ (ไม่มีชื่อให้ระบุ = ไม่ใส่ในผลลัพธ์)
 * ผู้อนุมัติ 4 แบบ: หัวหน้าแผนก (ผู้บังคับบัญชาที่ระบุในใบก่อน แล้วค่อยหัวหน้าแผนก) · ผู้ใช้ที่เจาะจง ·
 * พนักงานที่เจาะจง · ผู้ถือ capability (ดู capabilityHolderNames) — โหลดครั้งเดียวต่อ batch ไม่ query ต่อแถว
 */
export async function loadWaitNames(items: { id: number; supervisorEmployeeId: number | null; departmentId: number | null; step: StepLike | null }[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  const open = items.filter((i): i is typeof i & { step: StepLike } => i.step != null);
  if (open.length === 0) return out;

  const departments = open.some((i) => i.step.approverKind === "department_head")
    ? await prisma.department.findMany({ select: { id: true, headEmployeeId: true } })
    : [];
  const headOf = new Map(departments.map((d) => [d.id, d.headEmployeeId]));
  const employeeOf = (i: (typeof open)[number]): number | null => {
    if (i.step.approverKind === "employee") return i.step.employeeId;
    if (i.step.approverKind === "department_head") return i.supervisorEmployeeId ?? (i.departmentId != null ? headOf.get(i.departmentId) ?? null : null);
    return null;
  };

  const employeeIds = [...new Set(open.map(employeeOf).filter((v): v is number => v != null))];
  const appUserIds = [...new Set(open.filter((i) => i.step.approverKind === "app_user").map((i) => i.step.appUserId).filter((v): v is number => v != null))];
  const caps = open.filter((i) => i.step.approverKind === "capability").map((i) => i.step.capability ?? "");

  const [employees, appUsers, holders] = await Promise.all([
    employeeIds.length ? prisma.employee.findMany({ where: { id: { in: employeeIds } }, select: { id: true, fullName: true } }) : Promise.resolve([]),
    appUserIds.length ? prisma.appUser.findMany({ where: { id: { in: appUserIds } }, select: { id: true, fullName: true, email: true } }) : Promise.resolve([]),
    capabilityHolderNames(caps),
  ]);
  const empName = new Map(employees.map((e) => [e.id, e.fullName]));
  const userName = new Map(appUsers.map((u) => [u.id, u.fullName?.trim() || u.email]));

  for (const i of open) {
    let name: string | null = null;
    if (i.step.approverKind === "app_user") name = i.step.appUserId != null ? userName.get(i.step.appUserId) ?? null : null;
    else if (i.step.approverKind === "capability") { const h = holders.get(i.step.capability ?? "") ?? []; name = h.length ? joinNames(h) : null; }
    else { const e = employeeOf(i); name = e != null ? empName.get(e) ?? null : null; }
    if (name) out.set(i.id, name);
  }
  return out;
}
