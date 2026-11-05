import "server-only";
import { prisma } from "@/lib/prisma";
import { DESIGN_LEAVE_KEY, nextBusinessStart, withStreamLeave, type BusinessHoursConfig } from "@/lib/business-hours";
import { todayISOInThailand, TH_TIME_ZONE } from "@/lib/utils";
import { DESIGN_LEAVE_NAME, leaveRangeText } from "@/lib/service-leave";

/** ประกาศวันลาที่แสดงบนหน้าสาธารณะ (/service, /report-issue, /design-request) */
export type LeaveNotice = {
  /** RequestStream.code หรือ DESIGN_LEAVE_KEY */
  streamCode: string;
  streamName: string;
  /** "12–13 พ.ย. 69" */
  rangeText: string;
  /** "ครึ่งเช้า" / "ครึ่งบ่าย" หรือ null = ทั้งวัน (เฉพาะรายการวันเดียว) */
  partText: string | null;
  /** เวลาที่นาฬิกาเริ่มเดินอีกครั้ง เช่น "ส. 14 พ.ย. 69 09:00" */
  resumeText: string;
  note: string | null;
};

const FMT = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, weekday: "short", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * วันลาที่ติ๊ก "แสดงประกาศ" และครอบวันนี้ (ปฏิทินไทย) — ใช้ cfg ชุดเดียวกับเส้นตาย (loadBusinessHours)
 * จึงบอกเวลาที่จะเริ่มดำเนินการได้ตรงกับที่ระบบนับจริง · `codes` ว่าง = ทุกช่องรวมงานกราฟิก
 */
export async function loadLeaveNotices(cfg: BusinessHoursConfig, codes?: string[]): Promise<LeaveNotice[]> {
  const today = new Date(`${todayISOInThailand()}T00:00:00Z`);
  const all = !codes?.length;
  const streamCodes = (codes ?? []).filter((c) => c !== DESIGN_LEAVE_KEY);
  const wantDesign = all || codes!.includes(DESIGN_LEAVE_KEY);
  const scopes = [
    ...(all || streamCodes.length
      ? [{ target: "stream", stream: { deletedAt: null, active: true, ...(all ? {} : { code: { in: streamCodes } }) } }]
      : []),
    ...(wantDesign ? [{ target: "design" }] : []),
  ];
  if (scopes.length === 0) return [];
  const rows = await prisma.serviceLeave.findMany({
    where: { announce: true, startDate: { lte: today }, endDate: { gte: today }, OR: scopes },
    include: { stream: { select: { code: true, name: true, sortOrder: true } } },
    orderBy: { startDate: "asc" },
  });
  const now = new Date();
  const seen = new Set<string>();
  const out: LeaveNotice[] = [];
  const order = (r: (typeof rows)[number]) => r.stream?.sortOrder ?? 9999; // งานกราฟิกต่อท้าย
  for (const r of [...rows].sort((a, b) => order(a) - order(b))) {
    const code = r.target === "design" ? DESIGN_LEAVE_KEY : r.stream?.code;
    if (!code || seen.has(code)) continue; // ช่องเดียวมีครึ่งเช้า+ครึ่งบ่ายสองรายการ → ประกาศเดียว
    seen.add(code);
    const single = r.startDate.getTime() === r.endDate.getTime();
    const resume = nextBusinessStart(now, withStreamLeave(cfg, code));
    out.push({
      streamCode: code,
      streamName: r.stream?.name ?? DESIGN_LEAVE_NAME,
      rangeText: leaveRangeText(r.startDate, r.endDate),
      partText: single && r.part === "am" ? "ครึ่งเช้า" : single && r.part === "pm" ? "ครึ่งบ่าย" : null,
      resumeText: FMT.format(resume),
      note: r.note,
    });
  }
  return out;
}
