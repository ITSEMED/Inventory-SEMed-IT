import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * พนักงานลาออก/ถูกปิดใช้งานแล้ว แต่เคยได้รับอนุมัติสิทธิ์ใช้งานระบบ (FM-IT-01) และยังไม่มีใบยกเลิก
 * สิทธิ์ (FM-IT-10) ที่เสร็จสมบูรณ์เลย — ช่องโหว่ที่กระดาษปิดไม่ได้เลยเพราะไม่มีอะไรเชื่อมใบขอกับ
 * ใบยกเลิกของคนคนเดียวกัน (บัญชี M365/ลายนิ้วมือ ZKTeco/สิทธิ์ NAS อาจยังเปิดค้างอยู่)
 */
const rule: Rule = {
  id: "access-not-revoked",
  title: "พนักงานออกแล้ว แต่สิทธิ์ใช้งานระบบยังไม่ถูกยกเลิก",
  description: "พนักงานที่ถูกปิดใช้งาน/ลบออกจากระบบแล้ว เคยได้รับอนุมัติสิทธิ์ใช้งานระบบ แต่ยังไม่มีใบยกเลิกสิทธิ์ที่เสร็จสมบูรณ์ (บัญชี/ลายนิ้วมือ/สิทธิ์เข้าถึงอาจยังเปิดค้างอยู่)",
  severity: "critical",
  scope: "access_request",
  async run() {
    const departed = await prisma.employee.findMany({
      where: {
        OR: [{ isActive: false }, { deletedAt: { not: null } }],
        accessRequests: { some: { kind: "grant", status: "completed" } },
      },
      select: {
        id: true,
        fullName: true,
        accessRequests: {
          where: { kind: "grant", status: "completed" },
          orderBy: { completedAt: "desc" },
          select: { id: true, requestNo: true },
          take: 1,
        },
      },
    });
    if (departed.length === 0) return [];

    const revokedIds = await prisma.accessRequest.findMany({
      where: { kind: "revoke", status: "completed", employeeId: { in: departed.map((e) => e.id) } },
      select: { employeeId: true },
    });
    const revokedSet = new Set(revokedIds.map((r) => r.employeeId));

    return departed
      .filter((e) => !revokedSet.has(e.id))
      .map((e) => {
        const grant = e.accessRequests[0];
        return {
          label: e.fullName,
          detail: `เคยได้รับอนุมัติสิทธิ์ตามใบ ${grant?.requestNo ?? "-"} — ยังไม่มีใบยกเลิกสิทธิ์ที่เสร็จสมบูรณ์`,
          href: grant ? `/access-requests/${grant.id}` : "/access-requests",
        };
      });
  },
};
export default rule;
