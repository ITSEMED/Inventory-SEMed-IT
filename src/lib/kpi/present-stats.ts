import "server-only";
import { prisma } from "@/lib/prisma";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { businessMinutesBetween, withStreamLeave } from "@/lib/business-hours";
import { computeRequestPausedMinutes } from "@/lib/work-pause";
import { getRequestStreams, slaMinutesFor } from "@/lib/stream-config";
import { isProgrammerStream } from "@/lib/programmer-workflow";
import { IMPACT_META } from "@/lib/request-priority";
import { STATUS_META } from "@/app/(main)/repairs/requests/shared";
import type { PresentRequest } from "./present-view.pure";

const TH_OFFSET_MS = 7 * 60 * 60 * 1000;
const thMonth = (d: Date) => new Date(d.getTime() + TH_OFFSET_MS).getUTCMonth() + 1;
const thYear = (d: Date) => new Date(d.getTime() + TH_OFFSET_MS).getUTCFullYear();

/**
 * คำร้องของปี (ตามวันที่แจ้ง เวลาไทย) สำหรับสไลด์สถิติของโหมดนำเสนอ KPI — **ข้อมูลประกอบ ไม่ใช่ค่า KPI**
 *
 * เวลาเป็นนาทีทำการจาก business-hours.ts · จุดหยุดนาฬิกาเดียวกับ KPI: IT = เปิดใบซ่อม (หรือปิดงาน) หักช่วงรออะไหล่,
 * HIS/CRM = ส่งทดสอบ (หรือปิดงาน) · ไฟล์นี้ไม่ตัดสินว่าใบไหนทัน SLA — ผลตัดสินอยู่ที่ M2/P1 (kpi/compute.ts) ที่เดียว
 * เกณฑ์ SLA ที่ส่งไปด้วยใช้วาดเส้นอ้างอิงบนแท่งเท่านั้น
 */
export async function loadPresentRequests(year: number): Promise<PresentRequest[]> {
  const from = new Date(Date.UTC(year, 0, 1) - TH_OFFSET_MS);
  const to = new Date(Date.UTC(year + 1, 0, 1) - TH_OFFSET_MS - 1);
  const [rows, cfg, bh] = await Promise.all([
    prisma.repairRequest.findMany({
      where: { deletedAt: null, createdAt: { gte: from, lte: to } },
      select: {
        requestNo: true, createdAt: true, closedAt: true, respondedAt: true, testingAt: true, status: true, priority: true,
        reporterName: true, reporterSurname: true, problemTypes: true, rating: true, ratingComment: true, description: true,
        stream: { select: { code: true, name: true } },
        department: { select: { name: true } },
        convertedTicket: { select: { createdAt: true } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    getTicketConfig(),
    loadBusinessHours([year]),
  ]);
  const streams = await getRequestStreams(cfg);
  const slaOf = new Map(streams.map((s) => [s.code, s.sla]));

  return rows.map((r): PresentRequest => {
    const programmer = isProgrammerStream(r.stream.code);
    const end = programmer ? r.testingAt ?? r.closedAt : r.convertedTicket?.createdAt ?? r.closedAt;
    // วันลาของผู้ให้บริการของช่องนี้ — ตัวเดียวกับ KPI (resMin เทียบกับ resSla ในโหมดนำเสนอ)
    const sbh = withStreamLeave(bh.config, r.stream.code);
    const paused = end ? computeRequestPausedMinutes(r.pauses, { hardStop: end, cfg: sbh }) : 0;
    const sla = slaOf.get(r.stream.code);
    return {
      no: r.requestNo,
      month: thMonth(r.createdAt),
      streamCode: r.stream.code,
      streamName: r.stream.name,
      programmer,
      department: r.department?.name ?? null,
      reporter: [r.reporterName, r.reporterSurname].filter(Boolean).join(" ").trim(),
      types: r.problemTypes,
      priority: r.priority,
      priorityLabel: IMPACT_META[r.priority].label,
      status: r.status,
      statusLabel: STATUS_META[r.status]?.label ?? r.status,
      ackMin: r.respondedAt ? round1(businessMinutesBetween(r.createdAt, r.respondedAt, sbh)) : null,
      resMin: end ? round1(Math.max(0, businessMinutesBetween(r.createdAt, end, sbh) - paused)) : null,
      ackSla: sla ? slaMinutesFor(sla.respondMinutes, r.priority, sla.defaultMinutes) : cfg.slaDefaultMinutes,
      resSla: sla ? slaMinutesFor(sla.resolveMinutes, r.priority, sla.defaultMinutes) : cfg.slaDefaultMinutes,
      // ปิดข้ามปีไม่นับเป็น "ปิดในเดือน" ของปีนี้ แต่ยังนับว่าไม่ค้าง (เดือน 13 = หลังสิ้นปี)
      closedMonth: r.closedAt ? (thYear(r.closedAt) === year ? thMonth(r.closedAt) : 13) : null,
      rating: r.rating,
      comment: r.ratingComment ? r.ratingComment.slice(0, 200) : null,
      // ตัดตั้งแต่ต้นทาง — description ยาวไม่จำกัด และทั้งปีถูกส่งลง client
      summary: r.description.replace(/\s+/g, " ").slice(0, 100),
    };
  });
}

const round1 = (v: number) => Math.round(v * 10) / 10;
