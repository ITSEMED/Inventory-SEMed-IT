import type { AlertCategoryKey } from "./registry";

/**
 * กวาด ack ที่ไม่มี alert รองรับแล้วทิ้ง (garbage collection ของชั้นกลบ)
 *
 * ทำไมต้องมี: ลายนิ้วมือเงื่อนไขจับ "หายแล้วกลับมาเหมือนเดิม" ไม่ได้ — เช่นอุปกรณ์ได้เจ้าของ
 * (alert หาย) แล้วอาทิตย์ถัดมาถูกถอดเจ้าของอีก ค่า hash เท่าเดิม ack เก่าจะยังกลบอยู่ทั้งที่ควรเตือนใหม่
 * cron เรียก getAlerts() อยู่แล้วทุกวัน จึงกวาดต่อท้ายได้แทบไม่มีต้นทุนเพิ่ม
 */

export type ReapInput = {
  /** หมวด → รายการที่ยังเตือนอยู่ (ต้องผ่าน applyAcks มาแล้ว จึงมี ackKey) */
  lists: Partial<Record<string, { ackKey?: string }[]>>;
  suppressed: { category: string; alertKey: string }[];
  /** เพดาน take ต่อหมวดของ getAlerts() (ดู ALERT_QUERY_CAP ใน src/lib/alerts.ts) */
  cap: Partial<Record<string, number>>;
};

export type ReapPlan = { keepKeys: string[]; skipCategories: string[] };

/**
 * pure — คำนวณว่าจะเก็บรหัสไหนไว้ และหมวดไหนห้ามแตะ
 *
 * หมวดที่ผลลัพธ์ชนเพดาน `take` แปลว่ารายการอาจถูกตัด ถ้ากวาดหมวดนั้นจะลบ ack ของรายการ
 * ที่โผล่ไม่ถึง แล้ว alert ที่คนสั่งพักไว้จะเด้งกลับมาเอง — ผิดทางตรงข้ามกับที่เฟสนี้ตั้งใจแก้
 */
export function planReap({ lists, suppressed, cap }: ReapInput): ReapPlan {
  const keepKeys: string[] = [];
  const perCategory = new Map<string, number>();

  for (const [category, items] of Object.entries(lists)) {
    perCategory.set(category, (perCategory.get(category) ?? 0) + (items?.length ?? 0));
    for (const item of items ?? []) if (item.ackKey) keepKeys.push(item.ackKey);
  }
  for (const s of suppressed) {
    keepKeys.push(s.alertKey);
    perCategory.set(s.category, (perCategory.get(s.category) ?? 0) + 1);
  }

  const skipCategories = Object.entries(cap)
    .filter(([category, limit]) => limit != null && (perCategory.get(category) ?? 0) >= limit)
    .map(([category]) => category);

  return { keepKeys, skipCategories };
}

/** ตัวช่วยแปลงผลจาก getAlerts() (ที่มีทั้งตัวเลขและ array ปนกัน) ให้เข้ารูป ReapInput */
export function listsFromAlerts(
  alerts: Record<string, unknown>, categories: readonly AlertCategoryKey[],
): ReapInput["lists"] {
  const lists: ReapInput["lists"] = {};
  for (const c of categories) {
    const v = alerts[c];
    if (Array.isArray(v)) lists[c] = v as { ackKey?: string }[];
  }
  return lists;
}
