import type { ReportSpec } from "./report-document";
import type { LifecycleReport } from "@/lib/lifecycle/report";
import type { ComplianceReport } from "@/lib/compliance/report";

const ORG = "SEMed";
const num = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });
const fmtTs = (iso: string) => new Intl.DateTimeFormat("th-TH", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

const SEV_TH: Record<string, string> = { critical: "รุนแรง", warning: "เตือน", info: "ข้อมูล" };

export type HealthSpecInput = {
  score: number;
  counts: { critical: number; warning: number; info: number };
  groups: { severity: "critical" | "warning" | "info"; title: string; issues: { label: string; detail: string }[] }[];
  generatedAt?: string;
};

export function buildHealthSpec(input: HealthSpecInput): ReportSpec {
  return {
    title: "รายงานสุขภาพข้อมูล (Data Quality)",
    org: ORG,
    generatedAt: input.generatedAt,
    kpis: [
      { label: "Health Score", value: `${input.score}%` },
      { label: "รุนแรง (Critical)", value: num(input.counts.critical) },
      { label: "เตือน (Warning)", value: num(input.counts.warning) },
      { label: "ควรเก็บให้ครบ (Info)", value: num(input.counts.info) },
    ],
    table: {
      heading: "รายการที่ต้องแก้",
      columns: ["ระดับ", "กฎ", "อุปกรณ์", "รายละเอียด"],
      colFlex: [1, 2.5, 2.5, 3.5],
      rows: input.groups.flatMap((g) => g.issues.map((i) => [SEV_TH[g.severity] ?? g.severity, g.title, i.label, i.detail])),
    },
  };
}

export function buildLifecycleSpec(report: LifecycleReport, opts?: { generatedAt?: string }): ReportSpec {
  return {
    title: "รายงานค่าเสื่อม & แผนเปลี่ยนเครื่อง",
    org: ORG,
    generatedAt: opts?.generatedAt,
    kpis: [
      { label: "จำนวนเครื่อง", value: num(report.totals.assetCount) },
      { label: "มูลค่าคงเหลือรวม", value: num(report.totals.totalBookValue) },
      { label: "TCO รวม", value: num(report.totals.totalTco) },
    ],
    barGroups: [{
      heading: "แผนเปลี่ยนเครื่องต่อปีงบ",
      items: report.forecastByYear.map((f) => ({ name: String(f.fiscalYearBE), count: f.count })),
    }],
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
  };
}

export function buildComplianceSpec(report: ComplianceReport, opts?: { generatedAt?: string }): ReportSpec {
  const cnt = (a: string) => report.change.byAction.find((x) => x.action === a)?.count ?? 0;
  return {
    title: "รายงานตรวจสอบ & ISO Compliance",
    org: ORG,
    generatedAt: opts?.generatedAt,
    filterSummary: `ปีงบ ${report.fyBE}`,
    kpis: [
      { label: "การตรวจประจำปี", value: `${report.inspection.coveragePct}%` },
      { label: "เพิ่ม", value: num(cnt("create")) },
      { label: "แก้ไข", value: num(cnt("update")) },
      { label: "ลบ", value: num(cnt("delete")) },
    ],
    barGroups: [{
      heading: "ผู้ใช้ที่เปลี่ยนแปลงมากสุด",
      items: report.change.topUsers.map((u) => ({ name: u.byEmail ?? "(ไม่ระบุ)", count: u.count })),
    }],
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
  };
}

export type AcquisitionsSpecInput = {
  rows: { assetId: string; name: string; categoryLabel: string; sourceLabel: string; dateDisplay: string; price: number | null }[];
  totalCount: number; totalValue: number; filterLabel: string; generatedAt?: string;
};

export function buildAcquisitionsSpec(input: AcquisitionsSpecInput): ReportSpec {
  return {
    title: "รายงานครุภัณฑ์รับเข้า",
    org: ORG,
    generatedAt: input.generatedAt,
    filterSummary: input.filterLabel,
    kpis: [
      { label: "จำนวนรับเข้า", value: `${num(input.totalCount)} ตัว` },
      { label: "มูลค่ารวม", value: num(input.totalValue) },
    ],
    table: {
      heading: "รายการ",
      columns: ["Asset ID", "ชื่อ/รุ่น", "หมวด", "วิธีได้มา", "วันที่รับเข้า", "ราคา"],
      colFlex: [1.2, 2.5, 1.5, 1.5, 1.3, 1.1],
      rows: input.rows.map((r) => [r.assetId, r.name || "-", r.categoryLabel, r.sourceLabel, r.dateDisplay, r.price != null ? num(r.price) : "-"]),
    },
  };
}
