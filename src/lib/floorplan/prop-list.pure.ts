/**
 * แท็บ "ของวาง" ของแผงรายการในผังอาคาร: จัดของที่วางแล้วเป็น หมวด → ชนิด → ชิ้น (ผู้ใช้แจ้ง 2569-10-14 ว่ารายการเรียงยาวชิ้นต่อชิ้นหาของยาก
 * และจะยิ่งหายากเมื่อวางครบเป็นพันชิ้น) — ตรรกะล้วน ไม่แตะ React หรือ three.js
 */

export interface PlacedEntry<T> {
  /** คีย์ของชนิด ไม่ซ้ำข้ามระดับ (เช่น c:tree ของวางรอบแคมปัส · f:chair ของวางในชั้น) */
  type: string;
  /** หมวดในคลัง (CAMPUS_GROUPS / PROP_GROUPS) */
  group: string;
  /** ชื่อชนิดในคลัง */
  label: string;
  item: T;
}
export interface TypeBucket<T> { type: string; label: string; items: T[] }
export interface GroupBucket<T> { group: string; label: string; count: number; types: TypeBucket<T>[] }

/**
 * จัดกลุ่มตามลำดับหมวดที่ให้มา (หมวดที่ไม่อยู่ในรายการต่อท้ายชื่อ "อื่น ๆ") · ชนิดในหมวดเรียงตามชื่อ · ชิ้นในชนิดคงลำดับเดิม
 * หมวดที่ไม่มีของไม่ถูกส่งกลับ
 */
export function bucketPlaced<T>(entries: PlacedEntry<T>[], order: readonly { key: string; label: string }[]): GroupBucket<T>[] {
  const groups = new Map<string, Map<string, TypeBucket<T>>>();
  for (const e of entries) {
    let g = groups.get(e.group); if (!g) groups.set(e.group, (g = new Map()));
    const t = g.get(e.type); if (t) t.items.push(e.item); else g.set(e.type, { type: e.type, label: e.label, items: [e.item] });
  }
  const known = order.filter((o) => groups.has(o.key)).map((o) => ({ key: o.key, label: o.label }));
  const rest = [...groups.keys()].filter((k) => !order.some((o) => o.key === k)).map((k) => ({ key: k, label: "อื่น ๆ" }));
  return [...known, ...rest].map(({ key, label }) => {
    const types = [...groups.get(key)!.values()].sort((a, b) => a.label.localeCompare(b.label, "th"));
    return { group: key, label, count: types.reduce((n, t) => n + t.items.length, 0), types };
  });
}
