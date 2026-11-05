import "server-only";
import { DESIGN_LEAVE_KEY, businessMinutesBetween, type BusinessHoursConfig, withStreamLeave } from "@/lib/business-hours";
import { computePausedBusinessMinutes, type PauseIntervalInput } from "@/lib/work-pause";
import { computeEffectiveDueDate } from "@/lib/design/pause";
import { getRequestStreams } from "@/lib/stream-config";
import { isProgrammerStream, PROGRAMMER_STREAM_CODES, streamBoardHref } from "@/lib/programmer-workflow";
import type { TicketConfig } from "@/lib/ticket-config";
import {
  computeTicketSla,
  computeRequestAckSla,
  slaPercent,
  type AutoInput,
  type AutoResult,
  type TicketInput,
} from "@/lib/kpi/compute";

/**
 * ชั้นกลางเดียวของ "รายงานคำร้อง" — ใช้ทั้งแท็บ "คำร้องทั้งหมด" ของ /service-desk-overview และ
 * /reports/his, /reports/crm, /reports/repair-requests **ห้ามเขียนสูตร %SLA ซ้ำที่อื่น** ต้องผ่าน
 * computeTicketSla()/computeRequestAckSla() ที่ export จาก src/lib/kpi/compute.ts เท่านั้น (สูตรเดียว
 * กับที่ /kpi ใช้จริง) — ดู docs/adr/0015 สำหรับเหตุผลเต็ม
 *
 * ไฟล์นี้เป็นแค่ตัวแปลงรูป/ประกอบข้อมูล ไม่มี query เอง (ยกเว้น getRequestStreams สำหรับตาราง SLA
 * ต่อ stream) — query แถวคำร้อง/งานกราฟิกจริงอยู่ที่ผู้เรียก (service-desk-overview.ts,
 * reports/*) เพราะแต่ละหน้าดึงช่วงเวลา/ฟิลด์ไม่เหมือนกัน
 */

/** คำร้อง (ตั๋วซ่อม/HIS/CRM) เท่าที่หน้ารายงานต้องรู้ — ซูเปอร์เซ็ตของ TicketInput ใน kpi/compute.ts
 *  บวกฟิลด์แสดงผล (สถานะ/ชื่อ stream) ที่ตัวคำนวณ KPI ไม่ต้องใช้ */
export type ReportTicketRow = {
  id: number;
  requestNo: string;
  status: string;
  priority: string;
  createdAt: Date;
  closedAt: Date | null;
  respondedAt: Date | null;
  assignedToEmail: string | null;
  description: string;
  reporterName: string;
  departmentName: string | null;
  streamCode: string;
  streamName: string;
  streamAccent: string;
  /** createdAt ของใบซ่อมที่แปลงมา (null = ยังไม่แปลง/ไม่ใช่ IT) — คือ handedOffAt ของ kpi/compute.ts */
  convertedTicketCreatedAt: Date | null;
  pauses: PauseIntervalInput[];
};

/** งานกราฟิก (DesignRequest) เท่าที่หน้ารายงานต้องรู้ */
export type ReportDesignRow = {
  id: number;
  requestNo: string;
  status: string;
  createdAt: Date;
  /** เวลาที่กราฟิกรับงาน — จุดเริ่มนับวันลาที่เลื่อนวันส่ง · ไม่ส่ง = ใช้ createdAt */
  acceptedAt?: Date | null;
  requestedDueDate: Date;
  committedDueDate: Date | null;
  deliveredAt: Date | null;
  closedAt: Date | null;
  requesterName: string;
  departmentName: string | null;
  title: string;
  pauses: PauseIntervalInput[];
};

/** แถวเดียวในตาราง "คำร้องทั้งหมด" — คำร้องและงานกราฟิกเข้าตารางเดียวกัน คอลัมน์ที่กราฟิกไม่มี (ความ
 *  เร่งด่วน) เป็น null ให้ฝั่ง UI แสดง "—" เอง */
export type AllRequestsRow = {
  kind: "ticket" | "design";
  id: number;
  requestNo: string;
  href: string;
  streamCode: string;
  streamName: string;
  streamAccent: string;
  title: string;
  reporterName: string;
  departmentName: string | null;
  priority: string | null;
  status: string;
  statusLabel: string;
  createdAt: Date;
  finishedAt: Date | null;
  /** นาทีทำการที่ใช้ไปจนจบงาน — null = ยังไม่จบ */
  durationMinutes: number | null;
  slaOutcomeLabel: string;
};

/** สรุป %SLA ต่อ "กลุ่ม" (stream เดียว หรือ HIS+CRM รวมกันสำหรับเทียบ KPI P1) */
export type SlaSummary = {
  intake: number;
  ontime: number | null;
  total: number | null;
  waiting: number;
  pct: number | null;
};

/** ตารางเส้นตาย SLA ต่อ stream (นาที) — ดึงครั้งเดียวแล้วส่งต่อให้ทุกจุดที่เรียกสูตร KPI ในหน้านี้
 *  ต้องมาจาก getRequestStreams() เท่านั้น (ตัวเดียวกับที่ /kpi ใช้) ห้าม mergeStreamSla เองแยกไฟล์ */
export async function loadStreamSlaMinutes(cfg: Pick<TicketConfig, "slaResolveMinutes" | "slaDefaultMinutes" | "slaRespondMinutes">) {
  const streams = await getRequestStreams(cfg);
  const streamRespondMinutes: Record<string, Record<string, number>> = {};
  const streamResolveMinutes: Record<string, Record<string, number>> = {};
  for (const s of streams) {
    streamRespondMinutes[s.code] = s.sla.respondMinutes;
    streamResolveMinutes[s.code] = s.sla.resolveMinutes;
  }
  return { streams, streamRespondMinutes, streamResolveMinutes };
}

function toTicketInput(r: ReportTicketRow): TicketInput {
  return {
    id: r.id,
    requestNo: r.requestNo,
    createdAt: r.createdAt,
    priority: r.priority,
    closedAt: r.closedAt,
    handedOffAt: r.convertedTicketCreatedAt,
    pauses: r.pauses,
    streamCode: r.streamCode,
    respondedAt: r.respondedAt,
    reporterName: r.reporterName,
    departmentName: r.departmentName,
    summary: r.description.slice(0, 160),
  };
}

type SlaCtx = {
  range: { from: Date; to: Date };
  businessHours: BusinessHoursConfig;
  now: Date;
  slaMinutes: Record<string, number>;
  slaDefaultMinutes: number;
  streamRespondMinutes: Record<string, Record<string, number>>;
  streamResolveMinutes: Record<string, Record<string, number>>;
};

/**
 * %SLA ของ "กลุ่ม stream" หนึ่งกลุ่ม — เลือกสูตรให้ถูกชนิดเสมอ (โปรแกรมเมอร์ = P1 เส้นตายตอบรับ,
 * อื่น ๆ = M2 เส้นตายแก้เสร็จ) **ห้ามผสม stream คนละชนิดในกลุ่มเดียว** เพราะเป็นคนละกฎเส้นตาย —
 * ผู้เรียกต้องแยกกลุ่มเองก่อน (ดู computeAllStreamSla ด้านล่างสำหรับตัวช่วยแยกอัตโนมัติ)
 */
export function computeGroupSla(
  tickets: ReportTicketRow[],
  streamCodes: string[],
  ctxIn: SlaCtx,
  withRecords = false
): AutoResult {
  if (streamCodes.length === 0) throw new Error("computeGroupSla: streamCodes ต้องไม่ว่าง");
  const programmer = streamCodes.every((c) => isProgrammerStream(c));
  const nonProgrammer = streamCodes.every((c) => !isProgrammerStream(c));
  if (!programmer && !nonProgrammer) {
    throw new Error("computeGroupSla: ผสม stream โปรแกรมเมอร์กับไม่ใช่โปรแกรมเมอร์ในกลุ่มเดียวไม่ได้");
  }
  const input: AutoInput = {
    range: ctxIn.range,
    businessHours: ctxIn.businessHours,
    now: ctxIn.now,
    slaMinutes: ctxIn.slaMinutes,
    slaDefaultMinutes: ctxIn.slaDefaultMinutes,
    tickets: tickets.map(toTicketInput),
    streamCodes,
    streamRespondMinutes: ctxIn.streamRespondMinutes,
    streamResolveMinutes: ctxIn.streamResolveMinutes,
    withRecords,
  };
  return programmer ? computeRequestAckSla(input) : computeTicketSla(input);
}

function toSlaSummary(r: AutoResult): SlaSummary {
  const ontime = r.inputs.ontime ?? null;
  const total = r.inputs.total ?? null;
  const waiting = r.extras?.find((e) => e.key === "waiting")?.value ?? 0;
  return { intake: r.recordCount ?? 0, ontime, total, waiting, pct: slaPercent(ontime, total) };
}

/** %SLA แยกทีละ stream ที่ปรากฏจริงในชุดคำร้อง — ใช้กับแถบสรุปของแท็บ "คำร้องทั้งหมด" */
export function computeAllStreamSla(tickets: ReportTicketRow[], ctxIn: SlaCtx): Map<string, SlaSummary> {
  const codes = [...new Set(tickets.map((t) => t.streamCode))];
  const out = new Map<string, SlaSummary>();
  for (const code of codes) {
    out.set(code, toSlaSummary(computeGroupSla(tickets, [code], ctxIn)));
  }
  return out;
}

/** %SLA รวม HIS+CRM เป็นก้อนเดียว — ตรงกับตัวชี้วัด KPI P1 (p1_ack_sla) เป๊ะ เพราะ metric นั้นตั้ง
 *  streamCodes เป็น ["his","crm"] รวมกัน ไม่ใช่แยกต่อ stream — หน้ารายงาน HIS/CRM ต้องโชว์เลขนี้คู่กับ
 *  %เฉพาะ stream ของตัวเองเสมอ (ผู้ใช้ยืนยัน 2569-09-08 — ห้ามโชว์แค่เลขแยกแล้วอ้างว่า "ตรงกับ KPI") */
export function computeProgrammerCombinedSla(tickets: ReportTicketRow[], ctxIn: SlaCtx): SlaSummary {
  const rows = tickets.filter((t) => isProgrammerStream(t.streamCode));
  if (rows.length === 0) return { intake: 0, ontime: null, total: null, waiting: 0, pct: null };
  return toSlaSummary(computeGroupSla(rows, [...PROGRAMMER_STREAM_CODES], ctxIn));
}

const DESIGN_STATUS_LABEL: Record<string, string> = {
  new: "ใหม่", accepted: "รับงานแล้ว", in_progress: "กำลังทำ", waiting_info: "รอข้อมูล",
  review: "รอตรวจ", delivered: "ส่งงานแล้ว", cancelled: "ยกเลิก",
};

/** เลขที่คำร้อง/สถานะ → outcome label ต่อแถว โดยยืม records จาก computeGroupSla(withRecords) —
 *  ไม่คำนวณเส้นตายซ้ำเองที่นี่ เพื่อการันตีว่าป้ายบนตารางตรงกับตัวเลขสรุปเป๊ะเสมอ */
function buildTicketOutcomeMap(tickets: ReportTicketRow[], ctxIn: SlaCtx): Map<number, string> {
  const codes = [...new Set(tickets.map((t) => t.streamCode))];
  const out = new Map<number, string>();
  for (const code of codes) {
    const r = computeGroupSla(tickets, [code], ctxIn, true);
    for (const rec of r.records ?? []) out.set(rec.id, rec.outcomeLabel);
  }
  return out;
}

/** ผลตัดสิน "ส่งตรงกำหนด" ของงานกราฟิกหนึ่งแถว — ใช้กฎเดียวกับ KPI G1 (computeEffectiveDueDate) แต่
 *  เป็นคนละคำถามจาก SLA ของคำร้อง (G1 วัด "ส่งมอบ" ไม่ใช่ "รับเรื่อง") จึงไม่ผ่าน kpi/compute.ts */
function designOutcomeLabel(d: ReportDesignRow, bh: BusinessHoursConfig, now: Date): { finishedAt: Date | null; label: string; durationMinutes: number | null } {
  const finishedAt = d.deliveredAt ?? d.closedAt;
  if (!d.committedDueDate) {
    return { finishedAt, label: finishedAt ? "จบงาน (ยังไม่เคยยืนยันวันส่ง)" : "ยังไม่ยืนยันวันส่ง", durationMinutes: null };
  }
  // วันลาของกราฟิก — ตัวเดียวกับ KPI G1
  const dbh = withStreamLeave(bh, DESIGN_LEAVE_KEY);
  const pausedMin = computePausedBusinessMinutes(d.pauses, { hardStop: finishedAt ?? now, cfg: dbh });
  const due = computeEffectiveDueDate(d.committedDueDate, pausedMin, dbh, d.acceptedAt ?? d.createdAt).getTime();
  if (finishedAt) {
    const onTime = finishedAt.getTime() <= due;
    return { finishedAt, label: onTime ? "ส่งตรงกำหนด" : "ส่งเกินกำหนด", durationMinutes: null };
  }
  if (now.getTime() > due) return { finishedAt: null, label: "ยังไม่ส่ง — เกินกำหนดแล้ว", durationMinutes: null };
  return { finishedAt: null, label: "รอผล — ยังไม่ส่งและยังไม่เลยกำหนด", durationMinutes: null };
}

/** สร้างแถวตาราง "คำร้องทั้งหมด" จากคำร้อง+งานกราฟิกที่ผู้เรียก query มาแล้ว (ทั้งคู่ควรกรอง
 *  createdAt อยู่ในช่วงเดียวกับ ctxIn.range มาก่อนแล้ว — ฟังก์ชันนี้ไม่กรองช่วงเวลาซ้ำ) */
export function buildAllRequestsRows(
  tickets: ReportTicketRow[],
  designs: ReportDesignRow[],
  ctxIn: SlaCtx,
  statusLabels: Record<string, string | undefined>
): AllRequestsRow[] {
  const outcomeByTicketId = buildTicketOutcomeMap(tickets, ctxIn);
  const ticketRows: AllRequestsRow[] = tickets.map((t) => {
    const finishedAt = t.convertedTicketCreatedAt ?? t.closedAt;
    const durationMinutes = finishedAt
      ? businessMinutesBetween(t.createdAt, finishedAt, withStreamLeave(ctxIn.businessHours, t.streamCode))
      : null;
    return {
      kind: "ticket", id: t.id, requestNo: t.requestNo, href: `/repairs/requests/${t.id}`,
      streamCode: t.streamCode, streamName: t.streamName, streamAccent: t.streamAccent,
      title: t.description, reporterName: t.reporterName, departmentName: t.departmentName,
      priority: t.priority, status: t.status, statusLabel: statusLabels[t.status] ?? t.status,
      createdAt: t.createdAt, finishedAt, durationMinutes,
      slaOutcomeLabel: outcomeByTicketId.get(t.id) ?? "—",
    };
  });
  const designRows: AllRequestsRow[] = designs.map((d) => {
    const outcome = designOutcomeLabel(d, ctxIn.businessHours, ctxIn.now);
    return {
      kind: "design", id: d.id, requestNo: d.requestNo, href: `/design/${d.id}`,
      streamCode: "design", streamName: "งานกราฟิก", streamAccent: "violet",
      title: d.title, reporterName: d.requesterName, departmentName: d.departmentName,
      priority: null, status: d.status, statusLabel: DESIGN_STATUS_LABEL[d.status] ?? d.status,
      createdAt: d.createdAt, finishedAt: outcome.finishedAt, durationMinutes: outcome.durationMinutes,
      slaOutcomeLabel: outcome.label,
    };
  });
  return [...ticketRows, ...designRows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export { streamBoardHref };

// re-export เพื่อให้ผู้เรียก (page.tsx ของรายงาน/overview) import จากไฟล์เดียวได้ครบ ไม่ต้องรู้จัก
// เส้นทาง kpi/compute.ts เอง (ลดจุดที่ต้อง import ผิดสูตรได้)
export { businessMinutesBetween } from "@/lib/business-hours";
export { fmtBusinessMinutes } from "@/lib/business-minutes-format";
