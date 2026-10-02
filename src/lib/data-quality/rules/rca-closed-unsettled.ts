import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * เรื่อง RCA ที่ปิดแล้วแต่ยังมีมาตรการค้าง (ไม่ใช่ verified/cancelled) — ตามโค้ดปัจจุบันปิดไม่ได้ (assessCaseTransition
 * บังคับทุกมาตรการต้องจบก่อน) แต่เปิดเรื่องซ้ำแล้วเพิ่มมาตรการ/เปิดมาตรการซ้ำ หรือแก้ข้อมูลตรง ๆ อาจทำให้ค้างหลังปิดได้
 */
const rule: Rule = {
  id: "rca-closed-unsettled",
  title: "เรื่อง RCA ที่ปิดแล้วแต่มาตรการยังไม่จบ",
  description: "เรื่อง RCA สถานะ \"ปิดเรื่องแล้ว\" แต่มีมาตรการ CAPA ที่ยังไม่ตรวจผลหรือยกเลิก — ผลการปิดเรื่องจึงไม่น่าเชื่อถือต่อผู้ตรวจ ISO",
  severity: "warning",
  scope: "rca",
  async run() {
    const rows = await prisma.rcaCase.findMany({
      where: { deletedAt: null, status: "closed", actions: { some: { status: { notIn: ["verified", "cancelled"] } } } },
      select: { caseNo: true, title: true, _count: { select: { actions: { where: { status: { notIn: ["verified", "cancelled"] } } } } } },
    });
    return rows.map((r) => ({
      label: `${r.caseNo} · ${r.title}`,
      detail: `ปิดเรื่องแล้วแต่ยังมี ${r._count.actions} มาตรการที่ยังไม่จบ`,
      href: `/rca/${r.caseNo}`,
    }));
  },
};
export default rule;
