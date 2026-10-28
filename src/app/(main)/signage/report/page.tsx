import { PageShell } from "@/components/layout/page-shell";
import { viewGate } from "@/components/layout/require-view";
import { NxFx } from "@/components/nx/nx-fx";
import { NxSignageReport } from "@/components/signage/nx-signage-report";
import { getOperator } from "@/lib/actions/_session";
import { loadPlayReport } from "@/lib/signage/play-report-load";
import { rangeLabel } from "@/lib/signage/play-report-format.pure";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

type Sp = { view?: string; range?: string; site?: string; id?: string; f?: string };

/** รายงานการออกอากาศ (ชุด C) แบบ A "สมุดบันทึก" — docs/mockups/signage-report.src.html
 *  หน้าจอ: components/signage/nx-signage-report.tsx · ข้อมูล: lib/signage/play-report-load.ts · สูตร: lib/signage/play-report.pure.ts */
export default async function SignageReportPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const denied = await viewGate("signage:view");
  if (denied) return denied;
  const sp = await searchParams;
  const siteNum = Number(sp.site);
  const siteId = Number.isInteger(siteNum) && siteNum > 0 ? siteNum : null;
  const [data, op] = await Promise.all([loadPlayReport(sp.range ?? "14", siteId), getOperator()]);
  const view = sp.view === "screen" ? "screen" : "media";
  const filter = sp.f === "ok" || sp.f === "part" || sp.f === "none" ? sp.f : null;
  return (
    <PageShell title="รายงานการออกอากาศ" subtitle={`จอประชาสัมพันธ์ · ${rangeLabel(data.range)}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxSignageReport data={data} initial={{ view, filter, id: sp.id ?? null }} preparedBy={op.name ?? op.email ?? ""} />
        </div>
      </div>
    </PageShell>
  );
}
