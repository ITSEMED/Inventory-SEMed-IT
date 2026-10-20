import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { mapLimit } from "@/lib/utils/map-limit";
import { RULES } from "./registry";
import { computeHealthScore } from "./score";
import type { Issue, Severity } from "./types";

/** Serializable projection of a Rule (no run() function) — so the report can be cached */
export type RuleMeta = { id: string; title: string; description: string; severity: Severity; scope: string };

export type RuleResultView =
  | { rule: RuleMeta; ok: true; issues: Issue[] }
  | { rule: RuleMeta; ok: false; error: string };

export type DataQualityReport = {
  score: number;
  results: RuleResultView[];
  counts: Record<Severity, number>;
  totalIssues: number;
  assetBase: number;
};

const RULE_CONCURRENCY = 4;

export async function runDataQuality(): Promise<DataQualityReport> {
  const [assetBase, results] = await Promise.all([
    prisma.asset.count({ where: { status: { in: ["active", "spare"] } } }),
    // จำกัดพร้อมกันทีละ RULE_CONCURRENCY ข้อ — เดิมยิงทั้ง 31 กฎพร้อมกันแย่ง connection pool ของ production
    mapLimit(RULES, RULE_CONCURRENCY, async (rule): Promise<RuleResultView> => {
        const meta: RuleMeta = {
          id: rule.id,
          title: rule.title,
          description: rule.description,
          severity: rule.severity,
          scope: rule.scope,
        };
        try {
          const issues = await rule.run();
          return { rule: meta, ok: true, issues };
        } catch (e) {
          return { rule: meta, ok: false, error: (e as Error).message };
        }
      }),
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

/**
 * Cached wrapper — the dashboard badge and /health both call this, so the 12-rule
 * scan runs at most once per 10 min instead of on every dashboard load.
 * Safe to cache: runDataQuality only reads Prisma (no headers/cookies), and the
 * report is now fully serializable (RuleMeta has no functions).
 *
 * เดิม revalidate 60 วิ ไม่มีแท็ก — ยิง 31 กฎทุกนาทีที่มีคนเปิด dashboard · ตอนนี้ 10 นาที แต่ผูกแท็กของจุดเขียนข้อมูล
 * (asset ผ่าน PAGE_CACHE_TAGS.assets ใน revalidate() ของ actions/assets.ts, stock/loan/contract/masterdata ผ่าน
 * "dashboard-alerts") แก้ข้อมูลแล้วกลับมาที่ /health เห็นผลทันทีเหมือนเดิม
 */
export const getCachedDataQuality = unstable_cache(runDataQuality, ["data-quality-report"], {
  revalidate: 600,
  tags: [PAGE_CACHE_TAGS.dataQuality, PAGE_CACHE_TAGS.assets, "dashboard-alerts"],
});
