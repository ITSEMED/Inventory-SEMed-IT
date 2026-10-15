import { MAX_SKILL_LEVEL } from "./constants";

type SkillLike = { id: number; label: string };

/** ให้ระดับทักษะอย่างน้อยหนึ่งด้านแล้วหรือยัง — ยังไม่ประเมินเลย = ยังไม่จัดอันดับ (คะแนนรวมยังมีส่วนวินัยการลา 30 อยู่) */
export function isRated(levels: Record<number, number>, skills: SkillLike[]): boolean {
  return skills.some((s) => (levels[s.id] ?? 0) > 0);
}

/** ทักษะที่ระดับสูงสุดของคน ๆ นั้น (เสมอกันเอาตัวที่อยู่ก่อนตามลำดับ) — null เมื่อยังไม่ได้ประเมินสักด้าน */
export function topSkill(levels: Record<number, number>, skills: SkillLike[]): { label: string; level: number } | null {
  let best: { label: string; level: number } | null = null;
  for (const s of skills) {
    const level = Math.min(MAX_SKILL_LEVEL, levels[s.id] ?? 0);
    if (level > 0 && (!best || level > best.level)) best = { label: s.label, level };
  }
  return best;
}
