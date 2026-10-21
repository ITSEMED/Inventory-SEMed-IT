export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { resolveRange, PERIOD_LABEL, thaiParts } from "@/lib/report-range";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { ReportDefectDialog } from "@/components/defects/report-defect-dialog";
import { DefectsView } from "@/components/defects/defects-view";
import { DEFECT_KIND_LABEL, defectMonthLabel, defectMonths, summarizeDefects, type DefectRow } from "@/lib/defects-report";
import { formatDate, formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator, requireAuth, hasCap } from "@/lib/actions/_session";
import { getAssetCategories } from "@/lib/lookups";
import { previousRange, compareDelta } from "@/lib/report-compare";
import { viewGate } from "@/components/layout/require-view";

const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
const LONG_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: TH_TIME_ZONE });

/**
 * อุปกรณ์ชำรุด / สูญหาย — AssetMovement ชนิด retire/lost ที่ยังไม่ถูกยกเลิก (voidedAt = null) ในช่วงที่เลือก
 * หน้าจอ: components/defects/defects-view.tsx · ตัวเลขสรุป: lib/defects-report.ts (ใช้ร่วมกันทั้งหน้าจอและ PDF)
 * เอกสาร PDF (pdfSpec) คงโครงเดิมไว้ทุกอย่าง — รอบเข้าธีม nx เปลี่ยนเฉพาะหน้าจอ
 */
export default async function DefectsPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" }); // ค่าเริ่มต้น = ทั้งปี
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน

  // operator/canReport/categories/events ไม่ขึ้นต่อกันเลย — ยิงคู่ขนาน
  const [operator, canReport, categories, events, prevKinds] = await Promise.all([
    getOperator(),
    hasCap("asset:update"),
    getAssetCategories(),
    prisma.assetMovement.findMany({
      where: { movementType: { in: ["retire", "lost"] }, movementDate: { gte: range.from, lte: range.to }, voidedAt: null },
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } },
        fromDepartment: { select: { name: true } },
        fromEmployee: { select: { fullName: true } },
      },
      orderBy: [{ movementDate: "desc" }, { id: "desc" }],
    }),
    // งวดก่อน: นับชำรุด/สูญหาย เงื่อนไขเดียวกัน ต่างแค่ช่วงวัน
    prisma.assetMovement.groupBy({ by: ["movementType"], where: { movementType: { in: ["retire", "lost"] }, movementDate: { gte: prev.from, lte: prev.to }, voidedAt: null }, _count: { _all: true } }),
  ]);
  const prevRetire = prevKinds.find((k) => k.movementType === "retire")?._count._all ?? 0;
  const prevLost = prevKinds.find((k) => k.movementType === "lost")?._count._all ?? 0;
  const prevTotal = prevRetire + prevLost;

  // movementDate เป็นคอลัมน์ DATE (เที่ยงคืน UTC) — วันที่ตามปฏิทินคือ 10 ตัวแรกของ ISO ตรง ๆ
  const rows: DefectRow[] = events.map((e) => {
    const dayKey = e.movementDate.toISOString().slice(0, 10);
    return {
      id: e.id,
      assetId: e.asset.assetId,
      assetLabel: e.asset.deviceName ?? e.asset.brand ?? "-",
      category: e.asset.category.nameTh,
      kind: e.movementType === "lost" ? "lost" : "retire",
      dayKey,
      dayLabel: LONG_DATE.format(e.movementDate),
      dateLabel: SHORT_DATE.format(e.movementDate),
      monthIndex: Number(dayKey.slice(0, 4)) * 12 + Number(dayKey.slice(5, 7)) - 1,
      department: e.fromDepartment?.name ?? null,
      employee: e.fromEmployee?.fullName ?? null,
      location: e.fromLocation,
      notes: e.notes,
      recordedBy: e.performedByEmail,
      recordedLabel: LONG_DATE.format(e.createdAt),
    };
  });
  const sum = summarizeDefects(rows);
  const fromP = thaiParts(range.from), toP = thaiParts(range.to);
  const fromMonth = fromP.y * 12 + fromP.m, toMonth = toP.y * 12 + toP.m;
  // กราฟของ PDF แสดงเฉพาะเดือนที่มีรายการ (เหมือนเดิม) — หน้าจอแสดงทุกเดือนในช่วง
  const pdfMonths = defectMonths(rows, fromMonth, toMonth).filter((m) => m.retire + m.lost > 0);

  const periodLabel = PERIOD_LABEL[range.period] ?? "กำหนดเอง";
  const generatedAt = formatDateTime(new Date());
  const pdfSpec = {
    title: "รายงานอุปกรณ์ชำรุด / สูญหาย",
    org: ORG,
    docSlug: "defects",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt,
    filterSummary: `ช่วงเวลา: ${periodLabel} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    logo: true,
    kpis: [
      { label: "อุปกรณ์เสีย/สูญหายรวม", value: `${sum.n}`, ...compareDelta(sum.n, prevTotal || null, { word: prev.word, higherIsGood: false }) },
      { label: "ชำรุด (retired)", value: `${sum.kinds.retire}`, ...compareDelta(sum.kinds.retire, prevTotal ? prevRetire : null, { word: prev.word, higherIsGood: false }) },
      { label: "สูญหาย (lost)", value: `${sum.kinds.lost}`, ...compareDelta(sum.kinds.lost, prevTotal ? prevLost : null, { word: prev.word, higherIsGood: false }) },
      { label: "ประเภทที่พบมากสุด", value: sum.categories[0]?.name ?? "-" },
    ],
    callouts: topOutlierInsight(sum.categories.map((c) => ({ name: c.name, value: c.n })), { subject: "ประเภทที่ชำรุด/สูญหายบ่อยที่สุด" }),
    charts: [
      ...(pdfMonths.length ? [{ type: "column" as const, heading: "จำนวนที่เสียแยกตามเดือน", items: pdfMonths.map((m) => ({ name: defectMonthLabel(m.index), count: m.retire + m.lost })) }] : []),
      ...(sum.categories.length ? [{ type: "donut" as const, heading: "แยกตามประเภทอุปกรณ์", items: sum.categories.map((c) => ({ name: c.name, count: c.n })) }] : []),
    ],
    appendix: true,
    table: {
      heading: `รายการ (${rows.length})`,
      columns: ["วันที่", "Asset ID", "อุปกรณ์", "ประเภท", "สถานะ", "แผนก/ผู้ใช้เดิม", "สาเหตุ"],
      colFlex: [1.1, 1.2, 1.5, 1.2, 0.9, 1.6, 1.8],
      rows: events.map((e, i) => [
        formatDate(e.movementDate),
        rows[i].assetId,
        rows[i].assetLabel,
        rows[i].category,
        DEFECT_KIND_LABEL[rows[i].kind],
        [rows[i].department, rows[i].employee].filter(Boolean).join(" · ") || "-",
        rows[i].notes ?? "-",
      ]),
    },
  };

  return (
    <PageShell title="อุปกรณ์ชำรุด / สูญหาย" subtitle={`${periodLabel} · ${range.label}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          {/* key: เปลี่ยนช่วงเวลาแล้วให้ตัวกรอง/หน้า/แถวที่กางอยู่เริ่มใหม่ (state ของ client ค้างข้าม query ของ route เดียวกัน) */}
          <DefectsView
            key={`${range.period}|${sp.from ?? ""}|${sp.to ?? ""}`}
            rows={rows} fromMonth={fromMonth} toMonth={toMonth} periodLabel={periodLabel} rangeLabel={range.label} generatedAt={generatedAt} canEdit={canReport}
            toolbar={<NxReportToolbar basePath="/defects" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="defects-report" pdfQuiet={canReport} />}
            reportAction={canReport ? <ReportDefectDialog categories={categories} /> : null}
          />
        </div>
      </div>
    </PageShell>
  );
}
