"use server";

import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { assertNotProtectedUser } from "@/lib/roles";
import { logAudit } from "./audit";

type ActionResult = { ok: boolean; error?: string };

const CODE_TTL_MINUTES = 10;

/** เป้าหมายเป็นบัญชีผู้ดูแลระบบไหม (พนักงานดูผ่าน AppUser ที่ผูก employeeId) — ไม่ export: ไฟล์ "use server" */
async function targetIsSystemAdmin(target: { employeeId: number } | { appUserId: number }): Promise<boolean> {
  const u = await prisma.appUser.findFirst({
    where: "employeeId" in target ? { employeeId: target.employeeId } : { id: target.appUserId },
    select: { roleAssignments: { select: { role: { select: { isSystemAdmin: true } } } } },
  });
  return !!u?.roleAssignments.some((a) => a.role.isSystemAdmin);
}

/**
 * รหัสผูกบัญชี LINE ครั้งเดียว — IT สร้างแทนคนที่ไม่มีบัญชีเข้าระบบเลย (หัวหน้าแผนก/MD) แล้วส่งรหัสให้
 * เองผ่านช่องทางเดิม (แชท LINE ส่วนตัว — เหมือนที่ส่งลิงก์อนุมัติเฉพาะกิจอยู่แล้วทุกวันนี้) คนนั้น add
 * บอทเป็นเพื่อนแล้วพิมพ์รหัสคุยกับบอทครั้งเดียว เว็บฮุค (api/line-webhook) จะจับคู่รหัส→LINE user ID เอง
 * อายุสั้น ใช้ครั้งเดียว กันคนอื่นเดารหัสมาแอบผูกบัญชีเป็นคนอื่น
 */
export async function generateLineLinkCode(
  target: { employeeId: number } | { appUserId: number },
): Promise<ActionResult & { code?: string; expiresAt?: string }> {
  try {
    const op = await requireCap("access:template");
    // ผูก LINE = การ์ดอนุมัติและปุ่มอนุมัติของบัญชีนั้นไปเด้งที่ LINE ที่ผูก — สร้างรหัสให้ Super admin แทนเจ้าของไม่ได้
    // (เดิมกันแค่ตอนเลิกผูก ทำให้คนที่มีสิทธิ์ access:template ผูก LINE ตัวเองเข้าบัญชีคนอื่นแล้วอนุมัติแทนได้)
    await assertNotProtectedUser(prisma, "employeeId" in target ? { employeeId: target.employeeId } : { id: target.appUserId }, op.email);
    if (!op.isSystemAdmin && (await targetIsSystemAdmin(target))) {
      return { ok: false, error: "เฉพาะผู้ดูแลระบบเท่านั้นที่สร้างรหัสผูก LINE ให้บัญชีผู้ดูแลระบบได้" };
    }

    let label: string;
    if ("employeeId" in target) {
      const emp = await prisma.employee.findUnique({ where: { id: target.employeeId }, select: { fullName: true, lineUserId: true } });
      if (!emp) return { ok: false, error: "ไม่พบพนักงาน" };
      if (emp.lineUserId) return { ok: false, error: "พนักงานคนนี้ผูกบัญชี LINE ไว้แล้ว" };
      label = emp.fullName;
    } else {
      const u = await prisma.appUser.findUnique({ where: { id: target.appUserId }, select: { fullName: true, email: true, lineUserId: true } });
      if (!u) return { ok: false, error: "ไม่พบผู้ใช้งาน" };
      if (u.lineUserId) return { ok: false, error: "ผู้ใช้งานคนนี้ผูกบัญชี LINE ไว้แล้ว" };
      label = u.fullName ?? u.email;
    }

    const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60000);
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = String(randomInt(0, 1000000)).padStart(6, "0");
      try {
        await prisma.lineLinkCode.create({
          data: {
            code,
            expiresAt,
            createdByEmail: op.email,
            employeeId: "employeeId" in target ? target.employeeId : null,
            appUserId: "appUserId" in target ? target.appUserId : null,
          },
        });
        await logAudit({ entity: "line_link_code", action: "create", summary: `สร้างรหัสผูกบัญชี LINE ให้ ${label}`, byEmail: op.email });
        return { ok: true, code, expiresAt: expiresAt.toISOString() };
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
        throw e;
      }
    }
    return { ok: false, error: "สร้างรหัสไม่สำเร็จ กรุณาลองใหม่" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เลิกผูกบัญชี LINE (เช่น เปลี่ยนคนหรือลืมบัญชีเก่า) — สร้างรหัสใหม่ให้ผูกใหม่ได้ */
export async function unlinkLine(target: { employeeId: number } | { appUserId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    await assertNotProtectedUser(prisma, "employeeId" in target ? { employeeId: target.employeeId } : { id: target.appUserId }, op.email);
    if ("employeeId" in target) {
      await prisma.employee.update({ where: { id: target.employeeId }, data: { lineUserId: null } });
    } else {
      await prisma.appUser.update({ where: { id: target.appUserId }, data: { lineUserId: null } });
    }
    await logAudit({ entity: "line_link_code", action: "delete", summary: "เลิกผูกบัญชี LINE", byEmail: op.email });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
