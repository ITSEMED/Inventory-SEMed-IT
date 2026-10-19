import { Prisma } from "@prisma/client";
import { BACKUP_TABLES } from "./backup-tables";

/**
 * เช็ก FK ทุกความสัมพันธ์ของไฟล์ backup — แถวลูกที่ชี้ไปหาแถวแม่ที่ไม่มีในไฟล์ = กู้คืนแล้ว insert ล้มทั้งก้อน
 * (restore-snapshot.ts insert ทุกตารางใน transaction เดียว) · เดิมเช็กมือแค่ 5 คู่ (Asset→Employee ฯลฯ)
 *
 * ความสัมพันธ์อ่านจาก Prisma DMMF ไม่จดมือ · ข้ามแม่ที่ไม่ได้ backup (BACKUP_EXCLUDED) และตารางที่ไฟล์ไม่มี
 * (รายงานแยกเป็น missingTables อยู่แล้ว) · โมดูลบริสุทธิ์: ไม่แตะฐานข้อมูล ใช้ได้ทั้งบนเว็บและในเทสต์
 */
export type FkViolation = { relation: string; count: number; sample: string[] };

export function checkBackupForeignKeys(
  data: Record<string, unknown[] | undefined>,
  models: readonly Prisma.DMMF.Model[] = Prisma.dmmf.datamodel.models,
): FkViolation[] {
  const byName = new Map(models.map((m) => [m.name, m]));
  const keyOf = new Map<string, string>(BACKUP_TABLES.map((t) => [t.model, t.key]));
  const parentSets = new Map<string, Set<string>>();
  const tuple = (row: Record<string, unknown>, cols: readonly string[]) => cols.map((c) => String(row[c])).join("|");

  const out: FkViolation[] = [];
  for (const t of BACKUP_TABLES) {
    const rows = data[t.key];
    const m = byName.get(t.model);
    if (!Array.isArray(rows) || rows.length === 0 || !m) continue;
    for (const f of m.fields) {
      const from = f.relationFromFields ?? [];
      const to = f.relationToFields ?? [];
      if (f.kind !== "object" || from.length === 0 || from.length !== to.length) continue;
      const parentKey = keyOf.get(f.type);
      const parentRows = parentKey ? data[parentKey] : undefined;
      if (!parentKey || !Array.isArray(parentRows)) continue;

      const setId = `${parentKey}:${to.join(",")}`;
      let parents = parentSets.get(setId);
      if (!parents) {
        parents = new Set(parentRows.map((r) => tuple(r as Record<string, unknown>, to)));
        parentSets.set(setId, parents);
      }
      let count = 0;
      const sample: string[] = [];
      for (const r of rows) {
        const row = r as Record<string, unknown>;
        if (from.some((c) => row[c] === null || row[c] === undefined)) continue;
        if (!parents.has(tuple(row, from))) {
          count++;
          if (sample.length < 5) sample.push(String(row.id ?? tuple(row, from)));
        }
      }
      if (count > 0) out.push({ relation: `${t.model}.${f.name} → ${f.type}`, count, sample });
    }
  }
  return out;
}
