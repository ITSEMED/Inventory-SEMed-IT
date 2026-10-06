import { HOLD_REASON_TH, formatDuration, timeToMinutes, type HoldReason } from "@/lib/utils/visit-round";

/**
 * มุมมองของหน้า "ช่างเข้าซ่อมบำรุง (on-site)" ธีม nx — pure ไม่มี React/prisma
 *
 * สถานะของใบงานในฐานข้อมูลมีแค่ open/completed/cancelled ซึ่งบอกไม่ได้ว่าใบที่ยังเปิดอยู่ "รอใคร"
 * ไฟล์นี้อ่านคำตอบจากรอบล่าสุดของใบงาน (นัด → เข้า → ออก → เซ็น → ผลของรอบ) แล้วให้ทุกหน้าจอใช้คำตอบเดียวกัน:
 * แถบวัน, ช่องนับ "ตอนนี้รอใคร", ประโยคบนหน้าใบงาน และปุ่มขั้นถัดไป
 *
 * วันที่ทั้งหมดเป็น "YYYY-MM-DD" ตามปฏิทินไทย — "วันนี้" และเวลาปัจจุบัน server เป็นคนคิดแล้วส่งลงมา (Vercel เป็น UTC)
 */

export type ViewRound = {
  id?: number;
  roundNo: number;
  /** ISO หรือ "YYYY-MM-DD" — คอลัมน์เป็น DATE จึงใช้แค่ 10 ตัวแรก */
  visitDate: string;
  scheduledTime: string | null;
  startTime: string | null;
  endTime: string | null;
  technicianName: string | null;
  outcome: "done" | "hold";
  holdReason: HoldReason | null;
  holdNote: string | null;
  signedAt: string | null;
};

/** ขั้นของรอบล่าสุด */
export type WaitStep = "none" | "upcoming" | "due" | "missed" | "onsite" | "unclosed" | "sign" | "rebook" | "close";
/** ตอนนี้รอใคร — ช่อง 4 ช่องบนหน้ารายการ */
export type WaitKind = "vendor" | "sign" | "rebook" | "close";
export type WaitTone = "muted" | "warn" | "crit" | "info" | "ok";
/** ปุ่มขั้นถัดไปของใบงาน — หน้าจอแปลงเป็นการเปิดหน้าต่างที่ตรงกัน */
export type WaitActionKey = "add" | "start" | "move" | "end" | "sign" | "close";

export type VisitWait<R extends ViewRound = ViewRound> = {
  step: WaitStep;
  kind: WaitKind;
  tone: WaitTone;
  title: string;
  note: string | null;
  action: { key: WaitActionKey; label: string };
  /** รอบล่าสุด (null = ใบงานไม่มีรอบ) */
  round: R | null;
};

export const WAIT_KINDS: WaitKind[] = ["vendor", "sign", "rebook", "close"];
export const WAIT_KIND_META: Record<WaitKind, { label: string; hint: string }> = {
  vendor: { label: "รอช่าง", hint: "นัดไว้ ถึงวันนัด หรือช่างอยู่หน้างาน" },
  sign: { label: "รอปิดรอบ", hint: "ยังไม่มีเวลาออกหรือลายเซ็นช่าง" },
  rebook: { label: "รอเรานัดรอบใหม่", hint: "รอบล่าสุดค้าง ยังไม่ได้นัดต่อ" },
  close: { label: "รอเราปิดงาน", hint: "จบงานแล้ว ยังไม่ลงค่าใช้จ่าย" },
};

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

export const dateKeyOf = (v: string): string => v.slice(0, 10);
const utcOf = (key: string): number => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));

/** จำนวนวันจาก a ถึง b (b − a) */
export function dayDiff(aKey: string, bKey: string): number {
  return Math.round((utcOf(bKey) - utcOf(aKey)) / 86_400_000);
}

export function shiftKey(key: string, days: number): string {
  return new Date(utcOf(key) + days * 86_400_000).toISOString().slice(0, 10);
}

/** "8 ต.ค." */
export function shortDate(key: string): string {
  return `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1] ?? ""}`;
}

/** "8 ต.ค. 69" */
export function shortDateYear(key: string): string {
  return `${shortDate(key)} ${String(Number(key.slice(0, 4)) + 543).slice(2)}`;
}

/** "พ." */
export function dowOf(key: string): string {
  return DOW[new Date(utcOf(key)).getUTCDay()];
}

export const sortByRoundNo = <R extends { roundNo: number }>(rounds: R[]): R[] => [...rounds].sort((a, b) => a.roundNo - b.roundNo);

/** เหตุผลที่รอบค้าง เป็นข้อความเดียว */
export function holdText(r: { holdReason: HoldReason | null; holdNote: string | null }): string {
  if (r.holdReason === "other") return r.holdNote?.trim() || HOLD_REASON_TH.other;
  return r.holdReason ? HOLD_REASON_TH[r.holdReason] : "ไม่ได้ระบุ";
}

/** ช่างมาช้ากว่าเวลานัดกี่นาที — ไม่มีเวลาครบทั้งคู่ = null · มาก่อนหรือตรงเวลา = 0 */
export function lateMinutes(r: { scheduledTime: string | null; startTime: string | null }): number | null {
  const sch = timeToMinutes(r.scheduledTime);
  const start = timeToMinutes(r.startTime);
  if (sch == null || start == null) return null;
  return Math.max(0, start - sch);
}

/**
 * ใบงานที่ยังเปิดอยู่ ตอนนี้รอใครและต้องทำอะไรต่อ
 *
 * เรียงตามลำดับที่เกิดจริงของหนึ่งรอบ: นัด → เข้า → ออก → เซ็น → (ค้าง = นัดรอบใหม่ / จบ = ลงค่าใช้จ่ายแล้วปิดงาน)
 * รอบที่มีลายเซ็นแต่ไม่มีเวลาเข้า-ออก (ข้อมูลรุ่นเก่า) ถือว่าจบรอบแล้ว
 */
export function visitWait<R extends ViewRound>(rounds: R[], todayKey: string, nowHM: string | null): VisitWait<R> {
  const last = sortByRoundNo(rounds).at(-1) ?? null;
  if (!last) {
    return { step: "none", kind: "vendor", tone: "muted", title: "ยังไม่มีรอบเข้างาน", note: null, action: { key: "add", label: "เพิ่มรอบเข้างาน" }, round: null };
  }
  const key = dateKeyOf(last.visitDate);
  const diff = dayDiff(todayKey, key);
  const at = last.scheduledTime ? ` ${last.scheduledTime} น.` : "";
  const started = !!last.startTime;
  const signed = !!last.signedAt;

  if (!started && !signed) {
    if (diff > 0) {
      return { step: "upcoming", kind: "vendor", tone: "muted", title: "นัดช่างไว้แล้ว", note: `${shortDate(key)}${at} · อีก ${diff} วัน`, action: { key: "move", label: "เลื่อนนัด" }, round: last };
    }
    if (diff === 0) {
      return { step: "due", kind: "vendor", tone: "warn", title: "ถึงวันนัด รอช่างเข้า", note: last.scheduledTime ? `นัดวันนี้${at}` : "นัดวันนี้ ร้านไม่ได้แจ้งเวลา", action: { key: "start", label: "บันทึกเวลาเข้า" }, round: last };
    }
    return { step: "missed", kind: "vendor", tone: "crit", title: `เลยวันนัด ${-diff} วัน ช่างยังไม่เข้า`, note: `นัด ${shortDate(key)}${at}`, action: { key: "move", label: "เลื่อนนัด" }, round: last };
  }

  if (started && !last.endTime && !signed) {
    if (diff === 0) {
      const start = timeToMinutes(last.startTime);
      const now = timeToMinutes(nowHM);
      const passed = start != null && now != null && now >= start ? formatDuration(now - start) : null;
      return { step: "onsite", kind: "vendor", tone: "info", title: "ช่างอยู่หน้างาน", note: `เข้า ${last.startTime} น.${passed ? ` · ผ่านมา ${passed}` : ""}`, action: { key: "end", label: "บันทึกเวลาออก" }, round: last };
    }
    // มีเวลาเข้าของวันก่อนแต่ไม่มีเวลาออก = ลืมลง ไม่ใช่ช่างยังอยู่
    return { step: "unclosed", kind: "sign", tone: "warn", title: "ยังไม่ได้บันทึกเวลาออก", note: `รอบที่ ${last.roundNo} · ${shortDate(key)} เข้า ${last.startTime} น.`, action: { key: "end", label: "บันทึกเวลาออก" }, round: last };
  }

  if (!signed) {
    return { step: "sign", kind: "sign", tone: "warn", title: "ช่างออกแล้ว ยังไม่เซ็นรับงาน", note: `รอบที่ ${last.roundNo} · ${shortDate(key)}`, action: { key: "sign", label: "ให้ช่างเซ็น" }, round: last };
  }

  if (last.outcome === "hold") {
    const detail = last.holdReason && last.holdReason !== "other" ? last.holdNote?.trim() : null;
    return { step: "rebook", kind: "rebook", tone: "warn", title: `ค้างเพราะ${holdText(last)}`, note: `${detail ? `${detail} · ` : ""}ต้องนัดช่างรอบใหม่`, action: { key: "add", label: "เพิ่มรอบเข้างาน" }, round: last };
  }

  return { step: "close", kind: "close", tone: "ok", title: "ช่างจบงานและเซ็นแล้ว", note: "ลงค่าอะไหล่และค่าแรงให้ครบ แล้วปิดงาน", action: { key: "close", label: "ลงค่าใช้จ่ายและปิดงาน" }, round: last };
}

/** สถานะของรอบหนึ่งบนแถบวันและในกล่องรอบ */
export type RoundPhase = "plan" | "live" | "ended";
export function roundPhase(r: { startTime: string | null; endTime: string | null; signedAt: string | null }): RoundPhase {
  if (!r.startTime && !r.signedAt) return "plan";
  if (r.startTime && !r.endTime && !r.signedAt) return "live";
  return "ended";
}

export type RibbonEvent<V, R> = { visit: V; round: R };
export type RibbonDay<V, R> = { key: string; events: RibbonEvent<V, R>[] };

/** แถบวัน: วันนี้ + (days − 1) วันข้างหน้า แต่ละวันเรียงตามเวลานัด (ไม่ระบุเวลา = ท้ายวัน) */
export function buildRibbon<R extends ViewRound, V extends { rounds: R[] }>(visits: V[], todayKey: string, days = 8): RibbonDay<V, R>[] {
  const out: RibbonDay<V, R>[] = Array.from({ length: days }, (_, i) => ({ key: shiftKey(todayKey, i), events: [] }));
  const index = new Map(out.map((d) => [d.key, d]));
  for (const visit of visits) {
    for (const round of visit.rounds) index.get(dateKeyOf(round.visitDate))?.events.push({ visit, round });
  }
  const order = (r: ViewRound) => timeToMinutes(r.scheduledTime ?? r.startTime) ?? 1440;
  for (const d of out) d.events.sort((a, b) => order(a.round) - order(b.round));
  return out;
}

export type DayBar = {
  /** ชั่วโมงเริ่ม-จบของแกน (ขยายเองเมื่อมีเวลานอกช่วง 08–18) */
  fromHour: number;
  toHour: number;
  ticks: { label: string; pct: number }[];
  /** ตำแหน่งเป็น % ของแกน */
  sched: number | null;
  start: number | null;
  end: number | null;
  live: boolean;
};

/**
 * แถบเวลาของวัน — ขีดประ = เวลานัด, แท่ง = ช่วงที่ช่างอยู่หน้างาน
 * `nowHM` ส่งมาเฉพาะรอบของวันนี้ที่ช่างยังไม่ออก (แท่งวิ่งถึงเวลาปัจจุบัน) รอบอื่นส่ง null
 */
export function dayBar(r: { scheduledTime: string | null; startTime: string | null; endTime: string | null }, nowHM: string | null): DayBar {
  const sch = timeToMinutes(r.scheduledTime);
  const start = timeToMinutes(r.startTime);
  const endReal = timeToMinutes(r.endTime);
  const live = start != null && endReal == null && nowHM != null;
  const now = live ? timeToMinutes(nowHM) : null;
  const end = endReal ?? (now != null && start != null && now >= start ? now : null);
  const all = [sch, start, end].filter((m): m is number => m != null);
  const fromHour = Math.min(8, ...all.map((m) => Math.floor(m / 60)));
  const toHour = Math.max(18, ...all.map((m) => Math.ceil(m / 60)));
  const span = (toHour - fromHour) * 60;
  const pct = (m: number | null) => (m == null ? null : Math.round(((m - fromHour * 60) / span) * 1000) / 10);
  const step = toHour - fromHour > 12 ? 4 : 2;
  const ticks: DayBar["ticks"] = [];
  for (let h = fromHour; h <= toHour; h += step) ticks.push({ label: `${String(h).padStart(2, "0")}:00`, pct: pct(h * 60) ?? 0 });
  // ป้ายสุดท้ายต้องเป็นปลายแกนเสมอ — ป้ายที่อยู่ชิดปลายแกนเกินไปตัดทิ้ง ไม่งั้นตัวเลขทับกันบนจอแคบ
  if (ticks.at(-1)?.pct !== 100) {
    while (ticks.length > 1 && 100 - ticks[ticks.length - 1].pct < 14) ticks.pop();
  }
  if (ticks.at(-1)?.pct !== 100) ticks.push({ label: `${String(toHour).padStart(2, "0")}:00`, pct: 100 });
  return { fromHour, toHour, ticks, sched: pct(sch), start: pct(start), end: start != null ? pct(end) : null, live: live && end != null };
}

/** ใบที่ปิดงานแล้ว มีค่าใช้จ่าย แต่ยังไม่มีใบเบิกจ่ายผูกอยู่ */
export function needsExpense(v: { status: string; totalCost: number | null; expenseCount: number }): boolean {
  return v.status === "completed" && (v.totalCost ?? 0) > 0 && v.expenseCount === 0;
}
