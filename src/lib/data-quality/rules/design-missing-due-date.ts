import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * งานกราฟิกที่รับแล้ว (พ้นสถานะ "รอรับงาน") แต่ไม่มี committedDueDate — ไม่ควรเกิดได้จริงตามโค้ดปัจจุบัน
 * (acceptDesignRequest ตั้งค่านี้เสมอตอนเปลี่ยนจาก new → accepted) แต่เป็น invariant ที่สูตร G1 (เฟส 3b)
 * ต้องพึ่งพาโดยตรง — เช็คไว้ที่นี่เผื่อมีทางแก้ไขข้อมูลอื่นในอนาคตที่ทำให้ค่านี้หลุดว่างไปเงียบๆ
 */
const rule: Rule = {
  id: "design-missing-due-date",
  title: "งานกราฟิกที่รับแล้วแต่ไม่มีวันยืนยันส่ง",
  description: "คำร้องงานกราฟิกที่พ้นสถานะ \"รอรับงาน\" แล้วแต่ไม่มี committedDueDate — ทำให้สูตร KPI G1 คำนวณงานนี้ไม่ได้",
  severity: "warning",
  scope: "design",
  async run() {
    const rows = await prisma.designRequest.findMany({
      where: { deletedAt: null, status: { notIn: ["new", "cancelled"] }, committedDueDate: null },
      select: { id: true, requestNo: true, title: true },
    });
    return rows.map((r) => ({
      label: `${r.requestNo} · ${r.title}`,
      detail: "ไม่มีวันที่ยืนยันส่งงาน (committedDueDate)",
      href: `/design/${r.id}`,
    }));
  },
};
export default rule;
