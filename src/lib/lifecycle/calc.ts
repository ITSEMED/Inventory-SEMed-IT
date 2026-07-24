import { currentFiscalYearBE } from "@/lib/utils";

const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;

/** อายุใช้งาน (ปี, ทศนิยม) — null ถ้าไม่มีวันรับเข้า; ไม่ติดลบ */
export function assetAgeYears(dateAdded: Date | null, asOf: Date): number | null {
  if (!dateAdded) return null;
  const diff = asOf.getTime() - dateAdded.getTime();
  if (diff <= 0) return 0;
  return diff / MS_PER_YEAR;
}

/** มูลค่าตามบัญชี (straight-line, salvage 0) = max(0, price × (1 − age/life)); life<=0 → price */
export function straightLineBookValue(input: { price: number; usefulLifeYears: number; ageYears: number }): number {
  if (input.usefulLifeYears <= 0) return input.price;
  const remaining = 1 - input.ageYears / input.usefulLifeYears;
  return Math.max(0, input.price * Math.max(0, Math.min(1, remaining)));
}

/** ค่าเสื่อมสะสม = ราคาซื้อ − book value */
export function accumulatedDepreciation(input: { price: number; usefulLifeYears: number; ageYears: number }): number {
  return input.price - straightLineBookValue(input);
}

/** ปีงบ (พ.ศ.) ที่ครบอายุ = ปีงบของ (dateAdded + life ปี); null ถ้าไม่มีวันรับเข้า */
export function replacementFiscalYearBE(dateAdded: Date | null, usefulLifeYears: number): number | null {
  if (!dateAdded) return null;
  const end = new Date(dateAdded.getFullYear() + usefulLifeYears, dateAdded.getMonth(), dateAdded.getDate());
  return currentFiscalYearBE(end);
}

/** ต้นทุนรวมต่อเครื่อง */
export function tco(purchasePrice: number, repairCostTotal: number): number {
  return purchasePrice + repairCostTotal;
}
