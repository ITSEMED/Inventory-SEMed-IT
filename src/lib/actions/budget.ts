"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";
import { checkExpenseProjectLink } from "@/lib/budget-expense-link";
import { expenseNet } from "@/lib/budget-expense-totals";
import { isProjectLocked } from "@/lib/budget-project-flow";
import { isPlanLocked, canTransitionTo, planStamp } from "@/lib/budget-plan-flow";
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
  await requireCap("budget:view");
  return prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } });
}

// ─── Plan + Lines (วางแผนงบ) ─────────────────────────────────────────────────
/** ดึงแผนของปีงบ (สร้างถ้ายังไม่มี) พร้อมรายการ */
export async function getOrCreatePlan(fiscalYearBE: number) {
  await requireCap("budget:update");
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
    const op = await requireCap("budget:update");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อรายการ" };
    for (const k of MONTH_KEYS) {
      const err = validateMoneyAmount(`ยอดเดือน ${MONTH_LABEL[k]}`, input.months[k] ?? 0);
      if (err) return { ok: false, error: err };
    }
    const plan = await getOrCreatePlanInternal(input.fiscalYearBE);
    await assertPlanEditable(plan);
    const monthData = Object.fromEntries(MONTH_KEYS.map((k) => [k, input.months[k] ?? 0]));
    if (input.id) {
      // ยอดรวมเดิมก่อนแก้ — เก็บลง audit log เทียบเดิม/ใหม่ (wayfinder ticket #13)
      const before = await prisma.budgetLine.findUnique({ where: { id: input.id, deletedAt: null }, select: { m01: true, m02: true, m03: true, m04: true, m05: true, m06: true, m07: true, m08: true, m09: true, m10: true, m11: true, m12: true } });
      if (!before) return { ok: false, error: "ไม่พบรายการ" };
      const oldTotal = MONTH_KEYS.reduce((s, k) => s + Number(before[k]), 0);
      const newTotal = MONTH_KEYS.reduce((s, k) => s + (input.months[k] ?? 0), 0);
      await prisma.budgetLine.update({
        where: { id: input.id, deletedAt: null },
        data: { categoryId: input.categoryId, name: input.name.trim(), capex: input.capex, ...monthData },
      });
      const amountNote = oldTotal !== newTotal ? ` — ยอดรวมทั้งปี ${oldTotal.toLocaleString("th-TH")} → ${newTotal.toLocaleString("th-TH")} บาท` : "";
      await logAudit({ entity: "budget_line", entityId: input.id, action: "update", byEmail: op.email, summary: `แก้ไขรายการงบ "${input.name.trim()}" ปีงบ ${input.fiscalYearBE}${amountNote}` });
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

/** soft delete — เข้าถังขยะ กู้คืนได้จาก /settings/trash (wayfinder ticket #13 — เดิม hard delete
 *  ยอด 12 เดือนหายถาวร ไม่มีทางกู้คืน) ยอดรวมทั้งปีของแถวที่ลบบันทึกไว้ใน audit log ด้วย */
export async function deleteBudgetLine(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:delete");
    const line = await prisma.budgetLine.findUnique({
      where: { id, deletedAt: null },
      select: { name: true, plan: { select: { status: true, fiscalYearBE: true } }, m01: true, m02: true, m03: true, m04: true, m05: true, m06: true, m07: true, m08: true, m09: true, m10: true, m11: true, m12: true },
    });
    if (!line) return { ok: false, error: "ไม่พบรายการ" };
    await assertPlanEditable(line.plan);
    const total = MONTH_KEYS.reduce((s, k) => s + Number(line[k]), 0);
    await prisma.budgetLine.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "budget_line", entityId: id, action: "delete", byEmail: op.email, summary: `ลบรายการงบ "${line.name}" ปีงบ ${line.plan.fiscalYearBE} (ยอดรวม ${total.toLocaleString("th-TH")} บาท)` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** เปลี่ยนสถานะเอกสารแผน (ร่าง→จัดทำ→ตรวจสอบ→อนุมัติ) — อนุมัติต้องมีสิทธิ์ budget:approve */
export async function setBudgetPlanStatus(fiscalYearBE: number, status: BudgetDocStatus): Promise<ActionResult> {
  try {
    const op = status === "approved" ? await requireCap("budget:approve") : await requireCap("budget:update");
    const plan = await getOrCreatePlanInternal(fiscalYearBE);
    // ถอยออกจากสถานะอนุมัติ (ตีกลับ) ก็ต้องมีสิทธิ์อนุมัติ — ไม่งั้น staff ธรรมดาปลดล็อกเอกสารเองได้
    // (เหมือน setProjectDocStatus ใน budget-projects.ts)
    if (isPlanLocked(plan.status) && status !== "approved") await requireCap("budget:approve");
    if (!canTransitionTo(plan.status, status)) {
      return { ok: false, error: "ข้ามขั้นไม่ได้ — ต้องเดินทีละขั้นตามลำดับเอกสาร" };
    }
    // planStamp() ไม่เขียนทับเวลาที่เคยประทับไว้ (แก้บั๊ก S4 — เดิมล้าง approvedByEmail/At เป็น null
    // ทุกครั้งที่ตีกลับสถานะ ทำให้ประวัติ "ใครอนุมัติ เมื่อไหร่" หายถาวร — wayfinder ticket #13)
    // เข้าสถานะ "submitted" (ทุกครั้ง ไม่ว่าจะมาจากทิศไหน) = ถ่ายภาพนิ่ง m01..m12 ปัจจุบันของทุกแถว
    // ในแผนนี้ลง requested_m01..m12 — คือ "ยอดที่ขอ" ของรอบนั้น ทับของเก่าเสมอ (ตีกลับแล้วส่งใหม่
    // = ยอดขอรอบล่าสุด ไม่ใช่รอบแรก — ตกลงกับผู้ใช้แล้ว ดู wayfinder ticket #45) รายการที่ถูกเพิ่ม
    // เข้ามาทีหลัง (หลัง submit ไปแล้ว) ไม่เคยผ่านจุดนี้จึง requested_* ยังเป็น null ตลอดไปโดยตั้งใจ
    const willSnapshot = status === "submitted" && plan.status !== "submitted";
    await prisma.$transaction([
      prisma.budgetPlan.update({
        where: { id: plan.id },
        data: { status, ...planStamp(status, plan, new Date(), op.email) },
      }),
      ...(willSnapshot
        ? [
            prisma.$executeRaw`
              UPDATE budget_lines SET
                requested_m01 = m01, requested_m02 = m02, requested_m03 = m03, requested_m04 = m04,
                requested_m05 = m05, requested_m06 = m06, requested_m07 = m07, requested_m08 = m08,
                requested_m09 = m09, requested_m10 = m10, requested_m11 = m11, requested_m12 = m12
              WHERE plan_id = ${plan.id} AND deleted_at IS NULL
            `,
          ]
        : []),
    ]);
    await logAudit({ entity: "budget_plan", entityId: plan.id, action: "update", byEmail: op.email, summary: `เปลี่ยนสถานะแผนงบ ${fiscalYearBE} → ${status}${willSnapshot ? " (บันทึกยอดที่ขอไว้แล้ว)" : ""}` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── คำขอแก้ไขแผนงบที่อนุมัติแล้ว ────────────────────────────────────────────
// มิเรอร์ requestProjectChange/decideProjectChange ใน budget-projects.ts ทุกประการ
// (wayfinder ticket #13 — เดิมแผนงบไม่มีเส้นทางขอแก้เลย คนมี budget:approve แก้เงียบ ๆ ได้ตรง ๆ)

export async function requestPlanChange(fiscalYearBE: number, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:create");
    if (!reason?.trim()) return { ok: false, error: "กรุณาระบุเหตุผลที่ต้องแก้ไข" };
    const plan = await prisma.budgetPlan.findUnique({ where: { fiscalYearBE }, select: { id: true, status: true } });
    if (!plan) return { ok: false, error: "ไม่พบแผนงบปีนี้" };
    if (!isPlanLocked(plan.status)) return { ok: false, error: "แผนงบปีนี้ยังไม่ได้อนุมัติ แก้ไขได้โดยตรงอยู่แล้ว" };
    const pending = await prisma.budgetPlanChangeRequest.findFirst({ where: { planId: plan.id, status: "pending" }, select: { id: true } });
    if (pending) return { ok: false, error: "มีคำขอแก้ไขที่ยังรอพิจารณาอยู่แล้ว" };

    const row = await prisma.budgetPlanChangeRequest.create({
      data: { planId: plan.id, reason: reason.trim(), requestedByEmail: op.email ?? "" },
    });
    await logAudit({ entity: "budget_plan_change_request", entityId: row.id, action: "create", byEmail: op.email, summary: `ขอแก้ไขแผนงบปีงบ ${fiscalYearBE}` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** อนุมัติ/ปฏิเสธคำขอแก้ไขแผนงบ — อนุมัติแล้วปลดล็อกแผนกลับไปสถานะตรวจสอบให้แก้ได้จริง */
export async function decidePlanChange(id: number, approve: boolean, note?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:approve");
    const req = await prisma.budgetPlanChangeRequest.findUnique({
      where: { id },
      select: { planId: true, status: true, plan: { select: { fiscalYearBE: true } } },
    });
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    if (req.status !== "pending") return { ok: false, error: "คำขอนี้ถูกพิจารณาไปแล้ว" };

    await prisma.$transaction(async (tx) => {
      await tx.budgetPlanChangeRequest.update({
        where: { id },
        data: { status: approve ? "approved" : "rejected", decidedByEmail: op.email, decidedAt: new Date(), decisionNote: note?.trim() || null },
      });
      if (approve) await tx.budgetPlan.update({ where: { id: req.planId }, data: { status: "reviewing" } });
    });
    await logAudit({ entity: "budget_plan_change_request", entityId: id, action: "update", byEmail: op.email, summary: `${approve ? "อนุมัติ" : "ไม่อนุมัติ"}คำขอแก้ไขแผนงบปีงบ ${req.plan.fiscalYearBE}` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function listPlanChangeRequests(fiscalYearBE?: number) {
  await requireCap("budget:view");
  return prisma.budgetPlanChangeRequest.findMany({
    where: fiscalYearBE ? { plan: { fiscalYearBE } } : undefined,
    orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
    include: { plan: { select: { id: true, fiscalYearBE: true, status: true } } },
  });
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
    const op = await requireCap("budget:create");
    if (!input.title?.trim()) return { ok: false, error: "กรุณาระบุรายการ" };
    if (!input.date) return { ok: false, error: "กรุณาระบุวันที่" };
    if (!input.categoryId || Number.isNaN(input.categoryId)) return { ok: false, error: "กรุณาเลือกหมวดงบ" };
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
    const op = await requireCap("budget:update");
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
    // ยอดเดิมก่อนแก้ — เก็บลง audit log เทียบเดิม/ใหม่ (wayfinder ticket #13: เดิม audit เก็บแค่ชื่อ
    // รายการ ย้อนดูไม่ได้ว่าใครแก้ตัวเลขจากเท่าไรเป็นเท่าไร)
    const before = await prisma.expense.findUnique({ where: { id: input.id, deletedAt: null }, select: { baseAmount: true, vatAmount: true, whtAmount: true } });
    if (!before) return { ok: false, error: "ไม่พบรายการ" };
    const oldNet = expenseNet(before);
    const newNet = expenseNet({ baseAmount: input.baseAmount, vatAmount: input.vatAmount ?? 0, whtAmount: input.whtAmount ?? 0 });
    await prisma.expense.update({
      where: { id: input.id, deletedAt: null },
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
    const amountNote = oldNet !== newNet ? ` — ยอดสุทธิ ${oldNet.toLocaleString("th-TH")} → ${newNet.toLocaleString("th-TH")} บาท` : "";
    await logAudit({ entity: "expense", entityId: input.id, action: "update", byEmail: op.email, summary: `แก้ไขค่าใช้จ่าย "${input.title.trim()}"${amountNote}` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "เลขที่เอกสารนี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

/** soft delete — เข้าถังขยะ กู้คืนได้จาก /settings/trash (wayfinder ticket #13 — เดิม hard delete
 *  เอกสารการเงินหายถาวร) ยอดสุทธิของใบที่ลบบันทึกไว้ใน audit log ด้วย */
export async function deleteExpense(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:delete");
    const existing = await prisma.expense.findUnique({ where: { id, deletedAt: null }, select: { title: true, baseAmount: true, vatAmount: true, whtAmount: true } });
    if (!existing) return { ok: false, error: "ไม่พบรายการ" };
    await prisma.expense.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "expense", entityId: id, action: "delete", byEmail: op.email, summary: `ลบค่าใช้จ่าย "${existing.title}" (${expenseNet(existing).toLocaleString("th-TH")} บาท)` });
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
    const op = await requireCap("budget:update");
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
    const op = await requireCap("budget:delete");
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
