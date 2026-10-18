// Depreciation & Budget Forecasting utilities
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
 * Returns useful life in years by category code.
 * Pass optional itemType to distinguish Notebook (3 yr) from PC (5 yr) within category 01.
 */
export function getUsefulLife(categoryCode: string, itemType?: string | null): number {
  switch (categoryCode) {
    case '01': // Computer — PC=5, Notebook/AIO Mini PC=3
      if (itemType === 'Notebook') return 3;
      return 5;
    case '02': return 5; // Monitor
    case '03': return 5; // Keyboard / Mouse
    case '04': return 5; // Accessories
    case '05': return 5; // UPS
    case '06': return 5; // Phone
    case '07': return 3; // Tablet
    case '08': return 5; // TV
    case '09': return 3; // Mobile Phone
    case '10': return 5; // Access Control
    case '11': return 5; // Access Point
    case '12': return 5; // CCTV
    case '13': return 5; // Network Item
    case '14': return 5; // Printer
    case '15': return 5; // Software
    default:   return 5;
  }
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
  itemType?: string | null;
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
  yearsAhead: number = 3,
): ForecastYear[] {
  const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25;
  const now = Date.now();
  const currentYear = new Date().getFullYear();

  return Array.from({ length: yearsAhead }, (_, i) => {
    const targetYear = currentYear + i + 1;
    const targetTs = new Date(targetYear, 0, 1).getTime();

    let totalRefreshCost = 0;
    for (const a of assets) {
      const life = getUsefulLife(a.categoryCode, a.itemType);
      const ageNow = (now - a.dateAdded.getTime()) / MS_PER_YEAR;
      const ageTarget = (targetTs - a.dateAdded.getTime()) / MS_PER_YEAR;
      // Count assets that cross the 1.0 threshold within this coming year
      // (not already past it right now)
      if (ageNow / life < 1.0 && ageTarget / life >= 1.0) {
        totalRefreshCost += a.purchasePrice;
      }
    }

    return { year: targetYear, totalRefreshCost };
  });
}
