import { notFound } from "next/navigation";
import Link from "next/link";
import { Radio, Clock, Building2, FileText, ArrowUpRight } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { RcaEntry } from "@/components/rca/rca-entry";
import { Card } from "@/components/ui/card";
import { Fact, FactGrid, LongTextCard } from "@/components/repairs/repair-timeline";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/actions/_session";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

const CATEGORY_LABEL: Record<string, string> = { network: "Network", server: "Server", cloud: "Cloud" };

/** นาที → ข้อความอ่านง่าย (สูตรเดียวกับ incidents-view.tsx mins()) */
/** ป้าย "สาเหตุอยู่ที่ใคร" — คำเดียวกับที่ทะเบียนและฟอร์มใช้ (docs/adr/0019) */
const RESPONSIBILITY_TH: Record<string, string> = {
  internal: "ภายในองค์กร",
  external: "ผู้ให้บริการภายนอก",
  undetermined: "ยังสรุปไม่ได้",
};

function mins(from: Date | null, to: Date | null): string {
  if (!from || !to) return "—";
  const v = Math.max(0, (to.getTime() - from.getTime()) / 60000);
  if (v < 60) return `${Math.round(v)} นาที`;
  if (v < 1440) return `${(v / 60).toFixed(1)} ชม.`;
  return `${(v / 1440).toFixed(1)} วัน`;
}

/**
 * หน้ารายละเอียดเหตุขัดข้อง — อ่านอย่างเดียว แก้ไขยังทำที่ dialog ในตาราง /incidents เหมือนเดิม
 * ทางเข้าหลัก: KPI M3 (การรับมือเหตุขัดข้อง), ตาราง /incidents, ตารางเหตุขัดข้องของผู้ขาย,
 * ผลค้นหา global search — ดูคอมเมนต์ที่ lookups.ts / incidents-view.tsx / vendors/[vendorId]/page.tsx
 */
export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAuth();
  const { id } = await params;
  const incidentId = Number(id);
  if (!Number.isFinite(incidentId)) notFound();

  const incident = await prisma.systemIncident.findFirst({
    where: { id: incidentId, deletedAt: null },
    include: {
      vendor: { select: { name: true } },
      repairRequest: { select: { id: true, requestNo: true } },
    },
  });
  if (!incident) notFound();

  return (
    <PageShell title={incident.title} subtitle={`เหตุขัดข้อง #${incident.id} · ${CATEGORY_LABEL[incident.category] ?? incident.category}`}>
      <BackLink href="/incidents" label="กลับทะเบียนเหตุขัดข้อง" className="w-fit" />
      <RcaEntry
        where={{ incidentId: incident.id }}
        prefill={{ title: incident.title, problem: incident.cause ?? incident.title, incidentId: incident.id }}
      />

      <Card className="space-y-3 p-4">
        <FactGrid>
          <Fact Icon={Radio} label="ประเภท" value={CATEGORY_LABEL[incident.category] ?? incident.category} />
          <Fact Icon={Clock} label="เริ่มเกิดเหตุ" value={formatDateTime(incident.detectedAt)} />
          <Fact Icon={Clock} label="เริ่มดำเนินการเมื่อ" value={incident.actionStartedAt ? formatDateTime(incident.actionStartedAt) : "ยังไม่บันทึก"} />
          {/* 4 ช่วงเวลา (docs/adr/0019) — เส้นแบ่งอยู่ที่ "ผู้ใช้กลับมาทำงานได้": ก่อนหน้านั้นคือเวลาที่
              องค์กรเดือดร้อนจริงและ IT ย่นได้ หลังจากนั้นคือเวลารอผู้ให้บริการ ไว้ใช้ต่อรองกับเขา */}
          <Fact Icon={Clock} label="ผู้ใช้กลับมาทำงานได้เมื่อ" value={incident.mitigatedAt ? formatDateTime(incident.mitigatedAt) : "ยังไม่มีทางเลี่ยง"} />
          <Fact Icon={Clock} label="ระบบกลับมาปกติจริงเมื่อ" value={incident.restoredAt ? formatDateTime(incident.restoredAt) : "ยังไม่กู้คืน"} />
          <Fact Icon={Clock} label="เวลาเริ่มดำเนินการ (นับเข้า KPI M3)" value={mins(incident.detectedAt, incident.actionStartedAt)} />
          <Fact Icon={Clock} label="เวลาที่ผู้ใช้เดือดร้อน" value={mins(incident.detectedAt, incident.mitigatedAt ?? incident.restoredAt)} />
          <Fact Icon={Clock} label="เวลารอผู้ให้บริการ" value={mins(incident.mitigatedAt, incident.restoredAt)} />
          <Fact Icon={Radio} label="สาเหตุอยู่ที่ใคร" value={RESPONSIBILITY_TH[incident.responsibility]} />
          <Fact Icon={Building2} label="ผู้ให้บริการ" value={incident.vendor?.name ?? "ไม่ระบุ"} />
        </FactGrid>

        {incident.repairRequest && (
          <p className="text-xs">
            <Link
              href={`/repairs/requests/${incident.repairRequest.id}`}
              className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
            >
              <ArrowUpRight className="h-3 w-3" aria-hidden />
              มาจากคำร้อง {incident.repairRequest.requestNo}
            </Link>
          </p>
        )}

        {incident.cause && <LongTextCard Icon={FileText} title="สาเหตุ" body={incident.cause} emptyText="-" />}
        {incident.note && <LongTextCard Icon={FileText} title="การแก้ไข / หมายเหตุ" body={incident.note} emptyText="-" accent="border-l-warm/60" />}

        <p className="text-xs text-muted-foreground">
          แก้ไขข้อมูลเหตุขัดข้องนี้ได้ที่{" "}
          <Link href="/incidents" className="text-primary underline-offset-4 hover:underline">
            ทะเบียนเหตุขัดข้องของระบบ
          </Link>
        </p>
      </Card>
    </PageShell>
  );
}
