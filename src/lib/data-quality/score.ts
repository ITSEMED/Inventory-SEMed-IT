import { type Severity, SEVERITY_WEIGHT } from "./types";

/**
 * Heuristic health score 0–100 — ให้ "รู้สึกได้ว่าดีขึ้น/แย่ลง" ไม่ใช่ตัวเลขทางบัญชี
 * weighted = Σ count[sev]*weight[sev]
 * denom    = assetBase * Σ weight ของกฎทุกข้อ (worst case: ทุก asset ผิดทุกกฎ)
 */
export function computeHealthScore(input: {
  issuesBySeverity: Record<Severity, number>;
  assetBase: number;
  ruleSeverities: readonly Severity[];
}): number {
  const weighted =
    input.issuesBySeverity.critical * SEVERITY_WEIGHT.critical +
    input.issuesBySeverity.warning * SEVERITY_WEIGHT.warning +
    input.issuesBySeverity.info * SEVERITY_WEIGHT.info;
  const perAssetMax = input.ruleSeverities.reduce((s, sev) => s + SEVERITY_WEIGHT[sev], 0);
  const denom = input.assetBase * perAssetMax;
  if (denom === 0) return 100;
  const ratio = Math.min(1, weighted / denom);
  return Math.round(100 * (1 - ratio));
}

export function scoreBand(score: number): "good" | "warn" | "bad" {
  if (score >= 90) return "good";
  if (score >= 70) return "warn";
  return "bad";
}
