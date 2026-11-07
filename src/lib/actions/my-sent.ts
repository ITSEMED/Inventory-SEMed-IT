"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/client-ip";
import { clientInfoFromHeaders, encodeClientInfo } from "@/lib/client-info.pure";
import { isDeclinedRequest } from "@/lib/request-declined";
import { PROC_STATUS_TH } from "@/lib/procurement";
import { LOAN_STATUS_META } from "@/lib/loan-status";
import { ACCESS_KIND_SHORT, ACCESS_STATUS_LABEL } from "@/lib/access-request-view";
import { DESIGN_STATUS_META } from "@/lib/design/status";
import { IDEA_STATUS_META } from "@/lib/idea/status";
import {
  MY_SENT_KIND_LABEL, MY_SENT_KINDS, MY_SENT_MAX, mySentKey,
  type MySentKind, type MySentService, type MySentSnap, type MySentTone,
} from "@/lib/my-sent.pure";
import type { LoanStatus, ProcurementStatus, RequestStatus } from "@prisma/client";

/**
 * สถานะสดของ "เรื่องที่ส่งจากเครื่องนี้" (หน้า /service) — public โดยเจตนาแบบเดียวกับ resolveTrackToken:
 * ถือรหัสติดตามก็เปิดหน้าติดตามของเรื่องนั้นได้อยู่แล้ว ฟังก์ชันนี้คืนข้อมูลน้อยกว่าหน้าติดตาม (ชื่อเรื่อง เลขที่ สถานะ วันที่)
 *
 * กันการเดารหัสรัว ๆ: รับได้ครั้งละไม่เกิน 10 รหัส และนับต่อ IP ด้วยแถว audit "track_lookup" ที่มี summary ขึ้นต้น
 * MINE_PREFIX (resolveTrackToken นับเฉพาะแถวที่ไม่มี summary — เปิดหน้า /service บ่อยไม่กินโควตาช่องค้นรหัส)
 */
const MINE_PREFIX = "เปิดดูเรื่องที่ส่งจากเครื่องนี้";
const MAX_PER_WINDOW = 30;
const WINDOW_MS = 10 * 60 * 1000;
const TOKEN_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

type Row = MySentSnap;
const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
const firstLine = (s: string) => s.split(/\r?\n/).map((x) => x.trim()).find(Boolean)?.slice(0, 120) ?? "";

const REPAIR: Record<RequestStatus, { label: string; tone: MySentTone }> = {
  new: { label: "รอรับเรื่อง", tone: "info" },
  reviewing: { label: "กำลังดำเนินการ", tone: "info" },
  waiting_parts: { label: "รออะไหล่", tone: "warn" },
  converted: { label: "ส่งซ่อม", tone: "info" },
  testing: { label: "รอคุณยืนยัน", tone: "warn" },
  on_hold: { label: "พักไว้", tone: "warn" },
  closed: { label: "ปิดงานแล้ว", tone: "ok" },
};
const PROC_TONE: Record<ProcurementStatus, MySentTone> = {
  requested: "info", verified: "info", approved: "warn", ordered: "warn", received: "warn", issued: "ok", rejected: "off", cancelled: "off",
};
const PROC_FINAL: ProcurementStatus[] = ["issued", "rejected", "cancelled"];
const LOAN_TONE: Record<LoanStatus, MySentTone> = { requested: "info", approved: "warn", picked_up: "info", returned: "ok", cancelled: "off" };
const LOAN_FINAL: LoanStatus[] = ["returned", "cancelled"];
const SVC_BY_STREAM: Record<string, MySentService> = { it_support: "repair", his: "his", crm: "crm", facility: "facility" };

export async function getMySentStatuses(
  items: { k: MySentKind; t: string }[],
): Promise<{ ok: true; snaps: Record<string, MySentSnap | null> } | { ok: false }> {
  const list = (Array.isArray(items) ? items : [])
    .filter((e) => e && MY_SENT_KINDS.includes(e.k) && typeof e.t === "string" && TOKEN_RE.test(e.t))
    .slice(0, MY_SENT_MAX);
  if (list.length === 0) return { ok: true, snaps: {} };

  const h = await headers();
  const ip = getClientIp(h);
  const recent = await prisma.auditLog.count({
    where: { entity: "track_lookup", entityRef: ip.slice(0, 60), summary: { startsWith: MINE_PREFIX }, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
  });
  if (recent >= MAX_PER_WINDOW) return { ok: false };
  await prisma.auditLog
    .create({ data: { entity: "track_lookup", entityRef: ip.slice(0, 60), action: "view", summary: `${MINE_PREFIX} ${list.length} เรื่อง`, client: encodeClientInfo(clientInfoFromHeaders(h)) } })
    .catch((e) => console.error("my-sent audit log failed (rate-limit counter degraded):", (e as Error).message));

  const tokens = (k: MySentKind) => list.filter((e) => e.k === k).map((e) => e.t);
  const [repairs, procs, loans, access, designs, ideas] = await Promise.all([
    tokens("repair").length ? prisma.repairRequest.findMany({
      where: { trackToken: { in: tokens("repair") }, deletedAt: null },
      select: { trackToken: true, requestNo: true, description: true, status: true, resolutionNote: true, closedAt: true, updatedAt: true, createdAt: true, stream: { select: { code: true } } },
    }) : [],
    tokens("procurement").length ? prisma.procurementRequest.findMany({
      where: { trackToken: { in: tokens("procurement") }, deletedAt: null },
      select: { trackToken: true, requestNo: true, status: true, closedAt: true, updatedAt: true, createdAt: true, items: { select: { itemDescription: true }, orderBy: { id: "asc" } } },
    }) : [],
    tokens("loan").length ? prisma.assetLoan.findMany({
      where: { OR: [{ trackToken: { in: tokens("loan") } }, { requestGroupToken: { in: tokens("loan") } }] },
      select: { trackToken: true, requestGroupToken: true, loanNo: true, purpose: true, status: true, returnedAt: true, updatedAt: true, createdAt: true },
      orderBy: { id: "asc" },
    }) : [],
    tokens("access").length ? prisma.accessRequest.findMany({
      where: { trackToken: { in: tokens("access") }, deletedAt: null },
      select: { trackToken: true, requestNo: true, kind: true, firstName: true, status: true, completedAt: true, decidedAt: true, updatedAt: true, createdAt: true },
    }) : [],
    tokens("design").length ? prisma.designRequest.findMany({
      where: { trackToken: { in: tokens("design") }, deletedAt: null },
      select: { trackToken: true, requestNo: true, title: true, status: true, closedAt: true, deliveredAt: true, updatedAt: true, createdAt: true },
    }) : [],
    tokens("idea").length ? prisma.improvementIdea.findMany({
      where: { trackToken: { in: tokens("idea") }, deletedAt: null },
      select: { trackToken: true, ideaNo: true, title: true, status: true, rejectedAt: true, promotedAt: true, updatedAt: true, createdAt: true },
    }) : [],
  ]);

  const found = new Map<string, Row>();
  const put = (k: MySentKind, t: string | null, row: Omit<Row, "kindLabel">) => {
    if (t) found.set(mySentKey({ k, t }), { ...row, kindLabel: MY_SENT_KIND_LABEL[k] });
  };

  for (const r of repairs) {
    const declined = isDeclinedRequest(r);
    const meta = declined ? { label: "ไม่รับดำเนินการ", tone: "off" as const } : REPAIR[r.status];
    put("repair", r.trackToken, {
      no: r.requestNo, title: firstLine(r.description) || "แจ้งปัญหา", svc: SVC_BY_STREAM[r.stream.code] ?? "repair",
      status: meta.label, tone: meta.tone, createdAt: r.createdAt.getTime(),
      closedAt: r.status === "closed" ? ms(r.closedAt ?? r.updatedAt) : null,
    });
  }
  for (const r of procs) {
    const first = r.items[0]?.itemDescription?.trim() ?? "ขอเบิกอุปกรณ์";
    put("procurement", r.trackToken, {
      no: r.requestNo, title: r.items.length > 1 ? `${first} และอีก ${r.items.length - 1} รายการ` : first, svc: "procurement",
      status: PROC_STATUS_TH[r.status], tone: PROC_TONE[r.status], createdAt: r.createdAt.getTime(),
      closedAt: PROC_FINAL.includes(r.status) ? ms(r.closedAt ?? r.updatedAt) : null,
    });
  }
  // คำขอยืมหลายเครื่องใช้รหัสกลุ่มเดียว — จบเมื่อทุกเครื่องจบ · สถานะที่โชว์ = เครื่องแรกที่ยังไม่จบ
  for (const t of tokens("loan")) {
    const group = loans.filter((l) => l.trackToken === t || l.requestGroupToken === t);
    if (group.length === 0) continue;
    const open = group.find((l) => !LOAN_FINAL.includes(l.status));
    const shown = open ?? group[group.length - 1];
    const closedTimes = group.map((l) => (l.status === "returned" && l.returnedAt ? l.returnedAt : l.updatedAt).getTime());
    put("loan", t, {
      no: group.length > 1 ? `${group[0].loanNo} +${group.length - 1}` : group[0].loanNo,
      title: `${group[0].purpose.trim() || "ยืมอุปกรณ์"}${group.length > 1 ? ` · ${group.length} เครื่อง` : ""}`, svc: "loan",
      status: LOAN_STATUS_META[shown.status].label, tone: LOAN_TONE[shown.status], createdAt: group[0].createdAt.getTime(),
      closedAt: open ? null : Math.max(...closedTimes),
    });
  }
  for (const r of access) {
    const final = r.status === "completed" || r.status === "rejected" || r.status === "cancelled";
    put("access", r.trackToken, {
      no: r.requestNo, title: `${ACCESS_KIND_SHORT[r.kind]}ใช้งานระบบ · ${r.firstName}`, svc: "access",
      status: ACCESS_STATUS_LABEL[r.status], tone: r.status === "completed" ? "ok" : final ? "off" : "info", createdAt: r.createdAt.getTime(),
      closedAt: final ? ms(r.completedAt ?? r.decidedAt ?? r.updatedAt) : null,
    });
  }
  for (const r of designs) {
    const final = r.status === "delivered" || r.status === "cancelled";
    put("design", r.trackToken, {
      no: r.requestNo, title: r.title, svc: "design", status: DESIGN_STATUS_META[r.status].label,
      tone: r.status === "delivered" ? "ok" : r.status === "cancelled" ? "off" : r.status === "waiting_info" || r.status === "review" ? "warn" : "info",
      createdAt: r.createdAt.getTime(), closedAt: final ? ms(r.closedAt ?? r.deliveredAt ?? r.updatedAt) : null,
    });
  }
  // parked ไม่ใช่สถานะจบ (lib/idea/status.ts) — ยังอยู่ในรายการจนกว่าจะไม่ผ่าน/ยกเป็นโครงการ
  for (const r of ideas) {
    const final = r.status === "rejected" || r.status === "promoted";
    put("idea", r.trackToken, {
      no: r.ideaNo, title: r.title, svc: "idea", status: IDEA_STATUS_META[r.status].label,
      tone: r.status === "promoted" ? "ok" : r.status === "rejected" ? "off" : r.status === "parked" ? "warn" : "info",
      createdAt: r.createdAt.getTime(), closedAt: final ? ms(r.status === "rejected" ? r.rejectedAt ?? r.updatedAt : r.promotedAt ?? r.updatedAt) : null,
    });
  }

  const snaps: Record<string, MySentSnap | null> = {};
  for (const e of list) snaps[mySentKey(e)] = found.get(mySentKey(e)) ?? null;
  return { ok: true, snaps };
}
