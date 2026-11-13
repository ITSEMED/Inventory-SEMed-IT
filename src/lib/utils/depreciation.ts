// Depreciation & Budget Forecasting utilities
import { usefulLifeYears } from "@/lib/lifecycle/config";
// Straight-line depreciation: NBV = cost - (cost / usefulLife * ageYears)

export type DepreciationStatus = 'ok' | 'warn' | 'refresh';

export interface NBVResult {
  nbv: number;
  depreciationPerYear: number;
  ageYears: number;
  lifeRatio: number;
  status: DepreciationStatus;
}

/**
 * อายุใช้งาน (ปี) ของหมวด — อ่านจากค่าที่ตั้งในหน้า /settings/lifecycle (ส่ง config มาจาก loadUsefulLifeConfig)
 * เดิมมีตารางของตัวเองในไฟล์นี้ (จอ 5 ปี, Notebook 3 ปี ฯลฯ) ซึ่งไม่ตรงกับหน้าตั้งค่า ทำให้มูลค่าคงเหลือ
 * และรายงานผู้บริหารไม่ตามที่แอดมินตั้ง — ตอนนี้ใช้ usefulLifeYears() ตัวเดียวกับ /budget/replacement
 */
export function getUsefulLife(categoryCode: string, config: Record<string, number>): number {
  return usefulLifeYears(config, categoryCode);
}

/** Straight-line NBV calculation. */
export function calcNBV(
  purchasePrice: number,
  dateAdded: Date,
  usefulLifeYears: number,
  /** คิด ณ เวลาไหน (ms) — ไม่ใส่ = ตอนนี้ (พฤติกรรมเดิม) · รายงานใช้คิดค่า ณ สิ้นงวดก่อนเพื่อเทียบงวด */
  asOf: number = Date.now(),
): NBVResult {
  const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25;
  const ageYears = Math.max(0, (asOf - dateAdded.getTime()) / MS_PER_YEAR);
  const depreciationPerYear = purchasePrice / usefulLifeYears;
  const nbv = Math.max(0, purchasePrice - depreciationPerYear * ageYears);
  const lifeRatio = ageYears / usefulLifeYears;

  let status: DepreciationStatus;
  if (lifeRatio >= 1.0) status = 'refresh';
  else if (lifeRatio >= 0.8) status = 'warn';
  else status = 'ok';

  return { nbv, depreciationPerYear, ageYears, lifeRatio, status };
}

export interface AssetForForecast {
  purchasePrice: number;
  dateAdded: Date;
  categoryCode: string;
}

export interface ForecastYear {
  year: number;
  totalRefreshCost: number;
}

/**
 * For each future year 1..yearsAhead, sums the purchase price of all assets
 * that will have lifeRatio >= 1.0 by Jan 1 of that year (i.e. need replacement
 * by that year but NOT already past life today — incremental per year).
 */
export function forecastBudget(
  assets: AssetForForecast[],
  usefulLife: Record<string, number>,
  yearsAhead: number = 3,
): ForecastYear[] {
  const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25;
  const now = Date.now();
  const currentYear = new Date().getFullYear();

  return Array.from({ length: yearsAhead }, (_, i) => {
    const targetYear = currentYear + i + 1;
    const targetTs = new Date(targetYear, 0, 1).getTime();
    // ต้นช่วงของปีนี้ = เป้าของปีก่อน (ปีแรกเริ่มที่ตอนนี้) — เดิมเทียบกับ "ตอนนี้" ทุกปี เครื่องเดียวเลยถูกนับซ้ำทุกปีหลังครบอายุ
    const fromTs = i === 0 ? now : new Date(targetYear - 1, 0, 1).getTime();

    let totalRefreshCost = 0;
    for (const a of assets) {
      const life = getUsefulLife(a.categoryCode, usefulLife);
      const ageFrom = (fromTs - a.dateAdded.getTime()) / MS_PER_YEAR;
      const ageTarget = (targetTs - a.dateAdded.getTime()) / MS_PER_YEAR;
      // นับเฉพาะเครื่องที่ข้ามเส้นครบอายุภายในช่วงของปีนี้ (ครั้งเดียวต่อเครื่อง)
      if (ageFrom / life < 1.0 && ageTarget / life >= 1.0) {
        totalRefreshCost += a.purchasePrice;
      }
    }

    return { year: targetYear, totalRefreshCost };
  });
}
