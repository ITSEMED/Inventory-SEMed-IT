import "server-only";
import { prisma } from "@/lib/prisma";
import type { CapaKind, CapaStatus, RcaStatus } from "@prisma/client";
import { thDateKey } from "@/lib/business-hours";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import {
  findRecurrenceAfterClose, findRepeatFailureAssets, isAwaitingVerify, isCapaOverdue, isSelfVerified, parseRcaSettings,
  shiftDateKey, type RcaSettings,
} from "@/lib/rca/rca.pure";

/**
 * ตัวโหลดข้อมูลหน้า /rca และ /rca/[caseNo] — ไม่ใช่ไฟล์ "use server" (ไม่เปิดเป็น RPC) ไม่ครอบ unstable_cache โดยตั้งใจ
 * (ข้อมูลมีไม่กี่สิบแถว + "เกินกำหนด" ต้องคิดจากวันนี้ ณ ตอนเรนเดอร์เสมอ — cache แล้ววันเปลี่ยนแต่เลขค้าง)
 * ทุกวันที่แปลงเป็น string (ISO / yyyy-mm-dd) ก่อนส่งให้ client component · หน้าเรียก requireCap เองก่อน
 */

import { RCA_SETTINGS_KEY } from "@/lib/rca/settings-key";
export { RCA_SETTINGS_KEY };

export async function loadRcaSettings(): Promise<RcaSettings> {
  const row = await prisma.appSetting.findUnique({ where: { key: RCA_SETTINGS_KEY }, select: { value: true } });
  return parseRcaSettings(row?.value ?? null);
}

const keyOfDate = (d: Date) => d.toISOString().slice(0, 10);

/** ผู้ใช้ที่เลือกเป็นผู้รับผิดชอบได้ (AppUser ที่ยังใช้งานและมีสิทธิ์ rca:update (หรือเป็นผู้ดูแลระบบ)) — ไม่ใช้ Employee (อีเมลสะกดไม่ตรงกันได้) */
export async function listRcaOwners(): Promise<{ email: string; name: string }[]> {
  const users = await prisma.appUser.findMany({
    where: { isActive: true, roleAssignments: { some: { role: { OR: [{ isSystemAdmin: true }, { capabilities: { some: { capability: "rca:update" } } }] } } } },
    select: { email: true, fullName: true, firstName: true, lastName: true },
    orderBy: { email: "asc" },
  });
  return users.map((u) => ({
    email: u.email,
    name: u.fullName?.trim() || [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email,
  }));
}

export type RcaListItem = {
  id: number; caseNo: string; title: string; status: RcaStatus; ownerEmail: string; ownerName: string;
  assetLabel: string | null; createdAt: string; closedAt: string | null;
  actionTotal: number; actionSettled: number; overdueCount: number; awaitingCount: number;
  /** จำนวนขั้นของ 5 Why ที่ตอบแล้ว และสรุปสาเหตุรากแล้วหรือยัง — จุดบอกความลึกของการวิเคราะห์บนการ์ด */
  whyCount: number; hasRootCause: boolean;
  /** yyyy-mm-dd (เวลาไทย) ของวันที่ปิดเรื่อง — ใช้นับช่วงเฝ้าดูหลังปิด */
  closedDateKey: string | null;
  /** ที่มาของเรื่อง: ชื่อเครื่อง หรือ "จากเหตุขัดข้อง"/"จากคำร้อง"/"จากใบซ่อม" */
  sourceLabel: string | null;
  /** มาตรการที่ไม่ถูกยกเลิก เรียงตามลำดับของเรื่อง — แถบมาตรการ 1 ช่องต่อ 1 ข้อ */
  actionStates: { status: CapaStatus; overdue: boolean }[];
  /** มีใบซ่อมใหม่หลังปิดเรื่อง ภายในช่วงเฝ้าดู */
  recurred: boolean;
};
export type CapaListItem = {
  id: number; rcaCaseId: number; caseNo: string; caseTitle: string; caseStatus: RcaStatus;
  kind: CapaKind; title: string; ownerEmail: string; ownerName: string;
  dueDateKey: string; status: CapaStatus; overdue: boolean; selfVerified: boolean; verifyAfterDateKey: string | null;
  /** ใช้ปุ่มขั้นถัดไป (CapaStepButton) ในแท็บมาตรการได้เลยโดยไม่ต้องเปิดเรื่อง */
  successCriteria: string | null; evidenceNote: string | null; attachmentCount: number;
};
/** dateKeys = วันที่ส่งซ่อมทุกครั้งในช่วงที่นับ (จุดบนแกนเวลา) */
export type ShouldDoRcaItem = { assetId: number; assetLabel: string; count: number; lastTicketNo: string; lastDateKey: string; dateKeys: string[] };
export type RecurrenceItem = { caseId: number; caseNo: string; assetId: number; assetLabel: string; ticketNo: string; dateKey: string; closedDateKey: string };

export async function loadRcaOverview(viewerEmail: string | null) {
  const now = new Date();
  const todayKey = thDateKey(now);
  const settings = await loadRcaSettings();

  const [cases, actions] = await Promise.all([
    prisma.rcaCase.findMany({
      where: { deletedAt: null },
      include: { actions: { select: { status: true, dueDate: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
      orderBy: { createdAt: "desc" },
    }),
    // ทุก query มาตรการต้องกรอง rcaCase.deletedAt: null (เรื่องในถังขยะต้องไม่โผล่ในแท็บมาตรการ/ตัวนับ)
    prisma.capaAction.findMany({
      where: { rcaCase: { deletedAt: null } },
      include: { rcaCase: { select: { caseNo: true, title: true, status: true } }, _count: { select: { attachments: true } } },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    }),
  ]);
  const names = await getNameMap([...cases.map((c) => c.ownerEmail), ...actions.map((a) => a.ownerEmail), ...actions.map((a) => a.verifiedByEmail)]);

  const caseItems: RcaListItem[] = cases.map((c) => ({
    id: c.id, caseNo: c.caseNo, title: c.title, status: c.status, ownerEmail: c.ownerEmail,
    ownerName: resolveName(names, c.ownerEmail) ?? c.ownerEmail,
    assetLabel: c.assetLabel, createdAt: c.createdAt.toISOString(), closedAt: c.closedAt?.toISOString() ?? null,
    actionTotal: c.actions.filter((a) => a.status !== "cancelled").length,
    actionSettled: c.actions.filter((a) => a.status === "verified").length,
    overdueCount: c.actions.filter((a) => isCapaOverdue({ status: a.status, dueDateKey: keyOfDate(a.dueDate) }, todayKey)).length,
    awaitingCount: c.actions.filter((a) => isAwaitingVerify(a)).length,
    whyCount: Array.isArray(c.whys) ? (c.whys as { answer?: unknown }[]).filter((w) => typeof w?.answer === "string" && w.answer.trim()).length : 0,
    hasRootCause: !!c.rootCause?.trim(),
    closedDateKey: c.closedAt ? thDateKey(c.closedAt) : null,
    sourceLabel: c.assetLabel ?? (c.incidentId ? "จากเหตุขัดข้อง" : c.repairRequestId ? "จากคำร้อง" : c.repairTicketId ? "จากใบซ่อม" : null),
    // "เกินกำหนด" นับเฉพาะเรื่องที่อยู่ขั้นดำเนินมาตรการ (นิยามเดียวกับ CapaListItem.overdue ด้านล่าง)
    actionStates: c.actions.filter((a) => a.status !== "cancelled").map((a) => ({
      status: a.status, overdue: c.status === "actioning" && isCapaOverdue({ status: a.status, dueDateKey: keyOfDate(a.dueDate) }, todayKey),
    })),
    recurred: false, // เติมด้านล่างหลังคำนวณ "เกิดซ้ำหลังปิด"
  }));

  const actionItems: CapaListItem[] = actions.map((a) => ({
    id: a.id, rcaCaseId: a.rcaCaseId, caseNo: a.rcaCase.caseNo, caseTitle: a.rcaCase.title, caseStatus: a.rcaCase.status,
    kind: a.kind, title: a.title, ownerEmail: a.ownerEmail, ownerName: resolveName(names, a.ownerEmail) ?? a.ownerEmail,
    dueDateKey: keyOfDate(a.dueDate), status: a.status,
    overdue: a.rcaCase.status === "actioning" && isCapaOverdue({ status: a.status, dueDateKey: keyOfDate(a.dueDate) }, todayKey),
    selfVerified: isSelfVerified(a), verifyAfterDateKey: a.verifyAfterDate ? keyOfDate(a.verifyAfterDate) : null,
    successCriteria: a.successCriteria, evidenceNote: a.evidenceNote, attachmentCount: a._count.attachments,
  }));

  const ninetyAgo = now.getTime() - 90 * 86400_000;
  const me = viewerEmail?.toLowerCase() ?? null;
  const live = actionItems.filter((a) => a.caseStatus === "actioning");
  const stats = {
    openCases: caseItems.filter((c) => c.status === "analyzing" || c.status === "actioning").length,
    closedLast90: caseItems.filter((c) => c.status === "closed" && c.closedAt && new Date(c.closedAt).getTime() >= ninetyAgo).length,
    recurrences: 0, // เติมด้านล่างหลังคำนวณ "เกิดซ้ำหลังปิด"
    myActions: me ? live.filter((a) => a.ownerEmail.toLowerCase() === me && (a.status === "pending" || a.status === "in_progress")).length : 0,
    overdue: live.filter((a) => a.overdue).length,
    awaitingVerify: live.filter((a) => a.status === "done_pending_verify").length,
  };

  // ── "ควรทำ RCA" + "เกิดซ้ำหลังปิด": ใช้ query ใบซ่อมชุดเดียวกัน (กวาดครั้งเดียว ห้ามเรียกต่อเครื่อง) ──
  const sinceKey = shiftDateKey(todayKey, -Math.max(settings.repeatWindowDays, settings.recurrenceWatchDays + 365));
  const tickets = await prisma.repairTicket.findMany({
    where: { deletedAt: null, status: { not: "cancelled" }, createdAt: { gte: new Date(`${sinceKey}T00:00:00.000Z`) }, asset: { status: { notIn: ["retired", "transferred"] } } },
    select: { ticketNo: true, assetId: true, createdAt: true, sentDate: true },
  });
  const events = tickets.map((t) => ({ assetId: t.assetId, ticketNo: t.ticketNo, dateKey: thDateKey(t.sentDate ?? t.createdAt) }));
  const openCaseAssets = new Set(cases.filter((c) => (c.status === "analyzing" || c.status === "actioning") && c.assetId != null).map((c) => c.assetId!));
  const repeats = findRepeatFailureAssets(events, { todayKey, minCount: settings.repeatMinCount, windowDays: settings.repeatWindowDays, assetsWithOpenCase: openCaseAssets });
  const closed = cases.filter((c) => c.status === "closed" && c.assetId != null && c.closedAt).map((c) => ({ caseId: c.id, assetId: c.assetId!, closedDateKey: thDateKey(c.closedAt!) }));
  const recur = findRecurrenceAfterClose(closed, events, { watchDays: settings.recurrenceWatchDays, todayKey });
  // เรื่องที่เปิดซ้ำจากเรื่องเดิมแล้ว (มีลูกอยู่) ไม่ต้องเตือนซ้ำ
  const hasChild = new Set((await prisma.rcaCase.findMany({ where: { parentCaseId: { not: null }, deletedAt: null }, select: { parentCaseId: true } })).map((c) => c.parentCaseId!));

  const assetIds = [...new Set([...repeats.map((r) => r.assetId), ...recur.map((r) => r.assetId)])];
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true, brand: true } })
    : [];
  const label = (id: number) => {
    const a = assets.find((x) => x.id === id);
    return a ? `${a.assetId} · ${a.deviceName ?? a.brand ?? ""}`.trim() : `เครื่อง #${id}`;
  };
  const caseNoOf = new Map(cases.map((c) => [c.id, c.caseNo]));
  const repeatSince = shiftDateKey(todayKey, -settings.repeatWindowDays);
  const shouldDo: ShouldDoRcaItem[] = repeats.map((r) => ({
    assetId: r.assetId, assetLabel: label(r.assetId), count: r.count, lastTicketNo: r.lastTicketNo, lastDateKey: r.lastDateKey,
    dateKeys: events.filter((e) => e.assetId === r.assetId && e.dateKey >= repeatSince && e.dateKey <= todayKey).map((e) => e.dateKey).sort(),
  }));
  const closedKeyOf = new Map(closed.map((c) => [c.caseId, c.closedDateKey]));
  const recurredIds = new Set(recur.map((r) => r.caseId));
  for (const c of caseItems) c.recurred = recurredIds.has(c.id);
  const recurrences: RecurrenceItem[] = recur
    .filter((r) => !hasChild.has(r.caseId))
    .map((r) => ({ caseId: r.caseId, caseNo: caseNoOf.get(r.caseId) ?? "", assetId: r.assetId, assetLabel: label(r.assetId), ticketNo: r.ticketNo, dateKey: r.dateKey, closedDateKey: closedKeyOf.get(r.caseId) ?? r.dateKey }));

  stats.recurrences = recurrences.length;
  return { todayKey, settings, cases: caseItems, actions: actionItems, stats, shouldDo, recurrences };
}

export type RcaCaseDetail = NonNullable<Awaited<ReturnType<typeof loadRcaCase>>>;

export async function loadRcaCase(caseNo: string) {
  const c = await prisma.rcaCase.findUnique({
    where: { caseNo },
    include: {
      actions: { include: { attachments: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      asset: { select: { id: true, assetId: true, deviceName: true, brand: true } },
      repairTicket: { select: { id: true, ticketNo: true } },
      repairRequest: { select: { id: true, requestNo: true } },
      incident: { select: { id: true, title: true } },
      problemNote: { select: { id: true, rootCause: true } },
      parentCase: { select: { caseNo: true, title: true, deletedAt: true } },
      recurrences: { where: { deletedAt: null }, select: { caseNo: true, title: true } },
    },
  });
  if (!c || c.deletedAt) return null;

  const todayKey = thDateKey(new Date());
  const names = await getNameMap([c.ownerEmail, c.createdByEmail, c.closedByEmail, ...c.actions.flatMap((a) => [a.ownerEmail, a.verifiedByEmail])]);
  const nm = (e: string | null) => (e ? resolveName(names, e) ?? e : null);

  // ประวัติซ่อมล่าสุดของเครื่อง (ถ้าผูกเครื่องไว้) — ให้เห็นรูปแบบการเสียซ้ำโดยไม่ต้องเปิดหน้าอุปกรณ์
  const repairs = c.assetId
    ? await prisma.repairTicket.findMany({
        where: { assetId: c.assetId, deletedAt: null, status: { not: "cancelled" } },
        select: { ticketNo: true, symptom: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 8,
      })
    : [];

  // สัญญาณ "เสียอีกหลังปิดเรื่อง" — กติกาเดียวกับกระดานหน้า /rca (findRecurrenceAfterClose) ไม่งั้นกระดานบอกว่าเสียซ้ำ
  // แต่หน้าเรื่องยังบอกว่า "เฝ้าดู" จนกว่าจะมีคนเปิดเรื่องลูก
  let recurredAfterClose = false;
  if (c.status === "closed" && c.assetId && c.closedAt) {
    const [settings, after] = await Promise.all([
      loadRcaSettings(),
      prisma.repairTicket.findMany({
        where: { assetId: c.assetId, deletedAt: null, status: { not: "cancelled" }, createdAt: { gte: c.closedAt } },
        select: { ticketNo: true, assetId: true, createdAt: true, sentDate: true },
      }),
    ]);
    recurredAfterClose = findRecurrenceAfterClose(
      [{ caseId: c.id, assetId: c.assetId, closedDateKey: thDateKey(c.closedAt) }],
      after.map((t) => ({ assetId: t.assetId, ticketNo: t.ticketNo, dateKey: thDateKey(t.sentDate ?? t.createdAt) })),
      { watchDays: settings.recurrenceWatchDays, todayKey },
    ).length > 0;
  }

  const auditLog = await prisma.auditLog.findMany({
    where: { entityRef: caseNo, entity: { in: ["rca_case", "capa_action"] } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const auditNames = await getNameMap(auditLog.map((l) => l.byEmail));

  return {
    id: c.id, caseNo: c.caseNo, title: c.title, problem: c.problem, status: c.status,
    whys: c.whys as unknown as { question: string; answer: string }[],
    fishbone: c.fishbone as unknown as Record<string, string[]>,
    rootCause: c.rootCause, ownerEmail: c.ownerEmail, ownerName: nm(c.ownerEmail) ?? c.ownerEmail,
    closeSummary: c.closeSummary, cancelReason: c.cancelReason,
    createdAt: c.createdAt.toISOString(), closedAt: c.closedAt?.toISOString() ?? null,
    /** yyyy-mm-dd (เวลาไทย) ของวันที่ปิดเรื่อง — ใช้นับช่วงเฝ้าดูหลังปิดในหน้าเรื่อง */
    closedDateKey: c.closedAt ? thDateKey(c.closedAt) : null,
    createdByName: nm(c.createdByEmail), closedByName: nm(c.closedByEmail),
    assetLabel: c.asset ? `${c.asset.assetId} · ${c.asset.deviceName ?? c.asset.brand ?? ""}`.trim() : c.assetLabel,
    assetKey: c.asset?.assetId ?? null,
    repairTicket: c.repairTicket, repairRequest: c.repairRequest, incident: c.incident,
    problemNote: c.problemNote ? { id: c.problemNote.id, rootCause: c.problemNote.rootCause } : null,
    parentCase: c.parentCase && !c.parentCase.deletedAt ? { caseNo: c.parentCase.caseNo, title: c.parentCase.title } : null,
    recurrences: c.recurrences,
    recurredAfterClose,
    todayKey,
    actions: c.actions.map((a) => ({
      id: a.id, kind: a.kind, title: a.title, detail: a.detail, addressesCause: a.addressesCause,
      ownerEmail: a.ownerEmail, ownerName: nm(a.ownerEmail) ?? a.ownerEmail,
      dueDateKey: keyOfDate(a.dueDate), dueDateHistory: (Array.isArray(a.dueDateHistory) ? a.dueDateHistory : []) as { from: string; to: string; byEmail: string; at: string; reason?: string }[],
      status: a.status, overdue: c.status === "actioning" && isCapaOverdue({ status: a.status, dueDateKey: keyOfDate(a.dueDate) }, todayKey),
      doneAt: a.doneAt?.toISOString() ?? null, evidenceNote: a.evidenceNote, successCriteria: a.successCriteria,
      verifyAfterDateKey: a.verifyAfterDate ? keyOfDate(a.verifyAfterDate) : null,
      verifiedAt: a.verifiedAt?.toISOString() ?? null, verifiedByName: nm(a.verifiedByEmail), verifyNote: a.verifyNote,
      selfVerified: isSelfVerified(a), cancelReason: a.cancelReason,
      attachments: a.attachments.map((f) => ({ id: f.id, filePath: f.filePath, fileName: f.fileName, contentType: f.contentType })),
    })),
    repairs: repairs.map((r) => ({ ticketNo: r.ticketNo, symptom: r.symptom, status: r.status, dateKey: thDateKey(r.createdAt) })),
    audit: auditLog.map((l) => ({
      id: l.id, action: l.action, summary: l.summary, by: l.byEmail ? resolveName(auditNames, l.byEmail) ?? l.byEmail : null, at: l.createdAt.toISOString(),
    })),
  };
}
