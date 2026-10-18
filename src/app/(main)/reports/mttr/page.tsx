import { TH_TIME_ZONE } from "@/lib/utils";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { CSSProperties } from "react";
import { ReportPage } from "@/components/reports/nx-report-page";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { MttrTable } from "@/components/reports/mttr-table";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { buildMttrReport, type MttrTicketInput } from "@/lib/utils/mttr";
import { meanMedianSkewInsight } from "@/lib/export/report-insights";
import { buildMttrSpec } from "@/lib/export/report-specs";
import { getOperator } from "@/lib/actions/_session";
import "@/components/reports/nx-report-ops.css";
import { previousRange } from "@/lib/report-compare";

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
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน

  // operator ไม่ได้ใช้กรอง query tickets เลย (แค่ preparedBy ตอน export PDF) — เดิมรอ sequential ก่อน
  // findMany ทั้งที่เป็นอิสระต่อกัน ยิงคู่ขนานแทน
  const [operator, ticketsRaw, prevTicketsRaw] = await Promise.all([
    getOperator(),
    // ตัดใบที่ถูกลบ (soft) และใบที่ยกเลิกออกตั้งแต่ query — ทั้งสองไม่ใช่ "งานซ่อมที่เกิดขึ้นจริง"
    getCachedMttrTickets(range.from.toISOString(), range.to.toISOString()),
    getCachedMttrTickets(prev.from.toISOString(), prev.to.toISOString()),
  ]);
  // งวดก่อน: คิดด้วย buildMttrReport ตัวเดียวกัน (ใช้แค่ภาพรวม การจัดกลุ่มไม่สำคัญ)
  const prevOverall = buildMttrReport(prevTicketsRaw.map((t) => ({ groupKey: "-", groupLabel: "-", createdAt: new Date(t.createdAt), returnedDate: t.returnedDate ? new Date(t.returnedDate) : null }))).overall;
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
    filterLabel: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    prevOverall, prevWord: prev.word,
  });

  const ex = vendorReport.excluded;
  return (
    <ReportPage
      title="เวลาซ่อมเฉลี่ย (MTTR)"
      subtitle="นับจากวันเปิดใบซ่อมถึงวันรับเครื่องคืน — เวลาที่ผู้ใช้รอจริง ไม่ใช่แค่เวลาที่ของอยู่ร้าน"
      sub={`${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label} · นับจากวันเปิดใบซ่อมถึงวันรับเครื่องคืน`}
      className="nxop"
    >
      <NxReportToolbar basePath="/reports/mttr" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="mttr-report" />

      <div className="nxdm-tiles" style={{ "--n": 4 } as CSSProperties}>
        <section className="nx-card nx-still nxdm-tile">
          <h3>กลาง (median)</h3>
          <strong>{fmtDays(o.median)}<span>วัน</span></strong>
          <small>จาก {o.count} ใบที่ปิดแล้ว</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>เฉลี่ย (mean)</h3>
          <strong>{fmtDays(o.mean)}<span>วัน</span></strong>
          <small>ถูกลากได้ด้วยใบที่ค้างนาน</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>ช้าสุด 10% (p90)</h3>
          <strong>{fmtDays(o.p90)}<span>วัน</span></strong>
          <small>หางยาวของงานซ่อม</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>ยังไม่คืน</h3>
          <strong className={ex.notReturned > 0 ? "nxrt-warn" : undefined}>{ex.notReturned}<span>ใบ</span></strong>
          <small>{ex.negative > 0 ? `และ ${ex.negative} ใบวันที่ผิด` : "ไม่เข้าค่าเฉลี่ย"}</small>
        </section>
      </div>

      {(skewInsight || ex.total > 0) && (
        <div className="nxop-notes">
          {/* ข้อความมาจาก report-insights.ts (แหล่งเดียวกับที่ PDF ใช้) — เว็บกับ PDF จึงพูดตรงกันเป๊ะ */}
          {skewInsight && <p className="nxdm-note">{skewInsight.text}</p>}
          {ex.total > 0 && (
            <p className="nxdm-note">
              ไม่นับ {ex.total} ใบ
              {ex.notReturned > 0 && ` · ยังไม่รับคืน ${ex.notReturned}`}
              {ex.negative > 0 && ` · วันรับคืนก่อนวันเปิดใบ ${ex.negative}`}
            </p>
          )}
        </div>
      )}

      <div className="nxdm-sec">
        <h2>แยกตามร้าน/ศูนย์ซ่อม</h2>
        <MttrTable rows={vendorReport.groups} tableId="mttr-vendor" groupLabel="ร้าน/ศูนย์ซ่อม" />
      </div>

      <div className="nxdm-sec">
        <h2>แยกตามหมวดอุปกรณ์</h2>
        <MttrTable rows={categoryReport.groups} tableId="mttr-category" groupLabel="หมวดอุปกรณ์" />
      </div>
    </ReportPage>
  );
}
