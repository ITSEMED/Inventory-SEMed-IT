import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * พนักงานที่ยังทำงานอยู่แต่ไม่มีวันเริ่มงาน (hire_date) — KPI M1 (เปิดสิทธิ์ทันเวลา) ต้องใช้ช่องนี้
 * คู่กับวันที่ใบขอสิทธิ์อนุมัติครบ ถ้าไม่มี hire_date จะโชว์แค่ "ข้อมูลไม่พอ" ในตาราง KPI ตลอดไป
 */
const rule: Rule = {
  id: "missing-hiredate",
  title: "พนักงานไม่มีวันเริ่มงาน",
  description: "ไม่มี hire_date — KPI การเปิดสิทธิ์พนักงานใหม่ทันเวลา (M1) คำนวณให้ไม่ได้",
  severity: "info",
  scope: "employee",
  async run() {
    const rows = await prisma.employee.findMany({
      where: { isActive: true, deletedAt: null, hireDate: null },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
    });
    return rows.map((e) => ({
      label: e.fullName,
      detail: "ไม่มีวันเริ่มงาน (hire_date)",
      href: `/settings/employees`,
    }));
  },
};
export default rule;
