import "server-only";
import { prisma } from "@/lib/prisma";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { getCachedAlerts } from "@/lib/alerts";
import { todayWorkTotal } from "@/lib/today-total";
import { thTodayDate } from "@/lib/utils";
import { streamBoardHref } from "@/lib/programmer-workflow";
import { isRequestOverdue, REQUEST_CLOCK_STOPPED_STATUSES } from "@/lib/request-overdue";
import { toDesignRow } from "@/lib/design/view";
import { canDecideStep } from "@/lib/access-request-flow";
import { buildAppActor, toDecideStep } from "@/lib/access-request-approvers";
import type { Operator } from "@/lib/actions/_session";
import { buildMyWork, type MyWork, type MyWorkCounts } from "./my-work.pure";

const DAY_MS = 86_400_000;

/**
 * งานที่รอผู้ใช้คนนี้อยู่ — ใช้ในการ์ดต้อนรับหลังล็อกอิน (ดึงครั้งเดียวต่อการล็อกอิน ไม่แคช เพราะผูกกับตัวบุคคล)
 *
 * นับเฉพาะงานที่ระบบผูกกับ "คนนี้" ได้จริง และตัดสินเกินกำหนดด้วยกติกาตัวเดียวกับหน้าของโมดูลนั้น:
 *   - คำร้อง: `assignedToEmail` = อีเมลบัญชี (AppUser.email) · ไม่รวมใบที่นาฬิกาหยุดแล้ว (ส่งต่อ/รอทดสอบ) · เกินกำหนดจาก isRequestOverdue
 *   - งานกราฟิก: `assignedToEmail` · เกินกำหนดและวันที่เหลือจาก toDesignRow (design/view.ts)
 *   - งาน PM: `assignedToId` = พนักงานที่ผูกกับบัญชี (AppUser.employeeId ไม่ใช่เทียบอีเมลกับ Employee.email ซึ่งสะกดต่างกันได้)
 *     นับเฉพาะเลยกำหนด + ถึงกำหนดภายใน 7 วัน — แผน PM ทั้งปีไม่ใช่ "งานค้าง"
 *   - ใบขอสิทธิ์: ใบที่ขั้นปัจจุบันผู้ใช้กดอนุมัติได้จริง ตัดสินด้วย canDecideStep ตัวเดียวกับตอนกดอนุมัติ
 *   - คำขอแก้โครงการ: เฉพาะผู้มีสิทธิ์ budget:approve (ระบบไม่ได้ระบุผู้อนุมัติเป็นรายคน)
 * ใบซ่อมไม่อยู่ในรายการ: ไม่มีช่องผู้รับผิดชอบที่ผูกกับบัญชี (มีแค่ชื่อช่างที่พิมพ์เอง) — ผู้ใช้รับทราบ 2569-10-07
 * ยอด "งานประจำวันของทีม" มาจากแคชของหน้า /today (ช้าได้ถึง 2 นาที)
 */
export async function loadMyWork(op: Pick<Operator, "email" | "isActive" | "isSystemAdmin" | "roleIds">): Promise<MyWork> {
  if (!op.email || !op.isActive) return buildMyWork({ requests: [], pm: { late: 0, today: 0, soon: 0 }, design: { open: 0, late: 0, nearestDays: null }, approvals: { access: 0, change: 0 } }, 0);
  const email = op.email;
  const nowDate = new Date();
  const now = nowDate.getTime();
  const todayStart = thTodayDate(nowDate);
  const soonEnd = new Date(todayStart.getTime() + 7 * DAY_MS);

  const [cfg, bh, actor, alerts] = await Promise.all([getTicketConfig(), loadBusinessHours(), buildAppActor(op), getCachedAlerts()]);

  const [requestRows, designRows, pmRows, accessRows, deptHeads, changeCount] = await Promise.all([
    prisma.repairRequest.findMany({
      where: { deletedAt: null, assignedToEmail: email, status: { notIn: ["closed", "on_hold"] } },
      select: {
        status: true, priority: true, createdAt: true, respondedAt: true,
        stream: { select: { code: true, name: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
    }),
    prisma.designRequest.findMany({
      where: { deletedAt: null, assignedToEmail: email, status: { notIn: ["delivered", "cancelled"] } },
      select: {
        id: true, requestNo: true, title: true, workType: true, requesterName: true, status: true, assignedToEmail: true,
        requestedDueDate: true, committedDueDate: true, createdAt: true, acceptedAt: true, deliveredAt: true, closedAt: true,
        department: { select: { name: true } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
    }),
    actor.employeeId == null
      ? Promise.resolve([])
      : prisma.pmSchedule.findMany({
          where: { deletedAt: null, assignedToId: actor.employeeId, status: { not: "done" }, dueDate: { lte: soonEnd } },
          select: { dueDate: true },
        }),
    prisma.accessRequest.findMany({
      where: { status: "pending", deletedAt: null },
      select: {
        status: true, supervisorEmployeeId: true, departmentId: true,
        steps: {
          orderBy: { stepNo: "asc" },
          select: { stepNo: true, decision: true, approverKind: true, capability: true, mode: true, allowMagicLink: true, appUserId: true, employeeId: true },
        },
      },
    }),
    prisma.department.findMany({ select: { id: true, headEmployeeId: true } }),
    actor.caps.has("budget:approve")
      ? prisma.budgetProjectChangeRequest.count({ where: { status: "pending", project: { deletedAt: null } } })
      : Promise.resolve(0),
  ]);

  // คำร้อง แยกตามช่องรับงาน
  const byStream = new Map<string, MyWorkCounts["requests"][number]>();
  for (const r of requestRows) {
    if (REQUEST_CLOCK_STOPPED_STATUSES.has(r.status)) continue;
    const s = byStream.get(r.stream.code) ?? { code: r.stream.code, name: r.stream.name, href: streamBoardHref(r.stream.code), open: 0, late: 0 };
    s.open++;
    if (isRequestOverdue({ ...r, finishedAt: null }, { cfg, bh: bh.config, now })) s.late++;
    byStream.set(r.stream.code, s);
  }

  // งานกราฟิก
  const design: MyWorkCounts["design"] = { open: 0, late: 0, nearestDays: null };
  for (const d of designRows) {
    const row = toDesignRow(d, { now: nowDate, cfg: bh.config });
    design.open++;
    if (row.late) design.late++;
    if (row.daysLeft !== null && (design.nearestDays === null || row.daysLeft < design.nearestDays)) design.nearestDays = row.daysLeft;
  }

  // งาน PM (dueDate เป็น @db.Date = เที่ยงคืน UTC ของวันนั้น เทียบกับ thTodayDate ได้ตรง ๆ)
  const pm: MyWorkCounts["pm"] = { late: 0, today: 0, soon: 0 };
  for (const p of pmRows) {
    const t = p.dueDate.getTime();
    if (t < todayStart.getTime()) pm.late++;
    else if (t === todayStart.getTime()) pm.today++;
    else pm.soon++;
  }

  // ใบขอสิทธิ์ที่ขั้นปัจจุบันเป็นของผู้ใช้
  const headMap = new Map(deptHeads.map((d) => [d.id, d.headEmployeeId]));
  let access = 0;
  for (const r of accessRows) {
    const steps = await Promise.all(r.steps.map((s) => toDecideStep(s, r, headMap)));
    const i = steps.findIndex((s) => s.decision === "pending");
    if (i < 0) continue;
    if (canDecideStep({ step: steps[i], priorSteps: steps.slice(0, i), requestStatus: r.status, approve: true, actor }).ok) access++;
  }

  return buildMyWork({ requests: [...byStream.values()], pm, design, approvals: { access, change: changeCount } }, todayWorkTotal(alerts));
}
