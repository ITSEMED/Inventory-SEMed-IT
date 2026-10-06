/**
 * แปลงแถว SystemIncident จากฐานข้อมูลเป็น IncidentViewRow ที่ส่งลง client ได้ — จัดรูปวันที่ตามเวลาไทยที่นี่ที่เดียว
 * (Vercel เป็น UTC และเบราว์เซอร์ของผู้ใช้อาจตั้งเขตเวลาอื่น — หน้าจอจึงไม่จัดรูปวันที่เอง) ใช้ทั้งหน้าทะเบียนและหน้ารายละเอียด
 */
import type { IncidentCategory, IncidentResponsibility } from "@prisma/client";
import { thDateKey } from "@/lib/business-hours";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { IncidentViewRow } from "@/lib/incidents-view";

const DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
const TIME = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });
const time = (d: Date) => `${TIME.format(d)} น.`;
const label = (d: Date | null) => (d ? `${DATE.format(d)} ${time(d)}` : null);

export type IncidentDbRow = {
  id: number;
  category: IncidentCategory;
  title: string;
  responsibility: IncidentResponsibility;
  vendorId: number | null;
  vendor: { name: string } | null;
  repairRequest: { id: number; requestNo: string } | null;
  cause: string | null;
  note: string | null;
  detectedAt: Date;
  actionStartedAt: Date | null;
  mitigatedAt: Date | null;
  restoredAt: Date | null;
};

export function toIncidentViewRow(r: IncidentDbRow): IncidentViewRow {
  const dayKey = thDateKey(r.detectedAt);
  return {
    id: r.id, category: r.category, title: r.title, responsibility: r.responsibility,
    vendorId: r.vendorId, vendorName: r.vendor?.name ?? null,
    requestId: r.repairRequest?.id ?? null, requestNo: r.repairRequest?.requestNo ?? null,
    cause: r.cause, note: r.note,
    detMs: r.detectedAt.getTime(), actMs: r.actionStartedAt?.getTime() ?? null, mitMs: r.mitigatedAt?.getTime() ?? null, resMs: r.restoredAt?.getTime() ?? null,
    dayKey, monthIndex: Number(dayKey.slice(0, 4)) * 12 + Number(dayKey.slice(5, 7)) - 1,
    detDate: DATE.format(r.detectedAt), detTime: time(r.detectedAt),
    detLabel: label(r.detectedAt) ?? "", actLabel: label(r.actionStartedAt), mitLabel: label(r.mitigatedAt), resLabel: label(r.restoredAt),
    resDate: r.restoredAt ? DATE.format(r.restoredAt) : null,
    detIso: r.detectedAt.toISOString(), actIso: r.actionStartedAt?.toISOString() ?? null, mitIso: r.mitigatedAt?.toISOString() ?? null, resIso: r.restoredAt?.toISOString() ?? null,
  };
}
