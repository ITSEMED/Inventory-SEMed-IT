export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { requireStaff } from "@/lib/actions/_session";
import { getCachedDataQuality } from "@/lib/data-quality/run";
import { scoreBand } from "@/lib/data-quality/score";
import { HealthSummary } from "@/components/health/health-summary";
import { RuleGroup, type RuleGroupData } from "@/components/health/rule-group";
import { prisma } from "@/lib/prisma";

const SEV_ORDER = { critical: 0, warning: 1, info: 2 } as const;

async function getRetiredWithOwner(): Promise<RuleGroupData> {
  try {
    // ตัวอย่างรายการนอกคะแนน: retired/lost ที่ยังมีข้อมูลค้าง (ดูอย่างเดียว)
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["retired", "lost"] } },
      select: { assetId: true, deviceName: true, brand: true, status: true, assignedTo: true, serialNo: true },
      orderBy: { assetId: "asc" },
    });
    return {
      id: "retired-overview",
      title: "อุปกรณ์ชำรุด/สูญหาย (ไม่คิดคะแนน)",
      description: "รายการเพื่อดูภาพรวม ไม่กระทบ Health Score",
      severity: "info",
      ok: true,
      issues: rows.map((a) => ({
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: `สถานะ ${a.status}${a.assignedTo ? " · ยังมีผู้ถือครอง" : ""}${!a.serialNo ? " · ไม่มี serial" : ""}`,
        href: `/assets/item/${a.assetId}`,
      })),
    };
  } catch (e) {
    return {
      id: "retired-overview",
      title: "อุปกรณ์ชำรุด/สูญหาย (ไม่คิดคะแนน)",
      description: "รายการเพื่อดูภาพรวม ไม่กระทบ Health Score",
      severity: "info",
      ok: false,
      error: (e as Error).message,
      issues: [],
    };
  }
}

export default async function HealthPage() {
  await requireStaff();
  const [report, retired] = await Promise.all([getCachedDataQuality(), getRetiredWithOwner()]);
  const band = scoreBand(report.score);

  const groups: RuleGroupData[] = report.results
    .map((r) => ({
      id: r.rule.id,
      title: r.rule.title,
      description: r.rule.description,
      severity: r.rule.severity,
      ok: r.ok,
      error: r.ok ? undefined : r.error,
      issues: r.ok ? r.issues : [],
    }))
    .sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);

  const bySev = {
    critical: groups.filter((g) => g.severity === "critical"),
    warning: groups.filter((g) => g.severity === "warning"),
    info: groups.filter((g) => g.severity === "info"),
  };

  return (
    <div className="flex flex-col">
      <TopBar title="สุขภาพข้อมูล" subtitle="ตรวจความถูกต้องและความครบถ้วนของข้อมูลทรัพย์สิน" />
      <div className="flex-1 space-y-7 p-6">
        <HealthSummary score={report.score} band={band} counts={report.counts} />

        {(["critical", "warning", "info"] as const).map((sev) => (
          <section key={sev} id={`sev-${sev}`} className="scroll-mt-20 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {sev === "critical" ? "รุนแรง" : sev === "warning" ? "เตือน" : "ควรเก็บให้ครบ"}
            </h2>
            <div className="space-y-3">
              {bySev[sev].map((g) => (
                <RuleGroup key={g.id} data={g} />
              ))}
            </div>
          </section>
        ))}

        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">นอกคะแนน (retired/lost)</h2>
          <RuleGroup data={retired} />
        </section>
      </div>
    </div>
  );
}
