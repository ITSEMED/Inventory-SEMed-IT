import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { RcaEntry } from "@/components/rca/rca-entry";
import { IncidentDetailNx } from "@/components/incidents/incident-detail-nx";
import { prisma } from "@/lib/prisma";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { CATEGORY_TH } from "@/lib/incident-report";
import { loadIncidentM3Target } from "@/lib/incidents-m3";
import { toIncidentViewRow } from "@/lib/incidents-row";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** แยกออกจาก component เพื่อเลี่ยง lint กัน Date.now() ตรง ๆ ใน render (react-hooks/purity) */
const currentTimeMs = () => Date.now();

/**
 * หน้ารายละเอียดเหตุขัดข้อง — หน้าจอ: components/incidents/incident-detail-nx.tsx
 * ทางเข้าหลัก: KPI M3 (การรับมือเหตุขัดข้อง), ทะเบียน /incidents, ตารางเหตุขัดข้องของผู้ขาย, ผลค้นหา global search
 */
export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const denied = await viewGate("kpi:view");
  if (denied) return denied;
  await requireAuth();
  const { id } = await params;
  const incidentId = Number(id);
  if (!Number.isFinite(incidentId)) notFound();

  const [incident, vendors, canWrite, canDelete, m3Target] = await Promise.all([
    prisma.systemIncident.findFirst({
      where: { id: incidentId, deletedAt: null },
      include: {
        vendor: { select: { name: true } },
        repairRequest: { select: { id: true, requestNo: true } },
      },
    }),
    prisma.vendor.findMany({ where: { status: "active" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    hasCap("kpi:update"),
    hasCap("kpi:admin"),
    loadIncidentM3Target(),
  ]);
  if (!incident) notFound();

  return (
    <PageShell title={incident.title} subtitle={`เหตุขัดข้อง #${incident.id} · ${CATEGORY_TH[incident.category]}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <IncidentDetailNx
            row={toIncidentViewRow(incident)}
            vendors={vendors}
            canWrite={canWrite}
            canDelete={canDelete}
            nowMs={currentTimeMs()}
            m3Target={m3Target}
            rcaSlot={
              <RcaEntry
                nx
                className="nxi-rca"
                where={{ incidentId: incident.id }}
                prefill={{ title: incident.title, problem: incident.cause ?? incident.title, incidentId: incident.id }}
              />
            }
          />
        </div>
      </div>
    </PageShell>
  );
}
