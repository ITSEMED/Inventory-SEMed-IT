import "server-only";

import { prisma } from "@/lib/prisma";
import { pushLine, type LineMessage } from "@/lib/notify";
import { getAppSettings } from "@/lib/actions/app-settings";
import { generateAccessApprovalToken, hashAccessToken } from "@/lib/access-request-token-server";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { businessMinutesBetween, thDateKey, type BusinessHoursConfig } from "@/lib/business-hours";
import { TH_TIME_ZONE } from "@/lib/utils";
import {
  APPROVAL_ROLE_TH, approvalChain, changeClashes, dropRepeatApprovers, isLevel, type ApprovalRole, type ChangeResult, type ChangeStatus, type ChangeType,
  type Decision, type Level,
} from "@/lib/changes";

/**
 * ชั้น IO ของโมดูลการเปลี่ยนแปลงระบบ — โหลดข้อมูลหน้า · สร้างขั้นอนุมัติ · ส่งการ์ด LINE
 * สูตร (ความเสี่ยง/สายอนุมัติ/สถานะ) อยู่ที่ lib/changes.ts · action อยู่ที่ actions/changes.ts
 * ไม่ผ่าน unstable_cache: ข้อมูลผูกกับคนที่เปิด (ขั้นที่รอฉัน) และเปลี่ยนบ่อยระหว่างวันลงมือ
 */

/** ผู้อนุมัติขั้นหัวหน้า IT และผู้อำนวยการ (Employee.id) — ตั้งที่ปุ่ม "ตั้งค่าสายอนุมัติ" ในหน้า /changes */
export const CHANGE_APPROVER_KEYS = { itHead: "change_approver_it_head", director: "change_approver_director" } as const;
export const CHANGE_TOKEN_TTL_DAYS = 7;

export async function loadChangeApprovers(): Promise<{ itHeadEmployeeId: number | null; directorEmployeeId: number | null }> {
  const s = await getAppSettings([CHANGE_APPROVER_KEYS.itHead, CHANGE_APPROVER_KEYS.director]);
  const num = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);
  return { itHeadEmployeeId: num(s[CHANGE_APPROVER_KEYS.itHead]), directorEmployeeId: num(s[CHANGE_APPROVER_KEYS.director]) };
}

/** แถวขั้นอนุมัติที่จะสร้างตอนส่งขออนุมัติ — คนอนุมัติแต่ละขั้นถูก "ถ่ายสำเนา" ไว้ ณ ตอนส่ง แก้ค่าตั้งทีหลังไม่กระทบใบเดิม */
export async function buildApprovalRows(input: { type: ChangeType; risk: Level; system: { name: string; ownerEmployeeId: number | null } }) {
  const approvers = await loadChangeApprovers();
  const chain = approvalChain(input.type, input.risk, input.system.ownerEmployeeId != null);
  const who: Record<ApprovalRole, number | null> = {
    it_head: approvers.itHeadEmployeeId, owner: input.system.ownerEmployeeId, director: approvers.directorEmployeeId,
  };
  const rows = chain.map((s) => ({
    role: s.role,
    label: s.role === "owner" ? `เจ้าของระบบ ${input.system.name}` : APPROVAL_ROLE_TH[s.role],
    approverEmployeeId: who[s.role],
    retroactive: s.retroactive,
  }));
  return dropRepeatApprovers(rows).map((r, i) => ({ stepNo: i + 1, ...r }));
}

export function changeApprovalUrl(rawToken: string): string {
  return `${(process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "")}/approve-change/${rawToken}`;
}

/**
 * ออกโทเคนใหม่ให้ขั้นที่ถึงคิว แล้วส่งการ์ด LINE ถ้าผู้อนุมัติผูก LINE ไว้ — เรียกหลังส่งใบ/หลังขั้นก่อนหน้าอนุมัติ
 * fire-and-forget โดยเจตนา: ห้ามทำให้การบันทึกหลักล้มเพราะ LINE ส่งไม่ออก (ผลการส่งดูที่ NotifyLog)
 * ปุ่มอนุมัติในการ์ด = postback "chg-approve:<token>" (api/line-webhook) · ไม่อนุมัติต้องกรอกเหตุผล → ตอบลิงก์กลับไป
 */
export async function sendLineForActiveChangeStep(changeId: number): Promise<void> {
  try {
    const c = await prisma.systemChange.findUnique({
      where: { id: changeId },
      include: { system: { select: { name: true } }, approvals: { orderBy: { stepNo: "asc" } } },
    });
    if (!c) return;
    const step = c.approvals.find((a) => a.decision === "pending");
    if (!step || c.approvals.some((a) => a.stepNo < step.stepNo && a.decision !== "approved")) return;
    if (!step.approverEmployeeId) return;
    const emp = await prisma.employee.findUnique({
      where: { id: step.approverEmployeeId },
      select: { lineUserId: true, appUser: { select: { lineUserId: true, email: true } } },
    });
    if (isSameEmail(emp?.appUser?.email, c.implementerEmail)) return;
    const lineUserId = emp?.lineUserId ?? emp?.appUser?.lineUserId ?? null;
    if (!lineUserId) return;

    const raw = generateAccessApprovalToken();
    await prisma.systemChangeApproval.update({
      where: { id: step.id },
      data: { tokenHash: hashAccessToken(raw), tokenExpiresAt: new Date(Date.now() + CHANGE_TOKEN_TTL_DAYS * 86400000) },
    });
    const when = `${fmtThDate(c.plannedStart)} ${fmtThTime(c.plannedStart)} น.`;
    const message: LineMessage = {
      type: "flex",
      altText: `${c.changeNo} ${c.title} — รอคุณ${step.retroactive ? "อนุมัติย้อนหลัง" : "อนุมัติ"}`,
      contents: {
        type: "bubble",
        header: { type: "box", layout: "vertical", backgroundColor: "#1f4fd1", paddingAll: "16px",
          contents: [{ type: "text", text: `ขอเปลี่ยนแปลงระบบ ${c.system.name}`, color: "#ffffff", weight: "bold", size: "sm" }] },
        body: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "16px", contents: [
          { type: "text", text: c.changeNo, size: "xs", color: "#8a8a8a" },
          { type: "text", text: c.title, weight: "bold", size: "lg", wrap: true },
          { type: "text", text: `ลงมือ ${when} · ระบบหยุด ${c.downtimeMinutes ? `${c.downtimeMinutes} นาที` : "ไม่หยุด"}`, size: "sm", color: "#555555", wrap: true },
          { type: "text", text: `ผู้ลงมือ ${c.implementerName}`, size: "sm", color: "#555555", wrap: true },
          { type: "separator", margin: "md" },
          { type: "text", text: `ขั้น ${step.stepNo}: ${step.label}${step.retroactive ? " (ย้อนหลัง)" : ""}`, size: "xs", color: "#8a8a8a", margin: "md" },
        ] },
        footer: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "12px", contents: [
          { type: "button", style: "primary", color: "#1f4fd1", action: { type: "postback", label: "อนุมัติ", data: `chg-approve:${raw}`, displayText: "อนุมัติ" } },
          { type: "button", style: "secondary", action: { type: "uri", label: "ดูรายละเอียด / ไม่อนุมัติ", uri: changeApprovalUrl(raw) } },
        ] },
      },
    };
    await pushLine(lineUserId, [message]);
  } catch {
    // fire-and-forget — ดูผลที่ NotifyLog (channel "line")
  }
}

// ───────── จัดรูปวันที่ตามเวลาไทย (Vercel เป็น UTC) ─────────
const WD = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_OFFSET_MS = 7 * 3600000;
const thd = (d: Date) => new Date(d.getTime() + TH_OFFSET_MS);
export function fmtThDate(d: Date): string {
  const t = thd(d);
  return `${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${String(t.getUTCFullYear() + 543).slice(2)}`;
}
export function fmtThTime(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}
const fmtDT = (d: Date | null) => (d ? `${fmtThDate(d)} ${fmtThTime(d)} น.` : null);

// ───────── ข้อมูลหน้า ─────────
export type ChangeStepRow = {
  id: number; stepNo: number; role: ApprovalRole; label: string; retroactive: boolean; decision: Decision;
  approverEmployeeId: number | null; approverName: string | null; approverHasLine: boolean;
  /** ผู้อนุมัติของขั้นนี้คือผู้ลงมือเอง (เทียบอีเมลบัญชี) — ผู้ดูแลระบบอนุมัติแทน (canDecideChange) */
  approverIsImplementer: boolean;
  decidedAtLabel: string | null; decidedByName: string | null; decidedVia: string | null; note: string | null;
};
export type ChangeRow = {
  id: number; changeNo: string; title: string; systemId: number; systemName: string;
  changeType: ChangeType; impact: Level; likelihood: Level; riskLevel: Level;
  reason: string; plan: string; testPlan: string; rollbackPlan: string; rollbackMinutes: number;
  plannedStartIso: string; plannedMs: number; dayKey: string; dateLabel: string; timeRange: string;
  plannedMinutes: number; downtimeMinutes: number; inBusinessHours: boolean; userNotice: string | null;
  implementerEmail: string; implementerName: string;
  status: ChangeStatus; result: ChangeResult | null;
  startedAtIso: string | null; startedLabel: string | null; endedAtIso: string | null; endedLabel: string | null;
  actualDowntimeMinutes: number | null; resultNote: string | null; cancelReason: string | null;
  sourceRequest: { id: number; requestNo: string } | null;
  incident: { id: number; title: string } | null;
  rcaCase: { id: number; caseNo: string; title: string } | null;
  submittedLabel: string | null; createdByEmail: string | null; createdLabel: string;
  steps: ChangeStepRow[];
  /** id ของงานอื่นในระบบเดียวกันวันเดียวกัน */
  clashWith: number[];
};
export type ChangeSystemRow = { id: number; code: string; name: string; description: string | null; ownerEmployeeId: number | null; ownerName: string | null; sortOrder: number; isActive: boolean };
export type ScheduleDay = { key: string; weekday: string; day: number; month: string; isToday: boolean; off: boolean; holiday: string | null };
export type PersonOption = { id: number; name: string; hasLine: boolean };

const CHANGE_INCLUDE = {
  system: { select: { name: true } },
  sourceRequest: { select: { id: true, requestNo: true } },
  incident: { select: { id: true, title: true } },
  rcaCase: { select: { id: true, caseNo: true, title: true } },
  approvals: { orderBy: { stepNo: "asc" as const }, include: { approver: { select: { fullName: true, nickname: true, lineUserId: true, appUser: { select: { lineUserId: true, email: true } } } } } },
} as const;
type LoadedChange = NonNullable<Awaited<ReturnType<typeof loadOne>>>;
const loadOne = (where: { id?: number; changeNo?: string }) => prisma.systemChange.findFirst({ where, include: CHANGE_INCLUDE });

const level = (n: number): Level => (isLevel(n) ? n : 1);
export const isSameEmail = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const personName = (e: { fullName: string; nickname: string | null }) => (e.nickname ? `${e.fullName} (${e.nickname})` : e.fullName);

function toRow(c: LoadedChange, cfg: BusinessHoursConfig): Omit<ChangeRow, "clashWith"> {
  const end = new Date(c.plannedStart.getTime() + c.plannedMinutes * 60000);
  const downEnd = new Date(c.plannedStart.getTime() + c.downtimeMinutes * 60000);
  return {
    id: c.id, changeNo: c.changeNo, title: c.title, systemId: c.systemId, systemName: c.system.name,
    changeType: c.changeType as ChangeType, impact: level(c.impact), likelihood: level(c.likelihood), riskLevel: level(c.riskLevel),
    reason: c.reason, plan: c.plan, testPlan: c.testPlan, rollbackPlan: c.rollbackPlan, rollbackMinutes: c.rollbackMinutes,
    plannedStartIso: c.plannedStart.toISOString(), plannedMs: c.plannedStart.getTime(), dayKey: thDateKey(c.plannedStart),
    dateLabel: fmtThDate(c.plannedStart), timeRange: `${fmtThTime(c.plannedStart)}–${fmtThTime(end)}`,
    plannedMinutes: c.plannedMinutes, downtimeMinutes: c.downtimeMinutes,
    // ระบบหยุดคาบเวลาทำการ (รวมวันหยุดองค์กร) — ใช้นาฬิกาเวลาทำการตัวกลาง ไม่คิดเอง
    inBusinessHours: c.downtimeMinutes > 0 && businessMinutesBetween(c.plannedStart, downEnd, cfg) > 0,
    userNotice: c.userNotice, implementerEmail: c.implementerEmail, implementerName: c.implementerName,
    status: c.status as ChangeStatus, result: (c.result as ChangeResult | null) ?? null,
    startedAtIso: c.startedAt?.toISOString() ?? null, startedLabel: fmtDT(c.startedAt),
    endedAtIso: c.endedAt?.toISOString() ?? null, endedLabel: fmtDT(c.endedAt),
    actualDowntimeMinutes: c.actualDowntimeMinutes, resultNote: c.resultNote, cancelReason: c.cancelReason,
    sourceRequest: c.sourceRequest, incident: c.incident, rcaCase: c.rcaCase,
    submittedLabel: fmtDT(c.submittedAt), createdByEmail: c.createdByEmail, createdLabel: fmtDT(c.createdAt)!,
    steps: c.approvals.map((a) => ({
      id: a.id, stepNo: a.stepNo, role: a.role as ApprovalRole, label: a.label, retroactive: a.retroactive, decision: a.decision as Decision,
      approverEmployeeId: a.approverEmployeeId, approverName: a.approver ? personName(a.approver) : null,
      approverHasLine: !!(a.approver?.lineUserId ?? a.approver?.appUser?.lineUserId),
      approverIsImplementer: isSameEmail(a.approver?.appUser?.email, c.implementerEmail),
      decidedAtLabel: fmtDT(a.decidedAt), decidedByName: a.decidedByName, decidedVia: a.decidedVia, note: a.note,
    })),
  };
}

/** ตัวตนของคนที่เปิดหน้า สำหรับหาว่า "ขั้นไหนรอฉัน" — ตรวจซ้ำฝั่ง server ทุกครั้งที่กดตัดสิน */
export async function loadChangeViewer(email: string | null) {
  if (!email) return { email: null, employeeId: null };
  const u = await prisma.appUser.findUnique({ where: { email }, select: { employeeId: true } });
  return { email, employeeId: u?.employeeId ?? null };
}

const SCHEDULE_DAYS = 14;
const LIST_CAP = 500;

export async function loadChangesPage(now: Date) {
  const bh = await loadBusinessHours([now.getFullYear(), now.getFullYear() + 1]);
  const [changes, systems, holidays] = await Promise.all([
    prisma.systemChange.findMany({ include: CHANGE_INCLUDE, orderBy: { plannedStart: "desc" }, take: LIST_CAP }),
    loadChangeSystems(),
    prisma.orgHoliday.findMany({ where: { date: { gte: new Date(now.getTime() - 86400000), lte: new Date(now.getTime() + (SCHEDULE_DAYS + 1) * 86400000) } }, select: { date: true, name: true } }),
  ]);
  const base = changes.map((c) => toRow(c, bh.config));
  const clashes = changeClashes(base);
  const rows: ChangeRow[] = base.map((r) => ({ ...r, clashWith: clashes.get(r.id) ?? [] }));

  const holidayByKey = new Map(holidays.map((h) => [thDateKey(h.date), h.name]));
  const todayKey = thDateKey(now);
  const days: ScheduleDay[] = Array.from({ length: SCHEDULE_DAYS }, (_, i) => {
    const d = new Date(now.getTime() + i * 86400000);
    const t = thd(d);
    const key = thDateKey(d);
    return {
      key, weekday: WD[t.getUTCDay()], day: t.getUTCDate(), month: MON[t.getUTCMonth()], isToday: key === todayKey,
      off: !bh.config.workdays.includes(t.getUTCDay()) || bh.config.holidays.has(key), holiday: holidayByKey.get(key) ?? null,
    };
  });
  const bhText = describeBusinessHours(bh.config);
  return { rows, systems, days, capped: changes.length >= LIST_CAP ? LIST_CAP : null, businessHoursText: bhText };
}

export async function loadChangeDetail(changeNo: string) {
  const c = await loadOne({ changeNo });
  if (!c) return null;
  const bh = await loadBusinessHours([c.plannedStart.getFullYear()]);
  const row = toRow(c, bh.config);
  // งานอื่นของระบบเดียวกันวันเดียวกัน (ชนกัน) — โหลดเฉพาะช่วง ±1 วันแล้วกรองด้วยวันไทย
  const near = await prisma.systemChange.findMany({
    where: { id: { not: c.id }, systemId: c.systemId, status: { in: ["pending", "approved", "in_progress"] },
      plannedStart: { gte: new Date(c.plannedStart.getTime() - 86400000), lte: new Date(c.plannedStart.getTime() + 86400000) } },
    select: { id: true, changeNo: true, title: true, plannedStart: true },
  });
  const clash = ["pending", "approved", "in_progress"].includes(c.status)
    ? near.filter((n) => thDateKey(n.plannedStart) === row.dayKey).map((n) => ({ changeNo: n.changeNo, title: n.title, time: fmtThTime(n.plannedStart) }))
    : [];
  return { row: { ...row, clashWith: [] } as ChangeRow, clash, businessHoursText: describeBusinessHours(bh.config) };
}

export async function loadChangeSystems(): Promise<ChangeSystemRow[]> {
  const systems = await prisma.changeSystem.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { owner: { select: { fullName: true, nickname: true } } } });
  return systems.map((s) => ({
    id: s.id, code: s.code, name: s.name, description: s.description, ownerEmployeeId: s.ownerEmployeeId,
    ownerName: s.owner ? personName(s.owner) : null, sortOrder: s.sortOrder, isActive: s.isActive,
  }));
}

/** พนักงานที่ตั้งเป็นผู้อนุมัติได้ (พร้อมสถานะผูก LINE) — หน้า /settings/change-approval และตัวอย่างสายอนุมัติในฟอร์ม */
export async function loadChangeApproverOptions(): Promise<PersonOption[]> {
  const employees = await prisma.employee.findMany({
    where: { deletedAt: null, isActive: true },
    select: { id: true, fullName: true, nickname: true, lineUserId: true, appUser: { select: { lineUserId: true } } },
    orderBy: { fullName: "asc" },
  });
  return employees.map((e) => ({ id: e.id, name: personName(e), hasLine: !!(e.lineUserId ?? e.appUser?.lineUserId) }));
}

/** ตัวเลือกของฟอร์ม: ผู้ลงมือ (บัญชีผู้ใช้ที่ใช้งานอยู่) · พนักงาน (ตั้งผู้อนุมัติ) · คำร้อง/เหตุขัดข้อง/RCA ล่าสุด (ผูกใบ) */
export async function loadChangeFormOptions() {
  const since = new Date(Date.now() - 120 * 86400000);
  const [users, employees, incidents, rcas, requests] = await Promise.all([
    prisma.appUser.findMany({ where: { isActive: true }, select: { email: true, fullName: true }, orderBy: { fullName: "asc" } }),
    loadChangeApproverOptions(),
    prisma.systemIncident.findMany({ where: { deletedAt: null, detectedAt: { gte: since } }, select: { id: true, title: true, detectedAt: true }, orderBy: { detectedAt: "desc" }, take: 60 }),
    prisma.rcaCase.findMany({ where: { deletedAt: null }, select: { id: true, caseNo: true, title: true }, orderBy: { id: "desc" }, take: 60 }),
    // คำร้องต้นเรื่อง — ทุกช่องรับงาน (IT/HIS/CRM) 120 วันล่าสุด · ยังพิมพ์เลขที่ของคำร้องเก่ากว่านี้เองได้
    prisma.repairRequest.findMany({
      where: { deletedAt: null, createdAt: { gte: since } },
      select: { requestNo: true, description: true, stream: { select: { name: true } } },
      orderBy: { createdAt: "desc" }, take: 300,
    }),
  ]);
  return {
    implementers: users.map((u) => ({ email: u.email, name: u.fullName ?? u.email })),
    employees,
    incidents: incidents.map((i) => ({ id: i.id, label: `${fmtThDate(i.detectedAt)} · ${i.title}` })),
    rcaCases: rcas.map((r) => ({ id: r.id, label: `${r.caseNo} · ${r.title}` })),
    // ตัวเลือกของช่องคำร้องต้นเรื่อง: "<เลขที่> · <ช่อง> · <อาการย่อ>" — ฟอร์มและ server ตัดเอาเฉพาะเลขที่ก่อน " · " (requestNoFromLabel)
    requests: requests.map((r) => [r.requestNo, r.stream?.name, r.description.replace(/s+/g, " ").slice(0, 70)].filter(Boolean).join(" · ")),
  };
}

function describeBusinessHours(cfg: BusinessHoursConfig): string {
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const days = [...cfg.workdays].sort();
  const run = days.length && days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  const dayText = run ? `${WD[days[0]]}–${WD[days[days.length - 1]]}` : days.map((d) => WD[d]).join(" ");
  return `${dayText} ${hhmm(cfg.startMinute)}–${hhmm(cfg.endMinute)}`;
}

/**
 * บันทึกผลการตัดสินของขั้นหนึ่ง — ใช้ร่วมทั้งปุ่มในระบบ ปุ่มในการ์ด LINE และหน้าลิงก์อนุมัติ (ผู้เรียกตรวจตัวตนเองก่อน)
 * กันกดซ้ำพร้อมกันด้วย updateMany ที่ปักเงื่อนไข decision = pending · โทเคนของขั้นนี้ใช้ไม่ได้อีกหลังตัดสิน
 * ใบปกติ: อนุมัติขั้นสุดท้าย → approved · ไม่อนุมัติขั้นใด → rejected · ใบฉุกเฉิน (ย้อนหลัง) ไม่เปลี่ยนสถานะใบ
 */
export async function applyChangeDecision(input: {
  changeId: number; stepId: number; approve: boolean; note: string | null;
  actor: { name: string | null; email: string | null; via: "app" | "line" | "link" };
}): Promise<{ ok: true; nextPending: boolean } | { ok: false; error: string }> {
  return prisma.$transaction(async (tx) => {
    const done = await tx.systemChangeApproval.updateMany({
      where: { id: input.stepId, changeId: input.changeId, decision: "pending" },
      data: {
        decision: input.approve ? "approved" : "rejected", decidedAt: new Date(), decidedByName: input.actor.name?.slice(0, 120) ?? null,
        decidedByEmail: input.actor.email, decidedVia: input.actor.via, note: input.note, tokenHash: null, tokenExpiresAt: null,
      },
    });
    if (done.count !== 1) return { ok: false as const, error: "ขั้นนี้ถูกตัดสินไปแล้ว" };
    const c = await tx.systemChange.findUniqueOrThrow({ where: { id: input.changeId }, select: { status: true, approvals: { select: { decision: true, retroactive: true } } } });
    const stillPending = c.approvals.some((a) => a.decision === "pending");
    if (c.status === "pending") {
      if (!input.approve) await tx.systemChange.update({ where: { id: input.changeId }, data: { status: "rejected" } });
      else if (!stillPending) await tx.systemChange.update({ where: { id: input.changeId }, data: { status: "approved" } });
    }
    return { ok: true as const, nextPending: input.approve && stillPending };
  });
}

/** ใบที่ขึ้นปฏิทิน /calendar ในช่วงที่ปฏิทินโหลด — ร่าง/ยกเลิก/ไม่อนุมัติไม่ขึ้น */
export async function loadCalendarChanges(from: Date, to: Date): Promise<import("@/lib/today-calendar").ChangeSource[]> {
  const rows = await prisma.systemChange.findMany({
    where: { status: { in: ["pending", "approved", "in_progress", "done"] }, plannedStart: { gte: from, lte: to } },
    select: { id: true, changeNo: true, title: true, status: true, plannedStart: true, plannedMinutes: true, downtimeMinutes: true, implementerName: true, system: { select: { name: true } } },
  });
  const LABEL: Record<string, string> = { pending: "รออนุมัติ", approved: "อนุมัติแล้ว รอลงมือ", in_progress: "กำลังลงมือ", done: "ลงมือแล้ว" };
  return rows.map((c) => {
    const end = new Date(c.plannedStart.getTime() + c.plannedMinutes * 60000);
    return {
      id: c.id, changeNo: c.changeNo, title: c.title, systemName: c.system.name, dayKey: thDateKey(c.plannedStart),
      time: fmtThTime(c.plannedStart), timeRange: `${fmtThTime(c.plannedStart)}–${fmtThTime(end)}`, status: c.status,
      statusLabel: LABEL[c.status] ?? c.status, implementerName: c.implementerName,
      downtimeLabel: c.downtimeMinutes ? `${c.downtimeMinutes} นาที` : "ไม่หยุด",
    };
  });
}
