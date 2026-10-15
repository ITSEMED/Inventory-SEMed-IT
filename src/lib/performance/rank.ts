import { GRADE_THRESHOLDS } from "./constants";

/** ขั้นหนึ่งบนบันไดอันดับ — เรียงจากต่ำไปสูง ความกว้างทุกขั้นเท่ากันบนจอ (เกณฑ์มาจาก GRADE_THRESHOLDS ที่เดียว) */
export type RankStep = {
  grade: string;
  /** คะแนนต่ำสุดของขั้น */
  from: number;
  /** คะแนนต่ำสุดของขั้นถัดไป (ขั้นสูงสุด = 100) */
  to: number;
  /** ส่วนของขั้นที่เติมแล้ว 0..1 (ขั้นที่ต่ำกว่าคะแนนปัจจุบัน = 1 เต็ม) */
  fill: number;
  /** ขั้นที่คะแนนปัจจุบันอยู่ */
  active: boolean;
  /** ช่วงคะแนนเป็นข้อความ เช่น "ต่ำกว่า 62" · "62–77" · "90 ขึ้นไป" */
  range: string;
};

const MAX_TOTAL = 100;

export function rankLadder(total: number): RankStep[] {
  const asc = [...GRADE_THRESHOLDS].reverse(); // ต่ำ → สูง
  return asc.map((t, i) => {
    const next = asc[i + 1];
    const to = next ? next.min : MAX_TOTAL;
    const active = total >= t.min && (next ? total < next.min : true);
    const span = Math.max(1, to - t.min);
    const fill = total >= to ? 1 : Math.max(0, Math.min(1, (total - t.min) / span));
    const range = !next ? `${t.min} ขึ้นไป` : i === 0 ? `ต่ำกว่า ${next.min}` : `${t.min}–${next.min - 1}`;
    return { grade: t.grade, from: t.min, to, fill, active, range };
  });
}

/** ขั้นถัดไปและจำนวนคะแนนที่ขาด — null เมื่ออยู่ขั้นสูงสุดแล้ว */
export function pointsToNextRank(total: number): { grade: string; points: number } | null {
  const next = [...GRADE_THRESHOLDS].reverse().find((t) => t.min > total);
  return next ? { grade: next.grade, points: next.min - total } : null;
}
