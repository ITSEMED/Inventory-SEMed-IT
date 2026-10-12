import { TH_TIME_ZONE } from "@/lib/utils";
export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { DataPage } from "@/components/settings/nx-data-parts";
import { NxPdfActions } from "@/components/reports/nx-report-toolbar";
import "@/components/repairs/nx-repair-report.css";
import "@/components/reports/nx-reports.css";
import "@/components/health/nx-health.css";
import { requireCap, getOperator } from "@/lib/actions/_session";
import { getCachedDataQuality } from "@/lib/data-quality/run";
import { scoreBand } from "@/lib/data-quality/score";
import { HealthSummary } from "@/components/health/health-summary";
import { RuleGroup, type RuleGroupData } from "@/components/health/rule-group";
import { prisma } from "@/lib/prisma";
import { buildHealthSpec } from "@/lib/export/report-specs";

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

  const SEV_TITLE = { critical: "รุนแรง", warning: "เตือน", info: "ควรเก็บให้ครบ" } as const;
  const issueTotal = report.counts.critical + report.counts.warning + report.counts.info;

  return (
    <PageShell title="สุขภาพข้อมูล" subtitle="ตรวจความถูกต้องและความครบถ้วนของข้อมูลทรัพย์สิน">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <DataPage
            className="nxrt nxhl" back={null}
            title="สุขภาพข้อมูล"
            sub={`ตรวจด้วยกฎ ${groups.length} ข้อ · พบ ${issueTotal.toLocaleString()} รายการที่ควรแก้ · กดหัวข้อเพื่อดูรายการ`}
            actions={<NxPdfActions pdfSpec={pdfSpec} pdfName="health-report" />}
          >
            <HealthSummary score={report.score} band={band} counts={report.counts} />

            {(["critical", "warning", "info"] as const).map((sev) => (
              <section key={sev} id={`sev-${sev}`} className="nxdm-sec">
                <h2>{SEV_TITLE[sev]}<span>{bySev[sev].length} กฎ</span></h2>
                <div className="nx-card nx-still nxdm-card">
                  {bySev[sev].length === 0
                    ? <div className="nxdm-empty">ไม่มีกฎในระดับนี้</div>
                    : bySev[sev].map((g) => <RuleGroup key={g.id} data={g} />)}
                </div>
              </section>
            ))}

            <section className="nxdm-sec">
              <h2>นอกคะแนน (ชำรุด สูญหาย โอนออก)</h2>
              <div className="nx-card nx-still nxdm-card"><RuleGroup data={retired} /></div>
            </section>
          </DataPage>
        </div>
      </div>
    </PageShell>
  );
}
