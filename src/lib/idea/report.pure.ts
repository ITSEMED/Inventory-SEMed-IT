import type { BudgetProjectStatus, IdeaStatus, IdeaSystemTag } from "@prisma/client";
import { IDEA_STATUS_META, IDEA_STATUS_ORDER } from "@/lib/idea/status";

/**
 * ตรรกะล้วนของรายงานไอเดีย (/reports/ideas) และโหมดนำเสนอ (/reports/ideas/present) — แหล่งเดียวของทุกตัวเลข
 * นิยามใน CONTEXT.md: "Idea fiscal year" (นับตามวันที่ส่งเรื่อง สถานะตอนนี้) · "Promotion rate" (promoted ÷ (promoted + rejected), ตัวหาร 0 = null)
 * ค่าเข้า/ออกเป็น JSON ล้วน (วันที่เป็นข้อความ) เพราะส่งต่อลง client
 */

export type IdeaReportProject = {
  id: number;
  name: string;
  status: BudgetProjectStatus;
  /** จาก projectProgress() (src/lib/budget-project-progress.ts) — ห้ามคิดเองที่อื่น */
  resultPct: number;
  planPct: number;
};

export type IdeaReportRow = {
  id: number;
  ideaNo: string;
  title: string;
  systemTag: IdeaSystemTag;
  department: string | null;
  status: IdeaStatus;
  published: boolean;
  description: string;
  frequency: string | null;
  workaround: string | null;
  /** วันที่ส่งเรื่องตามปฏิทินไทย yyyy-mm-dd */
  createdDate: string;
  /** วันที่ตัดสิน (ไม่ผ่าน/ยกเป็นโครงการ) ตามปฏิทินไทย yyyy-mm-dd */
  decidedDate: string | null;
  /** แผนก "ปัจจุบัน" ของพนักงานที่กดเจอเหมือนกัน (ตกลงกับผู้ใช้ 2569-11-03) */
  supporters: { employeeId: number; department: string | null }[];
  project: IdeaReportProject | null;
};

/** ป้ายแผนกเมื่อไม่ระบุ */
export const NO_DEPT = "ไม่ระบุแผนก";
/** เดือนของปีงบเรียงตามลำดับ ต.ค. → ก.ย. */
export const FY_MONTHS = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const OPEN_STATUSES: readonly IdeaStatus[] = ["new", "reviewing", "parked"];

/** ปีงบ (พ.ศ.) ของวันที่ yyyy-mm-dd — เริ่ม 1 ต.ค. เหมือน currentFiscalYearBE() */
export function fiscalYearOf(date: string): number {
  const [y, m] = date.split("-").map(Number);
  return (m >= 10 ? y + 1 : y) + 543;
}

/** ช่วงวันของปีงบ (พ.ศ.) เป็น yyyy-mm-dd ตามปฏิทินไทย: [from, to) */
export function fiscalYearRange(fyBE: number): { from: string; to: string } {
  const ce = fyBE - 543;
  return { from: `${ce - 1}-10-01`, to: `${ce}-10-01` };
}

/** จำนวนเดือนของปีงบที่เริ่มแล้ว ณ วันนี้ (0–12) — เดือนที่ยังไม่ถึงแสดงเป็นเส้นประ */
export function monthsStarted(fyBE: number, today: string): number {
  const fyNow = fiscalYearOf(today);
  if (fyBE < fyNow) return 12;
  if (fyBE > fyNow) return 0;
  const m = Number(today.slice(5, 7));
  return FY_MONTHS.indexOf(m as (typeof FY_MONTHS)[number]) + 1;
}

export const monthOf = (date: string) => Number(date.slice(5, 7));

export type CountRow = { name: string; count: number };
export type AffectedRow = { name: string; people: number; ideas: number };

export type IdeaReport = {
  total: number;
  open: number;
  decided: number;
  promoted: number;
  rejected: number;
  /** % ปัดเศษ · null = ยังไม่มีใบที่ตัดสิน */
  promotionRate: number | null;
  byStatus: Record<IdeaStatus, number>;
  /** 12 ช่องตามลำดับ FY_MONTHS */
  byMonth: number[];
  byTag: Record<IdeaSystemTag, number>;
  proposers: CountRow[];
  affected: AffectedRow[];
  /** จำนวนครั้งที่กด "เจอเหมือนกัน" รวม (คนเดียวกดหลายใบนับทุกใบ) */
  supportTotal: number;
  /** จำนวนคนไม่ซ้ำที่กด "เจอเหมือนกัน" */
  supportPeople: number;
  /** 10 อันดับ — เฉพาะใบที่ยังเปิดอยู่และมีคนกด (ทั้งชีวิตของใบ ไม่ใช่เฉพาะในปีงบ) */
  top: IdeaReportRow[];
  projects: IdeaReportRow[];
};

const byThai = (a: string, b: string) => a.localeCompare(b, "th");

export function rankTop(rows: IdeaReportRow[], n = 10): IdeaReportRow[] {
  return rows
    .filter((r) => OPEN_STATUSES.includes(r.status) && r.supporters.length > 0)
    .sort((a, b) => b.supporters.length - a.supporters.length || a.createdDate.localeCompare(b.createdDate) || a.id - b.id)
    .slice(0, n);
}

export function buildIdeaReport(rows: IdeaReportRow[]): IdeaReport {
  const byStatus = Object.fromEntries(IDEA_STATUS_ORDER.map((s) => [s, 0])) as Record<IdeaStatus, number>;
  const byTag: Record<IdeaSystemTag, number> = { his: 0, crm: 0, other: 0 };
  const byMonth = FY_MONTHS.map(() => 0);
  const prop = new Map<string, number>();
  const aff = new Map<string, { people: Set<number>; ideas: Set<number> }>();
  const people = new Set<number>();
  let supportTotal = 0;
  for (const r of rows) {
    byStatus[r.status]++;
    byTag[r.systemTag]++;
    byMonth[FY_MONTHS.indexOf(monthOf(r.createdDate) as (typeof FY_MONTHS)[number])]++;
    const d = r.department ?? NO_DEPT;
    prop.set(d, (prop.get(d) ?? 0) + 1);
    for (const s of r.supporters) {
      supportTotal++;
      people.add(s.employeeId);
      const k = s.department ?? NO_DEPT;
      const e = aff.get(k) ?? { people: new Set<number>(), ideas: new Set<number>() };
      e.people.add(s.employeeId);
      e.ideas.add(r.id);
      aff.set(k, e);
    }
  }
  const promoted = byStatus.promoted, rejected = byStatus.rejected, decided = promoted + rejected;
  return {
    total: rows.length,
    open: rows.length - decided,
    decided,
    promoted,
    rejected,
    promotionRate: decided ? Math.round((promoted / decided) * 100) : null,
    byStatus,
    byMonth,
    byTag,
    proposers: [...prop].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || byThai(a.name, b.name)),
    affected: [...aff].map(([name, e]) => ({ name, people: e.people.size, ideas: e.ideas.size })).sort((a, b) => b.people - a.people || byThai(a.name, b.name)),
    supportTotal,
    supportPeople: people.size,
    top: rankTop(rows),
    projects: rows.filter((r) => r.project).sort((a, b) => a.createdDate.localeCompare(b.createdDate) || a.id - b.id),
  };
}

/* ───── โหมดนำเสนอ: ผู้ชม 2 แบบ (ตกลงกับผู้ใช้ 2569-11-04) ─────
 * staff (ค่าเริ่มต้น) — ตัวเลขนับทุกใบ แต่ชื่อเรื่อง/รายละเอียดโชว์เฉพาะใบที่เผยแพร่แล้ว · "ไม่ผ่าน" รวมเป็น "ปิดเรื่อง" · ไม่มีอัตรายกเป็นโครงการ
 * exec — โชว์ทุกใบ แยก "ไม่ผ่าน" มีอัตรายกเป็นโครงการ
 * ทั้งสองแบบไม่มีชื่อผู้เสนอและเหตุผลที่ไม่ผ่าน */
export type Audience = "staff" | "exec";
export type PresentStatus = IdeaStatus | "closed";

export const PRESENT_STATUS_LABEL: Record<PresentStatus, string> = {
  ...(Object.fromEntries(IDEA_STATUS_ORDER.map((s) => [s, IDEA_STATUS_META[s].label])) as Record<IdeaStatus, string>),
  closed: "ปิดเรื่อง",
};

export const presentStatus = (s: IdeaStatus, aud: Audience): PresentStatus => (aud === "staff" && s === "rejected" ? "closed" : s);
export const presentStatuses = (aud: Audience): PresentStatus[] => IDEA_STATUS_ORDER.map((s) => presentStatus(s, aud));
/** ชื่อเรื่องและรายละเอียดโชว์บนจอได้ไหม — ใบที่ไม่ผ่านเผยแพร่ไม่ได้อยู่แล้ว (published=false เสมอ) */
export const canShow = (r: IdeaReportRow, aud: Audience) => aud === "exec" || r.published;

export type Featured = { row: IdeaReportRow; reason: "top" | "promoted"; rank: number | null };

/** ไอเดียเด่นใบละหน้า: 5 ใบแรกของ 10 อันดับ + ทุกใบที่ยกเป็นโครงการ (ไม่ซ้ำ) — โหมดพนักงานข้ามใบที่ยังไม่เผยแพร่ */
export function featuredIdeas(report: IdeaReport, rows: IdeaReportRow[], aud: Audience): Featured[] {
  const out: Featured[] = report.top.slice(0, 5).map((row, i) => ({ row, reason: "top" as const, rank: i + 1 }));
  for (const row of rows) if (row.status === "promoted" && !out.some((f) => f.row.id === row.id)) out.push({ row, reason: "promoted", rank: null });
  return out.filter((f) => canShow(f.row, aud));
}

/** ตัวกรองของแผงเจาะดู — คีย์เป็นข้อความเพื่อใส่ใน data-* ได้ */
export type Drill =
  | { k: "all" }
  | { k: "decided" }
  | { k: "status"; s: PresentStatus }
  | { k: "month"; m: number }
  | { k: "tagStatus"; t: IdeaSystemTag; s: PresentStatus }
  | { k: "dept"; d: string };

export function drillRows(rows: IdeaReportRow[], f: Drill, aud: Audience): IdeaReportRow[] {
  const pick = (r: IdeaReportRow) => {
    switch (f.k) {
      case "all": return true;
      case "decided": return r.status === "promoted" || r.status === "rejected";
      case "status": return presentStatus(r.status, aud) === f.s;
      case "month": return monthOf(r.createdDate) === f.m;
      case "tagStatus": return r.systemTag === f.t && presentStatus(r.status, aud) === f.s;
      case "dept": return (r.department ?? NO_DEPT) === f.d || r.supporters.some((s) => (s.department ?? NO_DEPT) === f.d);
    }
  };
  return rows.filter(pick).sort((a, b) => b.supporters.length - a.supporters.length || b.createdDate.localeCompare(a.createdDate));
}

/** แผนกรวมสองฝั่ง (เสนอ + เจอเหมือนกัน "ครั้ง") สำหรับกราฟผีเสื้อ — เรียงตามผลรวม */
export function deptButterfly(rows: IdeaReportRow[]): { name: string; proposed: number; supports: number }[] {
  const m = new Map<string, { proposed: number; supports: number }>();
  const get = (k: string) => m.get(k) ?? (m.set(k, { proposed: 0, supports: 0 }), m.get(k)!);
  for (const r of rows) {
    get(r.department ?? NO_DEPT).proposed++;
    for (const s of r.supporters) get(s.department ?? NO_DEPT).supports++;
  }
  return [...m].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.proposed + b.supports - (a.proposed + a.supports) || byThai(a.name, b.name));
}

/** ยอดสะสมรายเดือน */
export const cumulative = (xs: number[]) => { let c = 0; return xs.map((x) => (c += x)); };

export const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** yyyy-mm-dd → "3 พ.ย. 69" */
export function shortThaiDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${TH_MONTHS_SHORT[m - 1]} ${String(y + 543).slice(2)}`;
}
/** ป้ายช่วงปีงบ "1 ต.ค. 2568 – 30 ก.ย. 2569" */
export const fiscalYearSpan = (fyBE: number) => `1 ต.ค. ${fyBE - 1} – 30 ก.ย. ${fyBE}`;
