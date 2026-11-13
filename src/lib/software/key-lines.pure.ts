/**
 * แยกข้อความที่วางในช่อง "เพิ่มคีย์เข้าคลัง" — บรรทัดละ 1 คีย์ ตามด้วยเครื่องที่จะผูก (ถ้ามี)
 *
 *   XXXXX-XXXXX-XXXXX-XXXXX-XXXXX                 → คีย์ว่างในคลัง
 *   XXXXX-XXXXX-XXXXX-XXXXX-XXXXX<Tab>PC-11-01    → คีย์ผูกกับเครื่อง (รหัสทรัพย์สินหรือชื่อเครื่อง)
 *
 * คั่นด้วย Tab (คัดลอก 2 คอลัมน์จาก Excel) หรือจุลภาคเท่านั้น — ไม่แยกด้วยช่องว่าง เพราะเดิมทั้งบรรทัด
 * คือคีย์หนึ่งอัน ถ้าแยกด้วยช่องว่างคีย์ที่มีช่องว่างแทรกจะกลายเป็นการผูกเครื่องที่ไม่มีอยู่จริง
 * คีย์ซ้ำในชุดเดียวกันเก็บอันแรก (เผลอวางซ้ำ)
 */
export type KeyLine = { key: string; ref: string | null };

export function parseKeyLines(text: string): KeyLine[] {
  const seen = new Set<string>();
  const out: KeyLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\t|,/).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) continue;
    const key = parts[0];
    const ref = parts.length > 1 ? parts[parts.length - 1] : null;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, ref });
  }
  return out;
}
