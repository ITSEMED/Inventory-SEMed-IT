import type { ReportSpec, TableBlock } from "./report-document";
import type { PreparedBy } from "./report-specs";
import { ORG } from "./pdf-theme";
import { formatCurrency } from "@/lib/utils";
import type { BudgetSummary } from "@/lib/budget-aggregate-compute";
import { projectTotals, type ProjectExpenseCross } from "@/lib/budget-project-expense-cross";

/**
 * PDF รายงานงบประมาณ IT ประจำปี — สำหรับยื่นบอร์ด/ISO (wayfinder ticket #16)
 *
 * pure, ตาม pattern เดียวกับ budget-project-report-specs.ts/report-specs.ts — รับ BudgetSummary
 * สำเร็จรูปจาก getBudgetSummary() แทนคำนวณเอง (แหล่งเดียวกับที่ /budget dashboard และ
 * /budget/reports ใช้ ห้ามคำนวณซ้ำที่นี่ กันตัวเลข PDF กับหน้าเว็บไม่ตรงกัน)
 */

const STATUS_LABEL: Record<string, string> = { draft: "ร่าง", submitted: "จัดทำ", reviewing: "ตรวจสอบ", approved: "อนุมัติแล้ว" };

export function buildBudgetFinancialSpec(input: {
  year: number;
  summary: BudgetSummary;
  /** หมวดงบ × โครงการ (wayfinder ticket #44) — ไม่บังคับเพื่อไม่ให้รายงานเก่าที่ยังไม่ส่งค่านี้พัง
   *  แต่หน้า /budget/reports ปัจจุบันส่งมาเสมอ */
  projectCross?: ProjectExpenseCross;
  generatedAt?: string;
  preparedBy?: PreparedBy;
}): ReportSpec {
  const { summary, projectCross } = input;
  const usedPct = summary.totals.plan ? Math.round((summary.totals.obligated / summary.totals.plan) * 100) : 0;
  const remaining = summary.totals.plan - summary.totals.obligated;
  const overBudget = summary.categories.filter((c) => c.plan > 0 && c.obligated > c.plan);

  const callouts: ReportSpec["callouts"] = [];
  if (overBudget.length > 0) {
    callouts.push({ tone: "warn", text: `มี ${overBudget.length} หมวดใช้เกินงบที่ตั้งไว้: ${overBudget.slice(0, 5).map((c) => c.nameTh).join(", ")}${overBudget.length > 5 ? " ฯลฯ" : ""}` });
  }
  // ข้อ 3 ของ #44 ที่ต้องมีเสมอ (ไม่ใช่แค่ตัวเลือก) — "ค่าใช้จ่ายที่ไม่ผูกโครงการมีเท่าไร"
  if (projectCross && projectCross.totals.grandTotal > 0) {
    const pct = Math.round((projectCross.totals.unlinked / projectCross.totals.grandTotal) * 100);
    callouts.push({ tone: "ok", text: `ค่าใช้จ่ายที่ไม่ผูกโครงการ (งานประจำ ไม่ใช่โครงการ): ${formatCurrency(projectCross.totals.unlinked)} (${pct}% ของยอดใช้จ่ายทั้งหมด)` });
  }

  const crossTables: TableBlock[] = projectCross ? [
    {
      heading: "ค่าใช้จ่ายแยกตามโครงการ (โครงการ → หมวด)",
      columns: ["โครงการ", "หมวด", "ยอดสุทธิ"],
      colFlex: [2.6, 1.8, 1.4],
      rows: projectCross.byProject.length > 0
        ? projectCross.byProject.map((r) => [r.primaryName, r.secondaryName, formatCurrency(r.amount)])
        : [["ยังไม่มีค่าใช้จ่ายที่ผูกโครงการในปีนี้", "-", "-"]],
    },
    {
      heading: "ค่าใช้จ่ายแยกตามหมวด เฉพาะที่ผูกโครงการ (หมวด → โครงการ)",
      columns: ["หมวด", "โครงการ", "ยอดสุทธิ"],
      colFlex: [1.8, 2.6, 1.4],
      rows: projectCross.byCategory.length > 0
        ? projectCross.byCategory.map((r) => [r.primaryName, r.secondaryName, formatCurrency(r.amount)])
        : [["ยังไม่มีค่าใช้จ่ายที่ผูกโครงการในปีนี้", "-", "-"]],
    },
    {
      heading: "ค่าใช้จ่ายที่ไม่ผูกโครงการ แยกตามหมวด",
      columns: ["หมวด", "ยอดสุทธิ"],
      colFlex: [3, 1.4],
      rows: projectCross.unlinked.length > 0
        ? projectCross.unlinked.map((r) => [r.categoryNameTh, formatCurrency(r.amount)])
        : [["ไม่มีค่าใช้จ่ายที่ไม่ผูกโครงการ", "-"]],
    },
  ] : [];

  return {
    title: "รายงานงบประมาณ IT ประจำปี",
    org: ORG,
    // ช่องเซ็น ผู้จัดทำ/ผู้ตรวจสอบ/ผู้อนุมัติ — 1 ใน 6 รายงานที่ยื่นผู้บริหาร (ผู้ใช้เลือก 2569-10-18)
    signoff: true,
    generatedAt: input.generatedAt,
    docSlug: "budget-financial",
    preparedBy: input.preparedBy,
    filterSummary: `ปีงบ ${input.year} · สถานะแผน: ${STATUS_LABEL[summary.planStatus ?? "draft"]}`,
    logo: true,
    kpis: [
      { label: "งบตามแผน", value: formatCurrency(summary.totals.plan) },
      { label: "จองแล้ว (ยังไม่จ่าย)", value: formatCurrency(summary.totals.committed) },
      { label: "จ่ายจริง", value: formatCurrency(summary.totals.paid) },
      { label: "คงเหลือ", value: formatCurrency(remaining), tone: remaining < 0 ? "critical" : undefined },
      { label: "% ใช้ (จอง+จ่าย)", value: `${usedPct}%`, tone: usedPct > 100 ? "critical" : usedPct >= 90 ? "warn" : "ok" },
    ],
    callouts,
    charts: [
      { type: "donut", heading: "งบตามแผนแยกหมวด", items: summary.categories.filter((c) => c.plan > 0).map((c) => ({ name: c.nameTh, count: c.plan })) },
      { type: "ranked", heading: "ใช้จริงต่อหมวด (จอง+จ่าย)", items: summary.categories.map((c) => ({ name: c.nameTh, count: c.obligated })), topN: 15 },
      ...(projectCross && projectCross.byProject.length > 0
        ? [{ type: "ranked" as const, heading: "ค่าใช้จ่ายต่อโครงการ (ผูกโครงการเท่านั้น)", items: projectTotals(projectCross.byProject), topN: 10 }]
        : []),
    ],
    table: {
      heading: "สรุปการใช้งบตามหมวด",
      columns: ["หมวด", "งบตามแผน", "จองแล้ว", "จ่ายจริง", "คงเหลือ", "% ใช้"],
      colFlex: [2.2, 1.3, 1.3, 1.3, 1.3, 0.9],
      rows: [
        ...summary.categories.map((c) => {
          const rem = c.plan - c.obligated;
          const p = c.plan ? Math.round((c.obligated / c.plan) * 100) : 0;
          return [c.nameTh, formatCurrency(c.plan), formatCurrency(c.committed), formatCurrency(c.paid), formatCurrency(rem), `${p}%`];
        }),
        ["รวม", formatCurrency(summary.totals.plan), formatCurrency(summary.totals.committed), formatCurrency(summary.totals.paid), formatCurrency(remaining), `${usedPct}%`],
      ],
    },
    tables: crossTables,
    appendix: true,
  };
}

/**
 * PDF สรุปสำหรับบอร์ด/ผู้บริหาร — สั้นกว่า buildBudgetFinancialSpec มาก (ตัดตารางรายละเอียดตามหมวด
 * ออกทั้งหมด เหลือแค่ KPI+กราฟ+callout) ตามที่ยืนยันกับผู้ใช้ในรอบ prototype ของ wayfinder ticket #42
 * ("สร้าง PDF ใหม่เฉพาะบอร์ด ตัดรายละเอียดออก" ไม่ใช้ใบเดิม `buildBudgetFinancialSpec` ที่มีตาราง
 * ราคาต่อหมวดละเอียดซึ่งเหมาะกับบัญชี/ISO มากกว่าบอร์ด)
 */
export function buildBudgetBoardSpec(input: {
  year: number;
  summary: BudgetSummary;
  priorPlanTotal: number;
  projects: { delayed: number; total: number };
  generatedAt?: string;
  preparedBy?: PreparedBy;
}): ReportSpec {
  const { summary, projects } = input;
  const usedPct = summary.totals.plan ? Math.round((summary.totals.obligated / summary.totals.plan) * 100) : 0;
  const remaining = summary.totals.plan - summary.totals.obligated;
  const yoyPct = input.priorPlanTotal ? Math.round(((summary.totals.plan - input.priorPlanTotal) / input.priorPlanTotal) * 100) : null;
  const overBudget = summary.categories.filter((c) => c.plan > 0 && c.obligated > c.plan);

  const callouts: ReportSpec["callouts"] = [];
  if (overBudget.length > 0) callouts!.push({ tone: "warn", text: `มี ${overBudget.length} หมวดใช้เกินงบที่ตั้งไว้: ${overBudget.slice(0, 5).map((c) => c.nameTh).join(", ")}${overBudget.length > 5 ? " ฯลฯ" : ""}` });
  if (projects.delayed > 0) callouts!.push({ tone: "warn", text: `มี ${projects.delayed} จาก ${projects.total} โครงการล่าช้ากว่าแผน — ดูรายละเอียดที่รายงานโครงการ` });

  return {
    title: "สรุปงบประมาณ IT สำหรับบอร์ด",
    org: ORG,
    // ช่องเซ็น ผู้จัดทำ/ผู้ตรวจสอบ/ผู้อนุมัติ — 1 ใน 6 รายงานที่ยื่นผู้บริหาร (ผู้ใช้เลือก 2569-10-18)
    signoff: true,
    generatedAt: input.generatedAt,
    docSlug: "budget-board",
    preparedBy: input.preparedBy,
    filterSummary: `ปีงบ ${input.year} · สถานะแผน: ${STATUS_LABEL[summary.planStatus ?? "draft"]}`,
    logo: true,
    kpis: [
      { label: "งบตามแผน", value: formatCurrency(summary.totals.plan) },
      { label: "ใช้ไปแล้ว", value: `${usedPct}%`, tone: usedPct > 100 ? "critical" : usedPct >= 90 ? "warn" : "ok" },
      { label: "คงเหลือ", value: formatCurrency(remaining), tone: remaining < 0 ? "critical" : undefined },
      { label: "เทียบปีก่อน", value: yoyPct === null ? "—" : `${yoyPct > 0 ? "+" : ""}${yoyPct}%` },
      { label: "โครงการ", value: `${projects.total}`, delta: projects.delayed > 0 ? `${projects.delayed} ล่าช้า` : undefined },
    ],
    callouts,
    charts: [
      { type: "donut", heading: "งบตามแผนแยกหมวด", items: summary.categories.filter((c) => c.plan > 0).map((c) => ({ name: c.nameTh, count: c.plan })) },
      { type: "ranked", heading: "ใช้จริงต่อหมวด (จอง+จ่าย)", items: summary.categories.map((c) => ({ name: c.nameTh, count: c.obligated })), topN: 10 },
    ],
  };
}
