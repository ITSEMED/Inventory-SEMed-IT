/**
 * สรุปคะแนนความพึงพอใจจากผู้แจ้ง ต่อพนักงานหนึ่งคน — การ์ด "ความพึงพอใจจากผู้แจ้ง" ใน /performance
 * แบบที่ผู้ใช้เลือก: docs/mockups/performance-rating.html (2569-10-28) · **แสดงอย่างเดียว ไม่นับเข้าคะแนนรวม/เกรด**
 * (ผู้ใช้ตัดสินแล้ว — ห้ามเอาค่าในไฟล์นี้ไปบวกใน computeScore() โดยไม่ถามก่อน)
 *
 * ที่มา (ดู listBoardData): คำร้องทุกช่องรับงานที่เปิดให้คะแนน + งานกราฟิก ที่คนนั้นเป็นผู้รับผิดชอบ
 * และผู้แจ้งให้คะแนนในปีที่ดูอยู่ · ใบที่ผู้แจ้งไม่ได้ให้คะแนนไม่นับเป็นคะแนนต่ำ (ไม่อยู่ในตัวหาร)
 */

export type RatingRow = {
  kind: "request" | "design";
  id: number;
  requestNo: string;
  topic: string;
  /** ช่องรับงาน — คำร้องใช้ code ของ RequestStream · งานกราฟิกใช้ "design" */
  channelKey: string;
  channelLabel: string;
  rating: number;
  comment: string | null;
  /** ISO */
  ratedAt: string;
};

export type RatingSummary = {
  count: number;
  /** null เมื่อยังไม่มีคะแนน (ตัวหารเป็น 0 ไม่ใช่ 0 ดาว) */
  average: number | null;
  /** จำนวนต่อดาว index 1–5 (index 0 ไม่ใช้) */
  distribution: [number, number, number, number, number, number];
  channels: { key: string; label: string; count: number; average: number }[];
  /** สัดส่วนงานที่ได้คะแนนต่องานที่ปิดแล้ว 0–1 · null เมื่อไม่มีงานที่ปิด */
  responseRate: number | null;
};

/** ต่ำกว่านี้ถือว่ายังน้อยเกินจะดูแนวโน้ม — การ์ดขึ้นป้ายเตือน */
export const FEW_RATINGS = 5;

export function summarizeRatings(rows: RatingRow[], closedCount: number): RatingSummary {
  const distribution: RatingSummary["distribution"] = [0, 0, 0, 0, 0, 0];
  const byChannel = new Map<string, { label: string; count: number; sum: number }>();
  let sum = 0;
  for (const r of rows) {
    if (!Number.isInteger(r.rating) || r.rating < 1 || r.rating > 5) continue;
    distribution[r.rating]++;
    sum += r.rating;
    const c = byChannel.get(r.channelKey) ?? { label: r.channelLabel, count: 0, sum: 0 };
    c.count++;
    c.sum += r.rating;
    byChannel.set(r.channelKey, c);
  }
  const count = distribution.reduce((a, b) => a + b, 0);
  return {
    count,
    average: count ? sum / count : null,
    distribution,
    channels: [...byChannel.entries()]
      .map(([key, c]) => ({ key, label: c.label, count: c.count, average: c.sum / c.count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "th")),
    // ใบที่ได้คะแนนแต่ปิดคนละปีกับที่ให้คะแนน ทำให้ count > closedCount ได้ — ตัดเพดานที่ 100%
    responseRate: closedCount > 0 ? Math.min(1, count / closedCount) : null,
  };
}
