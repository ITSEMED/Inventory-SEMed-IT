export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { resolveRange, PERIOD_LABEL, trailingMonthsRangeTh, trailingMonthKeysTh, monthKeyTh, thaiParts } from "@/lib/report-range";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { RepairReportView, type ReportTrendMonth } from "@/components/repairs/repair-report-view";
import { summarizeReport, type ReportRow } from "@/lib/repair-report";
import { formatDate, formatCurrency, formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import { REPAIR_TYPE_LABEL_SHORT } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL as STATUS_TH } from "@/lib/repair-status";
import { REPAIR_OUTCOME_LABEL } from "@/lib/repair-outcome";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import { previousRange, compareDelta } from "@/lib/report-compare";
import { viewGate } from "@/components/layout/require-view";

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });

/**
 * รายงานงานซ่อม / บำรุงรักษา — RepairTicket (ทุกสถานะ รวมใบที่ยกเลิก) + MaintenanceVisit (ไม่รวมที่ยกเลิก) ในช่วงที่เลือก
 * หน้าจอ: components/repairs/repair-report-view.tsx · ตัวเลขสรุป: lib/repair-report.ts (ใช้ร่วมกันทั้งหน้าจอและ PDF)
 * เอกสาร PDF (pdfSpec) คงโครงเดิมไว้ทุกอย่าง — รอบเข้าธีม nx เปลี่ยนเฉพาะหน้าจอ
 */
export default async function RepairsReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const sp = await searchParams;
  const range = resolveRange(sp);
  // งวดก่อนยาวเท่ากัน — การ์ดตัวเลขใน PDF บอกดีขึ้น/แย่ลง (ผู้ใช้เลือก 2569-10-18 ทุกรายงานที่มีช่วงเวลา)
  const prev = previousRange(range);
  const ticketWhere = (r: { from: Date; to: Date }) => ({ deletedAt: null, OR: [{ sentDate: { gte: r.from, lte: r.to } }, { createdAt: { gte: r.from, lte: r.to } }] });
  const visitWhere = (r: { from: Date; to: Date }) => ({
    deletedAt: null,
    status: { not: "cancelled" as const },
    OR: [{ visitDate: { gte: r.from, lte: r.to } }, { createdAt: { gte: r.from, lte: r.to } }],
  });
  const ASSET_INC = { asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } } };

  // ช่วง 12 เดือนย้อนหลังสำหรับกราฟแนวโน้ม — แยกจาก range ที่ผู้ใช้เลือกบนหน้า
  // (เลือก "วันนี้" แล้วกราฟไม่ควรเหลือจุดเดียว) ดู trailingMonthsRangeTh()
  const trendWindow = trailingMonthsRangeTh(12);

  // tickets กับ visits คนละตาราง ไม่ขึ้นต่อกัน — ยิงคู่ขนาน
  const [tickets, visits, trendTickets, trendVisits, operator, prevTickets, prevVisits] = await Promise.all([
    prisma.repairTicket.findMany({ where: ticketWhere(range), include: ASSET_INC, orderBy: [{ sentDate: "desc" }, { createdAt: "desc" }] }),
    prisma.maintenanceVisit.findMany({ where: visitWhere(range), include: ASSET_INC, orderBy: { visitDate: "desc" } }),
    prisma.repairTicket.findMany({
      where: { deletedAt: null, sentDate: { gte: trendWindow.from, lte: trendWindow.to } },
      select: { sentDate: true, type: true, cost: true },
    }),
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, status: { not: "cancelled" }, visitDate: { gte: trendWindow.from, lte: trendWindow.to } },
      select: { visitDate: true, totalCost: true },
    }),
    getOperator(),
    // งวดก่อน — เงื่อนไขเดียวกับงวดนี้ทุกอย่าง ต่างแค่ช่วงวัน (ต่อท้าย Promise.all เพราะ destructuring เป็น positional)
    prisma.repairTicket.findMany({ where: ticketWhere(prev), include: ASSET_INC }),
    prisma.maintenanceVisit.findMany({ where: visitWhere(prev), include: ASSET_INC }),
  ]);

  // แถวของหน้าจอ + วันที่ดิบสำหรับ PDF (PDF ใช้รูปวันที่เต็มแบบเดิม หน้าจอใช้แบบสั้น)
  type Row = ReportRow & { startDate: Date | null; endDate: Date | null };
  const short = (d: Date | null) => (d ? SHORT_DATE.format(d) : null);
  const ticketRow = (t: (typeof tickets)[number]): Row => ({
    no: t.ticketNo,
    href: `/repairs/${t.ticketNo}`,
    kind: t.type,
    typeLabel: REPAIR_TYPE_LABEL_SHORT[t.type],
    detail: t.symptom ?? "-",
    assetId: t.asset.assetId,
    assetLabel: t.asset.deviceName ?? t.asset.brand ?? "-",
    category: t.asset.category.nameTh,
    vendor: t.vendorName,
    startDate: t.sentDate ?? null,
    endDate: t.returnedDate ?? null,
    startLabel: short(t.sentDate),
    endLabel: short(t.returnedDate),
    sortMs: (t.sentDate ?? t.createdAt).getTime(),
    cost: t.cost != null ? Number(t.cost) : null,
    statusLabel: STATUS_TH[t.status] ?? t.status,
    state: t.status === "returned" ? "done" : t.status === "cancelled" ? "cancelled" : "active",
    returned: t.status === "returned",
    outcome: t.outcome,
  });
  const ticketRows = tickets.map(ticketRow);
  // งาน on-site (MaintenanceVisit) ไม่มี concept ผลการซ่อมแบบมีโครงสร้าง (คนละโมเดลกับ RepairTicket)
  const visitRow = (v: (typeof visits)[number]): Row => ({
    no: v.visitNo,
    href: `/maintenance/${v.visitNo}`,
    kind: "visit",
    typeLabel: v.kind === "corrective" ? "on-site ซ่อมเสีย" : "on-site บำรุงรักษา",
    detail: v.workSummary ?? "-",
    assetId: v.asset.assetId,
    assetLabel: v.asset.deviceName ?? v.asset.brand ?? "-",
    category: v.asset.category.nameTh,
    vendor: v.vendorName ?? v.technicianName,
    startDate: v.visitDate,
    endDate: v.status === "completed" ? v.visitDate : null,
    startLabel: short(v.visitDate),
    endLabel: v.status === "completed" ? short(v.visitDate) : null,
    sortMs: v.visitDate.getTime(),
    cost: v.totalCost != null ? Number(v.totalCost) : null,
    statusLabel: v.status === "completed" ? "เสร็จสิ้น" : "กำลังดำเนินการ",
    state: v.status === "completed" ? "done" : "active",
    returned: false,
    outcome: null,
  });
  const visitRows = visits.map(visitRow);
  const rows = [...ticketRows, ...visitRows].sort((a, b) => b.sortMs - a.sortMs);
  const sum = summarizeReport(rows);
  const sumPrev = summarizeReport([...prevTickets.map(ticketRow), ...prevVisits.map(visitRow)]);
  // งวดก่อนไม่มีงานเลย = ส่ง null ให้ compareDelta เขียนว่า "ยังไม่มีข้อมูล" ทุกการ์ด
  const pv = (n: number) => (sumPrev.n ? n : null);
  const cmp = (cur: number, prevN: number, higherIsGood: boolean | null, format?: (n: number) => string) =>
    compareDelta(cur, pv(prevN), { word: prev.word, higherIsGood, format });

  // งานรายเดือนในช่วงที่เลือก (กราฟของ PDF) — bucket ตามปฏิทินไทย
  const monthMap = new Map<string, number>();
  for (const r of rows) {
    if (!r.startDate) continue;
    const { y, m } = thaiParts(r.startDate);
    monthMap.set(`${y}-${m}`, (monthMap.get(`${y}-${m}`) ?? 0) + 1);
  }
  const byMonth = Array.from(monthMap.entries())
    .map(([k, n]) => { const [y, m] = k.split("-").map(Number); return { label: `${TH_MONTHS[m]} ${y + 543}`, n, sort: y * 12 + m }; })
    .sort((a, b) => a.sort - b.sort);

  // แนวโน้ม 12 เดือนล่าสุด (กราฟบนหน้าจอ) — bucket ตาม sentDate/visitDate
  const fromP = thaiParts(range.from), toP = thaiParts(range.to);
  const trend: ReportTrendMonth[] = trailingMonthKeysTh(12).map((m) => {
    const [y, mo] = m.key.split("-").map(Number);
    const at = y * 12 + mo;
    return { key: m.key, label: m.label, n: 0, claims: 0, cost: 0, inRange: at >= fromP.y * 12 + fromP.m && at <= toP.y * 12 + toP.m };
  });
  const trendIndex = new Map(trend.map((m, i) => [m.key, i]));
  for (const t of trendTickets) {
    if (!t.sentDate) continue;
    const m = trend[trendIndex.get(monthKeyTh(t.sentDate).key) ?? -1];
    if (!m) continue;
    m.n++;
    if (t.type === "claim") m.claims++;
    m.cost += t.cost != null ? Number(t.cost) : 0;
  }
  for (const v of trendVisits) {
    const m = trend[trendIndex.get(monthKeyTh(v.visitDate).key) ?? -1];
    if (!m) continue;
    m.n++;
    m.cost += v.totalCost != null ? Number(v.totalCost) : 0;
  }

  const periodLabel = PERIOD_LABEL[range.period] ?? "กำหนดเอง";
  const generatedAt = formatDateTime(new Date());
  const pdfSpec = {
    title: "รายงานงานซ่อม / บำรุงรักษา",
    org: ORG,
    docSlug: "repairs",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt,
    filterSummary: `ช่วงเวลา: ${periodLabel} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    logo: true,
    kpis: [
      { label: "งานทั้งหมด", value: `${sum.n}`, ...cmp(sum.n, sumPrev.n, false) },
      { label: "ซ่อม", value: `${sum.repairs}`, ...cmp(sum.repairs, sumPrev.repairs, false) },
      { label: "เคลมประกัน", value: `${sum.claims}`, ...cmp(sum.claims, sumPrev.claims, null) },
      { label: "รับคืนแล้ว", value: `${sum.returned}`, ...cmp(sum.returned, sumPrev.returned, true) },
      { label: "ซ่อมไม่ได้", value: `${sum.unrepairable}`, ...cmp(sum.unrepairable, sumPrev.unrepairable, false) },
      { label: "ค่าซ่อมรวม", value: formatCurrency(sum.cost), ...cmp(sum.cost, sumPrev.cost, false, (n) => formatCurrency(n)) },
    ],
    callouts: topOutlierInsight(
      sum.categories.map((c) => ({ name: c.name, value: c.cost })),
      { subject: "หมวดที่มีค่าซ่อมสูงสุด", unit: "บาท" }
    ),
    charts: [
      ...(byMonth.length ? [{ type: "column" as const, heading: "จำนวนงานซ่อมรายเดือน", items: byMonth.map((m) => ({ name: m.label, count: m.n })) }] : []),
      ...(sum.categories.length ? [{ type: "ranked" as const, heading: "จำนวนงานแยกตามประเภทอุปกรณ์", items: sum.categories.slice(0, 10).map((c) => ({ name: c.name, count: c.n })) }] : []),
    ],
    appendix: true,
    appendixOrientation: "landscape" as const,
    table: {
      heading: `รายการงานซ่อม (${rows.length})`,
      columns: ["เลขที่", "อุปกรณ์", "ประเภท", "รายละเอียด", "ร้าน/ช่าง", "เริ่ม", "เสร็จ", "ค่าใช้จ่าย", "สถานะ", "ผลการซ่อม"],
      colFlex: [1.1, 1.5, 0.9, 1.7, 1.1, 1, 1, 1, 0.9, 1.2],
      rows: rows.map((r) => [
        r.no,
        `${r.assetId} ${r.assetLabel === "-" ? "" : r.assetLabel}`.trim(),
        r.typeLabel,
        r.detail,
        r.vendor ?? "-",
        r.startDate ? formatDate(r.startDate) : "-",
        r.endDate ? formatDate(r.endDate) : "-",
        r.cost != null ? formatCurrency(r.cost) : "-",
        r.statusLabel,
        r.outcome ? REPAIR_OUTCOME_LABEL[r.outcome] : "-",
      ]),
    },
  };

  // ส่งให้ client เฉพาะฟิลด์ของ ReportRow (ตัด Date ดิบที่ใช้กับ PDF ออก)
  const viewRows: ReportRow[] = rows.map((r) => {
    const { startDate, endDate, ...rest } = r;
    void startDate; void endDate;
    return rest;
  });

  return (
    <PageShell subnav={<RepairSubnav />} title="รายงานซ่อม" subtitle={`${periodLabel} · ${range.label}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RepairReportView
            rows={viewRows} trend={trend} periodLabel={periodLabel} rangeLabel={range.label} generatedAt={generatedAt}
            toolbar={<NxReportToolbar basePath="/repairs/report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="repairs-report" />}
          />
        </div>
      </div>
    </PageShell>
  );
}
