/** อายุใช้งานมาตรฐาน (ปี) ต่อ category code — ค่าเริ่มต้น ผู้ใช้แก้ทับได้ในหน้าตั้งค่า
 *  ใช้ร่วมกับ /budget/replacement (เกณฑ์ "ควรเปลี่ยน") · 02/05/09 ผู้ใช้ตั้งใหม่ 2569-10-27 */
export const DEFAULT_USEFUL_LIFE: Record<string, number> = {
  "01": 5, "02": 7, "03": 3, "04": 3, "05": 5, "06": 5, "07": 4, "08": 7,
  "09": 4, "10": 7, "11": 5, "12": 7, "13": 7, "14": 5, "15": 1,
};

/** parse ค่าจาก AppSetting (JSON) อย่างปลอดภัย — เก็บเฉพาะจำนวนบวก, พัง/ว่าง → {} */
export function parseUsefulLifeConfig(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj)) {
      const n = typeof v === "number" ? v : Number(v);
      if (Number.isFinite(n) && n > 0) out[k] = Math.floor(n);
    }
    return out;
  } catch {
    return {};
  }
}

/** อายุใช้งานของหมวด: config → default → fallback 5 */
export function usefulLifeYears(config: Record<string, number>, categoryCode: string): number {
  return config[categoryCode] ?? DEFAULT_USEFUL_LIFE[categoryCode] ?? 5;
}
