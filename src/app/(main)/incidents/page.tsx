import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { prisma } from "@/lib/prisma";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { IncidentsNxView } from "@/components/incidents/incidents-nx-view";
import { summarizeIncidents, type IncidentReportRow } from "@/lib/incident-report";
import { loadIncidentM3 } from "@/lib/incidents-m3";
import { toIncidentViewRow } from "@/lib/incidents-row";
import { todayISOInThailand } from "@/lib/utils";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

// เพดานกันหน้าโตไม่มีที่สิ้นสุด — เหตุขัดข้องระดับองค์กรเกิดปีละไม่กี่สิบครั้ง 500 จึงครอบหลายปี
const CAP = 500;
/** แยกออกจาก component เพื่อเลี่ยง lint กัน new Date() ตรง ๆ ใน render (react-hooks/purity) */
const currentTime = () => new Date();

/**
 * ทะเบียนเหตุขัดข้องของระบบส่วนกลาง — ต้นทางของ KPI M3
 * หน้าจอ: components/incidents/incidents-nx-view.tsx · สรุปของทั้งทะเบียน (ไม่กรองช่วงเวลา) จาก summarizeIncidents()
 * ตัวเลขแยกช่วงเวลาและ PDF อยู่ที่ /reports/incidents
 */
export default async function IncidentsPage() {
  const denied = await viewGate("kpi:view");
  if (denied) return denied;
  await requireAuth();
  const now = currentTime();

  const [rows, vendors, canWrite, canDelete, m3] = await Promise.all([
    prisma.systemIncident.findMany({
      where: { deletedAt: null },
      include: {
        vendor: { select: { name: true } },
        repairRequest: { select: { id: true, requestNo: true } },
      },
      orderBy: { detectedAt: "desc" },
      take: CAP,
    }),
    prisma.vendor.findMany({ where: { status: "active" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    hasCap("kpi:update"),
    hasCap("kpi:admin"),
    loadIncidentM3(now),
  ]);

  const summary = summarizeIncidents(rows.map((r): IncidentReportRow => ({
    id: r.id, title: r.title, category: r.category, responsibility: r.responsibility, cause: r.cause,
    detectedAt: r.detectedAt, actionStartedAt: r.actionStartedAt, mitigatedAt: r.mitigatedAt,
    restoredAt: r.restoredAt, vendorName: r.vendor?.name ?? null,
  })));

  return (
    <PageShell title="เหตุขัดข้องของระบบ" subtitle="ทะเบียน downtime ของระบบส่วนกลาง">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <IncidentsNxView
            rows={rows.map(toIncidentViewRow)}
            summary={summary}
            m3={m3}
            vendors={vendors}
            canWrite={canWrite}
            canDelete={canDelete}
            nowMs={now.getTime()}
            todayKey={todayISOInThailand(now)}
            capped={rows.length >= CAP ? CAP : null}
          />
        </div>
      </div>
    </PageShell>
  );
}
