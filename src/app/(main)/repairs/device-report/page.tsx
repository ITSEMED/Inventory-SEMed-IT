export const dynamic = "force-dynamic";

import { Wrench, Calendar, Coins, RotateCcw } from "lucide-react";
import { BackLink } from "@/components/ui/back-link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { DeviceReportPicker } from "@/components/repairs/device-report-picker";
import { formatDate, formatCurrency, formatDateTime } from "@/lib/utils";
import { REPAIR_TYPE_LABEL_SHORT } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL as STATUS_TH } from "@/lib/repair-status";
import { thresholdCountInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

export default async function DeviceRepairReportPage({ searchParams }: { searchParams: Promise<{ assetId?: string }> }) {
  const sp = await searchParams;
  const assetId = sp.assetId ? Number(sp.assetId) : null;

  // operator ไม่ผูกกับ asset เลย เดิมรอ sequential ก่อน ยิงคู่ขนานแทน
  const [operator, asset] = await Promise.all([
    getOperator(),
    assetId
      ? prisma.asset.findUnique({
          where: { id: assetId },
          include: {
            category: { select: { nameTh: true } },
            department: { select: { name: true } },
            assignedEmployee: { select: { fullName: true } },
            repairTickets: { where: { status: { not: "cancelled" } }, orderBy: { createdAt: "asc" } },
          },
        })
      : Promise.resolve(null),
  ]);

  const tickets = asset?.repairTickets ?? [];
  const returnedCount = tickets.filter((t) => t.status === "returned").length;
  const totalCost = tickets.reduce((s, t) => s + (t.cost ? Number(t.cost) : 0), 0);
  const firstDate = tickets.length
    ? new Date(Math.min(...tickets.map((t) => new Date(t.sentDate ?? t.createdAt).getTime())))
    : null;
  const claims = tickets.filter((t) => t.type === "claim").length;

  // แหล่งเดียวของ "ซ่อมซ้ำ N ครั้ง ควรพิจารณาเปลี่ยน" — เว็บกับ PDF พูดข้อความเดียวกัน
  const repeatInsight = thresholdCountInsight(returnedCount, 3, { subject: `เครื่องนี้ซ่อม` })[0];

  const summary = [
    { Icon: Wrench, label: "ซ่อมจบแล้ว", value: `${returnedCount} ครั้ง`, accent: "hsl(var(--primary))" },
    { Icon: RotateCcw, label: "งานทั้งหมด", value: `${tickets.length} (เคลม ${claims})`, accent: "hsl(var(--violet))" },
    { Icon: Calendar, label: "ซ่อมครั้งแรก", value: firstDate ? formatDate(firstDate) : "-", accent: "hsl(var(--violet))" },
    { Icon: Coins, label: "ค่าซ่อมรวม", value: formatCurrency(totalCost), accent: "hsl(var(--warm))" },
  ];

  const pdfSpec = asset
    ? {
        title: `ประวัติการซ่อม — ${asset.assetId}`,
        org: ORG,
        docSlug: "repair-device",
        preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
        generatedAt: formatDateTime(new Date()),
        filterSummary: `อุปกรณ์: ${asset.deviceName ?? asset.brand ?? asset.category.nameTh} · ${asset.category.nameTh}${asset.assignedEmployee?.fullName ? ` · ผู้ใช้ ${asset.assignedEmployee.fullName}` : ""}${asset.department?.name ? ` · ${asset.department.name}` : ""}`,
        logo: true,
        kpis: summary.map((s) => ({ label: s.label, value: s.value })),
        callouts: repeatInsight ? [repeatInsight] : [],
        charts: tickets.length
          ? [{ type: "column" as const, heading: "ค่าซ่อมแต่ละครั้ง", items: tickets.map((t, i) => ({ name: `#${i + 1}`, count: t.cost != null ? Number(t.cost) : 0 })) }]
          : undefined,
        appendix: true,
        appendixOrientation: "landscape" as const,
        table: {
          heading: `รายการซ่อมทั้งหมด (${tickets.length})`,
          columns: ["ครั้งที่", "เลขที่", "วันส่งซ่อม", "ประเภท", "อาการ", "ผลการซ่อม / ร้าน", "ค่าซ่อม", "สถานะ"],
          colFlex: [0.6, 1.1, 1.1, 0.8, 1.7, 1.8, 1, 1],
          rows: tickets.map((t, i) => [
            String(i + 1),
            t.ticketNo,
            t.sentDate ? formatDate(t.sentDate) : formatDate(t.createdAt),
            REPAIR_TYPE_LABEL_SHORT[t.type],
            t.symptom ?? "-",
            [t.resolution, t.vendorName].filter(Boolean).join(" · ") || "-",
            t.cost != null ? formatCurrency(Number(t.cost)) : "-",
            STATUS_TH[t.status] ?? t.status,
          ]),
        },
      }
    : undefined;

  return (
    <PageShell subnav={<RepairSubnav />} title="รายงานประวัติซ่อมรายเครื่อง" subtitle="เลือกอุปกรณ์เพื่อดูประวัติการซ่อมทั้งหมด — พิมพ์เป็น PDF ได้">
        <BackLink href="/repairs" label="กลับหน้างานซ่อม" className="no-print" />

        <DeviceReportPicker current={asset ? { id: asset.id, assetId: asset.assetId, label: asset.deviceName ?? asset.brand ?? "-", category: asset.category.nameTh } : null} pdfSpec={pdfSpec} pdfName={asset ? `device-report-${asset.assetId}` : undefined} />

        {!asset ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border py-20 text-center">
            <Wrench className="h-10 w-10 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">เลือกอุปกรณ์ด้านบนเพื่อดูประวัติการซ่อม</p>
          </div>
        ) : (
          <div className="print-root overflow-hidden rounded-xl border border-border bg-card">
            {/* header band */}
            <div className="relative overflow-hidden border-b-4 border-primary/60 bg-gradient-to-r from-primary/10 via-card to-card px-6 py-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="font-manrope text-xl font-bold tracking-tight">ประวัติการซ่อม — {asset.assetId}</h1>
                  <p className="text-sm text-muted-foreground">
                    {asset.deviceName ?? asset.brand ?? asset.category.nameTh} · {asset.category.nameTh}
                    {asset.assignedEmployee?.fullName ? ` · ผู้ใช้ ${asset.assignedEmployee.fullName}` : ""}
                    {asset.department?.name ? ` · ${asset.department.name}` : ""}
                  </p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p>โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
                  <p className="mt-1">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
                </div>
              </div>
            </div>

            <div className="p-6">
              {/* summary tiles */}
              <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {summary.map((s) => (
                  <div key={s.label} className="relative overflow-hidden rounded-xl border border-border bg-foreground/[0.02] p-3.5 pl-4">
                    <span className="absolute left-0 top-0 h-full w-1.5" style={{ background: s.accent }} />
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><s.Icon className="h-3.5 w-3.5" /> {s.label}</p>
                    <p className="mt-0.5 font-manrope text-lg font-bold tabular-nums" style={{ color: s.accent }}>{s.value}</p>
                  </div>
                ))}
              </div>

              {/* ข้อความมาจาก report-insights.ts (แหล่งเดียวกับที่ PDF ใช้) — เว็บกับ PDF จึงพูดตรงกันเป๊ะ */}
              {repeatInsight && (
                <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  ⚠ {repeatInsight.text}
                </p>
              )}

              <h2 className="mb-2 text-sm font-semibold">รายการซ่อมทั้งหมด ({tickets.length})</h2>
              {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); print ใช้ตารางเสมอ */}
              <div className="hidden overflow-x-auto rounded-xl border border-border sm:block print:block">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-foreground/[0.03] text-left text-2xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2">ครั้งที่</th>
                      <th className="px-3 py-2">เลขที่</th>
                      <th className="px-3 py-2">วันส่งซ่อม</th>
                      <th className="px-3 py-2">ประเภท</th>
                      <th className="px-3 py-2">อาการ</th>
                      <th className="px-3 py-2">ผลการซ่อม / ร้าน</th>
                      <th className="px-3 py-2 text-right">ค่าซ่อม</th>
                      <th className="px-3 py-2">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tickets.map((t, i) => (
                      <tr key={t.id} className={`align-top ${i % 2 ? "bg-foreground/[0.015]" : ""}`}>
                        <td className="px-3 py-2 font-semibold tabular-nums">{i + 1}</td>
                        <td className="px-3 py-2 font-mono text-primary">{t.ticketNo}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{t.sentDate ? formatDate(t.sentDate) : formatDate(t.createdAt)}</td>
                        <td className="px-3 py-2">{REPAIR_TYPE_LABEL_SHORT[t.type]}</td>
                        <td className="px-3 py-2 max-w-[180px]">{t.symptom ?? "-"}</td>
                        <td className="px-3 py-2 max-w-[200px]">{[t.resolution, t.vendorName].filter(Boolean).join(" · ") || "-"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{t.cost != null ? formatCurrency(Number(t.cost)) : "-"}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{STATUS_TH[t.status] ?? t.status}</td>
                      </tr>
                    ))}
                    {tickets.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">เครื่องนี้ยังไม่มีประวัติการซ่อม</td></tr>}
                  </tbody>
                  {tickets.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-border font-semibold">
                        <td className="px-3 py-2" colSpan={6}>รวมค่าซ่อมทั้งหมด</td>
                        <td className="px-3 py-2 text-right tabular-nums text-primary">{formatCurrency(totalCost)}</td>
                        <td className="px-3 py-2" />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง ไม่พิมพ์ (มีตารางให้พิมพ์แล้วด้านบน) */}
              <div className="no-print space-y-2 sm:hidden">
                {tickets.length === 0 ? (
                  <p className="rounded-xl border border-border py-8 text-center text-xs text-muted-foreground">เครื่องนี้ยังไม่มีประวัติการซ่อม</p>
                ) : (
                  <>
                    {tickets.map((t, i) => (
                      <div key={t.id} className="space-y-1.5 rounded-xl border border-border p-3">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-xs text-primary">#{i + 1} · {t.ticketNo}</span>
                          <span className="shrink-0 text-2xs text-muted-foreground">{STATUS_TH[t.status] ?? t.status}</span>
                        </div>
                        <p className="text-2xs text-muted-foreground">{REPAIR_TYPE_LABEL_SHORT[t.type]} · {t.sentDate ? formatDate(t.sentDate) : formatDate(t.createdAt)}</p>
                        <p className="text-xs text-foreground">{t.symptom ?? "-"}</p>
                        <p className="text-2xs text-muted-foreground">{[t.resolution, t.vendorName].filter(Boolean).join(" · ") || "-"}</p>
                        <p className="border-t border-border/60 pt-1.5 text-right text-xs font-semibold tabular-nums text-foreground">{t.cost != null ? formatCurrency(Number(t.cost)) : "-"}</p>
                      </div>
                    ))}
                    <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-3 text-right text-xs font-semibold">
                      รวมค่าซ่อมทั้งหมด <span className="tabular-nums text-primary">{formatCurrency(totalCost)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
    </PageShell>
  );
}
