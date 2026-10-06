import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { buildRepairSteps, sentStepLabel, type RepairTimelineInput } from "@/lib/repair-timeline-steps";

/**
 * ตรรกะการแสดงผลของหน้ารายละเอียดใบซ่อม (/repairs/[ticketNo] ธีม nx) — pure ไม่มี React/Prisma
 * หน้าเรียกฝั่ง server แล้วส่งผลลัพธ์ (ข้อความล้วน) ลง client จึงไม่มีปัญหาเขตเวลา/hydration
 */

const MS_DAY = 86_400_000;
/** เลขวันตามปฏิทินไทย — ฟิลด์ @db.Date เก็บเที่ยงคืน UTC บวก 7 ชม. แล้วได้วันเดียวกันเสมอ */
export const thaiDayIndex = (ms: number) => Math.floor((ms + 7 * 3_600_000) / MS_DAY);

export type HeroTone = "" | "warn" | "crit";
export type RepairHero = {
  /** ตัวเลขใหญ่ (null = ไม่มีตัวเลข เช่นใบที่ยกเลิก) */
  n: string | null;
  unit: string;
  tone: HeroTone;
  note: string | null;
  kv: { k: string; v: string; tone?: "crit" | "ok" }[];
};

export type RepairHeroInput = {
  type: string;
  status: string;
  hasVendor: boolean;
  createdAt: Date;
  sentDate: Date | null;
  expectedReturn: Date | null;
  returnedDate: Date | null;
};

/**
 * ตัวเลขพระเอกของใบ เปลี่ยนความหมายตามสถานะ: เลยกำหนดกี่วัน / รออะไหล่มากี่วัน / ส่งซ่อมมากี่วัน / ใช้เวลารวมกี่วัน
 * "เลยกำหนด" ใช้กติกาเดียวกับหน้ารายการและหมวดแจ้งเตือน: วันคาดว่าได้คืนผ่านมาแล้ว (expectedReturn < now)
 */
export function repairTicketHero(t: RepairHeroInput, nowMs: number, waitingPartsLongDays: number, fmtDate: (d: Date) => string): RepairHero {
  const today = thaiDayIndex(nowMs);
  const sentLabel = sentStepLabel(t.type);
  const day = (d: Date) => thaiDayIndex(d.getTime());
  const none = "ยังไม่ได้ระบุ";

  if (t.status === "cancelled") {
    return { n: null, unit: "ใบงานนี้ถูกยกเลิก", tone: "", note: "ไม่นับเป็นค่าใช้จ่าย และไม่แสดงในประวัติซ่อมของเครื่อง", kv: [{ k: "เปิดใบ", v: fmtDate(t.createdAt) }] };
  }

  if (t.status === "returned") {
    const start = t.sentDate ?? t.createdAt;
    const end = t.returnedDate ?? null;
    const kv: RepairHero["kv"] = [{ k: sentLabel, v: t.sentDate ? fmtDate(t.sentDate) : none }];
    if (t.expectedReturn) kv.push({ k: "คาดว่าจะได้คืน", v: fmtDate(t.expectedReturn) });
    kv.push({ k: "รับคืนจริง", v: end ? fmtDate(end) : none, tone: end ? "ok" : undefined });
    if (!end) return { n: null, unit: "รับคืนแล้ว", tone: "", note: "ไม่ได้บันทึกวันที่รับคืน", kv };
    const total = Math.max(0, day(end) - day(start));
    const diff = t.expectedReturn ? day(end) - day(t.expectedReturn) : null;
    const note = diff == null ? null : diff === 0 ? "รับคืนตรงวันที่คาดไว้" : diff < 0 ? `รับคืนเร็วกว่าที่คาดไว้ ${-diff} วัน` : `รับคืนช้ากว่าที่คาดไว้ ${diff} วัน`;
    return { n: String(total), unit: t.sentDate ? `วัน จาก${sentLabel}ถึงรับคืน` : "วัน จากเปิดใบถึงรับคืน", tone: "", note, kv };
  }

  // ── ใบที่ยังเปิดอยู่ ──
  const openDays = Math.max(0, today - day(t.createdAt));
  const sentDays = t.sentDate ? Math.max(0, today - day(t.sentDate)) : null;
  const overdue = t.expectedReturn != null && t.expectedReturn.getTime() < nowMs;
  const lateDays = t.expectedReturn ? today - day(t.expectedReturn) : null;
  const kv: RepairHero["kv"] = [
    { k: sentLabel, v: t.sentDate ? fmtDate(t.sentDate) : none },
    { k: "คาดว่าจะได้คืน", v: t.expectedReturn ? fmtDate(t.expectedReturn) : none, tone: overdue ? "crit" : undefined },
  ];
  const elapsed = sentDays != null ? (t.hasVendor ? `อยู่ที่ร้านมา ${sentDays} วัน` : `${sentLabel}มา ${sentDays} วัน`) : `เปิดใบมา ${openDays} วัน`;

  if (overdue && lateDays != null && lateDays >= 1) {
    return { n: String(lateDays), unit: "วัน เลยกำหนดคืน", tone: "crit", note: elapsed, kv };
  }
  if (t.status === "waiting_parts") {
    return {
      n: String(openDays), unit: "วัน เปิดใบมาแล้ว", tone: openDays >= waitingPartsLongDays ? "warn" : "",
      note: `ติดรออะไหล่ · ระบบเตือนเมื่อรอเกิน ${waitingPartsLongDays} วัน`, kv,
    };
  }
  const note = overdue ? "ครบกำหนดคืนวันนี้" : lateDays != null ? `อีก ${-lateDays} วันถึงกำหนดคืน` : "ยังไม่ได้ระบุวันคาดว่าจะได้คืน";
  return sentDays != null
    ? { n: String(sentDays), unit: `วัน ตั้งแต่${sentLabel}`, tone: overdue ? "warn" : "", note, kv }
    : { n: String(openDays), unit: "วัน เปิดใบมาแล้ว", tone: overdue ? "warn" : "", note, kv };
}

export type RailStep = { key: string; label: string; sub: string; state: "ok" | "now" | "" };

/**
 * ขั้นของรางในธีม nx — ลำดับขั้นมาจาก buildRepairSteps (แหล่งเดียว) เปลี่ยนแค่ป้ายให้สั้นพอสำหรับรางบนมือถือ
 * และข้อความบรรทัดรอง (วันที่ / "ตอนนี้" / "คาด …")
 */
export function repairRailSteps(t: RepairTimelineInput, fmtDate: (d: Date) => string, fmtDateTime: (d: Date) => string): { steps: RailStep[]; current: number } {
  const src = buildRepairSteps(t);
  const closed = t.status === "returned" || t.status === "cancelled";
  const expected = t.expectedReturn ? new Date(t.expectedReturn) : null;
  let current = 0;
  const steps = src.map((s, i): RailStep => {
    const last = i === src.length - 1;
    const state: RailStep["state"] = s.state === "active" || (closed && last) ? "now" : s.state === "done" ? "ok" : "";
    if (state !== "") current = i;
    const label = s.key === "progress" ? (t.status === "waiting_parts" ? REPAIR_STATUS_LABEL.waiting_parts : REPAIR_STATUS_LABEL.in_progress)
      : s.key === "done" ? "รับคืน" : s.key === "cancel" ? "ยกเลิก" : s.label;
    const sub = s.at ? (s.dateOnly ? fmtDate(s.at) : fmtDateTime(s.at))
      : state === "now" ? (closed ? "เสร็จแล้ว" : "ตอนนี้")
      : state === "ok" ? "ผ่านแล้ว"
      : s.key === "done" && expected && !isNaN(expected.getTime()) ? `คาด ${fmtDate(expected)}` : "ยังไม่ถึง";
    return { key: s.key, label, sub, state };
  });
  return { steps, current };
}

export type AuditRow = { id: number; action: string; summary: string | null; byEmail: string | null; createdAt: Date };
export type AuditItem = { key: string; at: Date; text: string; sub: string | null; byEmail: string | null; count: number };

const STATUS_ONLY = /^แก้ไขใบซ่อม: สถานะ: (.+?)→(.+)$/;
const ACTION_LABEL: Record<string, string> = { create: "เปิดใบงาน", update: "แก้ไข", delete: "ลบ", view: "เปิดดู" };
const GROUP_WINDOW_MS = 10 * 60_000;

/**
 * ยุบแถว audit ที่เป็น "สลับสถานะ" ล้วนๆ ของคนเดียวกันที่ติดกันภายใน 10 นาที เป็นรายการเดียว
 * (กดสลับ กำลังซ่อม ↔ รออะไหล่ ไปมา ทำให้ประวัติมีแต่แถวซ้ำ) — แถวชนิดอื่นไม่ยุบ
 * @param rows เรียงใหม่สุดก่อน (desc) · @param humanize แปลงรหัสสถานะดิบเป็นคำไทย
 */
export function groupRepairAudit(rows: AuditRow[], humanize: (s: string | null) => string): AuditItem[] {
  const out: AuditItem[] = [];
  let i = 0;
  while (i < rows.length) {
    const r = rows[i];
    const m = STATUS_ONLY.exec(humanize(r.summary));
    if (!m) {
      const text = humanize(r.summary);
      // summary บอกการกระทำอยู่แล้ว ("เปิดใบงานซ่อม", "ลบความคิดเห็น: …") — ใช้ป้าย action เฉพาะแถวที่ไม่มี summary
      out.push({ key: `a${r.id}`, at: r.createdAt, text: text === "-" ? (ACTION_LABEL[r.action] ?? r.action) : text, sub: null, byEmail: r.byEmail, count: 1 });
      i++;
      continue;
    }
    // สะสมแถวสลับสถานะที่ติดกัน (rows เป็น desc: ตัวแรก = ล่าสุด)
    const run: { from: string; to: string; row: AuditRow }[] = [{ from: m[1].trim(), to: m[2].trim(), row: r }];
    let j = i + 1;
    while (j < rows.length) {
      const n = rows[j];
      const mm = STATUS_ONLY.exec(humanize(n.summary));
      if (!mm || n.byEmail !== r.byEmail || run[run.length - 1].row.createdAt.getTime() - n.createdAt.getTime() > GROUP_WINDOW_MS) break;
      run.push({ from: mm[1].trim(), to: mm[2].trim(), row: n });
      j++;
    }
    if (run.length === 1) {
      out.push({ key: `a${r.id}`, at: r.createdAt, text: `เปลี่ยนสถานะ ${run[0].from} → ${run[0].to}`, sub: null, byEmail: r.byEmail, count: 1 });
    } else {
      const asc = [...run].reverse();
      out.push({
        key: `g${r.id}`, at: r.createdAt, text: `สลับสถานะ ${run.length} ครั้ง ล่าสุดเป็น ${run[0].to}`,
        sub: [asc[0].from, ...asc.map((x) => x.to)].join(" → "), byEmail: r.byEmail, count: run.length,
      });
    }
    i = j;
  }
  return out;
}
