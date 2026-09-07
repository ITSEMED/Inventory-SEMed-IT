import "server-only";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import { expenseNet } from "@/lib/budget-expense-totals";
import type { Rule } from "../types";

// กฎนี้เช็ค "ยอดใช้จ่ายรวมทั้งหมด" เทียบเพดานงบ (จอง+จ่ายจริงนับรวมกันทั้งคู่ ไม่แยกตาม status
// เพราะ "จองงบ" ก็ถือเป็นเงินที่ผูกไว้กับโครงการแล้วเหมือนกัน) — คนละความหมายจาก "จองแล้ว (committed)"
// ที่แยกเฉพาะยังไม่จ่ายแล้วตั้งแต่ wayfinder ticket #14 (ดู budget-expense-totals.ts::totalObligated)

/**
 * โครงการที่ยอดค่าใช้จ่ายจริง (ผูกผ่าน Expense.projectId) เกินงบที่ตั้งไว้ (BudgetProject.budget) —
 * เช็คทุกสถานะโครงการ (รวม done/delayed) เพราะเกินงบเป็นข้อเท็จจริงทางบัญชีที่ยังควรรู้แม้โครงการจะ
 * ปิดไปแล้ว ไม่ใช่แค่เตือนล่วงหน้าตอนยังทำอยู่เท่านั้น
 */
const rule: Rule = {
  id: "budget-project-overrun",
  title: "โครงการใช้จ่ายเกินงบที่ตั้งไว้",
  description: "ยอดค่าใช้จ่ายจริงที่ผูกกับโครงการ (Expense.projectId) รวมกันเกินงบประมาณที่ตั้งไว้ของโครงการนั้น",
  severity: "warning",
  scope: "budget",
  async run() {
    const projects = await prisma.budgetProject.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        name: true,
        budget: true,
        expenses: { where: { deletedAt: null }, select: { baseAmount: true, vatAmount: true, whtAmount: true } },
      },
      orderBy: { id: "asc" },
    });

    const issues: { label: string; detail: string; href: string }[] = [];
    for (const p of projects) {
      const spent = p.expenses.reduce((sum, e) => sum + expenseNet(e), 0);
      const budget = Number(p.budget);
      if (spent > budget) {
        issues.push({
          label: p.name,
          detail: `ใช้จ่ายจริง ${formatCurrency(spent)} เกินงบที่ตั้งไว้ ${formatCurrency(budget)} (เกิน ${formatCurrency(spent - budget)})`,
          href: `/budget/projects/${p.id}`,
        });
      }
    }
    return issues;
  },
};
export default rule;
