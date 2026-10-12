/**
 * ช่องสีของกราฟในธีม nx — แหล่งเดียวของ "ชื่อไหนได้สีไหน"
 *
 * สีจริงอยู่ที่ `--nx-c1`…`--nx-c8` ใน `src/styles/nx-theme.css` (8 ช่อง ลำดับตายตัว ตรวจแล้วว่าช่องติดกัน
 * แยกออกได้สำหรับคนตาบอดสีทั้งโหมดสว่างและมืด — ห้ามสลับลำดับหรือเติมสีที่ 9) และ `--nx-c0` = เทากลางของ "ที่เหลือ"
 * ใช้โดยใส่ `data-c="<ช่อง>"` ที่แท่ง หรือที่กล่องของกราฟเมื่อทั้งกราฟเป็นชุดข้อมูลเดียว
 *
 * หลักการเลือก:
 * - กราฟที่แต่ละแท่งเป็น "ของคนละอย่าง" (หมวด แผนก ประเภทปัญหา) → สีตามชื่อด้วย `seriesSlots()`
 *   กราฟหลายตัวในหน้าเดียวที่พูดถึงของชุดเดียวกัน ให้ใช้ผลของ `seriesSlots()` ชุดเดียวกัน ชื่อเดียวกันจะได้สีเดียวกันทุกกราฟ
 * - กราฟตามเวลา (เดือน/ปี) หรือจัดอันดับคน → สีเดียวทั้งกราฟ ด้วย `CHART_TONE`
 * - สีสถานะ (`--nx-ok/warn/crit`) สงวนไว้บอกสถานะ ไม่ใช้เป็นสีของชุดข้อมูล
 */
export const CHART_SLOT_COUNT = 8;

/** ช่องของ "ที่เหลือ" (เทากลาง) — ชื่อที่เกิน 8 ช่องแรก */
export const CHART_SLOT_REST = 0;

/** สีเดียวทั้งกราฟ ตามชนิดของข้อมูล */
export const CHART_TONE = {
  /** ยอดเงิน/จำนวนที่เกิดขึ้นจริงตามเวลา */
  actual: 1,
  /** เหตุขัดข้อง */
  incident: 2,
  /** อัตราร้อยละ (เช่น %ทัน SLA) */
  rate: 3,
  /** ค่าพยากรณ์/ประมาณการล่วงหน้า */
  forecast: 7,
} as const;

export type ChartSlots = Record<string, number>;

/** ชื่อที่พบก่อนได้ช่อง 1…8 ตามลำดับ ที่เหลือได้ช่อง 0 (เทากลาง) — ชื่อซ้ำได้ช่องเดิม */
export function seriesSlots(names: readonly string[]): ChartSlots {
  const out: ChartSlots = {};
  let next = 1;
  for (const name of names) {
    if (name in out) continue;
    out[name] = next <= CHART_SLOT_COUNT ? next++ : CHART_SLOT_REST;
  }
  return out;
}

/** ช่องของชื่อนี้ — ไม่อยู่ในชุด = เทากลาง */
export function slotOf(slots: ChartSlots, name: string): number {
  return slots[name] ?? CHART_SLOT_REST;
}
