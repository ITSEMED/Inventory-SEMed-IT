import type { ReportSpec } from "./report-document";
import { ORG } from "./pdf-theme";
import { IDEA_STATUS_META, IDEA_STATUS_ORDER, IDEA_SYSTEM_TAG_LABEL } from "@/lib/idea/status";
import { FY_MONTHS, NO_DEPT, TH_MONTHS_SHORT, fiscalYearSpan, shortThaiDate, type IdeaReport, type IdeaReportRow } from "@/lib/idea/report.pure";

const PROJECT_STATUS: Record<string, string> = { pending: "รอเริ่ม", in_progress: "กำลังทำ", done: "เสร็จแล้ว", delayed: "ล่าช้า" };

/**
 * PDF รายงานไอเดียประจำปีงบ (/reports/ideas) — แสดงแค่แผนก ไม่มีชื่อผู้เสนอและเหตุผลที่ไม่ผ่าน (ตกลงกับผู้ใช้ 2569-11-03)
 * ตัวเลขทั้งหมดมาจาก buildIdeaReport() ชุดเดียวกับหน้าจอ
 */
export function buildIdeaReportSpec(input: { fy: number; rows: IdeaReportRow[]; report: IdeaReport; generatedAt?: string; preparedBy?: { name: string } }): ReportSpec {
  const { fy, rows, report: r } = input;
  return {
    title: "รายงานไอเดียปรับปรุงพัฒนาระบบ",
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "ideas",
    preparedBy: input.preparedBy,
    filterSummary: `ปีงบประมาณ ${fy} (${fiscalYearSpan(fy)}) · นับตามวันที่ส่งเรื่อง สถานะ ณ วันที่ออกรายงาน`,
    logo: true,
    kpis: [
      { label: "ส่งเข้ามา", value: `${r.total} ใบ` },
      { label: "ตัดสินแล้ว", value: `${r.decided} ใบ` },
      { label: "ยังเปิดอยู่", value: `${r.open} ใบ` },
      { label: "อัตรายกเป็นโครงการ", value: r.promotionRate == null ? "—" : `${r.promotionRate}%` },
    ],
    callouts: [{ tone: "ok", text: r.promotionRate == null
      ? "ยังไม่มีไอเดียของปีงบนี้ที่ตัดสินแล้ว จึงยังไม่มีอัตรายกเป็นโครงการ"
      : `ยกเป็นโครงการ ${r.promoted} จาก ${r.decided} ใบที่ตัดสินแล้ว (ใบที่ยังพิจารณาหรือพักไว้ไม่นับ) · มีคนกด "เจอปัญหาเดียวกัน" ${r.supportTotal} ครั้ง จาก ${r.supportPeople} คน` }],
    // กราฟที่ไม่มีรายการต้องตัดทิ้ง ห้ามส่ง items: [] (ดูคอมเมนต์ใน buildProgrammerRequestsSpec)
    charts: [
      ...(r.total ? [{ type: "column" as const, heading: "ส่งเข้ารายเดือน", items: FY_MONTHS.map((m, i) => ({ name: TH_MONTHS_SHORT[m - 1], count: r.byMonth[i] })) }] : []),
      ...(r.total ? [{ type: "donut" as const, heading: "สถานะตอนนี้", items: IDEA_STATUS_ORDER.filter((s) => r.byStatus[s]).map((s) => ({ name: IDEA_STATUS_META[s].label, count: r.byStatus[s] })) }] : []),
      ...(r.proposers.length ? [{ type: "ranked" as const, heading: "แผนกที่เสนอ (ใบ)", items: r.proposers.map((p) => ({ name: p.name, count: p.count })), topN: 10 }] : []),
      ...(r.affected.length ? [{ type: "ranked" as const, heading: "แผนกที่เจอปัญหาเดียวกัน (คน)", items: r.affected.map((a) => ({ name: a.name, count: a.people })), topN: 10 }] : []),
    ],
    tables: [
      ...(r.top.length ? [{
        heading: "10 อันดับที่มีคนเจอปัญหาเดียวกันมากที่สุด (เฉพาะใบที่ยังเปิดอยู่)",
        columns: ["อันดับ", "เลขที่", "เรื่อง", "แผนกผู้เสนอ", "สถานะ", "เจอเหมือนกัน"],
        colFlex: [0.7, 1.5, 3.5, 1.8, 1.3, 1.1],
        rows: r.top.map((x, i) => [String(i + 1), x.ideaNo, x.title, x.department ?? NO_DEPT, IDEA_STATUS_META[x.status].label, `${x.supporters.length} คน`]),
      }] : []),
      ...(r.projects.length ? [{
        heading: "โครงการที่มาจากไอเดีย",
        columns: ["โครงการ", "จากไอเดีย", "สถานะ", "%Plan", "%Result"],
        colFlex: [3.5, 1.6, 1.2, 0.9, 0.9],
        rows: r.projects.map((x) => [x.project!.name, x.ideaNo, PROJECT_STATUS[x.project!.status] ?? x.project!.status, `${x.project!.planPct}%`, `${x.project!.resultPct}%`]),
      }] : []),
    ],
    table: rows.length ? {
      heading: `ไอเดียทั้งหมดในปีงบ ${fy} (${rows.length} ใบ)`,
      columns: ["เลขที่", "เรื่อง", "ระบบ", "แผนกผู้เสนอ", "สถานะ", "เจอเหมือนกัน", "วันที่ส่ง"],
      colFlex: [1.5, 3.5, 0.8, 1.8, 1.4, 1.1, 1.1],
      rows: [...rows].sort((a, b) => b.createdDate.localeCompare(a.createdDate)).map((x) => [
        x.ideaNo, x.title, IDEA_SYSTEM_TAG_LABEL[x.systemTag], x.department ?? NO_DEPT, IDEA_STATUS_META[x.status].label, `${x.supporters.length} คน`, shortThaiDate(x.createdDate),
      ]),
    } : undefined,
    appendix: rows.length > 0,
  };
}

/** แถว Excel — ชุดเดียวกับตารางท้ายหน้า (ไม่มีชื่อผู้เสนอ) */
export function ideaReportExcelRows(rows: IdeaReportRow[]): Record<string, unknown>[] {
  return [...rows].sort((a, b) => b.createdDate.localeCompare(a.createdDate)).map((x) => ({
    "เลขที่": x.ideaNo,
    "เรื่อง": x.title,
    "ระบบ": IDEA_SYSTEM_TAG_LABEL[x.systemTag],
    "แผนกผู้เสนอ": x.department ?? NO_DEPT,
    "สถานะ": IDEA_STATUS_META[x.status].label,
    "เผยแพร่": x.published ? "ใช่" : "ไม่",
    "เจอปัญหาเดียวกัน (คน)": x.supporters.length,
    "วันที่ส่ง": x.createdDate,
    "วันที่ตัดสิน": x.decidedDate ?? "",
    "โครงการ": x.project?.name ?? "",
    "สถานะโครงการ": x.project ? PROJECT_STATUS[x.project.status] ?? x.project.status : "",
    "%Result": x.project ? x.project.resultPct : "",
  }));
}
