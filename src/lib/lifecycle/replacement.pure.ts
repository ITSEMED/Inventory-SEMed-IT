/**
 * คะแนน "ควรเปลี่ยนเครื่อง" และค่าตั้งของหน้า /budget/replacement (AppSetting `replacement_config`)
 * สเปก: docs/superpowers/specs/2026-10-27-replacement-planner-design.md §1, §3
 * อายุใช้งานต่อหมวดไม่อยู่ที่นี่ — ใช้ `lifecycle_useful_life` ตัวเดิม (config.ts) ร่วมกับรายงาน lifecycle
 */

export type ReplacementConfig = {
  include: string[];
  warrantyYears: Record<string, number>;
  /** ราคามาตรฐานเครื่องใหม่ คีย์ = priceKey() เช่น "01|PC" หรือ "02" · ไม่ตั้ง = ใช้ค่ากลางในทะเบียน */
  standardPrice: Record<string, number>;
  weights: { age: number; warranty: number; repair: number; disk: number };
  cut: { replace: number; watch: number };
};

export const REPLACEMENT_CONFIG_KEY = "replacement_config";

export const DEFAULT_REPLACEMENT_CONFIG: ReplacementConfig = {
  // ไม่นับ 03 คีย์บอร์ด/เมาส์ · 04 อุปกรณ์เสริม · 15 ซอฟต์แวร์ (ผู้ใช้ตัดสิน 2569-10-27 — ของราคาต่ำ ไม่ใช่งบลงทุน)
  include: ["01", "02", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14"],
  warrantyYears: { "01": 3, "02": 3, "05": 2, "06": 1, "07": 1, "08": 1, "09": 1, "10": 1, "11": 3, "12": 2, "13": 3, "14": 1 },
  standardPrice: {},
  weights: { age: 60, warranty: 15, repair: 20, disk: 15 },
  cut: { replace: 60, watch: 40 },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const nonNeg = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};
function numMap(raw: unknown, fallback: Record<string, number>, positiveOnly = false): Record<string, number> {
  if (!isObj(raw)) return { ...fallback };
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const n = nonNeg(v);
    if (n != null && (!positiveOnly || n > 0)) out[k] = n;
  }
  return out;
}
function mergeNums<T extends Record<string, number>>(raw: unknown, fallback: T): T {
  const out = { ...fallback };
  if (!isObj(raw)) return out;
  for (const k of Object.keys(fallback) as (keyof T)[]) {
    const n = nonNeg(raw[k as string]);
    if (n != null) out[k] = n as T[keyof T];
  }
  return out;
}

/** parse ค่าตั้งแบบปลอดภัย — JSON พัง/ว่าง → ค่าเริ่มต้น · ช่องที่ผิดชนิดหรือติดลบ → ค่าเริ่มต้นของช่องนั้น */
export function parseReplacementConfig(raw: string | null): ReplacementConfig {
  const d = DEFAULT_REPLACEMENT_CONFIG;
  let obj: unknown = null;
  try { obj = raw ? JSON.parse(raw) : null; } catch { obj = null; }
  if (!isObj(obj)) return { ...d, include: [...d.include], warrantyYears: { ...d.warrantyYears }, standardPrice: {}, weights: { ...d.weights }, cut: { ...d.cut } };
  const include = Array.isArray(obj.include) ? obj.include.filter((c): c is string => typeof c === "string" && /^\d{2}$/.test(c)) : [...d.include];
  return {
    include,
    warrantyYears: { ...d.warrantyYears, ...numMap(obj.warrantyYears, {}) },
    standardPrice: numMap(obj.standardPrice, {}, true),
    weights: mergeNums(obj.weights, d.weights),
    cut: mergeNums(obj.cut, d.cut),
  };
}

/** คีย์ราคามาตรฐาน: "หมวด|ชนิด" เมื่อรู้ชนิด ไม่งั้น "หมวด" */
export function priceKey(categoryCode: string, deviceType: string | null): string {
  const t = deviceType?.trim();
  return t ? `${categoryCode}|${t}` : categoryCode;
}

/** ราคามาตรฐาน: ตั้งเอง (ชนิด → หมวด) → ค่ากลางในทะเบียน (ชนิด → หมวด) → 0 = ยังไม่ตั้ง */
export function resolveStandardPrice(cfg: ReplacementConfig, medians: Record<string, number>, categoryCode: string, deviceType: string | null): number {
  const k = priceKey(categoryCode, deviceType);
  return cfg.standardPrice[k] || cfg.standardPrice[categoryCode] || medians[k] || medians[categoryCode] || 0;
}

export type Reason = { text: string; strong: boolean };

const baht = (n: number) => "฿" + Math.round(n).toLocaleString("en-US");
/** ค่าซ่อมสะสมเท่านี้ของราคา = ได้คะแนนค่าซ่อมเต็ม */
const REPAIR_FULL_RATIO = 0.3;

/** คะแนน 0–100 พร้อมเหตุผล · ไม่ทราบอายุ → score null (เครื่องไปกลุ่ม "ไม่ทราบอายุ") */
export function scoreReplacement(i: {
  ageYears: number | null;
  lifeYears: number;
  warrantyEndISO: string | null;
  todayISO: string;
  repairCost: number;
  priceBase: number;
  diskBad: boolean;
  weights: ReplacementConfig["weights"];
}): { score: number | null; reasons: Reason[] } {
  const w = i.weights;
  const reasons: Reason[] = [];
  let s = 0;
  if (i.ageYears != null && i.lifeYears > 0) {
    s += Math.min(w.age, Math.round((50 * i.ageYears) / i.lifeYears));
    if (i.ageYears >= i.lifeYears) reasons.push({ text: `อายุ ≈${Math.round(i.ageYears)} ปี เกินเกณฑ์ ${i.lifeYears} ปี`, strong: true });
    else if (i.ageYears >= i.lifeYears * 0.8) reasons.push({ text: `ใกล้ครบอายุ ${i.lifeYears} ปี`, strong: false });
  }
  if (i.warrantyEndISO && i.warrantyEndISO.slice(0, 10) < i.todayISO) {
    s += w.warranty;
    reasons.push({ text: "หมดประกันแล้ว", strong: false });
  }
  if (i.repairCost > 0) {
    if (i.priceBase > 0) {
      const ratio = i.repairCost / i.priceBase;
      const p = Math.min(w.repair, Math.round((w.repair * ratio) / REPAIR_FULL_RATIO));
      s += p;
      reasons.push({ text: `ค่าซ่อมจริงสะสม ${baht(i.repairCost)} (${Math.round(ratio * 100)}% ของราคา)`, strong: p >= w.repair / 2 });
    } else {
      s += Math.round(w.repair / 2);
      reasons.push({ text: `ค่าซ่อมจริงสะสม ${baht(i.repairCost)}`, strong: true });
    }
  }
  if (i.diskBad) {
    s += w.disk;
    reasons.push({ text: "ดิสก์ไม่ปกติ (Agent)", strong: true });
  }
  return { score: i.ageYears == null ? null : Math.min(100, s), reasons };
}

export type ReplacementBucket = "replace" | "watch" | "ok" | "unknown";

export function bucketOf(score: number | null, cut: ReplacementConfig["cut"]): ReplacementBucket {
  if (score == null) return "unknown";
  if (score >= cut.replace) return "replace";
  if (score >= cut.watch) return "watch";
  return "ok";
}
