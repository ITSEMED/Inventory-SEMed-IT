import { TH_TIME_ZONE } from "@/lib/utils";
export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { requireCap, getOperator } from "@/lib/actions/_session";
import { getCachedDataQuality } from "@/lib/data-quality/run";
import { scoreBand } from "@/lib/data-quality/score";
import { HealthSummary } from "@/components/health/health-summary";
import { RuleGroup, type RuleGroupData } from "@/components/health/rule-group";
import { prisma } from "@/lib/prisma";
import { buildHealthSpec } from "@/lib/export/report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";

const SEV_ORDER = { critical: 0, warning: 1, info: 2 } as const;

async function getRetiredWithOwner(): Promise<RuleGroupData> {
  try {
    // ตัวอย่างรายการนอกคะแนน: retired/lost ที่ยังมีข้อมูลค้าง (ดูอย่างเดียว)
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["retired", "lost", "transferred"] } },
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
  await requireCap("asset:update");
  const [report, retired, operator] = await Promise.all([getCachedDataQuality(), getRetiredWithOwner(), getOperator()]);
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

  const pdfSpec = buildHealthSpec({
    score: report.score,
    counts: report.counts,
    groups: groups.filter((g) => g.ok).map((g) => ({ severity: g.severity, title: g.title, issues: g.issues })),
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  });

  return (
    <PageShell title="สุขภาพข้อมูล" subtitle="ตรวจความถูกต้องและความครบถ้วนของข้อมูลทรัพย์สิน"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-7 p-4 md:p-6">
        {/* flex-wrap: บั๊กเดิม (ไม่เกี่ยวกับที่เจอที่ /kpi แต่รากเดียวกัน) — จอแคบ HealthSummary
            (flex-1 min-w-0) กับปุ่ม PDF แย่งพื้นที่กันจนการ์ดสรุปคะแนนบีบซ้อนทับกัน เพราะแถวนี้ไม่มี
            ทางตกบรรทัดใหม่เลย ให้ปุ่ม PDF ตกไปอยู่บรรทัดล่างแทนตอนจอแคบ */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1"><HealthSummary score={report.score} band={band} counts={report.counts} /></div>
          <PdfExportButton spec={pdfSpec} name={`health-report`} />
        </div>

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
    </PageShell>
  );
}
