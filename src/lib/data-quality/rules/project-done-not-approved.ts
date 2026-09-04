import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * โครงการที่ status=done แต่ docStatus ยังไม่ใช่ approved — งานเสร็จจริงแล้ว แต่ยังไม่ถูกนับเข้า
 * KPI Y1 (computeProjectCompletedCount กรอง docStatus==="approved" เพิ่มจากสถานะงาน) เตือนไว้กัน
 * โครงการเสร็จงานค้างเซ็นเอกสารจนตกหล่นไปจากตัวเลขที่ยื่น QMR โดยไม่มีใครรู้ตัว
 */
const rule: Rule = {
  id: "project-done-not-approved",
  title: "โครงการเสร็จแล้วแต่เอกสารยังไม่อนุมัติ",
  description: "โครงการงบประมาณที่สถานะงาน = เสร็จแล้ว แต่เอกสารยังไม่ผ่านการอนุมัติ — ยังไม่ถูกนับใน KPI Y1",
  severity: "warning",
  scope: "budget",
  async run() {
    const rows = await prisma.budgetProject.findMany({
      where: { deletedAt: null, status: "done", docStatus: { not: "approved" } },
      select: { id: true, name: true, fiscalYearBE: true },
    });
    return rows.map((p) => ({
      label: `${p.name} (ปีงบ ${p.fiscalYearBE})`,
      detail: "เสร็จแล้วแต่เอกสารยังไม่เซ็น จึงยังไม่ถูกนับใน KPI Y1",
      href: `/budget/projects/${p.id}`,
    }));
  },
};
export default rule;
