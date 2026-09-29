import { TH_TIME_ZONE } from "@/lib/utils";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { MttrTable } from "@/components/reports/mttr-table";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { buildMttrReport, type MttrTicketInput } from "@/lib/utils/mttr";
import { meanMedianSkewInsight } from "@/lib/export/report-insights";
import { buildMttrSpec } from "@/lib/export/report-specs";
import { getOperator } from "@/lib/actions/_session";
import { Timer, Gauge, TrendingUp, AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";

const fmtDays = (v: number | null) => (v == null ? "—" : `${v.toFixed(1)}`);

// ครอบเฉพาะ query ตั๋วซ่อม (ไม่รวม getOperator ที่ผูกผู้ใช้) แคชแยกต่อช่วงวันที่ที่เลือกจริง — ไม่มี
// updateTag เชื่อมจาก actions/repairs.ts เพราะเป็นรายงานเปิดดูเป็นครั้งคราว ปล่อยหมดอายุเองที่ 60 วิพอ
// ⚠️ unstable_cache เก็บผลลัพธ์ด้วย JSON.stringify/parse ล้วนๆ (เช็คจาก source ของ Next เอง) —
// createdAt/returnedDate ที่ query คืนมาเป็น Date จริงตอน cache miss แต่กลายเป็น **string ธรรมดา**
// ตอน cache hit (TypeScript ยังคิดว่าเป็น Date เพราะ type อ้างจาก Prisma ตรงๆ ไม่รู้เรื่อง round-trip
// นี้เลย — เหมือนบั๊ก Set ของ loadBusinessHours ที่ tsc/test จับไม่ได้) buildMttrReport() เรียก
// `.getTime()` ตรงๆ กับสองฟิลด์นี้ ต้อง revive กลับเป็น Date ทันทีหลังเรียก getCachedMttrTickets()
// เสมอ (ดูจุด revive ใน MttrReportPage ด้านล่าง) ห้ามลบทิ้งแม้จะดูซ้ำซ้อนตอน cache miss
const getCachedMttrTickets = unstable_cache(
  (fromISO: string, toISO: string) =>
    prisma.repairTicket.findMany({
      where: {
        deletedAt: null,
        status: { not: "cancelled" },
        createdAt: { gte: new Date(fromISO), lte: new Date(toISO) },
      },
      select: {
        createdAt: true, returnedDate: true,
        vendorId: true, vendor: { select: { name: true } }, vendorName: true,
        asset: { select: { category: { select: { code: true, nameTh: true } } } },
      },
    }),
  ["mttr-report-tickets"],
  { revalidate: 60 }
);

export default async function MttrReportPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" });

  // operator ไม่ได้ใช้กรอง query tickets เลย (แค่ preparedBy ตอน export PDF) — เดิมรอ sequential ก่อน
  // findMany ทั้งที่เป็นอิสระต่อกัน ยิงคู่ขนานแทน
  const [operator, ticketsRaw] = await Promise.all([
    getOperator(),
    // ตัดใบที่ถูกลบ (soft) และใบที่ยกเลิกออกตั้งแต่ query — ทั้งสองไม่ใช่ "งานซ่อมที่เกิดขึ้นจริง"
    getCachedMttrTickets(range.from.toISOString(), range.to.toISOString()),
  ]);
  // revive Date เสมอ (ดูคำเตือนเรื่อง JSON round-trip ที่ getCachedMttrTickets ด้านบน)
  const tickets = ticketsRaw.map((t) => ({
    ...t,
    createdAt: new Date(t.createdAt),
    returnedDate: t.returnedDate ? new Date(t.returnedDate) : null,
  }));

  const byVendor: MttrTicketInput[] = tickets.map((t) => ({
    groupKey: t.vendorId != null ? `v${t.vendorId}` : (t.vendorName?.trim() || "—"),
    groupLabel: t.vendor?.name ?? t.vendorName?.trim() ?? "ไม่ระบุร้าน",
    createdAt: t.createdAt, returnedDate: t.returnedDate,
  }));
  const byCategory: MttrTicketInput[] = tickets.map((t) => ({
    groupKey: t.asset?.category.code ?? "—",
    groupLabel: t.asset?.category.nameTh ?? "ไม่ระบุหมวด",
    createdAt: t.createdAt, returnedDate: t.returnedDate,
  }));

  const vendorReport = buildMttrReport(byVendor);
  const categoryReport = buildMttrReport(byCategory);
  const o = vendorReport.overall; // ภาพรวมเหมือนกันทั้งสองมุมมอง ต่างแค่การจัดกลุ่ม

  // แหล่งเดียวของ "เฉลี่ยสูงกว่ากลางเกินเท่าตัว" — ให้ทั้งหน้าเว็บนี้และ PDF พูดข้อความเดียวกัน
  const skewInsight = meanMedianSkewInsight(o.mean, o.median, { subject: "เวลาซ่อมเฉลี่ย" })[0];

  const pdfSpec = buildMttrSpec({
    vendorReport, categoryReport,
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    filterLabel: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  });

  return (
    <PageShell
      title="เวลาซ่อมเฉลี่ย (MTTR)"
      subtitle="นับจากวันเปิดใบซ่อมถึงวันรับเครื่องคืน — เวลาที่ผู้ใช้รอจริง ไม่ใช่แค่เวลาที่ของอยู่ร้าน"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-6 p-4 md:p-6"
    >
        <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" />
        <ReportToolbar basePath="/reports/mttr" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="mttr-report" />

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="กลาง (median)" value={fmtDays(o.median)} sub={`วัน · จาก ${o.count} ใบที่ปิดแล้ว`}
            icon={Gauge} accent={STAT_TILE_ACCENTS.primary}
          />
          <StatTile
            label="เฉลี่ย (mean)" value={fmtDays(o.mean)} sub="วัน · ถูกลากได้ด้วยใบที่ค้างนาน"
            icon={Timer} accent={STAT_TILE_ACCENTS.violet}
          />
          <StatTile
            label="ช้าสุด 10% (p90)" value={fmtDays(o.p90)} sub="วัน · หางยาวของงานซ่อม"
            icon={TrendingUp} accent={STAT_TILE_ACCENTS.amber}
          />
          <StatTile
            label="ยังไม่คืน" value={String(vendorReport.excluded.notReturned)}
            sub={vendorReport.excluded.negative > 0 ? `ใบ · และ ${vendorReport.excluded.negative} ใบวันที่ผิด` : "ใบ · ไม่เข้าค่าเฉลี่ย"}
            icon={AlertTriangle} accent={STAT_TILE_ACCENTS.red}
          />
        </div>

        {/* ข้อความมาจาก report-insights.ts (แหล่งเดียวกับที่ PDF ใช้) — เว็บกับ PDF จึงพูดตรงกันเป๊ะ */}
        {skewInsight && (
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">{skewInsight.text}</p>
          </Card>
        )}

        {vendorReport.excluded.total > 0 && (
          <p className="text-xs text-muted-foreground">
            ไม่นับ {vendorReport.excluded.total} ใบ
            {vendorReport.excluded.notReturned > 0 && ` · ยังไม่รับคืน ${vendorReport.excluded.notReturned}`}
            {vendorReport.excluded.negative > 0 && ` · วันรับคืนก่อนวันเปิดใบ ${vendorReport.excluded.negative}`}
          </p>
        )}

        <Card className="space-y-3 p-5">
          <h2 className="font-manrope text-sm font-semibold text-foreground">แยกตามร้าน/ศูนย์ซ่อม</h2>
          <MttrTable rows={vendorReport.groups} tableId="mttr-vendor" groupLabel="ร้าน/ศูนย์ซ่อม" />
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-manrope text-sm font-semibold text-foreground">แยกตามหมวดอุปกรณ์</h2>
          <MttrTable rows={categoryReport.groups} tableId="mttr-category" groupLabel="หมวดอุปกรณ์" />
        </Card>
    </PageShell>
  );
}
