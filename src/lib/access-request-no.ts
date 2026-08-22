import type { AccessRequestKind } from "@prisma/client";
import { TH_TIME_ZONE } from "@/lib/utils";

/**
 * เลขที่คำขอสิทธิ์ — AR-YYYYMMDD-NNNN (ขอสิทธิ์) / RV-YYYYMMDD-NNNN (ยกเลิกสิทธิ์)
 *
 * ใช้วันที่ตามโซนเวลาไทยเสมอ (ไม่ใช่ `now.getFullYear()` ตรง ๆ แบบที่ procurement-request/route.ts
 * ทำ) เพราะ Vercel รันเป็น UTC — ถ้าใช้วันที่ server ตรง ๆ ใบที่ยื่นหลัง 17:00 UTC (เที่ยงคืนไทย)
 * จะได้ prefix ผิดวันไปหนึ่งวัน
 */
export function accessDailyPrefix(kind: AccessRequestKind, now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TH_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  const dateStr = `${get("year")}${get("month")}${get("day")}`;
  const prefix = kind === "grant" ? "AR" : "RV";
  return `${prefix}-${dateStr}-`;
}

export function formatAccessRequestNo(prefix: string, seq: number): string {
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

/** เลขลำดับถัดไปจากเลขที่ล่าสุดในวันเดียวกัน (prefix เดียวกัน) — ใช้กับ findFirst({ orderBy: "desc" }) */
export function nextAccessRequestSeq(prefix: string, lastRequestNo: string | null): number {
  if (!lastRequestNo) return 1;
  const n = parseInt(lastRequestNo.slice(prefix.length), 10);
  return (Number.isFinite(n) ? n : 0) + 1;
}
