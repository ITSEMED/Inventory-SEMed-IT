import "server-only";
import { prisma } from "@/lib/prisma";

// ย้ายมาจาก actions/users.ts (ไฟล์ "use server" — ทุก export เป็น endpoint) ให้หน้าสมัคร /join ใช้ร่วมได้

/** ผูก AppUser กับ Employee (จับคู่อีเมลก่อน สร้างใหม่ถ้าไม่มี) + sync ข้อมูล → คืน employeeId
 *  ทำให้ user ถือ/โอนอุปกรณ์ได้ผ่านระบบ Employee เดิม */
export async function ensureEmployeeLink(appUserId: number, d: { email: string; fullName: string | null; phone: string | null; jobTitle: string | null }): Promise<void> {
  const cur = await prisma.appUser.findUnique({ where: { id: appUserId }, select: { employeeId: true } });
  if (cur?.employeeId) {
    await prisma.employee.update({ where: { id: cur.employeeId }, data: { fullName: d.fullName ?? d.email, phone: d.phone, jobTitle: d.jobTitle, deletedAt: null, isActive: true } }).catch(() => {});
    await ensureEmployeeCode(cur.employeeId);
    return;
  }
  let emp = d.email ? await prisma.employee.findUnique({ where: { email: d.email } }) : null;
  if (!emp) {
    emp = await prisma.employee.create({ data: { fullName: d.fullName ?? d.email, email: d.email, phone: d.phone, jobTitle: d.jobTitle } });
  } else if (emp.deletedAt) {
    await prisma.employee.update({ where: { id: emp.id }, data: { deletedAt: null, isActive: true } });
  }
  await prisma.appUser.update({ where: { id: appUserId }, data: { employeeId: emp.id } });
  await ensureEmployeeCode(emp.id);
}

/** ออกรหัสพนักงานอัตโนมัติ (EMP-#####) ให้ employee ที่ยังไม่มีรหัส — แก้ทีหลังได้ในแท็บพนักงาน */
export async function ensureEmployeeCode(employeeId: number): Promise<boolean> {
  const e = await prisma.employee.findUnique({ where: { id: employeeId }, select: { employeeCode: true } });
  if (!e || e.employeeCode) return false; // ไม่มี employee หรือมีรหัสอยู่แล้ว → ไม่ได้ออกใหม่
  const base = `EMP-${String(employeeId).padStart(5, "0")}`;
  // ถ้ารหัสชนซ้ำ ลองต่อท้าย -A/-B (กันชนจริงๆ) — คืน true เฉพาะที่ออกรหัสสำเร็จ
  for (const code of [base, `${base}-A`, `${base}-B`]) {
    try {
      await prisma.employee.update({ where: { id: employeeId }, data: { employeeCode: code } });
      return true;
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") continue; // รหัสนี้ถูกใช้แล้ว ลองถัดไป
      return false;
    }
  }
  return false;
}
