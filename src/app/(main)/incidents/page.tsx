import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { prisma } from "@/lib/prisma";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { IncidentsView } from "./incidents-view";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { fmtMinutes, summarizeIncidents, type IncidentReportRow } from "@/lib/incident-report";
import { Radio, Timer, Clock, AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function IncidentsPage() {
  await requireAuth();

  const [rows, vendors, canWrite] = await Promise.all([
    prisma.systemIncident.findMany({
      where: { deletedAt: null },
      include: {
        vendor: { select: { name: true } },
        repairRequest: { select: { id: true, requestNo: true } },
      },
      orderBy: { detectedAt: "desc" },
      // เพดานกันหน้าโตไม่มีที่สิ้นสุด — เหตุขัดข้องระดับองค์กรเกิดปีละไม่กี่สิบครั้ง 500 จึงครอบหลายปี
      take: 500,
    }),
    prisma.vendor.findMany({ where: { status: "active" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    hasCap("kpi:update"),
  ]);

  const summary = summarizeIncidents(rows.map((r): IncidentReportRow => ({
    id: r.id, title: r.title, category: r.category, responsibility: r.responsibility, cause: r.cause,
    detectedAt: r.detectedAt, actionStartedAt: r.actionStartedAt, mitigatedAt: r.mitigatedAt,
    restoredAt: r.restoredAt, vendorName: r.vendor?.name ?? null,
  })));

  return (
    <PageShell
      title="เหตุขัดข้องของระบบ"
      subtitle="ทะเบียน downtime ของระบบส่วนกลาง · ต้นทางของ KPI การรับมือเหตุขัดข้อง"
    >
      <SectionCard title="บันทึกอะไรบ้าง">
        <p className="text-sm text-muted-foreground">
          บันทึกเมื่อ<strong className="text-foreground">ระบบส่วนกลางใช้งานไม่ได้ตั้งแต่ 10 นาทีขึ้นไป</strong> — เน็ตล่ม
          เซิร์ฟเวอร์ล่ม ระบบ HIS เข้าไม่ได้ อินเทอร์เน็ตขาด ·{" "}
          <strong className="text-foreground">ไม่ต้องบันทึกเครื่องผู้ใช้รายคนเสีย</strong>{" "}
          เพราะนับอยู่ใน KPI การแก้ปัญหาตาม SLA อยู่แล้ว (ห้ามนับซ้ำสองข้อ)
          <br />
          <span className="text-xs">
            เก็บ 4 เวลาแยกกันเพื่อแยก &ldquo;ช่วงที่ IT คุมได้&rdquo; ออกจาก &ldquo;ช่วงที่รอผู้ให้บริการ&rdquo; —
            KPI นับเฉพาะช่วงแรก · ช่วง &ldquo;รู้เหตุ → ผู้ใช้กลับมาทำงานได้&rdquo; คือเวลาที่องค์กรเดือดร้อนจริง ส่วนช่วง &ldquo;ผู้ใช้กลับมาทำงานได้ → ระบบปกติจริง&rdquo; คือเวลารอผู้ให้บริการ ไว้ใช้ต่อรองกับเขา
            <br />
            ตอนเน็ตดับจะเปิดหน้านี้ไม่ได้ (ระบบอยู่บนอินเทอร์เน็ต) — <strong>กรอกย้อนหลังได้เสมอ</strong>{" "}
            ทุกช่องเวลาแก้เองได้
          </span>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          ดูผลรวมที่{" "}
          <Link href="/kpi" className="text-primary underline-offset-4 hover:underline">
            หน้าตัวชี้วัด KPI
          </Link>{" · "}
          <Link href="/reports/incidents" className="text-primary underline-offset-4 hover:underline">
            รายงานเหตุขัดข้อง (แยกช่วงเวลา/ผู้ให้บริการ · พิมพ์ PDF ได้)
          </Link>
        </p>
      </SectionCard>

      {/* สรุปของทั้งทะเบียน (ไม่กรองช่วงเวลา) — ถ้าบันทึกข้อมูลแล้วไม่มีใครเห็นผลรวมเลย คนจะเลิกบันทึก
          ภายในเดือนที่สอง ซึ่งเป็นสาเหตุที่ทะเบียนนี้เคยว่างเปล่ามาตลอด · ตัวเลขแยกช่วงเวลาดูที่รายงาน */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="เหตุขัดข้องที่บันทึกไว้" value={String(summary.total)} sub="ครั้ง (ล่าสุด 500 รายการ)" icon={Radio} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="ผู้ใช้เดือดร้อนรวม" value={fmtMinutes(summary.userImpactCounted ? summary.userImpactTotal : null)} sub="รู้เหตุ → ผู้ใช้กลับมาทำงานได้" icon={Timer} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="รอผู้ให้บริการรวม" value={fmtMinutes(summary.vendorWaitCounted ? summary.vendorWaitTotal : null)} sub="หลังวางทางเลี่ยงแล้ว — อยู่นอกมือ IT" icon={Clock} accent={STAT_TILE_ACCENTS.violet} />
        <StatTile label="สาเหตุจากภายนอก" value={String(summary.byResponsibility.external)} sub={summary.byResponsibility.undetermined ? `ครั้ง · ยังสรุปไม่ได้อีก ${summary.byResponsibility.undetermined}` : "ครั้ง"} icon={AlertTriangle} accent={STAT_TILE_ACCENTS.red} />
      </div>

      <IncidentsView
        canWrite={canWrite}
        vendors={vendors}
        rows={rows.map((r) => ({
          id: r.id,
          category: r.category,
          title: r.title,
          detectedAt: r.detectedAt.toISOString(),
          actionStartedAt: r.actionStartedAt?.toISOString() ?? null,
          mitigatedAt: r.mitigatedAt?.toISOString() ?? null,
          restoredAt: r.restoredAt?.toISOString() ?? null,
          responsibility: r.responsibility,
          vendorId: r.vendorId,
          vendorName: r.vendor?.name ?? null,
          requestNo: r.repairRequest?.requestNo ?? null,
          requestId: r.repairRequest?.id ?? null,
          cause: r.cause,
          note: r.note,
        }))}
      />
    </PageShell>
  );
}
