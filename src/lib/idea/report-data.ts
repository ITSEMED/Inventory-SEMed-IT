import "server-only";
import { prisma } from "@/lib/prisma";
import { projectProgress } from "@/lib/budget-project-progress";
import { beToCe } from "@/lib/utils/project-weeks";
import { currentFiscalYearBE, todayISOInThailand } from "@/lib/utils";
import { fiscalYearOf, fiscalYearRange, type IdeaReportRow } from "@/lib/idea/report.pure";

/**
 * ดึงไอเดียของปีงบหนึ่งสำหรับรายงาน/โหมดนำเสนอ (นับตามวันที่ส่งเรื่อง สถานะ ณ ตอนนี้ — CONTEXT.md "Idea fiscal year")
 * ไม่เช็คสิทธิ์เอง — หน้าที่เรียกต้องผ่าน viewGate("idea:view") ก่อน · คืน JSON ล้วน
 */
export async function loadIdeaReportRows(fyBE: number, now: Date = new Date()): Promise<IdeaReportRow[]> {
  const { from, to } = fiscalYearRange(fyBE);
  const ideas = await prisma.improvementIdea.findMany({
    where: { deletedAt: null, createdAt: { gte: new Date(`${from}T00:00:00+07:00`), lt: new Date(`${to}T00:00:00+07:00`) } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, ideaNo: true, title: true, systemTag: true, status: true, published: true, description: true, frequency: true, workaround: true,
      createdAt: true, rejectedAt: true, promotedAt: true,
      department: { select: { name: true } },
      supporters: { select: { employeeId: true, employee: { select: { department: { select: { name: true } } } } } },
      project: {
        select: {
          id: true, name: true, status: true, startDate: true, endDate: true, progress: true, fiscalYearBE: true, deletedAt: true,
          activities: { select: { id: true, name: true, startDate: true, targetDate: true, weeks: { select: { slot: true } } } },
        },
      },
    },
  });
  return ideas.map((i) => {
    const decided = i.status === "promoted" ? i.promotedAt : i.status === "rejected" ? i.rejectedAt : null;
    const p = i.project && !i.project.deletedAt ? i.project : null;
    // %Result/%Plan มาจากสูตรกลางของหมวดงบเท่านั้น (CLAUDE.md "โมดูลอื่น" — ห้ามคิดเอง)
    const progress = p
      ? projectProgress({
          startDate: p.startDate.toISOString(), endDate: p.endDate.toISOString(), manualProgress: p.progress,
          activities: p.activities.map((a) => ({ id: a.id, name: a.name, startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(), actualSlots: a.weeks.map((w) => w.slot) })),
          yearCe: beToCe(p.fiscalYearBE), now,
        })
      : null;
    return {
      id: i.id, ideaNo: i.ideaNo, title: i.title, systemTag: i.systemTag, department: i.department?.name ?? null,
      status: i.status, published: i.published, description: i.description, frequency: i.frequency, workaround: i.workaround,
      createdDate: todayISOInThailand(i.createdAt),
      decidedDate: decided ? todayISOInThailand(decided) : null,
      supporters: i.supporters.map((s) => ({ employeeId: s.employeeId, department: s.employee.department?.name ?? null })),
      project: p && progress ? { id: p.id, name: p.name, status: p.status, resultPct: progress.resultPct, planPct: progress.planPct } : null,
    };
  });
}

/** ปีงบที่เลือกได้: ตั้งแต่ปีงบของไอเดียใบแรก ถึงปีงบปัจจุบัน (ล่าสุดก่อน) */
export async function listIdeaFiscalYears(now: Date = new Date()): Promise<number[]> {
  const first = await prisma.improvementIdea.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  const cur = currentFiscalYearBE(now);
  const start = first ? Math.min(cur, fiscalYearOf(todayISOInThailand(first.createdAt))) : cur;
  return Array.from({ length: cur - start + 1 }, (_, k) => cur - k);
}
