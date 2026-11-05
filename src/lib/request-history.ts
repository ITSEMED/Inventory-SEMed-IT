import { businessMinutesBetween, addBusinessMinutes, type BusinessHoursConfig, withStreamLeave } from "@/lib/business-hours";
import { isDeclinedRequest } from "@/lib/request-declined";
import { TH_TIME_ZONE } from "@/lib/utils";

/**
 * แถวของหน้าประวัติคำร้อง (/repairs/requests/history, /his/history, /crm/history) — ทั้ง 3 หน้าใช้
 * หน้าจอเดียวกัน (components/service-desk/request-history-view.tsx) จึงใช้ชนิดแถวเดียวกัน
 *
 * ทุกค่าเป็นข้อความ/ตัวเลข (ไม่มี Date) เพราะส่งข้าม server → client และเวลาทั้งหมดคิดฝั่ง server
 * ด้วยปฏิทินไทย — runtime บน Vercel เป็น UTC ถ้าให้ client แบ่งเดือนเองจะคลาด 7 ชม.
 */
export type RequestHistoryRow = {
  id: number;
  requestNo: string;
  reporter: string;
  dept: string | null;
  description: string;
  location: string;
  priority: string;
  priorityLabel: string;
  createdAt: string;
  closedAt: string | null;
  /** วันที่ปิดตามปฏิทินไทย "YYYY-MM-DD" และเลขเดือน (ปี×12+เดือน) — ใช้กรองช่วงเวลาและกราฟรายเดือน */
  closedDay: string | null;
  closedYm: number | null;
  /** นาทีทำการตั้งแต่แจ้งจนปิด / จนตอบรับ — null = ไม่มีข้อมูล */
  resolveMinutes: number | null;
  respondMinutes: number | null;
  /** ตอบรับทันเส้นตาย SLA ไหม — null = ไม่ได้คำนวณ (หน้า IT) หรือไม่เคยกดรับเรื่อง */
  respondOnTime: boolean | null;
  ticketNo: string | null;
  rating: number | null;
  ratingComment: string | null;
  declined: boolean;
};

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: TH_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
/** วันที่ตามปฏิทินไทย → { day: "YYYY-MM-DD", ym: ปี×12+เดือน(0-11) } */
export function thaiDayParts(d: Date): { day: string; ym: number } {
  const day = DAY.format(d);
  return { day, ym: Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 };
}

type SourceRequest = {
  id: number; requestNo: string; reporterName: string; reporterSurname: string | null; description: string; location: string;
  priority: string; status: string; resolutionNote: string | null; createdAt: Date; closedAt: Date | null; respondedAt: Date | null;
  rating: number | null; ratingComment: string | null;
  department: { name: string } | null;
  convertedTicket?: { ticketNo: string } | null;
};

export function toHistoryRow(
  r: SourceRequest,
  opts: {
    priorityLabels: Record<string, string>; businessHours: BusinessHoursConfig; /** นาที SLA ตอบรับของใบนี้ — ไม่ส่ง = ไม่ตัดสินทัน/ไม่ทัน */ respondSlaMinutes?: number;
    /** รหัสช่องของคำร้อง — ใช้เลือกวันลาของผู้ให้บริการ (withStreamLeave) · ไม่ส่ง = ไม่หักวันลา */ streamCode?: string;
  },
): RequestHistoryRow {
  const closed = r.closedAt ? thaiDayParts(r.closedAt) : null;
  const bh = withStreamLeave(opts.businessHours, opts.streamCode);
  const respondDue = opts.respondSlaMinutes != null ? addBusinessMinutes(r.createdAt, opts.respondSlaMinutes, bh) : null;
  return {
    id: r.id,
    requestNo: r.requestNo,
    reporter: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
    dept: r.department?.name ?? null,
    description: r.description,
    location: r.location,
    priority: r.priority,
    priorityLabel: opts.priorityLabels[r.priority] ?? r.priority,
    createdAt: r.createdAt.toISOString(),
    closedAt: r.closedAt?.toISOString() ?? null,
    closedDay: closed?.day ?? null,
    closedYm: closed?.ym ?? null,
    resolveMinutes: r.closedAt ? businessMinutesBetween(r.createdAt, r.closedAt, bh) : null,
    respondMinutes: r.respondedAt ? businessMinutesBetween(r.createdAt, r.respondedAt, bh) : null,
    respondOnTime: r.respondedAt && respondDue ? r.respondedAt.getTime() <= respondDue.getTime() : null,
    ticketNo: r.convertedTicket?.ticketNo ?? null,
    rating: r.rating,
    ratingComment: r.ratingComment,
    declined: isDeclinedRequest(r),
  };
}
