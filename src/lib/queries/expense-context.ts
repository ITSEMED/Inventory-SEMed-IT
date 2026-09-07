import { prisma } from "@/lib/prisma";
import { currentFiscalYearBE } from "@/lib/utils";
import type { ExpenseCreateContext } from "@/components/maintenance/create-expense-from-visit-button";

/**
 * ข้อมูลที่ปุ่ม "สร้างใบเบิกจ่ายจาก visit นี้" ต้องใช้ (หมวดงบ/ผู้ขาย/โครงการ + ใบเบิกเดิมถ้าเคยสร้างแล้ว)
 * ดึงจาก 2 หน้าที่แสดงใบงาน (/maintenance/[visitNo] และการ์ดใน asset detail) — รวมไว้ที่เดียวกันไม่ให้เพี้ยน
 */
export async function getExpenseCreateContext(visitId: number, referenceDateIso: string): Promise<ExpenseCreateContext> {
  const fiscalYearBE = currentFiscalYearBE(new Date(referenceDateIso));
  const [categories, vendors, projects, existingExpense] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, nameTh: true } }),
    prisma.vendor.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.budgetProject.findMany({ where: { fiscalYearBE, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.expense.findFirst({ where: { visitId, deletedAt: null }, orderBy: { createdAt: "desc" }, select: { docNo: true } }),
  ]);
  return { categories, vendors, projects, fiscalYearBE, existingExpense };
}
