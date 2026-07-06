// Predictive Maintenance & Maintenance Cost Forecasting utilities
// Combines repair history, asset age, and cost signals into a 0-100 risk score.

export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface RiskAssetInput {
  purchasePrice?: number | null;
  warrantyEnd?: Date | null;
  status?: string | null;
}

export interface RiskResult {
  score: number; // 0-100
  level: RiskLevel;
  reasons: string[];
}

/**
 * Compute a predictive-maintenance risk score (0-100) for a single asset.
 *
 * Risk factors (weighted, combined then clamped to 0-100):
 *  - Repair frequency  (>=3 repairs = strong signal)
 *  - Age beyond useful life (ageYears / usefulLifeYears)
 *  - Cumulative repair cost approaching purchase price (>50% = strong signal)
 *  - Out of warranty
 */
export function calcRiskScore(
  asset: RiskAssetInput,
  repairCount: number,
  totalRepairCost: number,
  ageYears: number,
  usefulLifeYears: number,
): RiskResult {
  const reasons: string[] = [];

  // ── 1. Repair frequency (weight 35) ──
  // 0 repairs -> 0, 3 repairs -> ~full weight, saturates beyond.
  const repairWeight = 35;
  const repairFactor = Math.min(1, repairCount / 3);
  const repairScore = repairFactor * repairWeight;
  if (repairCount >= 3) {
    reasons.push(`ซ่อมบ่อย ${repairCount} ครั้ง`);
  } else if (repairCount === 2) {
    reasons.push(`ซ่อมแล้ว ${repairCount} ครั้ง`);
  }

  // ── 2. Age vs useful life (weight 30) ──
  const ageWeight = 30;
  const ageRatio = usefulLifeYears > 0 ? ageYears / usefulLifeYears : 0;
  const ageFactor = Math.min(1, ageRatio); // caps contribution at 1.0 life
  const ageScore = ageFactor * ageWeight;
  if (ageRatio >= 1.0) {
    reasons.push(`เกินอายุใช้งาน (${ageYears.toFixed(1)}/${usefulLifeYears} ปี)`);
  } else if (ageRatio >= 0.8) {
    reasons.push(`ใกล้ครบอายุใช้งาน (${ageYears.toFixed(1)}/${usefulLifeYears} ปี)`);
  }

  // ── 3. Repair cost vs purchase price (weight 25) ──
  const costWeight = 25;
  const price = asset.purchasePrice ?? 0;
  let costRatio = 0;
  if (price > 0) {
    costRatio = totalRepairCost / price;
  }
  const costFactor = Math.min(1, costRatio / 0.5); // 50% of price -> full weight
  const costScore = costFactor * costWeight;
  if (price > 0 && costRatio >= 0.5) {
    reasons.push(`ค่าซ่อมสะสมสูง (${Math.round(costRatio * 100)}% ของราคาซื้อ)`);
  }

  // ── 4. Out of warranty (weight 10) ──
  const warrantyWeight = 10;
  let warrantyScore = 0;
  if (asset.warrantyEnd && asset.warrantyEnd.getTime() < Date.now()) {
    warrantyScore = warrantyWeight;
    reasons.push("หมดประกันแล้ว");
  }

  const raw = repairScore + ageScore + costScore + warrantyScore;
  const score = Math.max(0, Math.min(100, Math.round(raw)));

  let level: RiskLevel;
  if (score >= 80) level = "critical";
  else if (score >= 60) level = "high";
  else if (score >= 35) level = "medium";
  else level = "low";

  return { score, level, reasons };
}

export interface RepairTicketForForecast {
  cost?: number | null;
  createdAt: Date;
}

export interface MaintenanceForecastYear {
  year: number; // Gregorian year
  projectedCost: number;
}

/**
 * Project maintenance cost for the next `yearsAhead` years from historical
 * repair-cost trend. Uses the average annual repair cost across the span of
 * recorded tickets, adjusted for a mild upward trend when data allows.
 */
export function forecastMaintenanceCost(
  repairTickets: RepairTicketForForecast[],
  yearsAhead: number = 3,
): MaintenanceForecastYear[] {
  const currentYear = new Date().getFullYear();

  const withCost = repairTickets.filter(
    (t) => t.cost != null && Number(t.cost) > 0,
  );

  // Sum cost per calendar year of the ticket.
  const costByYear = new Map<number, number>();
  for (const t of withCost) {
    const y = t.createdAt.getFullYear();
    costByYear.set(y, (costByYear.get(y) ?? 0) + Number(t.cost));
  }

  // Historical annual average across the observed year span.
  let historicalAvg = 0;
  if (costByYear.size > 0) {
    const years = [...costByYear.keys()];
    const minYear = Math.min(...years);
    const maxYear = Math.max(...years);
    const spanYears = Math.max(1, maxYear - minYear + 1);
    const totalCost = [...costByYear.values()].reduce((s, c) => s + c, 0);
    historicalAvg = totalCost / spanYears;
  }

  // Estimate a simple year-over-year growth from the two most recent years.
  let growth = 0;
  const sortedYears = [...costByYear.keys()].sort((a, b) => a - b);
  if (sortedYears.length >= 2) {
    const last = costByYear.get(sortedYears[sortedYears.length - 1]) ?? 0;
    const prev = costByYear.get(sortedYears[sortedYears.length - 2]) ?? 0;
    if (prev > 0) {
      growth = (last - prev) / prev;
    }
  }
  // Clamp growth to a sane band so a single spike does not explode the forecast.
  growth = Math.max(-0.3, Math.min(0.3, growth));

  return Array.from({ length: yearsAhead }, (_, i) => {
    const year = currentYear + i + 1;
    const projectedCost = Math.round(historicalAvg * Math.pow(1 + growth, i + 1));
    return { year, projectedCost: Math.max(0, projectedCost) };
  });
}

/** Average annual repair cost from historical tickets (baseline reference). */
export function historicalAnnualAvg(
  repairTickets: RepairTicketForForecast[],
): number {
  const withCost = repairTickets.filter(
    (t) => t.cost != null && Number(t.cost) > 0,
  );
  if (withCost.length === 0) return 0;
  const costByYear = new Map<number, number>();
  for (const t of withCost) {
    const y = t.createdAt.getFullYear();
    costByYear.set(y, (costByYear.get(y) ?? 0) + Number(t.cost));
  }
  const years = [...costByYear.keys()];
  const span = Math.max(1, Math.max(...years) - Math.min(...years) + 1);
  const total = [...costByYear.values()].reduce((s, c) => s + c, 0);
  return total / span;
}

/**
 * Thai-language maintenance recommendation based on risk level, age ratio
 * (ageYears / usefulLifeYears), and repair count.
 */
export function getMaintenanceRecommendation(
  riskLevel: RiskLevel,
  ageRatio: number,
  repairCount: number,
): string {
  if (riskLevel === "critical") {
    if (ageRatio >= 1.0) return "ควรเปลี่ยนเครื่องภายในปีนี้";
    return "เสี่ยงสูงมาก พิจารณาเปลี่ยนทดแทน";
  }
  if (riskLevel === "high") {
    if (repairCount >= 3) return "ซ่อมบ่อย ควรวางแผนเปลี่ยนทดแทน";
    if (ageRatio >= 1.0) return "เกินอายุใช้งาน ควรวางแผนเปลี่ยน";
    return "เฝ้าระวังใกล้ชิด เตรียมงบซ่อม";
  }
  if (riskLevel === "medium") {
    if (repairCount >= 2) return "เฝ้าระวัง ซ่อมบ่อย";
    return "เฝ้าระวัง ตรวจเช็คตามรอบ";
  }
  return "ใช้งานได้ปกติ";
}
