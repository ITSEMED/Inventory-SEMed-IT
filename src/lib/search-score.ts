/**
 * คะแนนความเกี่ยวข้องของผลค้นหาทั้งระบบ — pure ไม่มี Prisma/IO
 *
 * นี่คือตัวแก้ปัญหา "พิมพ์แล้วกด Enter ไปผิดตัว": เดิม global search เด้งไปที่ผลอันดับ 1 เสมอ
 * ทั้งที่การเรียงลำดับมาจาก `orderBy: assetId` ซึ่งไม่เกี่ยวกับความตรงของคำค้นเลย
 */

export const EXACT_SCORE = 100;
const PREFIX_SCORE = 60;
const CONTAINS_SCORE = 30;
/** อุปกรณ์ได้แต้มบวก — เป็นสิ่งที่คนค้นบ่อยที่สุดในระบบทะเบียนทรัพย์สิน */
const ASSET_BONUS = 10;

export type SearchHitType =
  | "asset" | "component" | "repair" | "request" | "procurement" | "loan" | "employee" | "kb" | "contract" | "access_request"
  | "incident" | "kpi" | "design_request" | "budget_project" | "idea" | "rca_case";

export type SearchHit = {
  type: SearchHitType;
  /** ประกอบเสร็จแล้ว ผู้เรียกไม่ต้องต่อ URL เอง */
  href: string;
  title: string;
  sub: string;
  score: number;
  /** ใช้ตัดสินตอนคะแนนเท่ากัน — ปกติคือ createdAt.getTime() */
  recency: number;
};

/** คะแนนของคำค้นเทียบกับชุดข้อความของแถวหนึ่ง — เอาช่องที่ได้คะแนนสูงสุด */
export function scoreHit(query: string, fields: (string | null | undefined)[]): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  let best = 0;
  for (const f of fields) {
    const v = (f ?? "").trim().toLowerCase();
    if (!v) continue;
    if (v === q) return EXACT_SCORE;
    if (v.startsWith(q)) best = Math.max(best, PREFIX_SCORE);
    else if (v.includes(q)) best = Math.max(best, CONTAINS_SCORE);
  }
  return best;
}

/** เรียงผลรวมจากทุก entity — คะแนน → ชนิด (อุปกรณ์ก่อน) → ความใหม่ */
export function rankHits(hits: SearchHit[]): SearchHit[] {
  return [...hits].sort((a, b) => {
    const sa = a.score + (a.type === "asset" ? ASSET_BONUS : 0);
    const sb = b.score + (b.type === "asset" ? ASSET_BONUS : 0);
    if (sa !== sb) return sb - sa;
    return b.recency - a.recency;
  });
}

/**
 * กด Enter แล้วควรเด้งไปเลยไหม — **เฉพาะเมื่อมีผลตรงเป๊ะเพียงหนึ่งเดียว**
 * นอกนั้นให้เปิดดรอปดาวน์แล้วย้ายโฟกัสไปรายการแรก: พาไปผิดตัวเงียบ ๆ แย่กว่าให้กดเพิ่มอีกครั้ง
 */
export function shouldJumpDirectly(ranked: SearchHit[]): boolean {
  const exact = ranked.filter((h) => h.score >= EXACT_SCORE);
  return exact.length === 1;
}
