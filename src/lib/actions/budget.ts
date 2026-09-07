"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireStaff } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";
import { checkExpenseProjectLink } from "@/lib/budget-expense-link";
import { isProjectLocked } from "@/lib/budget-project-flow";
import type { BudgetCapex, BudgetDocStatus, ExpenseDocType, ExpenseStatus, PaymentChannel, BudgetProjectStatus, Prisma } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };

const MONTH_KEYS = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;
export type MonthKey = (typeof MONTH_KEYS)[number];
const MONTH_LABEL: Record<MonthKey, string> = {
  m01: "ม.ค.", m02: "ก.พ.", m03: "มี.ค.", m04: "เม.ย.", m05: "พ.ค.", m06: "มิ.ย.",
  m07: "ก.ค.", m08: "ส.ค.", m09: "ก.ย.", m10: "ต.ค.", m11: "พ.ย.", m12: "ธ.ค.",
};

/** เพดานของคอลัมน์เงินทุกตัวในโมดูลนี้ — Decimal(12,2) ใน schema (สูงสุด 10 หลักก่อนจุด + 2 หลังจุด)
 *  เกินนี้ Postgres จะโยน "numeric field overflow" ดิบใส่ผู้ใช้ — เช็คก่อนคืนข้อความไทยที่อ่านออก
 *  (wayfinder ticket #12 — createExpense/updateExpense/upsertBudgetLine ไม่เคย validate ตัวเลข
 *  ฝั่ง server มาก่อนเลย) */
const MAX_MONEY_AMOUNT = 9_999_999_999.99;

function validateMoneyAmount(label: string, value: number): string | null {
  if (!Number.isFinite(value)) return `${label}ต้องเป็นตัวเลข`;
  if (value < 0) return `${label}ต้องไม่ติดลบ`;
  if (value > MAX_MONEY_AMOUNT) return `${label}เกินเพดานที่ระบบรองรับ (สูงสุด ${MAX_MONEY_AMOUNT.toLocaleString("th-TH")} บาท)`;
  return null;
}

// ─── Categories ──────────────────────────────────────────────────────────────
export async function listBudgetCategories() {
  await requireStaff();
  return prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } });
}

// ─── Plan + Lines (วางแผนงบ) ─────────────────────────────────────────────────
/** ดึงแผนของปีงบ (สร้างถ้ายังไม่มี) พร้อมรายการ */
export async function getOrCreatePlan(fiscalYearBE: number) {
  await requireStaff();
  return getOrCreatePlanInternal(fiscalYearBE);
}

// แผนที่สถานะ "อนุมัติ" แล้ว แก้ตัวเลขต่อได้เฉพาะคนมีสิทธิ์อนุมัติ (เหมือนเปิดแผนกลับไปแก้ใหม่) —
// ไม่งั้นตัวเลขในแผนอนุมัติแล้วแก้ได้อิสระด้วยสิทธิ์ staff ธรรมดา ทำให้ workflow 4 ขั้นในหน้าตาไม่มีผลจริง
async function assertPlanEditable(plan: { status: BudgetDocStatus }) {
  if (plan.status === "approved") await requireCap("budget:approve");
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
    const op = await requireCap("budget:write");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อรายการ" };
    for (const k of MONTH_KEYS) {
      const err = validateMoneyAmount(`ยอดเดือน ${MONTH_LABEL[k]}`, input.months[k] ?? 0);
      if (err) return { ok: false, error: err };
    }
    const plan = await getOrCreatePlanInternal(input.fiscalYearBE);
    await assertPlanEditable(plan);
    const monthData = Object.fromEntries(MONTH_KEYS.map((k) => [k, input.months[k] ?? 0]));
    if (input.id) {
      await prisma.budgetLine.update({
        where: { id: input.id },
        data: { categoryId: input.categoryId, name: input.name.trim(), capex: input.capex, ...monthData },
      });
      await logAudit({ entity: "budget_line", entityId: input.id, action: "update", byEmail: op.email, summary: `แก้ไขรายการงบ "${input.name.trim()}" ปีงบ ${input.fiscalYearBE}` });
      revalidatePath("/budget", "layout");
      return { ok: true, id: input.id };
    }
    const maxOrder = await prisma.budgetLine.aggregate({ where: { planId: plan.id }, _max: { sortOrder: true } });
    const row = await prisma.budgetLine.create({
      data: { planId: plan.id, categoryId: input.categoryId, name: input.name.trim(), capex: input.capex, sortOrder: (maxOrder._max.sortOrder ?? 0) + 1, ...monthData },
    });
    await logAudit({ entity: "budget_line", entityId: row.id, action: "create", byEmail: op.email, summary: `เพิ่มรายการงบ "${input.name.trim()}" ปีงบ ${input.fiscalYearBE}` });
    revalidatePath("/budget", "layout");
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// upsert แบบ atomic กันสองคนกดพร้อมกันสร้างแผนปีงบเดียวกันซ้ำแล้วชน @unique fiscalYearBE
// (เดิม findUnique-แล้ว-create แยกกัน มีช่องให้ทั้งคู่ find เจอ null พร้อมกันแล้ว create ชนกัน)
async function getOrCreatePlanInternal(fiscalYearBE: number) {
  return prisma.budgetPlan.upsert({ where: { fiscalYearBE }, update: {}, create: { fiscalYearBE } });
}

export async function deleteBudgetLine(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:write");
    const line = await prisma.budgetLine.findUnique({ where: { id }, select: { name: true, plan: { select: { status: true, fiscalYearBE: true } } } });
    if (!line) return { ok: false, error: "ไม่พบรายการ" };
    await assertPlanEditable(line.plan);
    await prisma.budgetLine.delete({ where: { id } });
    await logAudit({ entity: "budget_line", entityId: id, action: "delete", byEmail: op.email, summary: `ลบรายการงบ "${line.name}" ปีงบ ${line.plan.fiscalYearBE}` });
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
// เลขที่เอกสาร reset ต่อปีงบ (ยืนยันกับผู้ใช้แล้ว 2569-08-25) — prefix มีปีงบกำกับ ("PO-2568-1")
// กัน query เดิมที่ดึงเอกสารทุกใบทุกปีที่เคยมีมาคำนวณเลขถัดไป (ไม่มี cutoff เลย ต่างจาก nextTicketNo
// ใน repairs.ts ที่ scope ด้วยปีอยู่แล้ว) โตไม่มีขีดจำกัดตามจำนวนเอกสารสะสมข้ามปี
async function nextExpenseNo(docType: ExpenseDocType, fiscalYearBE: number): Promise<string> {
  const prefix = `${docType === "po" ? "PO" : "INV"}-${fiscalYearBE}`;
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
  /** ผูกเข้าโครงการ (ไม่บังคับ) — ทำให้หน้าโครงการเทียบ "งบตั้งไว้ vs ใช้จริง" ได้ */
  projectId?: number | null;
  /** สร้างจากปุ่ม "สร้างใบเบิกจ่ายจาก visit นี้" ในใบช่างเข้าซ่อมบำรุง on-site (ไม่บังคับ) */
  visitId?: number | null;
  note?: string | null;
};

export async function createExpense(input: ExpenseInput): Promise<ActionResult & { id?: number }> {
  try {
    const op = await requireCap("budget:write");
    if (!input.title?.trim()) return { ok: false, error: "กรุณาระบุรายการ" };
    if (!input.date) return { ok: false, error: "กรุณาระบุวันที่" };
    for (const [label, v] of [["ยอดฐาน", input.baseAmount], ["VAT", input.vatAmount ?? 0], ["ภาษีหัก ณ ที่จ่าย", input.whtAmount ?? 0]] as const) {
      const err = validateMoneyAmount(label, v);
      if (err) return { ok: false, error: err };
    }
    if (input.projectId != null) {
      const err = await checkExpenseProjectLink(input.projectId, input.fiscalYearBE);
      if (err) return { ok: false, error: err };
    }
    const userProvidedDocNo = !!input.docNo?.trim();

    let row: { id: number } | undefined;
    // เลขอัตโนมัติชนกันได้ถ้าสองคนกดพร้อมกัน (@unique) — retry เหมือน nextTicketNo ใน repairs.ts
    // แต่ถ้าผู้ใช้พิมพ์เลขเองแล้วชน ไม่ต้อง retry (เลขซ้ำที่ผู้ใช้ตั้งใจพิมพ์เอง ต้องแจ้งตรงๆ ไม่ใช่สุ่มเลขใหม่ให้)
    for (let attempt = 0; ; attempt++) {
      try {
        const docNo = input.docNo?.trim() || (await nextExpenseNo(input.docType, input.fiscalYearBE));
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
            projectId: input.projectId ?? null,
            visitId: input.visitId ?? null,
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
    await logAudit({ entity: "expense", entityId: row!.id, action: "create", byEmail: op.email, summary: `บันทึกค่าใช้จ่าย "${input.title.trim()}" ${input.baseAmount + (input.vatAmount ?? 0) - (input.whtAmount ?? 0)} บาท` });
    revalidatePath("/budget", "layout");
    return { ok: true, id: row!.id };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "เลขที่เอกสารนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateExpense(input: ExpenseInput & { id: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:write");
    if (!input.title?.trim()) return { ok: false, error: "กรุณาระบุรายการ" };
    if (!input.date) return { ok: false, error: "กรุณาระบุวันที่" };
    for (const [label, v] of [["ยอดฐาน", input.baseAmount], ["VAT", input.vatAmount ?? 0], ["ภาษีหัก ณ ที่จ่าย", input.whtAmount ?? 0]] as const) {
      const err = validateMoneyAmount(label, v);
      if (err) return { ok: false, error: err };
    }
    if (input.projectId != null) {
      const err = await checkExpenseProjectLink(input.projectId, input.fiscalYearBE);
      if (err) return { ok: false, error: err };
    }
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
        fiscalYearBE: input.fiscalYearBE,
        assetId: input.assetId ?? null,
        projectId: input.projectId ?? null,
        visitId: input.visitId ?? null,
        note: input.note?.trim() || null,
      },
    });
    await logAudit({ entity: "expense", entityId: input.id, action: "update", byEmail: op.email, summary: `แก้ไขค่าใช้จ่าย "${input.title.trim()}"` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "เลขที่เอกสารนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteExpense(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:write");
    const existing = await prisma.expense.findUnique({ where: { id }, select: { title: true } });
    await prisma.expense.delete({ where: { id } });
    await logAudit({ entity: "expense", entityId: id, action: "delete", byEmail: op.email, summary: `ลบค่าใช้จ่าย "${existing?.title ?? id}"` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── Projects (Gantt) ────────────────────────────────────────────────────────
type ProjectInput = {
  id?: number;
  name: string;
  team?: string | null;
  /// ผู้รับผิดชอบหลัก — คอลัมน์นี้มีอยู่ใน schema มาตั้งแต่แรกแต่ไม่เคยตั้งได้จากฟอร์มมาก่อน (บั๊ก
  /// ที่เจอตอนต่อ KPI Y1 กับรายงานแยกรายคน — picEmail เป็น null ทุกแถวเพราะไม่มีช่องให้กรอกเลย)
  picEmail?: string | null;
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
    const op = await requireCap("budget:write");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อโครงการ" };
    if (!input.startDate || !input.endDate) return { ok: false, error: "กรุณาระบุช่วงเวลา" };
    const start = parseDateInput(input.startDate)!;
    const end = parseDateInput(input.endDate)!;
    if (end < start) return { ok: false, error: "วันที่สิ้นสุดต้องไม่มาก่อนวันที่เริ่มต้น" };

    // completedAt ใช้นับ KPI Y1 ตามปีปฏิทินที่ "ปิดจบจริง" — ตั้งเฉพาะตอน status เปลี่ยน "เข้า" done
    // เท่านั้น (ไม่ใช่ทุกครั้งที่บันทึกฟอร์มขณะสถานะยังเป็น done อยู่ ไม่งั้นแก้ชื่อ/งบ/note เฉยๆ
    // ก็จะเลื่อนวันที่ปิดจบไปเรื่อยๆ) และเคลียร์เป็น null ทันทีที่ออกจาก done (สถานะใดก็ตาม) — บทเรียน
    // เดียวกับ closedAt ใน updateRequestStatus (repair-requests.ts): "คงค่าเดิมไว้" ตอน reopen เคย
    // ทำให้เคสที่เปิดใหม่ยังถูกนับเป็นปิดแล้วอยู่ในรายงาน
    const existing = input.id
      ? await prisma.budgetProject.findUnique({ where: { id: input.id }, select: { status: true, completedAt: true, docStatus: true, deletedAt: true } })
      : null;
    if (existing?.deletedAt) return { ok: false, error: "โครงการนี้ถูกลบไปแล้ว — กู้คืนจากถังขยะก่อนแก้ไข" };
    // หัวโครงการ (ชื่อ/งบ/วันที่/สถานะ/PIC) ต้องล็อกเหมือนกิจกรรม/ผลงานรายสัปดาห์เมื่ออนุมัติแล้ว —
    // เดิมช่องนี้ไม่เช็คเลย ทำให้ budget:write ธรรมดายังแก้/ลบโครงการที่อนุมัติแล้วได้ ทั้งที่กิจกรรม
    // ถูกล็อกไว้แล้ว (assertProjectEditable ใน budget-projects.ts) — ต้องยื่นคำขอแก้ไขก่อนเหมือนกัน
    if (existing && isProjectLocked(existing.docStatus)) await requireCap("budget:approve");
    const completedAt =
      input.status === "done" ? (existing?.status === "done" ? existing.completedAt : new Date()) : null;

    const data = {
      name: input.name.trim(),
      team: input.team?.trim() || null,
      picEmail: input.picEmail?.trim() || null,
      departmentId: input.departmentId ?? null,
      budget: input.budget,
      startDate: start,
      endDate: end,
      progress: Math.max(0, Math.min(100, Math.round(input.progress))),
      status: input.status,
      completedAt,
      fiscalYearBE: input.fiscalYearBE,
      note: input.note?.trim() || null,
    } satisfies Prisma.BudgetProjectUncheckedCreateInput;
    if (input.id) {
      await prisma.budgetProject.update({ where: { id: input.id }, data });
      await logAudit({ entity: "budget_project", entityId: input.id, action: "update", byEmail: op.email, summary: `แก้ไขโครงการ "${input.name.trim()}"` });
      revalidatePath("/budget", "layout");
      return { ok: true, id: input.id };
    }
    const row = await prisma.budgetProject.create({ data });
    await logAudit({ entity: "budget_project", entityId: row.id, action: "create", byEmail: op.email, summary: `เพิ่มโครงการ "${input.name.trim()}"` });
    revalidatePath("/budget", "layout");
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteBudgetProject(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:write");
    const existing = await prisma.budgetProject.findUnique({ where: { id }, select: { name: true, docStatus: true, deletedAt: true } });
    if (!existing || existing.deletedAt) return { ok: false, error: "ไม่พบโครงการนี้" };
    // อนุมัติแล้ว = ลบไม่ได้เลย (ไม่ใช่แค่ต้องมี budget:approve เหมือนแก้ไข) — โครงการที่เซ็นครบแล้ว
    // เป็นหลักฐาน ISO ต้องตีกลับเป็นร่างก่อนถึงจะลบได้ กันการลบทิ้งเงียบๆ ทับประวัติที่อนุมัติไปแล้ว
    if (isProjectLocked(existing.docStatus)) {
      return { ok: false, error: "โครงการที่อนุมัติแล้วลบไม่ได้ — ต้องตีกลับเป็นร่างก่อน" };
    }
    // soft delete — เดิมเป็น prisma.delete จริง (hard) cascade ลบกิจกรรม/ผลงานรายสัปดาห์ทั้งปี/
    // ปัญหา/คำขอแก้ไขไปพร้อมกันแบบกู้คืนไม่ได้เลย (พบตอน audit 2569-09-05)
    await prisma.budgetProject.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "budget_project", entityId: id, action: "delete", byEmail: op.email, summary: `ลบโครงการ "${existing.name}" (ย้ายเข้าถังขยะ)` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
