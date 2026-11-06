/**
 * รายงานความพึงพอใจผู้แจ้ง (/reports/satisfaction) — ส่วนคำนวณล้วน ไม่แตะฐานข้อมูล
 * แบบที่ผู้ใช้เลือก: docs/mockups/it-gaps-5-7.html ส่วนที่ 7 (2569-11-06)
 *
 * ฐานของทุกตัวเลข = "งานที่ปิดในช่วงที่เลือก" (คำร้องสถานะ closed ในช่องที่เปิดเก็บคะแนน ไม่นับใบที่ไม่รับดำเนินการ
 * + งานกราฟิกที่ส่งมอบแล้ว) → อัตราตอบกลับ = ใบที่ได้คะแนน / ใบที่ปิด และคะแนนเฉลี่ยมาจากใบชุดเดียวกัน
 * จึงไม่มีทางเกิน 100% (ต่างจาก /performance ที่ตัดคะแนนด้วย ratedAt คนละแกนกับตัวหาร)
 * ไม่นับเข้าคะแนนรวม/เกรดของ /performance (ดู lib/performance/ratings.ts)
 */

export type ClosedItem = {
  kind: "request" | "design";
  id: number;
  requestNo: string;
  topic: string;
  channelKey: string;
  channelLabel: string;
  /** ISO — เวลาปิดงาน (คำร้อง) หรือเวลาส่งมอบ (งานกราฟิก) */
  closedAt: string;
  /** null = ผู้แจ้งยังไม่ได้ให้คะแนน */
  rating: number | null;
  comment: string | null;
  /** ISO */
  ratedAt: string | null;
};

/** 1–3 ดาว = คะแนนต่ำที่ต้องติดตาม */
export const LOW_RATING_MAX = 3;

export type SatisfactionSummary = {
  closed: number;
  rated: number;
  /** 0–1 · null เมื่อไม่มีงานที่ปิด */
  responseRate: number | null;
  /** null เมื่อยังไม่มีคะแนน */
  average: number | null;
  low: number;
  /** index 1–5 */
  distribution: [number, number, number, number, number, number];
  channels: { key: string; label: string; closed: number; rated: number; average: number | null }[];
  /** เดือนตามเวลาไทย เรียงเก่า → ใหม่ · key = yyyy-mm */
  months: { key: string; closed: number; rated: number }[];
};

const validRating = (r: number | null): r is number => r != null && Number.isInteger(r) && r >= 1 && r <= 5;

/** monthKey ต้องคืน yyyy-mm ตามเวลาไทย (ส่งเข้ามาเพื่อให้ไฟล์นี้ไม่ผูกกับ Intl/เขตเวลา) */
export function summarizeSatisfaction(items: ClosedItem[], monthKey: (iso: string) => string, channelOrder: string[] = []): SatisfactionSummary {
  const distribution: SatisfactionSummary["distribution"] = [0, 0, 0, 0, 0, 0];
  const channels = new Map<string, { label: string; closed: number; rated: number; sum: number }>();
  const months = new Map<string, { closed: number; rated: number }>();
  let rated = 0, sum = 0, low = 0;
  for (const it of items) {
    const ok = validRating(it.rating);
    const c = channels.get(it.channelKey) ?? { label: it.channelLabel, closed: 0, rated: 0, sum: 0 };
    c.closed++;
    const mk = monthKey(it.closedAt);
    const m = months.get(mk) ?? { closed: 0, rated: 0 };
    m.closed++;
    if (ok) {
      const r = it.rating as number;
      rated++; sum += r; distribution[r]++;
      if (r <= LOW_RATING_MAX) low++;
      c.rated++; c.sum += r; m.rated++;
    }
    channels.set(it.channelKey, c);
    months.set(mk, m);
  }
  const rank = (k: string) => { const i = channelOrder.indexOf(k); return i < 0 ? channelOrder.length : i; };
  return {
    closed: items.length,
    rated,
    responseRate: items.length ? rated / items.length : null,
    average: rated ? sum / rated : null,
    low,
    distribution,
    channels: [...channels.entries()]
      .map(([key, c]) => ({ key, label: c.label, closed: c.closed, rated: c.rated, average: c.rated ? c.sum / c.rated : null }))
      .sort((a, b) => rank(a.key) - rank(b.key) || b.closed - a.closed || a.label.localeCompare(b.label, "th")),
    months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, m]) => ({ key, ...m })),
  };
}

export type SatisfactionFilter = "rated" | "unrated" | "low";

export function filterItems(items: ClosedItem[], f: SatisfactionFilter): ClosedItem[] {
  const out = items.filter((it) =>
    f === "unrated" ? !validRating(it.rating)
    : f === "low" ? validRating(it.rating) && it.rating <= LOW_RATING_MAX
    : validRating(it.rating));
  // ที่ได้คะแนน: ล่าสุดที่ให้คะแนนก่อน · ยังไม่ได้คะแนน: ปิดล่าสุดก่อน (ยังตามผู้แจ้งทันมากที่สุด)
  return out.sort((a, b) => (f === "unrated" ? b.closedAt.localeCompare(a.closedAt) : (b.ratedAt ?? "").localeCompare(a.ratedAt ?? "")));
}

export function parseFilter(v: string | undefined): SatisfactionFilter {
  return v === "unrated" || v === "low" ? v : "rated";
}

export const PERIODS = [
  { key: "30", label: "30 วัน", days: 30 },
  { key: "90", label: "90 วัน", days: 90 },
  { key: "365", label: "1 ปี", days: 365 },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

export function parsePeriod(v: string | undefined): (typeof PERIODS)[number] {
  return PERIODS.find((p) => p.key === v) ?? PERIODS[1];
}
