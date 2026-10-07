"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { cn, formatDate, formatCurrency, todayISOInThailand } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ShieldCheck, AlertTriangle, Printer, Download, FileText } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";
import { FontSizePicker } from "@/components/reports/font-size-picker";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { scoreThresholdInsight, pendingShareInsight } from "@/lib/export/report-insights";

export interface ComplianceRow {
  id: number;
  softwareName: string | null;
  licenseType: string | null;
  publisher: string | null;
  version: string | null;
  totalSeats: number | null;
  usedSeats: number;
  complianceStatus: "compliant" | "over-deployed" | "untracked";
  expired: boolean;
  daysToExpiry: number | null;
  expiryDate: Date | null;
  purchasePrice: number | null;
  department: { id: number; name: string } | null;
}

export interface ComplianceSummary {
  totalLicenses: number;
  compliantCount: number;
  overDeployedCount: number;
  expiredCount: number;
  untrackedCount: number;
  trackableCount: number;
  totalSeatsOwned: number;
  totalSeatsUsed: number;
  totalSpend: number;
  overallCompliancePct: number;
}

function pctColor(pct: number): string {
  if (pct >= 95) return "text-primary";
  if (pct >= 80) return "text-warm";
  return "text-destructive";
}

function SeatBar({ used, total }: { used: number; total: number | null }) {
  if (total == null) {
    return <span className="text-xs text-muted-foreground">{used} / —</span>;
  }
  const pct = total > 0 ? (used / total) * 100 : 0;
  const barColor =
    pct >= 100 ? "bg-destructive" : pct >= 80 ? "bg-warm" : "bg-primary";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted print:border print:border-border-strong">
        <div className={cn("h-full rounded-full", barColor)} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <span className="tabular-nums text-xs text-muted-foreground">
        {used} / {total}
      </span>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "default" | "emerald" | "red";
}) {
  const valueColor =
    tone === "emerald" ? "text-primary" : tone === "red" ? "text-destructive" : "text-foreground";
  return (
    <Card className="rounded-xl border border-border bg-card">
      <CardContent className="p-4">
        <p className="text-xs font-medium tracking-tight text-muted-foreground">{label}</p>
        <p className={cn("kpi-value mt-1 font-manrope", valueColor)}>{value}</p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function ComplianceBadge({ row }: { row: ComplianceRow }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {row.complianceStatus === "compliant" && (
        <Badge variant="active">Compliant</Badge>
      )}
      {row.complianceStatus === "over-deployed" && (
        <Badge variant="destructive">เกินสิทธิ์</Badge>
      )}
      {row.complianceStatus === "untracked" && (
        <Badge variant="retired">ไม่จำกัด/ไม่ระบุ</Badge>
      )}
      {row.expired && <Badge variant="destructive">หมดอายุ</Badge>}
    </div>
  );
}

export function ComplianceReport({
  summary,
  rows,
}: {
  summary: ComplianceSummary;
  rows: ComplianceRow[];
}) {
  const printDate = formatDate(new Date());
  const [pdfLoading, setPdfLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();

  const riskRows = rows.filter((r) => r.complianceStatus === "over-deployed" || r.expired);

  const stamp = () => todayISOInThailand();

  function handleExportCsv() {
    const headers = ["Software", "Publisher", "Version", "License Type", "Used Seats", "Total Seats", "Department", "Expiry Date", "Compliance Status", "Expired", "Purchase Price"];
    const body = rows.map((r) => [
      r.softwareName ?? "", r.publisher ?? "", r.version ?? "", r.licenseType ?? "",
      r.usedSeats, r.totalSeats ?? "", r.department?.name ?? "",
      r.expiryDate ? new Date(r.expiryDate).toISOString().slice(0, 10) : "",
      r.complianceStatus, r.expired ? "YES" : "NO", r.purchasePrice ?? "",
    ]);
    downloadCsv(`compliance-${stamp()}`, headers, body);
  }

  function complianceSpec() {
    return {
      title: "รายงาน Software Compliance",
      org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · Software Audit / ISO 9001",
      docSlug: "software-compliance",
      generatedAt: printDate,
      logo: true,
      kpis: [
        { label: "License ทั้งหมด", value: String(rows.length) },
        { label: "ใช้เกินสิทธิ์", value: String(rows.filter((r) => r.complianceStatus === "over-deployed").length) },
        { label: "หมดอายุ", value: String(rows.filter((r) => r.expired).length) },
      ],
      callouts: [
        ...scoreThresholdInsight(summary.overallCompliancePct, { subject: "Compliance โดยรวม" }),
        ...pendingShareInsight(riskRows.length, rows.length, { subject: "License ที่ใช้เกินสิทธิ์หรือหมดอายุ" }),
      ],
      charts: [{ type: "gauge" as const, heading: "Compliance โดยรวม", value: summary.overallCompliancePct }],
      appendix: true,
      table: {
        heading: `รายการ License (${rows.length})`,
        columns: ["Software", "ผู้ผลิต", "ประเภท", "Seats", "แผนก", "หมดอายุ", "สถานะ"],
        colFlex: [1.9, 1.4, 1, 0.9, 1.3, 1, 1.1],
        rows: rows.map((r) => [
          r.softwareName ?? "-", r.publisher ?? "-", r.licenseType ?? "-",
          `${r.usedSeats}/${r.totalSeats ?? "∞"}`, r.department?.name ?? "-",
          r.expiryDate ? new Date(r.expiryDate).toISOString().slice(0, 10) : "-", r.complianceStatus,
        ]),
      },
    };
  }

  async function handleExportPdf() {
    setPdfLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf({ ...complianceSpec(), inkSaver, page: { fontPt } }, `compliance-${stamp()}.pdf`);
    } catch (e) {
      toast.error(`สร้าง PDF ไม่สำเร็จ: ${(e as Error).message}`);
    } finally { setPdfLoading(false); }
  }

  async function handlePrintPdf() {
    setPdfLoading(true);
    try {
      const { printReportPdf } = await import("@/lib/export/report-document");
      await printReportPdf({ ...complianceSpec(), inkSaver, page: { fontPt } });
    } catch (e) {
      toast.error(`สร้าง PDF ไม่สำเร็จ: ${(e as Error).message}`);
    } finally { setPdfLoading(false); }
  }

  if (summary.totalLicenses === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-4 py-24 text-center">
        <ShieldCheck className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">ยังไม่มีข้อมูล Software License ในระบบ</p>
        <Link
          href="/software"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          ไปที่หน้า Software Asset Management
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6">
      {/* Print-only header */}
      <div className="hidden print:block">
        <h1 className="text-lg font-bold">โรงพยาบาลซีเมดลีฟวิ่งแคร์ — รายงาน Software Compliance</h1>
        <p className="text-sm">สำหรับตรวจสอบ Software Audit / ISO 9001</p>
        <p className="text-sm">วันที่ออกรายงาน: {printDate}</p>
        <hr className="my-3" />
      </div>

      {/* Export toolbar */}
      {/* ทั้งแถวนอกและกลุ่มปุ่มไม่มี flex-wrap เดิม — สวิตช์สี/ประหยัดหมึก + พิมพ์ + CSV + ดาวน์โหลด PDF
          รวมกันล้นขอบขวาจอ 412px ถึง ~104px แล้วโดน overflow-x-hidden ของ (main)/layout.tsx ตัดทิ้ง
          กดปุ่มออกรายงานไม่ได้เลยบนมือถือ (ผู้ใช้แจ้ง 2569-08-30) — ปุ่ม <Button> มี whitespace-nowrap
          หดไม่ได้ ต้องให้ตกบรรทัดอย่างเดียว; จอ ≥640px ยังเป็นแถวเดียวชิดซ้าย-ขวาเหมือนเดิม */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="text-sm text-muted-foreground">
          ออกรายงาน ณ วันที่ {printDate}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <FontSizePicker value={fontPt} onChange={setFontPt} />
          <InkSaverToggle value={inkSaver} onChange={setInkSaver} />
          <Button variant="outline" size="sm" onClick={handlePrintPdf} disabled={pdfLoading}>
            <Printer /> พิมพ์
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download /> CSV
          </Button>
          <Button size="sm" onClick={handleExportPdf} disabled={pdfLoading}>
            <FileText /> {pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
          </Button>
        </div>
      </div>

      {/* Scorecard */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <Card className="rounded-xl border border-border bg-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">คะแนน Compliance โดยรวม</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-4">
            <div className="flex flex-col">
              <span
                className={cn(
                  "font-manrope text-5xl font-bold tabular-nums",
                  pctColor(summary.overallCompliancePct)
                )}
              >
                {summary.overallCompliancePct}%
              </span>
              <span className="text-xs text-muted-foreground">
                {summary.compliantCount} / {summary.trackableCount} license ที่ตรวจสอบได้
              </span>
            </div>
            <ShieldCheck className={cn("ml-auto h-10 w-10", pctColor(summary.overallCompliancePct))} />
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <StatCard label="License ทั้งหมด" value={summary.totalLicenses} />
          <StatCard label="Compliant" value={summary.compliantCount} tone="emerald" />
          <StatCard
            label="เกินสิทธิ์"
            value={summary.overDeployedCount}
            tone={summary.overDeployedCount > 0 ? "red" : "default"}
            hint="Compliance Risk"
          />
          <StatCard
            label="หมดอายุ"
            value={summary.expiredCount}
            tone={summary.expiredCount > 0 ? "red" : "default"}
          />
          <StatCard
            label="Seats ที่ใช้ / มีสิทธิ์"
            value={`${summary.totalSeatsUsed} / ${summary.totalSeatsOwned}`}
          />
          <StatCard label="มูลค่ารวม License" value={formatCurrency(summary.totalSpend)} />
        </div>
      </div>

      {/* Risk alerts */}
      {riskRows.length > 0 && (
        <Card className="rounded-xl border border-destructive/30 bg-destructive/[0.06]">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4" /> พบความเสี่ยงด้าน Compliance ({riskRows.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {riskRows.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/20 bg-background/40 px-3 py-2 text-sm"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
                <span className="font-medium text-foreground">{r.softwareName ?? "—"}</span>
                {r.complianceStatus === "over-deployed" && (
                  <span className="text-destructive">
                    ติดตั้ง {r.usedSeats} เกินสิทธิ์ {r.totalSeats}
                  </span>
                )}
                {r.expired && (
                  <span className="text-warm">
                    หมดอายุแล้ว ({formatDate(r.expiryDate)})
                  </span>
                )}
                {r.department && (
                  <span className="text-muted-foreground">· {r.department.name}</span>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Full compliance table */}
      <Card className="rounded-xl border border-border bg-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">ตารางรายละเอียด Compliance</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {/* ตาราง (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Software</th>
                  <th className="px-4 py-2 font-medium">Publisher</th>
                  <th className="px-4 py-2 font-medium">Version</th>
                  <th className="px-4 py-2 font-medium">สิทธิ์ (used/total)</th>
                  <th className="px-4 py-2 font-medium">แผนก</th>
                  <th className="px-4 py-2 font-medium">วันหมดอายุ</th>
                  <th className="px-4 py-2 font-medium">สถานะ Compliance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    className={cn(
                      "border-b border-border/60 last:border-0",
                      (r.complianceStatus === "over-deployed" || r.expired) && "bg-destructive/[0.04]"
                    )}
                  >
                    <td className="px-4 py-2 font-medium text-foreground">{r.softwareName ?? "—"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{r.publisher ?? "—"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{r.version ?? "—"}</td>
                    <td className="px-4 py-2">
                      <SeatBar used={r.usedSeats} total={r.totalSeats} />
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{r.department?.name ?? "—"}</td>
                    <td className={cn("px-4 py-2", r.expired ? "text-destructive" : "text-muted-foreground")}>
                      {formatDate(r.expiryDate)}
                    </td>
                    <td className="px-4 py-2">
                      <ComplianceBadge row={r} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* การ์ด (<md) — ข้อมูลชุดเดียวกับตาราง ไม่พิมพ์ (มีตาราง print-only แยกต่างหาก) */}
          <div className="no-print space-y-2 p-3 md:hidden">
            {rows.map((r) => (
              <div
                key={r.id}
                className={cn(
                  "space-y-1.5 rounded-xl border border-border p-3.5",
                  (r.complianceStatus === "over-deployed" || r.expired) && "bg-destructive/[0.04]"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">{r.softwareName ?? "—"}</p>
                  <ComplianceBadge row={r} />
                </div>
                <p className="text-2xs text-muted-foreground">{r.publisher ?? "—"} {r.version ? `· ${r.version}` : ""}</p>
                <SeatBar used={r.usedSeats} total={r.totalSeats} />
                <p className="flex items-center justify-between border-t border-border/60 pt-1.5 text-2xs text-muted-foreground">
                  <span>{r.department?.name ?? "—"}</span>
                  <span className={r.expired ? "text-destructive" : ""}>{formatDate(r.expiryDate)}</span>
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
