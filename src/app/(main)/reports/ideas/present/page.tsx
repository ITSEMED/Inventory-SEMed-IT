import { headers } from "next/headers";
import { PageShell } from "@/components/layout/page-shell";
import { viewGate } from "@/components/layout/require-view";
import { NxIdeaPresent } from "@/components/ideas/present/nx-idea-present";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAuth } from "@/lib/actions/_session";
import { listIdeaFiscalYears, loadIdeaReportRows } from "@/lib/idea/report-data";
import { monthsStarted } from "@/lib/idea/report.pure";
import { TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * โหมดนำเสนอไอเดียให้ผู้บริหารและพนักงานดู — แบบ B (docs/mockups/ideas-present-b.html) · อ่านอย่างเดียว · สิทธิ์ idea:view
 * เปิดจากปุ่ม "นำเสนอ" บน /reports/ideas และ /ideas · ตัวเลขชุดเดียวกับรายงาน (loadIdeaReportRows + buildIdeaReport)
 * ผู้ชมเริ่มที่ "พนักงาน" เสมอ (ปลอดภัยไว้ก่อน — ชื่อเรื่องที่ยังไม่เผยแพร่ไม่ขึ้นจอ)
 */
export default async function IdeaPresentPage({ searchParams }: { searchParams: Promise<{ fy?: string; from?: string }> }) {
  const denied = await viewGate("idea:view");
  if (denied) return denied;
  const operator = await requireAuth();
  const sp = await searchParams;
  const now = new Date();
  const years = await listIdeaFiscalYears(now);
  const fy = years.includes(Number(sp.fy)) ? Number(sp.fy) : years[0];
  const rows = await loadIdeaReportRows(fy, now);

  // QR ของหน้าสาธารณะสำหรับส่งไอเดีย — ใช้ NEXT_PUBLIC_SITE_URL ถ้าตั้งไว้ ไม่งั้นใช้โฮสต์ของคำขอนี้
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const base = (process.env.NEXT_PUBLIC_SITE_URL || (host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : "")).replace(/\/+$/, "");
  const qrUrl = `${base}/improvement-ideas`;
  const qrSrc = base ? await (await import("qrcode")).default.toDataURL(qrUrl, { width: 480, margin: 1, errorCorrectionLevel: "M" }) : null;

  return (
    <PageShell title="นำเสนอไอเดีย" subtitle={`ไอเดียปรับปรุงพัฒนาระบบ · ปีงบ ${fy}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxIdeaPresent
            fy={fy}
            years={years}
            rows={rows}
            started={monthsStarted(fy, todayISOInThailand(now))}
            presenter={operator.name ?? null}
            dateText={new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "long" }).format(now)}
            qrSrc={qrSrc}
            qrUrl={qrUrl}
            exitHref={sp.from === "ideas" ? "/ideas" : `/reports/ideas?fy=${fy}`}
            fontVars={nxFontVars}
          />
        </div>
      </div>
    </PageShell>
  );
}
