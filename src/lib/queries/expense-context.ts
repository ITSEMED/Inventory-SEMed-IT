import { prisma } from "@/lib/prisma";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import type { ExpenseCreateContext } from "@/components/maintenance/create-expense-from-visit-button";

/**
 * ข้อมูลที่ปุ่ม "สร้างใบเบิกจ่ายจาก visit นี้" ต้องใช้ (หมวดงบ/ผู้ขาย/โครงการ + ใบเบิกเดิมถ้าเคยสร้างแล้ว)
 * ดึงจาก 2 หน้าที่แสดงใบงาน (/maintenance/[visitNo] และการ์ดใน asset detail) — รวมไว้ที่เดียวกันไม่ให้เพี้ยน
 */
export async function getExpenseCreateContext(visitId: number, referenceDateIso: string): Promise<ExpenseCreateContext> {
  const fiscalYearBE = currentBudgetYearBE(new Date(referenceDateIso));
  const [categories, vendors, projects, existingExpense] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, nameTh: true } }),
    prisma.vendor.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.budgetProject.findMany({ where: { fiscalYearBE, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.expense.findFirst({ where: { visitId, deletedAt: null }, orderBy: { createdAt: "desc" }, select: { docNo: true } }),
  ]);
  return { categories, vendors, projects, fiscalYearBE, existingExpense };
}

/**
 * แบบหลาย visit พร้อมกัน (การ์ดในหน้าเครื่องที่มีหลายรอบ PM) — หมวดงบ/ผู้ขายดึงครั้งเดียว,
 * โครงการดึงครั้งเดียวต่อปีงบ, ใบเบิกเดิมดึงรวมด้วย `in` แทนการเรียกตัวบนซ้ำทีละ visit
 * (20 รอบเคยกลายเป็น 80 query พร้อมกันบน pool 15 ช่อง) — ผลต่อ visit ต้องเท่ากับ getExpenseCreateContext
 */
export async function getExpenseCreateContexts(
  visits: { id: number; referenceDateIso: string }[],
): Promise<Map<number, ExpenseCreateContext>> {
  const out = new Map<number, ExpenseCreateContext>();
  if (visits.length === 0) return out;
  const fyOf = new Map(visits.map((v) => [v.id, currentBudgetYearBE(new Date(v.referenceDateIso))]));
  const fiscalYears = Array.from(new Set(fyOf.values()));
  const [categories, vendors, projectRows, expenseRows] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, nameTh: true } }),
    prisma.vendor.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.budgetProject.findMany({ where: { fiscalYearBE: { in: fiscalYears }, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, fiscalYearBE: true } }),
    prisma.expense.findMany({ where: { visitId: { in: visits.map((v) => v.id) }, deletedAt: null }, orderBy: { createdAt: "desc" }, select: { visitId: true, docNo: true } }),
  ]);
  const latestExpense = new Map<number, { docNo: string }>();
  for (const e of expenseRows) if (e.visitId != null && !latestExpense.has(e.visitId)) latestExpense.set(e.visitId, { docNo: e.docNo });
  for (const v of visits) {
    const fiscalYearBE = fyOf.get(v.id)!;
    out.set(v.id, {
      categories, vendors, fiscalYearBE,
      projects: projectRows.filter((p) => p.fiscalYearBE === fiscalYearBE).map(({ id, name }) => ({ id, name })),
      existingExpense: latestExpense.get(v.id) ?? null,
    });
  }
  return out;
}
