import "server-only";
import { prisma } from "@/lib/prisma";
import { RULES } from "./registry";
import { computeHealthScore } from "./score";
import type { RuleResult, Severity } from "./types";

export type DataQualityReport = {
  score: number;
  results: RuleResult[];
  counts: Record<Severity, number>;
  totalIssues: number;
  assetBase: number;
};

export async function runDataQuality(): Promise<DataQualityReport> {
  const [assetBase, results] = await Promise.all([
    prisma.asset.count({ where: { status: { in: ["active", "spare"] } } }),
    Promise.all<RuleResult>(
      RULES.map(async (rule) => {
        try {
          const issues = await rule.run();
          return { rule, ok: true, issues };
        } catch (e) {
          return { rule, ok: false, error: (e as Error).message };
        }
      })
    ),
  ]);

  const counts: Record<Severity, number> = { critical: 0, warning: 0, info: 0 };
  for (const r of results) {
    if (r.ok) counts[r.rule.severity] += r.issues.length;
  }
  const totalIssues = counts.critical + counts.warning + counts.info;

  const score = computeHealthScore({
    issuesBySeverity: counts,
    assetBase,
    ruleSeverities: RULES.map((r) => r.severity),
  });

  return { score, results, counts, totalIssues, assetBase };
}
