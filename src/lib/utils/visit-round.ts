/**
 * ตรรกะของ "รอบเข้างาน" ของช่าง on-site — pure ไม่มี React/prisma เขียนเทสได้ตรง ๆ
 *
 * เวลาเก็บเป็นข้อความ "HH:mm" ไม่ใช่ชนิดวันเวลา เพราะชนิดวันเวลาจะลากโซนเวลาเข้ามา
 * แล้วเวลาเพี้ยนข้ามวันตอนแสดงผล — ที่นี่จึงต้องมีตัวตรวจรูปแบบเองให้ครบ
 */

export type RoundOutcome = "done" | "hold";
export type HoldReason = "parts" | "owner" | "scope" | "other";

export const HOLD_REASON_TH: Record<HoldReason, string> = {
  parts: "รออะไหล่",
  owner: "รอนัดเจ้าของเครื่อง / เข้าพื้นที่ไม่ได้",
  scope: "งานใหญ่ ทำไม่จบในรอบเดียว",
  other: "อื่นๆ",
};

export const HOLD_REASONS: HoldReason[] = ["parts", "owner", "scope", "other"];

/** "9:5" → "09:05" · ค่าที่ใช้ไม่ได้ → null (ถือว่าไม่ได้กรอก ดีกว่าเก็บขยะลง DB) */
export function normalizeTime(raw: string | null | undefined): string | null {
  const t = raw?.trim();
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/** นาทีตั้งแต่เที่ยงคืน — ใช้เรียงลำดับและเทียบเข้า/ออก */
export function timeToMinutes(hhmm: string | null | undefined): number | null {
  const t = normalizeTime(hhmm);
  if (!t) return null;
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
}

export type RoundInput = {
  visitDate: string;
  scheduledTime?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  technicianName?: string | null;
  outcome: RoundOutcome;
  holdReason?: HoldReason | null;
  holdNote?: string | null;
};

/**
 * ตรวจรอบก่อนบันทึก — คืนข้อความไทย หรือ null ถ้าผ่าน
 * กฎที่ตั้งใจ **ไม่** บังคับ: ไม่บังคับกรอกเวลา (ร้านหลายเจ้าไม่บอกเวลาแน่นอน)
 * และไม่บังคับชื่อช่างตอนสร้างรอบ (นัดไว้ก่อนแล้วค่อยรู้ว่าใครมาเป็นเรื่องปกติ)
 */
export function validateRound(input: RoundInput): string | null {
  if (!input.visitDate?.trim()) return "ต้องระบุวันที่ช่างเข้า";
  if (Number.isNaN(new Date(input.visitDate).getTime())) return "วันที่ไม่ถูกต้อง";

  for (const [label, raw] of [["เวลานัด", input.scheduledTime], ["เวลาเข้า", input.startTime], ["เวลาออก", input.endTime]] as const) {
    if (raw?.trim() && normalizeTime(raw) == null) return `${label}ไม่ถูกต้อง — ใส่รูปแบบ ชม:นาที เช่น 09:30`;
  }

  const start = timeToMinutes(input.startTime);
  const end = timeToMinutes(input.endTime);
  // งานข้ามเที่ยงคืนไม่เคยเกิดกับช่าง on-site — ถ้าเจอแปลว่ากรอกสลับช่อง บอกไปตรง ๆ ดีกว่าปล่อยผ่าน
  if (start != null && end != null && end < start) return "เวลาออกต้องไม่ก่อนเวลาเข้า";
  if (end != null && start == null) return "กรอกเวลาออกแล้วต้องกรอกเวลาเข้าด้วย";

  if (input.outcome === "hold") {
    if (!input.holdReason) return "รอบที่ยังไม่จบ ต้องระบุว่าค้างเพราะอะไร";
    if (input.holdReason === "other" && !input.holdNote?.trim()) return "เลือก \"อื่นๆ\" แล้วต้องพิมพ์อธิบายด้วย";
  }
  return null;
}

/** ระยะเวลาทำงานของรอบเป็นนาที — ไม่มีเวลาครบทั้งคู่ = null (ห้ามเดา) */
export function roundDurationMinutes(round: { startTime?: string | null; endTime?: string | null }): number | null {
  const start = timeToMinutes(round.startTime);
  const end = timeToMinutes(round.endTime);
  if (start == null || end == null || end < start) return null;
  return end - start;
}

/** "3 ชม. 20 น." — ใช้สรุปเวลาที่ช่างอยู่หน้างาน */
export function formatDuration(minutes: number | null): string | null {
  if (minutes == null) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} น.`;
  return m === 0 ? `${h} ชม.` : `${h} ชม. ${m} น.`;
}

/** รวมเวลาที่ช่างอยู่หน้างานทุกรอบ — รอบที่ไม่ได้กรอกเวลาถูกข้ามไป ไม่ทำให้ผลรวมเป็น null */
export function totalOnSiteMinutes(rounds: { startTime?: string | null; endTime?: string | null }[]): number | null {
  let total = 0;
  let counted = 0;
  for (const r of rounds) {
    const d = roundDurationMinutes(r);
    if (d != null) { total += d; counted++; }
  }
  return counted === 0 ? null : total;
}

/** เรียงรอบตามเวลาจริง (วัน แล้วเวลานัด) — ใช้ทั้งตอนแสดงผลและตอนออกเลขรอบใหม่ */
export function sortRounds<T extends { visitDate: string | Date; scheduledTime?: string | null; startTime?: string | null; id?: number }>(rounds: T[]): T[] {
  return [...rounds].sort((a, b) => {
    const da = new Date(a.visitDate).getTime();
    const db = new Date(b.visitDate).getTime();
    if (da !== db) return da - db;
    // ไม่มีเวลา = ลงท้ายวัน (รอบที่ระบุเวลาไว้ควรขึ้นก่อน)
    const ta = timeToMinutes(a.scheduledTime ?? a.startTime) ?? 1440;
    const tb = timeToMinutes(b.scheduledTime ?? b.startTime) ?? 1440;
    if (ta !== tb) return ta - tb;
    return (a.id ?? 0) - (b.id ?? 0);
  });
}
