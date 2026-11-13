import { TH_TIME_ZONE } from "@/lib/utils";
import type { ReportSpec, TableBlock } from "./report-document";
import type { LifecycleReport } from "@/lib/lifecycle/report";
import type { ComplianceReport } from "@/lib/compliance/report";
import type { MttrReport } from "@/lib/utils/mttr";
import type { Tone } from "./pdf-theme";
import { ORG } from "./pdf-theme";
import { scoreBand } from "@/lib/data-quality/score";
import { scoreThresholdInsight, pendingShareInsight, topOutlierInsight, meanMedianSkewInsight } from "./report-insights";
import { compareDelta } from "@/lib/report-compare";

const num = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });
const fmtTs = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

const SEV_TH: Record<string, string> = { critical: "รุนแรง", warning: "เตือน", info: "ข้อมูล" };

/** ผู้ออกรายงาน — พิมพ์ท้ายเอกสารว่า "ผู้ออกรายงาน: ชื่อ · ตำแหน่ง" เหมือนกันทุก builder ในไฟล์นี้ */
export type PreparedBy = { name: string; jobTitle?: string | null };

export type HealthSpecInput = {
  score: number;
  counts: { critical: number; warning: number; info: number };
  groups: { severity: "critical" | "warning" | "info"; title: string; issues: { label: string; detail: string }[] }[];
  generatedAt?: string;
  preparedBy?: PreparedBy;
};

/** ตัวอย่างรายการต่อกฎใน PDF สุขภาพข้อมูล */
const HEALTH_SAMPLE_PER_RULE = 20;

export function buildHealthSpec(input: HealthSpecInput): ReportSpec {
  // เกณฑ์เดียวกับหน้า /health (scoreBand) — เดิม 80/60 ทำให้คะแนนเดียวกันได้สีต่างกันระหว่างจอกับ PDF
  const scoreTone = ({ good: "ok", warn: "warn", bad: "critical" } as const)[scoreBand(input.score)];
  return {
    title: "รายงานสุขภาพข้อมูล (Data Quality)",
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "health",
    preparedBy: input.preparedBy,
    logo: true,
    kpis: [
      { label: "Health Score", value: `${input.score}%`, tone: scoreTone },
      { label: "รุนแรง (Critical)", value: num(input.counts.critical), tone: input.counts.critical > 0 ? "critical" : "ok" },
      { label: "เตือน (Warning)", value: num(input.counts.warning), tone: input.counts.warning > 0 ? "warn" : "ok" },
      { label: "ควรเก็บให้ครบ (Info)", value: num(input.counts.info) },
    ],
    callouts: scoreThresholdInsight(input.score, { subject: "Health Score" }),
    charts: [
      { type: "gauge", heading: "Health Score", value: input.score },
      {
        type: "donut", heading: "สัดส่วนรายการที่ต้องแก้",
        items: [
          { name: "รุนแรง", count: input.counts.critical },
          { name: "เตือน", count: input.counts.warning },
          { name: "ควรเก็บให้ครบ", count: input.counts.info },
        ],
      },
    ],
    // ตารางสรุปครบทุกกฎ (จำนวนจริงทั้งหมด) + ตัวอย่างรายการกฎละไม่เกิน HEALTH_SAMPLE_PER_RULE — เดิมใส่ทุกรายการ
    // ~4,000 แถว (~150 หน้า) react-pdf สร้างในเบราว์เซอร์ไม่ทัน 45 วินาที ดาวน์โหลดไม่ได้เลย (2569-09-29)
    // รายการเต็มยังดูได้ที่หน้า /health
    table: {
      heading: "สรุปจำนวนตามกฎ",
      columns: ["ระดับ", "กฎ", "จำนวน"],
      colFlex: [1, 5, 1.2],
      rows: input.groups.map((g) => [SEV_TH[g.severity] ?? g.severity, g.title, num(g.issues.length)]),
    },
    tables: [{
      heading: `ตัวอย่างรายการที่ต้องแก้ (กฎละไม่เกิน ${HEALTH_SAMPLE_PER_RULE} รายการ — รายการทั้งหมดดูได้ที่หน้าสุขภาพข้อมูลในระบบ)`,
      columns: ["ระดับ", "กฎ", "อุปกรณ์", "รายละเอียด"],
      colFlex: [1, 2.5, 2.5, 3.5],
      rows: input.groups.flatMap((g) => {
        const sev = SEV_TH[g.severity] ?? g.severity;
        const rows = g.issues.slice(0, HEALTH_SAMPLE_PER_RULE).map((i) => [sev, g.title, i.label, i.detail]);
        const rest = g.issues.length - HEALTH_SAMPLE_PER_RULE;
        return rest > 0 ? [...rows, [sev, g.title, "…", `และอีก ${num(rest)} รายการ`]] : rows;
      }),
    }],
    appendix: true,
  };
}

export function buildLifecycleSpec(report: LifecycleReport, opts?: { generatedAt?: string; preparedBy?: PreparedBy }): ReportSpec {
  // ปีงบที่ต้องเปลี่ยนเครื่องมากที่สุด — ผู้บริหารต้องรู้ว่าปีไหนต้องเตรียมงบเป็นพิเศษ
  const peak = report.forecastByYear.reduce<LifecycleReport["forecastByYear"][number] | null>(
    (max, f) => (f.count > (max?.count ?? -1) ? f : max), null
  );
  const byCategory = new Map<string, number>();
  for (const r of report.rows) byCategory.set(r.categoryNameTh, (byCategory.get(r.categoryNameTh) ?? 0) + 1);
  const categoryItems = [...byCategory.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  return {
    title: "รายงานค่าเสื่อม & แผนเปลี่ยนเครื่อง",
    org: ORG,
    generatedAt: opts?.generatedAt,
    docSlug: "lifecycle",
    preparedBy: opts?.preparedBy,
    logo: true,
    kpis: [
      { label: "จำนวนเครื่อง", value: num(report.totals.assetCount) },
      { label: "มูลค่าคงเหลือรวม", value: num(report.totals.totalBookValue) },
      { label: "TCO รวม", value: num(report.totals.totalTco) },
    ],
    callouts: peak && peak.count > 0
      ? [{ tone: "warn", text: `ปีงบ ${peak.fiscalYearBE} มีแผนเปลี่ยนเครื่องมากที่สุด ${num(peak.count)} เครื่อง (ประมาณ ${num(peak.estimatedCost)} บาท) — ควรเตรียมงบประมาณล่วงหน้า` }]
      : [],
    charts: [
      { type: "column", heading: "แผนเปลี่ยนเครื่องต่อปีงบ", items: report.forecastByYear.map((f) => ({ name: String(f.fiscalYearBE), count: f.count })) },
      { type: "donut", heading: "จำนวนเครื่องตามหมวด", items: categoryItems },
    ],
    table: {
      heading: "รายเครื่อง",
      columns: ["อุปกรณ์", "อายุ/ใช้งาน", "มูลค่าคงเหลือ", "ค่าซ่อม", "ค่าวัสดุ", "TCO", "เปลี่ยนปีงบ"],
      colFlex: [2.8, 1.1, 1.3, 1.2, 1.2, 1.3, 1.0],
      rows: report.rows.map((r) => [
        r.label,
        `${r.ageYears == null ? "-" : r.ageYears.toFixed(1)}/${r.usefulLifeYears}`,
        num(r.bookValue), num(r.repairCost), num(r.consumableCost), num(r.tco),
        r.replacementFiscalYearBE?.toString() ?? "-",
      ]),
    },
    appendix: true,
  };
}

export function buildComplianceSpec(report: ComplianceReport, opts?: { generatedAt?: string; preparedBy?: PreparedBy }): ReportSpec {
  const cnt = (a: string) => report.change.byAction.find((x) => x.action === a)?.count ?? 0;
  const coverageTone = report.inspection.coveragePct >= 80 ? "ok" : report.inspection.coveragePct >= 60 ? "warn" : "critical";
  return {
    title: "รายงานตรวจสอบ & ISO Compliance",
    org: ORG,
    // ช่องเซ็น ผู้จัดทำ/ผู้ตรวจสอบ/ผู้อนุมัติ — 1 ใน 6 รายงานที่ยื่นผู้บริหาร (ผู้ใช้เลือก 2569-10-18)
    signoff: true,
    generatedAt: opts?.generatedAt,
    docSlug: "compliance",
    preparedBy: opts?.preparedBy,
    filterSummary: `ปีงบ ${report.fyBE}`,
    logo: true,
    kpis: [
      { label: "การตรวจประจำปี", value: `${report.inspection.coveragePct}%`, tone: coverageTone },
      { label: "เพิ่ม", value: num(cnt("create")) },
      { label: "แก้ไข", value: num(cnt("update")) },
      { label: "ลบ", value: num(cnt("delete")) },
    ],
    callouts: [
      ...scoreThresholdInsight(report.inspection.coveragePct, { subject: "การตรวจประจำปี" }),
      ...pendingShareInsight(report.inspection.notInspectedTotal, report.inspection.total, { subject: "อุปกรณ์ที่ยังไม่ตรวจประจำปี" }),
    ],
    charts: [
      { type: "gauge", heading: "ตรวจประจำปีแล้ว", value: report.inspection.coveragePct },
      { type: "ranked", heading: "ผู้ใช้ที่เปลี่ยนแปลงมากสุด", items: report.change.topUsers.map((u) => ({ name: u.byEmail ?? "(ไม่ระบุ)", count: u.count })) },
    ],
    tables: [
      {
        heading: `ยังไม่ตรวจ (${report.inspection.notInspectedTotal})`,
        columns: ["Asset ID", "อุปกรณ์"], colFlex: [1, 3],
        rows: report.inspection.notInspected.map((r) => [r.assetId, r.label]),
      },
      {
        heading: `การเข้าถึงข้อมูลอ่อนไหว${report.sensitiveTruncated ? " (แสดง 2000 ล่าสุด)" : ""}`,
        columns: ["เวลา", "ผู้ใช้", "อุปกรณ์", "ข้อมูล"], colFlex: [1.6, 2, 2, 1.6],
        rows: report.sensitive.map((r) => [fmtTs(r.ts), r.byEmail ?? "-", r.entityRef ?? "-", r.field]),
      },
    ],
    appendix: true,
  };
}

const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export type AcquisitionsSpecInput = {
  rows: { assetId: string; name: string; categoryLabel: string; sourceLabel: string; dateDisplay: string; dateIso?: string; price: number | null }[];
  totalCount: number; totalValue: number; filterLabel: string; generatedAt?: string; preparedBy?: PreparedBy;
  /** งวดก่อน (ปีก่อน หรือเดือนก่อนเมื่อเลือกเดือน) จากข้อมูลชุดเดียวกัน — ไม่ใส่ = ไม่มีบรรทัดเทียบ */
  prev?: { word: string; count: number; value: number };
};

export function buildAcquisitionsSpec(input: AcquisitionsSpecInput): ReportSpec {
  const priced = input.rows.filter((r) => r.price != null && r.price > 0).length;
  const pricedPct = input.rows.length ? Math.round((priced / input.rows.length) * 100) : 0;
  const monthMap = new Map<string, number>();
  for (const r of input.rows) {
    if (!r.dateIso) continue;
    const d = new Date(r.dateIso);
    monthMap.set(`${d.getFullYear()}-${d.getMonth()}`, (monthMap.get(`${d.getFullYear()}-${d.getMonth()}`) ?? 0) + 1);
  }
  const byMonth = [...monthMap.entries()]
    .map(([k, n]) => { const [y, m] = k.split("-").map(Number); return { label: `${TH_MONTHS_SHORT[m]} ${y + 543}`, n, sort: y * 12 + m }; })
    .sort((a, b) => a.sort - b.sort);

  const catMap = new Map<string, number>();
  for (const r of input.rows) catMap.set(r.categoryLabel, (catMap.get(r.categoryLabel) ?? 0) + 1);
  const byCategory = [...catMap.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

  return {
    title: "รายงานครุภัณฑ์รับเข้า",
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "acquisitions",
    preparedBy: input.preparedBy,
    filterSummary: input.filterLabel,
    logo: true,
    kpis: [
      { label: "จำนวนรับเข้า", value: `${num(input.totalCount)} ตัว`, ...(input.prev ? compareDelta(input.totalCount, input.prev.count || null, { word: input.prev.word, format: (n) => `${num(n)} ตัว` }) : {}) },
      { label: "มูลค่ารวม (บาท)", value: num(input.totalValue), ...(input.prev ? compareDelta(input.totalValue, input.prev.count ? input.prev.value : null, { word: input.prev.word, format: (n) => num(n) }) : {}) },
      { label: "กรอกราคาครบ", value: `${pricedPct}%`, delta: `${priced} จาก ${input.rows.length} ตัว`, ...(pricedPct < 80 && input.rows.length ? { tone: "warn" as const } : {}) },
    ],
    // ราคาขาด = มูลค่ารวมต่ำกว่าจริง ผู้บริหารต้องรู้ก่อนอ่านตัวเลข (แบบหน้าสรุปใหม่ 2569-10-18)
    callouts: pricedPct < 80 && input.rows.length
      ? [{ tone: "warn" as const, text: `มี ${input.rows.length - priced} จาก ${input.rows.length} ตัวยังไม่กรอกราคา — มูลค่ารวมจึงต่ำกว่าที่ซื้อจริง ควรเติมราคาในทะเบียนอุปกรณ์` }]
      : [],
    charts: [
      ...(byMonth.length ? [{ type: "column" as const, heading: "รับเข้ารายเดือน", items: byMonth.map((m) => ({ name: m.label, count: m.n })) }] : []),
      ...(byCategory.length ? [{ type: "donut" as const, heading: "รับเข้าตามหมวด", items: byCategory }] : []),
    ],
    appendix: true,
    table: {
      heading: "รายการ",
      columns: ["Asset ID", "ชื่อ/รุ่น", "หมวด", "วิธีได้มา", "วันที่รับเข้า", "ราคา"],
      colFlex: [1.2, 2.5, 1.5, 1.5, 1.3, 1.1],
      rows: input.rows.map((r) => [r.assetId, r.name || "-", r.categoryLabel, r.sourceLabel, r.dateDisplay, r.price != null ? num(r.price) : "-"]),
    },
  };
}

const fmtDays = (v: number | null) => (v == null ? "—" : v.toFixed(1));

export type MttrSpecInput = {
  vendorReport: MttrReport;
  categoryReport: MttrReport;
  generatedAt?: string;
  filterLabel?: string;
  preparedBy?: PreparedBy;
  /** ภาพรวมของงวดก่อน (buildMttrReport().overall ของช่วงก่อนหน้าที่ยาวเท่ากัน) — ไม่ใส่ = ไม่มีบรรทัดเทียบงวดก่อน */
  prevOverall?: { median: number | null; mean: number | null; p90: number | null; count: number };
  /** คำเรียกงวดก่อน ("เดือนก่อน") จาก previousRange().word */
  prevWord?: string;
};

/**
 * MTTR (เวลาซ่อมเฉลี่ย) ยังไม่เคยมีปุ่ม PDF มาก่อน — สร้างใหม่ทั้งชุด
 * ย้ายกฎ "เฉลี่ยสูงกว่ากลางเกินเท่าตัว" มาจาก mttr/page.tsx เดิม (เขียนอยู่ใน JSX เฉพาะหน้าเว็บ
 * เว็บกับ PDF จึงเคยเห็นข้อสังเกตคนละชุด) ให้ report-insights.ts เป็นแหล่งเดียว ทั้งเว็บและ PDF เรียกร่วมกัน
 */
/** เทียบงวดก่อนของเวลาซ่อม (วัน ทศนิยม 1 ตำแหน่ง) — นานขึ้น = แย่ลง · งวดก่อนไม่มีใบที่ปิด = "ยังไม่มีข้อมูล" */
function mttrDelta(cur: number | null, prev: number | null | undefined, input: MttrSpecInput) {
  if (cur == null || !input.prevWord || !input.prevOverall) return {};
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return compareDelta(r1(cur), input.prevOverall.count && prev != null ? r1(prev) : null, { word: input.prevWord, higherIsGood: false, format: (n) => `${r1(n).toFixed(1)} วัน` });
}

export function buildMttrSpec(input: MttrSpecInput): ReportSpec {
  const o = input.vendorReport.overall;
  const vendorItems = input.vendorReport.groups.map((g) => ({ name: g.label, count: g.mean != null ? Math.round(g.mean * 10) / 10 : 0 }));
  return {
    title: "รายงานเวลาซ่อมเฉลี่ย (MTTR)",
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "mttr",
    preparedBy: input.preparedBy,
    filterSummary: input.filterLabel,
    logo: true,
    kpis: [
      { label: "กลาง (median)", value: `${fmtDays(o.median)} วัน`, ...mttrDelta(o.median, input.prevOverall?.median, input) },
      { label: "เฉลี่ย (mean)", value: `${fmtDays(o.mean)} วัน`, ...mttrDelta(o.mean, input.prevOverall?.mean, input) },
      { label: "ช้าสุด 10% (p90)", value: `${fmtDays(o.p90)} วัน`, ...mttrDelta(o.p90, input.prevOverall?.p90, input) },
      { label: "ยังไม่คืน", value: String(input.vendorReport.excluded.notReturned), tone: input.vendorReport.excluded.notReturned > 0 ? "warn" : "ok" },
    ],
    callouts: [
      ...meanMedianSkewInsight(o.mean, o.median, { subject: "เวลาซ่อมเฉลี่ย" }),
      ...topOutlierInsight(
        input.vendorReport.groups.filter((g) => g.mean != null).map((g) => ({ name: g.label, value: g.mean as number })),
        { subject: "ร้าน/ศูนย์ซ่อมที่ช้าที่สุด", unit: "วัน" }
      ),
    ],
    charts: [
      { type: "ranked", heading: "เวลาซ่อมเฉลี่ยแยกตามร้าน (วัน)", items: vendorItems },
      { type: "ranked", heading: "เวลาซ่อมเฉลี่ยแยกตามหมวดอุปกรณ์ (วัน)", items: input.categoryReport.groups.map((g) => ({ name: g.label, count: g.mean != null ? Math.round(g.mean * 10) / 10 : 0 })) },
    ],
    tables: [
      {
        heading: "แยกตามร้าน/ศูนย์ซ่อม",
        columns: ["ร้าน/ศูนย์ซ่อม", "จำนวนใบ", "กลาง", "เฉลี่ย", "p90"],
        colFlex: [2.5, 1, 1, 1, 1],
        rows: input.vendorReport.groups.map((g) => [g.label, String(g.count), fmtDays(g.median), fmtDays(g.mean), fmtDays(g.p90)]),
      },
      {
        heading: "แยกตามหมวดอุปกรณ์",
        columns: ["หมวดอุปกรณ์", "จำนวนใบ", "กลาง", "เฉลี่ย", "p90"],
        colFlex: [2.5, 1, 1, 1, 1],
        rows: input.categoryReport.groups.map((g) => [g.label, String(g.count), fmtDays(g.median), fmtDays(g.mean), fmtDays(g.p90)]),
      },
    ],
    appendix: true,
  };
}

/**
 * รายงานคำร้อง HIS/CRM (/reports/his, /reports/crm) — ไม่ import อะไรจาก src/lib/kpi/ หรือ
 * src/lib/service-desk-report.ts เลยเช่นเดียวกับ builder อื่นในไฟล์นี้ทุกตัว: หน้ารายงานคำนวณ
 * ตัวเลข/% ด้วยฟังก์ชันสูตร KPI จริงแล้วส่งค่าสำเร็จรูปมาที่นี่ — กันไฟล์นี้ (เลเยอร์ presentation ล้วน)
 * มีทางคำนวณ SLA เองซ้ำสูตรจริงโดยไม่ตั้งใจ
 *
 * `combinedSla*` แยกจาก `slaPct/slaOntime/slaTotal` โดยตั้งใจ — %เฉพาะ stream นี้ (his หรือ crm)
 * กับ %รวม HIS+CRM ที่ตรงกับ KPI P1 (p1_ack_sla) เป๊ะ เป็นคนละตัวเลข ต้องโชว์คู่กันเสมอ (ผู้ใช้
 * ยืนยัน 2569-09-08 — ดู docs/adr/0015)
 */
export type ProgrammerRequestsSpecInput = {
  streamName: string;
  intake: number;
  finished: number;
  openNow: number;
  slaPct: number | null;
  slaOntime: number | null;
  slaTotal: number | null;
  slaWaiting: number;
  combinedSlaPct: number | null;
  combinedSlaOntime: number | null;
  combinedSlaTotal: number | null;
  avgRespondText: string;
  avgResolveText: string;
  avgRatingText: string | null;
  monthlyTrend: { label: string; pct: number | null }[];
  byDepartment: { name: string; count: number }[];
  rows: {
    requestNo: string; reporterName: string; departmentName: string; description: string;
    priorityLabel: string; statusLabel: string; createdAtText: string; finishedAtText: string; slaOutcomeLabel: string;
  }[];
  generatedAt?: string;
  filterLabel?: string;
  preparedBy?: PreparedBy;
  /** งวดก่อน (ช่วงก่อนหน้าที่ยาวเท่ากัน) — % SLA คิดด้วย computeGroupSla ตัวเดียวกัน · ไม่ใส่ = ไม่มีบรรทัดเทียบ */
  prev?: { word: string; intake: number; finished: number; slaPct: number | null };
};

export function buildProgrammerRequestsSpec(input: ProgrammerRequestsSpecInput): ReportSpec {
  return {
    title: `รายงานคำร้องระบบ ${input.streamName}`,
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: `programmer-requests-${input.streamName}`,
    preparedBy: input.preparedBy,
    filterSummary: input.filterLabel,
    logo: true,
    kpis: [
      { label: "รับเข้า", value: num(input.intake), ...(input.prev ? compareDelta(input.intake, input.prev.intake || null, { word: input.prev.word }) : {}) },
      { label: "จบแล้ว", value: num(input.finished), ...(input.prev ? compareDelta(input.finished, input.prev.intake ? input.prev.finished : null, { word: input.prev.word, higherIsGood: true }) : {}) },
      { label: "ค้าง (ณ ตอนนี้)", value: num(input.openNow) },
      {
        label: `ตอบรับทัน SLA (เฉพาะ ${input.streamName})`,
        value: input.slaPct != null ? `${Math.round(input.slaPct)}%` : "—",
        tone: input.slaPct == null ? undefined : input.slaPct >= 90 ? "ok" : input.slaPct >= 70 ? "warn" : "critical",
        ...(input.prev && input.slaPct != null ? compareDelta(Math.round(input.slaPct), input.prev.slaPct != null ? Math.round(input.prev.slaPct) : null, { word: input.prev.word, higherIsGood: true, percentPoints: true }) : {}),
      },
    ],
    callouts: [
      {
        tone: "ok",
        text: input.combinedSlaPct != null
          ? `%ตอบรับทัน SLA รวม HIS+CRM+รปภ/แม่บ้าน/ยานพาหนะ เป็นก้อนเดียว (ตรงกับตัวชี้วัด KPI P1): ${Math.round(input.combinedSlaPct)}% (${input.combinedSlaOntime}/${input.combinedSlaTotal} ใบ)`
          : "ยังไม่มีข้อมูลพอสำหรับ KPI P1 (รวม HIS+CRM+รปภ/แม่บ้าน/ยานพาหนะ) ในช่วงเวลานี้",
      },
    ],
    // ⚠️ ตัดกราฟที่ไม่มีรายการออกไปเลย ไม่ส่ง items: [] เข้าไป — react-pdf เรนเดอร์สถานะ "ไม่มีข้อมูล"
    // ของกราฟด้วยฟอนต์ Sarabun ตัวเอียง (pdf-charts.tsx) ซึ่งไม่เคยลงทะเบียนไว้ในระบบเลย (พังจริงตอน
    // ทดสอบ 2569-09-08 — ยังไม่มีรายงานไหนก่อนหน้านี้ที่ปล่อยให้กราฟว่างเปล่าจริงมาถึงตรงนี้) รายงาน
    // อื่นในไฟล์นี้ (MTTR/repair-requests) เลี่ยงปัญหานี้ด้วยรูปแบบเดียวกัน
    charts: [
      ...(input.monthlyTrend.some((p) => p.pct != null)
        ? [{ type: "column" as const, heading: "%ตอบรับทัน SLA รายเดือน (เฉพาะ stream นี้)", items: input.monthlyTrend.filter((p) => p.pct != null).map((p) => ({ name: p.label, count: p.pct as number })) }]
        : []),
      ...(input.byDepartment.length > 0
        ? [{ type: "ranked" as const, heading: "แผนกที่แจ้งเข้ามามากที่สุด", items: input.byDepartment.map((d) => ({ name: d.name, count: d.count })) }]
        : []),
    ],
    table: {
      heading: "รายการคำร้อง",
      columns: ["เลขที่", "ผู้แจ้ง / แผนก", "เรื่อง", "ความสำคัญ", "สถานะ", "แจ้งเมื่อ", "จบเมื่อ", "ผลตัดสิน SLA"],
      colFlex: [1.3, 2, 3, 1, 1.2, 1.2, 1.2, 2],
      rows: input.rows.map((r) => [
        r.requestNo, `${r.reporterName}${r.departmentName ? " / " + r.departmentName : ""}`, r.description,
        r.priorityLabel, r.statusLabel, r.createdAtText, r.finishedAtText, r.slaOutcomeLabel,
      ]),
    },
    appendix: true,
  };
}

/**
 * ภาพรวมทั้งปีของโมดูล KPI (/kpi) — เอกสารหน้าเดียว "ดูรวดเดียวจบ" ต่างจากตารางบนจอที่กางเต็ม
 * 12 เดือน×ทุกตัวชี้วัด (ยาวเกินไปสำหรับ PDF สรุป — ดูรายละเอียดรายเดือนได้จาก /kpi/[metricKey] แทน)
 * จึงใช้ 1 แถวต่อตัวชี้วัด = ผลรวมทั้งปี (เหมือนคอลัมน์ "รวมทั้งปี" บนจอ) ไม่ใช่ตารางเต็ม
 *
 * ไฟล์นี้ไม่ import อะไรจาก src/lib/kpi/ เลยโดยตั้งใจ (เหมือน builder อื่นในไฟล์นี้ทุกตัว) — caller
 * (kpi/page.tsx) คำนวณ label/สถานะ/โทนสีด้วยฟังก์ชันของโมดูล KPI เองแล้วส่งเป็นค่าสำเร็จรูปมาที่นี่
 */
export type KpiOverviewSpecInput = {
  year: number;
  counts: { pass: number; fail: number; empty: number; locked: number };
  /** แนวโน้ม % ผ่านเกณฑ์รายเดือน — เดือนที่ไม่มีงวดถึงกำหนดเลย (passRate เป็น null) ถูกกรองออกไปแล้ว
   *  ก่อนส่งมา กันกราฟแสดงเป็น 0% ซึ่งจะสื่อผิดว่า "เดือนนั้นทำได้ 0%" ทั้งที่จริงไม่มีอะไรให้วัดเลย */
  trend: { label: string; passRate: number }[];
  concerning: { name: string; detail: string }[];
  rows: { role: string; name: string; target: string; total: string; statusLabel: string; tone?: Tone }[];
  generatedAt?: string;
  preparedBy?: PreparedBy;
};

export function buildKpiOverviewSpec(input: KpiOverviewSpecInput): ReportSpec {
  const { pass, fail, empty, locked } = input.counts;
  const byRole = new Map<string, KpiOverviewSpecInput["rows"]>();
  for (const r of input.rows) {
    const list = byRole.get(r.role) ?? [];
    list.push(r);
    byRole.set(r.role, list);
  }
  const tables: TableBlock[] = [...byRole.entries()].map(([role, rows]) => ({
    heading: role,
    columns: ["ตัวชี้วัด", "เป้าหมาย", "ผลรวมทั้งปี", "สถานะ"],
    colFlex: [3, 2, 1.5, 1.5],
    rows: rows.map((r) => [r.name, r.target, r.total, r.statusLabel]),
  }));

  return {
    title: `ภาพรวมตัวชี้วัด KPI ปี ${input.year + 543}`,
    org: ORG,
    // ช่องเซ็น ผู้จัดทำ/ผู้ตรวจสอบ/ผู้อนุมัติ — 1 ใน 6 รายงานที่ยื่นผู้บริหาร (ผู้ใช้เลือก 2569-10-18)
    signoff: true,
    generatedAt: input.generatedAt,
    docSlug: "kpi-overview",
    preparedBy: input.preparedBy,
    logo: true,
    kpis: [
      { label: "ถึงเป้า", value: num(pass), tone: "ok" },
      { label: "ไม่ถึงเป้า", value: num(fail), tone: fail > 0 ? "critical" : "ok" },
      { label: "ยังไม่กรอก", value: num(empty), tone: empty > 0 ? "warn" : "ok" },
      { label: "ส่งรายงานแล้ว", value: num(locked) },
    ],
    callouts: input.concerning.map((c) => ({ tone: "warn" as const, text: `${c.name}: ${c.detail}` })),
    charts: input.trend.length > 0 ? [{ type: "column", heading: "แนวโน้ม % ผ่านเกณฑ์รวม (รายเดือน)", items: input.trend.map((t) => ({ name: t.label, count: Math.round(t.passRate) })) }] : [],
    tables,
  };
}

/**
 * "ดูรายการทั้งปี" ของ KPI อัตโนมัติตัวเดียว (/kpi/[metricKey]/records) — 2569-09-07: หน้านี้เดิมมีแต่
 * ปุ่ม "พิมพ์" ที่เรียก window.print() ของหน้าเว็บตรง ๆ (ไม่ผ่าน ReportSpec เลย) ทำให้หน้าตาไม่ตรงกับ
 * เทมเพลต PDF ที่ใช้ทั่วทั้งระบบ (ไม่มีโลโก้/เลขที่เอกสาร/เลขหน้า) — ผ่าน /grill-with-docs แล้วย้ายมา
 * ใช้ ReportSpec เหมือนรายงานอื่น เหมือนเดิมทุกข้อ: ไม่ import อะไรจาก src/lib/kpi/ เข้ามาที่ไฟล์นี้
 * (ผู้เรียก — records/page.tsx — คำนวณสถานะ/ป้าย/ค่าที่ format แล้วเป็นสตริงสำเร็จรูปมาให้หมด)
 *
 * โครง: หน้าสรุป (การ์ดผ่าน/ไม่ผ่าน/ยังไม่กรอก + ค่ารวมทั้งปี + กราฟแนวโน้มรายเดือน) แล้วดัน
 * ตารางแยกตามเดือนไปเป็นภาคผนวก (แนวนอน — คอลัมน์ของ M2 มี 9 คอลัมน์ กว้างเกิน portrait)
 */
export type KpiRecordsSpecInput = {
  year: number;
  metricName: string;
  /** ค่ารวมทั้งปีที่ format เป็นข้อความแล้ว (เช่น "94.2%") — คำนวณ/format ด้วย formatKpiValue ที่ผู้เรียก */
  yearSummaryValue: string;
  yearSummaryTone?: Tone;
  targetText?: string;
  counts: { pass: number; fail: number; empty: number };
  /** แนวโน้มค่า KPI รายเดือน — เฉพาะงวดที่มีค่าจริง (null ถูกกรองออกก่อนส่งมาแล้ว) */
  trend: { label: string; value: number }[];
  /** ตารางรายการต่องวด (1 ตัวต่อเดือน) — เดือนที่ไม่มีรายการส่ง rows เป็น [] (แสดงแค่หัวตารางเปล่า)
   *  heading ควรมีชื่อเดือน+สถานะ/ค่า KPI ของเดือนนั้นในตัวเอง (ผู้เรียกประกอบสตริงมาเอง) */
  periodTables: TableBlock[];
  generatedAt?: string;
  preparedBy?: PreparedBy;
};

export function buildKpiRecordsSpec(input: KpiRecordsSpecInput): ReportSpec {
  const { pass, fail, empty } = input.counts;
  return {
    title: `รายการ — ${input.metricName}`,
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "kpi-records",
    preparedBy: input.preparedBy,
    filterSummary: `ปี ${input.year + 543}`,
    logo: true,
    kpis: [
      { label: "ถึงเป้า", value: num(pass), tone: "ok" },
      { label: "ไม่ถึงเป้า", value: num(fail), tone: fail > 0 ? "critical" : "ok" },
      { label: "ยังไม่กรอก", value: num(empty), tone: empty > 0 ? "warn" : "ok" },
      { label: "ค่ารวมทั้งปี", value: input.yearSummaryValue, tone: input.yearSummaryTone, delta: input.targetText ? `เป้า ${input.targetText}` : undefined },
    ],
    charts: input.trend.length > 0
      ? [{ type: "column", heading: `แนวโน้มค่า KPI รายเดือน — ${input.metricName}`, items: input.trend.map((t) => ({ name: t.label, count: Math.round(t.value) })) }]
      : [],
    tables: input.periodTables,
    appendix: true,
    page: { orientation: "landscape" },
  };
}

/**
 * รายงานสรุปราย KPI (PDF) — "เอกสารประกอบภายใน" คู่ขนานกับปุ่ม "พิมพ์ PDF (ทับแม่แบบ)" ของ
 * FM-MR-16-1 ที่มีอยู่แล้ว (kpi-form-render.ts) แต่คนละเป้าหมาย:
 *
 *   - แม่แบบ FM-MR-16-1 = เอกสาร ISO ตัวจริงที่ยื่น QMR พิมพ์ทับกระดาษต้นฉบับ ช่องตายตัวตามที่กระดาษ
 *     เจาะไว้ (2 ช่องข้อมูล + ค่า KPI + สาเหตุ/แก้ไข + ลงชื่อ)
 *   - รายงานนี้ = ไว้ดูประกอบ/เทียบ ไม่ใช่เอกสารที่ยื่น — จึงใส่ข้อมูลที่แม่แบบใส่ไม่ได้ (ตัวเลข
 *     ประกอบทั้งหมดที่ compute.ts คำนวณให้ เช่น extras ของ G1: ยังไม่ยืนยันวันส่ง/หยุดนาฬิกา/เลื่อนวันส่ง)
 *     **ไม่มีบล็อกลงชื่อ** และมีข้อความกำกับใน filterSummary ว่าไม่ใช่ FM-MR-16-1 กันผู้ตรวจ ISO
 *     หยิบผิดใบ (ตกลงกับผู้ใช้ 2569-09-08 ผ่าน /grill-with-docs)
 *
 * ฟังก์ชันบริสุทธิ์เหมือน builder อื่นในไฟล์นี้ — ไม่ import จาก src/lib/kpi/ เลย ผู้เรียก
 * (getKpiSummarySpec ใน actions/kpi-summary.ts) ต้อง format ทุกอย่างเป็นสตริง/ตัวเลขสำเร็จรูปมาให้
 */
export type KpiSummarySpecInput = {
  year: number;
  metricName: string;
  cadenceLabel: string;
  targetText?: string;
  detailRows: { label: string; value: string }[];
  yearSummaryValue: string;
  yearSummaryTone?: Tone;
  counts: { pass: number; fail: number; empty: number };
  trend: { label: string; value: number }[];
  /** ตารางผลรายงวด — คอลัมน์ = งวด/ช่องสูตร.../ค่า KPI/สถานะ/ข้อมูลประกอบ (extras รวมเป็นข้อความเดียว) */
  periodTable: TableBlock;
  /** เฉพาะงวดที่ไม่ถึงเป้า — ไม่มี section นี้เลยถ้าไม่มีงวดไหนตก */
  reasonTable?: TableBlock;
  /** ภาคผนวก — 1 ตารางต่องวด จาก records (ส่งมาเมื่อเปิดสวิตช์ "แนบรายการทั้งปี" เท่านั้น) */
  appendixTables?: TableBlock[];
  generatedAt?: string;
  preparedBy?: PreparedBy;
};

export function buildKpiSummarySpec(input: KpiSummarySpecInput): ReportSpec {
  const { pass, fail, empty } = input.counts;
  const tables: TableBlock[] = [
    { heading: "รายละเอียดตัวชี้วัด", columns: ["หัวข้อ", "ค่า"], rows: input.detailRows.map((r) => [r.label, r.value]), colFlex: [1, 2.5] },
    input.periodTable,
  ];
  if (input.reasonTable) tables.push(input.reasonTable);
  if (input.appendixTables?.length) tables.push(...input.appendixTables);

  return {
    title: `รายงานสรุปตัวชี้วัด — ${input.metricName}`,
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "kpi-summary",
    preparedBy: input.preparedBy,
    filterSummary:
      `ปี ${input.year + 543} · ${input.cadenceLabel}${input.targetText ? ` · เป้า ${input.targetText}` : ""}` +
      ` — เอกสารประกอบภายในสำหรับดูประกอบ/เทียบ ไม่ใช่แบบฟอร์ม FM-MR-16-1 ที่ใช้ยื่น QMR`,
    logo: true,
    kpis: [
      { label: "ค่ารวมทั้งปี", value: input.yearSummaryValue, tone: input.yearSummaryTone, delta: input.targetText ? `เป้า ${input.targetText}` : undefined },
      { label: "ผ่านเกณฑ์", value: num(pass), tone: "ok" },
      { label: "ไม่ผ่านเกณฑ์", value: num(fail), tone: fail > 0 ? "critical" : "ok" },
      { label: "ยังไม่กรอก", value: num(empty), tone: empty > 0 ? "warn" : "ok" },
    ],
    charts: input.trend.length > 0
      ? [{ type: "column", heading: `ค่า KPI รายเดือน — ${input.metricName}`, items: input.trend.map((t) => ({ name: t.label, count: Math.round(t.value) })) }]
      : [],
    tables,
    appendix: Boolean(input.appendixTables?.length),
    appendixOrientation: "landscape",
    page: { orientation: "landscape" },
  };
}

/**
 * รายงานเหตุขัดข้องระบบส่วนกลาง (/reports/incidents) — ใบเดียวใช้ได้ทั้งเสนอผู้บริหาร (ภาพรวม ไม่กรอง)
 * และส่งผู้ให้บริการ (กรองเฉพาะเจ้านั้น) ตามที่ตกลงกับผู้ใช้ 2569-09-21 เพราะเนื้อข้อมูลที่ทั้งสองกลุ่ม
 * ต้องการเป็นชุดเดียวกันทั้งหมด (ความถี่ · ระยะเวลา · สาเหตุ · ใครรับผิดชอบ) ต่างกันแค่ขอบเขตการกรอง
 *
 * ⚠️ **ห้ามรวม "เวลาที่ผู้ใช้เดือดร้อน" กับ "เวลารอผู้ให้บริการ" เป็นตัวเลขเดียว** — ดู docs/adr/0019
 * ตารางรายครั้งท้ายใบคือส่วนที่ผู้ให้บริการเถียงไม่ได้ จึงต้องมีทุกครั้ง ไม่ตัดออกแม้รายการจะยาว
 */
export type IncidentSpecInput = {
  generatedAt: string;
  filterLabel: string;
  preparedBy?: { name: string; jobTitle?: string | null };
  kpis: { label: string; value: string; tone?: Tone }[];
  monthly: { label: string; count: number }[];
  categoryRows: string[][];
  vendorRows: string[][];
  detailRows: string[][];
  callouts?: { text: string; tone: Tone }[];
};

export function buildIncidentSpec(input: IncidentSpecInput): ReportSpec {
  return {
    title: "รายงานเหตุขัดข้องระบบส่วนกลาง",
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "incidents",
    preparedBy: input.preparedBy,
    filterSummary: input.filterLabel,
    logo: true,
    kpis: input.kpis,
    callouts: input.callouts ?? [],
    charts: [{ type: "ranked", heading: "จำนวนครั้งต่อเดือน", items: input.monthly.map((m) => ({ name: m.label, count: m.count })) }],
    tables: [
      {
        heading: "แยกตามระบบที่ล่ม และความรับผิดชอบ",
        columns: ["ระบบที่ล่ม", "จำนวนครั้ง", "ภายในองค์กร", "ผู้ให้บริการภายนอก", "ยังสรุปไม่ได้"],
        colFlex: [2, 1, 1.2, 1.5, 1.2],
        rows: input.categoryRows,
      },
      {
        heading: "แยกตามผู้ให้บริการ",
        columns: ["ผู้ให้บริการ", "จำนวนครั้ง", "ผู้ใช้เดือดร้อนรวม", "รอผู้ให้บริการรวม"],
        colFlex: [2.5, 1, 1.5, 1.5],
        rows: input.vendorRows,
      },
      {
        // ตารางรายครั้งคือส่วนที่ผู้ให้บริการเถียงไม่ได้ — ต้องมีทุกใบ ไม่ตัดออกแม้รายการจะยาว
        heading: "รายครั้ง",
        columns: ["วันเวลาที่รู้เหตุ", "ระบบ", "เรื่อง", "สาเหตุอยู่ที่ใคร", "ผู้ให้บริการ", "เริ่มลงมือใน", "ผู้ใช้เดือดร้อน", "รอผู้ให้บริการ"],
        colFlex: [1.6, 0.9, 3, 1.4, 1.4, 1.1, 1.2, 1.2],
        rows: input.detailRows,
      },
    ],
    appendix: true,
    appendixOrientation: "landscape",
  };
}
