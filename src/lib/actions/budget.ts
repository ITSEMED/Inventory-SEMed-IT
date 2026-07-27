"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireStaff } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";
import type { BudgetCapex, BudgetDocStatus, ExpenseDocType, ExpenseStatus, PaymentChannel, BudgetProjectStatus, Prisma } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };

const MONTH_KEYS = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;
export type MonthKey = (typeof MONTH_KEYS)[number];

// ─── Categories ──────────────────────────────────────────────────────────────
export async function listBudgetCategories() {
  await requireStaff();
  return prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } });
}

// ─── Plan + Lines (วางแผนงบ) ─────────────────────────────────────────────────
/** ดึงแผนของปีงบ (สร้างถ้ายังไม่มี) พร้อมรายการ */
export async function getOrCreatePlan(fiscalYearBE: number) {
  await requireStaff();
  const existing = await prisma.budgetPlan.findUnique({ where: { fiscalYearBE } });
  if (existing) return existing;
  return prisma.budgetPlan.create({ data: { fiscalYearBE } });
}

export async function upsertBudgetLine(input: {
  id?: number;
  fiscalYearBE: number;
  categoryId: number;
  name: string;
  capex: BudgetCapex;
  months: Partial<Record<MonthKey, number>>;
}): Promise<ActionResult & { id?: number }> {
  try {
    await requireCap("budget:write");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อรายการ" };
    const plan = await getOrCreatePlanInternal(input.fiscalYearBE);
    const monthData = Object.fromEntries(MONTH_KEYS.map((k) => [k, input.months[k] ?? 0]));
    if (input.id) {
      await prisma.budgetLine.update({
        where: { id: input.id },
        data: { categoryId: input.categoryId, name: input.name.trim(), capex: input.capex, ...monthData },
      });
      revalidatePath("/budget", "layout");
      return { ok: true, id: input.id };
    }
    const maxOrder = await prisma.budgetLine.aggregate({ where: { planId: plan.id }, _max: { sortOrder: true } });
    const row = await prisma.budgetLine.create({
      data: { planId: plan.id, categoryId: input.categoryId, name: input.name.trim(), capex: input.capex, sortOrder: (maxOrder._max.sortOrder ?? 0) + 1, ...monthData },
    });
    revalidatePath("/budget", "layout");
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

async function getOrCreatePlanInternal(fiscalYearBE: number) {
  const existing = await prisma.budgetPlan.findUnique({ where: { fiscalYearBE } });
  return existing ?? prisma.budgetPlan.create({ data: { fiscalYearBE } });
}

export async function deleteBudgetLine(id: number): Promise<ActionResult> {
  try {
    await requireCap("budget:write");
    await prisma.budgetLine.delete({ where: { id } });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** เปลี่ยนสถานะเอกสารแผน (ร่าง→จัดทำ→ตรวจสอบ→อนุมัติ) — อนุมัติต้องมีสิทธิ์ budget:approve */
export async function setBudgetPlanStatus(fiscalYearBE: number, status: BudgetDocStatus): Promise<ActionResult> {
  try {
    const op = status === "approved" ? await requireCap("budget:approve") : await requireCap("budget:write");
    const plan = await getOrCreatePlanInternal(fiscalYearBE);
    await prisma.budgetPlan.update({
      where: { id: plan.id },
      data: {
        status,
        approvedByEmail: status === "approved" ? op.email : null,
        approvedAt: status === "approved" ? new Date() : null,
      },
    });
    await logAudit({ entity: "budget_plan", entityId: plan.id, action: "update", byEmail: op.email, summary: `เปลี่ยนสถานะแผนงบ ${fiscalYearBE} → ${status}` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── Expenses (บันทึกเบิกจ่าย) ───────────────────────────────────────────────
async function nextExpenseNo(docType: ExpenseDocType): Promise<string> {
  const prefix = docType === "po" ? "PO" : "INV";
  const rows = await prisma.expense.findMany({ where: { docNo: { startsWith: `${prefix}-` } }, select: { docNo: true } });
  let max = 0;
  for (const r of rows) { const n = parseInt(r.docNo.slice(prefix.length + 1), 10); if (Number.isFinite(n) && n > max) max = n; }
  return `${prefix}-${max + 1}`;
}

type ExpenseInput = {
  id?: number;
  docNo?: string | null;
  docType: ExpenseDocType;
  date: string; // ISO
  title: string;
  vendorId?: number | null;
  vendorName?: string | null;
  categoryId: number;
  baseAmount: number;
  vatAmount?: number;
  whtAmount?: number;
  paymentChannel: PaymentChannel;
  status: ExpenseStatus;
  fiscalYearBE: number;
  assetId?: number | null;
  note?: string | null;
};

export async function createExpense(input: ExpenseInput): Promise<ActionResult & { id?: number }> {
  try {
    await requireCap("budget:write");
    if (!input.title?.trim()) return { ok: false, error: "กรุณาระบุรายการ" };
    if (!input.date) return { ok: false, error: "กรุณาระบุวันที่" };
    const userProvidedDocNo = !!input.docNo?.trim();

    let row: { id: number } | undefined;
    // เลขอัตโนมัติชนกันได้ถ้าสองคนกดพร้อมกัน (@unique) — retry เหมือน nextTicketNo ใน repairs.ts
    // แต่ถ้าผู้ใช้พิมพ์เลขเองแล้วชน ไม่ต้อง retry (เลขซ้ำที่ผู้ใช้ตั้งใจพิมพ์เอง ต้องแจ้งตรงๆ ไม่ใช่สุ่มเลขใหม่ให้)
    for (let attempt = 0; ; attempt++) {
      try {
        const docNo = input.docNo?.trim() || (await nextExpenseNo(input.docType));
        row = await prisma.expense.create({
          data: {
            docNo,
            docType: input.docType,
            date: parseDateInput(input.date)!,
            title: input.title.trim(),
            vendorId: input.vendorId ?? null,
            vendorName: input.vendorName?.trim() || null,
            categoryId: input.categoryId,
            baseAmount: input.baseAmount,
            vatAmount: input.vatAmount ?? 0,
            whtAmount: input.whtAmount ?? 0,
            paymentChannel: input.paymentChannel,
            status: input.status,
            fiscalYearBE: input.fiscalYearBE,
            assetId: input.assetId ?? null,
            note: input.note?.trim() || null,
          },
        });
        break; // สำเร็จ
      } catch (e) {
        const dup = (e as { code?: string }).code === "P2002";
        if (dup && !userProvidedDocNo && attempt < 4) continue; // เลขอัตโนมัติชน → ลองใหม่ (สูงสุด 5 ครั้ง)
        throw e;
      }
    }
    revalidatePath("/budget", "layout");
    return { ok: true, id: row!.id };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "เลขที่เอกสารนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateExpense(input: ExpenseInput & { id: number }): Promise<ActionResult> {
  try {
    await requireCap("budget:write");
    await prisma.expense.update({
      where: { id: input.id },
      data: {
        ...(input.docNo?.trim() ? { docNo: input.docNo.trim() } : {}),
        docType: input.docType,
        date: parseDateInput(input.date)!,
        title: input.title.trim(),
        vendorId: input.vendorId ?? null,
        vendorName: input.vendorName?.trim() || null,
        categoryId: input.categoryId,
        baseAmount: input.baseAmount,
        vatAmount: input.vatAmount ?? 0,
        whtAmount: input.whtAmount ?? 0,
        paymentChannel: input.paymentChannel,
        status: input.status,
        assetId: input.assetId ?? null,
        note: input.note?.trim() || null,
      },
    });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "เลขที่เอกสารนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteExpense(id: number): Promise<ActionResult> {
  try {
    await requireCap("budget:write");
    await prisma.expense.delete({ where: { id } });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── Projects (Gantt) ────────────────────────────────────────────────────────
type ProjectInput = {
  id?: number;
  name: string;
  team?: string | null;
  departmentId?: number | null;
  budget: number;
  startDate: string;
  endDate: string;
  progress: number;
  status: BudgetProjectStatus;
  fiscalYearBE: number;
  note?: string | null;
};

export async function upsertBudgetProject(input: ProjectInput): Promise<ActionResult & { id?: number }> {
  try {
    await requireCap("budget:write");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อโครงการ" };
    if (!input.startDate || !input.endDate) return { ok: false, error: "กรุณาระบุช่วงเวลา" };
    const data = {
      name: input.name.trim(),
      team: input.team?.trim() || null,
      departmentId: input.departmentId ?? null,
      budget: input.budget,
      startDate: parseDateInput(input.startDate)!,
      endDate: parseDateInput(input.endDate)!,
      progress: Math.max(0, Math.min(100, Math.round(input.progress))),
      status: input.status,
      fiscalYearBE: input.fiscalYearBE,
      note: input.note?.trim() || null,
    } satisfies Prisma.BudgetProjectUncheckedCreateInput;
    if (input.id) {
      await prisma.budgetProject.update({ where: { id: input.id }, data });
      revalidatePath("/budget", "layout");
      return { ok: true, id: input.id };
    }
    const row = await prisma.budgetProject.create({ data });
    revalidatePath("/budget", "layout");
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteBudgetProject(id: number): Promise<ActionResult> {
  try {
    await requireCap("budget:write");
    await prisma.budgetProject.delete({ where: { id } });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
