export const dynamic = "force-dynamic";

import Link from "next/link";
import { Cpu, Coins, Boxes, RotateCcw, BatteryWarning } from "lucide-react";
import { BackLink } from "@/components/ui/back-link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { formatDate, formatCurrency, formatDateTime } from "@/lib/utils";
import { thresholdCountInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import { cn } from "@/lib/utils";

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

// ตรงกับ TYPE_LABEL ใน src/components/assets/component-bom.tsx (ไม่มีไฟล์กลางให้ import ร่วม —
// component-bom.tsx เป็น client component เฉพาะฟอร์ม ไม่ export ค่านี้ออกมา)
const TYPE_LABEL: Record<string, string> = {
  cpu: "CPU/หน่วยประมวลผล",
  ram: "RAM/หน่วยความจำ",
  storage: "Storage/SSD-HDD",
  gpu: "การ์ดจอ (GPU)",
  motherboard: "เมนบอร์ด",
  psu: "Power Supply",
  case_chassis: "เคส",
  cooler: "ระบบระบายความร้อน",
  monitor: "จอมอนิเตอร์ (ผูกกับเครื่อง)",
  other: "อื่นๆ",
};

/** แท็บของหน้านี้ — "component" (ของเดิม) กับ "ups" (แบตเตอรี่ UPS ใหม่) แชร์เลย์เอาต์/สรุป/PDF
 *  ร่วมกันหมด ต่างแค่แหล่งข้อมูลกับคอลัมน์ตาราง จึงทำเป็นแท็บในหน้าเดียวแทนเมนู sidebar ใหม่ —
 *  กลุ่ม "งานซ่อม / เคลม" ตั้งใจคุมไว้ที่ ≤4 รายการอยู่แล้ว (ดูคอมเมนต์ที่ sidebar.tsx) */
type ReportType = "component" | "ups";

function buildComponentReport(range: ReturnType<typeof resolveRange>, source: "manual" | "agent_sync") {
  return prisma.assetComponent.findMany({
    // installedDate เป็นฟิลด์บังคับ (default now()) แต่ removedDate เป็นออปชัน — ชิ้นที่ "ถอดในช่วงนี้"
    // อาจติดตั้งมาก่อนช่วงที่กรองนานแล้ว จึงต้องนับเข้าด้วยถ้า removedDate อยู่ในช่วง ไม่ใช่แค่ installedDate
    // source: "manual" = คนกรอกเอง (อัพเกรด/เปลี่ยนชิ้นส่วนจริง) ต่างจาก "agent_sync" = agent สแกน
    // แล้วเพิ่ม BOM ให้อัตโนมัติ (asset-link.ts) — ปนกันจะทำให้ยอด "อัพเกรด" เพี้ยน (ผู้ใช้แจ้ง 2569-08-27)
    where: {
      source,
      OR: [
        { installedDate: { gte: range.from, lte: range.to } },
        { removedDate: { gte: range.from, lte: range.to } },
      ],
    },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true } },
      vendor: { select: { name: true } },
      replaces: { select: { id: true, serialNo: true } },
      replacedBy: { select: { id: true, serialNo: true } },
      claimTickets: { select: { ticketNo: true } },
    },
    orderBy: [{ installedDate: "desc" }],
  });
}

function buildUpsBatteryReport(range: ReturnType<typeof resolveRange>) {
  return prisma.upsBatteryReplacement.findMany({
    where: { replacedDate: { gte: range.from, lte: range.to } },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true } },
      vendor: { select: { name: true } },
      performer: { select: { fullName: true } },
      repairTicket: { select: { ticketNo: true } },
      batteries: { select: { id: true, serialNo: true, brand: true, price: true } },
    },
    orderBy: [{ replacedDate: "desc" }],
  });
}

export default async function ComponentReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; type?: string; source?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange(sp);
  const reportType: ReportType = sp.type === "ups" ? "ups" : "component";
  // ดีฟอลต์ "manual" (อัพเกรดจริงที่คนกรอกเอง) — "agent_sync" เป็นแท็บแยกไว้เผื่ออยากตรวจของที่ agent เจอเอง
  const componentSource: "manual" | "agent_sync" = sp.source === "agent_sync" ? "agent_sync" : "manual";

  const [components, upsReplacements, operator] = await Promise.all([
    reportType === "component" ? buildComponentReport(range, componentSource) : Promise.resolve([]),
    reportType === "ups" ? buildUpsBatteryReport(range) : Promise.resolve([]),
    getOperator(),
  ]);

  const typeToggle = (
    <div className="no-print mb-4 inline-flex items-center gap-1 rounded-xl border border-border bg-card/50 p-1">
      {([
        { key: "component", label: "ชิ้นส่วนคอม", Icon: Cpu },
        { key: "ups", label: "แบตเตอรี่ UPS", Icon: BatteryWarning },
      ] as const).map((t) => (
        <Link
          key={t.key}
          href={`/repairs/component-report?type=${t.key}&period=${range.period}${sp.from ? `&from=${sp.from}` : ""}${sp.to ? `&to=${sp.to}` : ""}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            reportType === t.key
              ? "bg-gradient-to-br from-primary to-violet text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
          )}
        >
          <t.Icon className="h-3.5 w-3.5" /> {t.label}
        </Link>
      ))}
    </div>
  );

  if (reportType === "ups") {
    const totalValue = upsReplacements.reduce((s, r) => s + (r.price ? Number(r.price) : 0), 0);
    const assetIds = new Set(upsReplacements.map((r) => r.assetId));

    const brandMap = new Map<string, { n: number; cost: number }>();
    for (const r of upsReplacements) {
      const key = r.batteryBrand ?? "ไม่ระบุยี่ห้อ";
      const cur = brandMap.get(key) ?? { n: 0, cost: 0 };
      cur.n++; cur.cost += r.price ? Number(r.price) : 0;
      brandMap.set(key, cur);
    }
    const byBrand = Array.from(brandMap.entries())
      .map(([label, v]) => ({ label, ...v }))
      .sort((a, b) => b.n - a.n);
    const topBrand = byBrand[0];

    const monthMap = new Map<string, number>();
    for (const r of upsReplacements) {
      const d = new Date(r.replacedDate);
      const k = `${d.getFullYear()}-${d.getMonth()}`;
      monthMap.set(k, (monthMap.get(k) ?? 0) + 1);
    }
    const byMonth = Array.from(monthMap.entries())
      .map(([k, n]) => { const [y, m] = k.split("-").map(Number); return { label: `${TH_MONTHS[m]} ${y + 543}`, n, sort: y * 12 + m }; })
      .sort((a, b) => a.sort - b.sort);

    // สัญญาณ "UPS เครื่องนี้เปลี่ยนแบตซ้ำถี่ผิดปกติ" — pattern เดียวกับ component-report (thresholdCountInsight)
    const assetCounts = new Map<number, { label: string; count: number }>();
    for (const r of upsReplacements) {
      const cur = assetCounts.get(r.assetId) ?? { label: `${r.asset.assetId} ${r.asset.deviceName ?? r.asset.brand ?? ""}`.trim(), count: 0 };
      cur.count++;
      assetCounts.set(r.assetId, cur);
    }
    const repeatInsights = Array.from(assetCounts.values())
      .sort((a, b) => b.count - a.count)
      .flatMap((a) => thresholdCountInsight(a.count, 3, { subject: `${a.label} เปลี่ยนแบตเตอรี่` }));

    const summary = [
      { Icon: RotateCcw, label: "การเปลี่ยนแบตเตอรี่ทั้งหมด", value: `${upsReplacements.length} ครั้ง`, accent: "hsl(var(--violet))" },
      { Icon: Coins, label: "มูลค่ารวม", value: formatCurrency(totalValue), accent: "hsl(var(--warm))" },
      { Icon: Boxes, label: "UPS ที่ได้รับผลกระทบ", value: `${assetIds.size} เครื่อง`, accent: "hsl(var(--violet))" },
      { Icon: BatteryWarning, label: "ยี่ห้อที่เปลี่ยนบ่อยสุด", value: topBrand ? `${topBrand.label} (${topBrand.n})` : "-", accent: "hsl(var(--primary))" },
    ];

    function statusLabel(r: (typeof upsReplacements)[number]): string {
      return r.repairTicket ? "ผูกใบซ่อม" : "เปลี่ยนตามรอบ";
    }

    const pdfSpec = {
      title: "รายงานการเปลี่ยนแบตเตอรี่ UPS",
      org: ORG,
      docSlug: "component-report-ups",
      preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
      generatedAt: formatDateTime(new Date()),
      filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
      logo: true,
      kpis: summary.map((s) => ({ label: s.label, value: s.value })),
      callouts: repeatInsights,
      charts: [
        ...(byMonth.length ? [{ type: "column" as const, heading: "จำนวนการเปลี่ยนแบตเตอรี่รายเดือน", items: byMonth.map((m) => ({ name: m.label, count: m.n })) }] : []),
        ...(byBrand.length ? [{ type: "ranked" as const, heading: "จำนวนแยกตามยี่ห้อแบตเตอรี่", items: byBrand.map((t) => ({ name: t.label, count: t.n })) }] : []),
      ],
      appendix: true,
      appendixOrientation: "landscape" as const,
      table: {
        heading: `รายการเปลี่ยนแบตเตอรี่ (${upsReplacements.length})`,
        columns: ["Asset ID", "UPS", "ยี่ห้อแบต/S-N", "วันที่เปลี่ยน", "ครบกำหนดถัดไป", "จำนวนก้อน", "ราคา", "ร้าน", "ผู้ดำเนินการ", "สถานะ"],
        colFlex: [0.9, 1.4, 1.6, 1, 1, 0.8, 0.9, 1.1, 1.2, 1],
        rows: upsReplacements.map((r) => [
          r.asset.assetId,
          r.asset.deviceName ?? r.asset.brand ?? "-",
          [r.batteryBrand, r.batterySerialNo ? `S/N ${r.batterySerialNo}` : null].filter(Boolean).join(" · ") || "-",
          formatDate(r.replacedDate),
          r.nextDueDate ? formatDate(r.nextDueDate) : "-",
          `${r.batteries.length || 1}`,
          r.price != null ? formatCurrency(Number(r.price)) : "-",
          r.vendor?.name ?? "-",
          r.performer?.fullName ?? "-",
          statusLabel(r),
        ]),
      },
    };

    return (
      <PageShell subnav={<RepairSubnav />} title="รายงานอัพเกรด/เปลี่ยนชิ้นส่วน &amp; แบตเตอรี่ UPS" subtitle="สรุปการเปลี่ยนแบตเตอรี่เครื่องสำรองไฟ (UPS) — พิมพ์เป็น PDF ได้">
        <BackLink href="/repairs" label="กลับหน้างานซ่อม" className="no-print" />
        {typeToggle}
        <ReportToolbar basePath="/repairs/component-report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="component-report-ups" keepParams={{ type: "ups" }} />

        <div className="print-root mt-4 rounded-xl border border-border bg-card p-6 text-foreground print:border-0">
          {/* หัวรายงาน */}
          <div className="mb-4 border-b border-border pb-3">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-manrope text-lg font-bold">รายงานการเปลี่ยนแบตเตอรี่ UPS</h1>
                <p className="text-sm text-muted-foreground">{ORG}</p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b></p>
                <p>{range.label}</p>
                <p className="mt-1">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
              </div>
            </div>
          </div>

          {/* KPI tiles */}
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {summary.map((s) => (
              <div key={s.label} className="relative overflow-hidden rounded-xl border border-border bg-foreground/[0.02] p-3.5 pl-4">
                <span className="absolute left-0 top-0 h-full w-1.5" style={{ background: s.accent }} />
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><s.Icon className="h-3.5 w-3.5" /> {s.label}</p>
                <p className="mt-0.5 font-manrope text-lg font-bold tabular-nums" style={{ color: s.accent }}>{s.value}</p>
              </div>
            ))}
          </div>

          {repeatInsights.length > 0 && (
            <div className="mb-4 space-y-1.5">
              {repeatInsights.map((ins, i) => (
                <p key={i} className="rounded-lg border border-warm/30 bg-warm/10 px-3 py-2 text-xs font-medium text-warm">
                  ⚠ {ins.text}
                </p>
              ))}
            </div>
          )}

          {byBrand.length > 0 && (
            <div className="mb-4">
              <h2 className="mb-2 text-sm font-semibold">แยกตามยี่ห้อแบตเตอรี่</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[360px] text-xs">
                  <thead><tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-1.5">ยี่ห้อ</th><th className="py-1.5 text-right">จำนวน</th><th className="py-1.5 text-right">มูลค่ารวม</th>
                  </tr></thead>
                  <tbody>
                    {byBrand.map((t) => (
                      <tr key={t.label} className="border-b border-border/60">
                        <td className="py-1.5">{t.label}</td>
                        <td className="py-1.5 text-right tabular-nums">{t.n}</td>
                        <td className="py-1.5 text-right tabular-nums">{t.cost > 0 ? formatCurrency(t.cost) : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <h2 className="mb-2 text-sm font-semibold">รายการเปลี่ยนแบตเตอรี่ ({upsReplacements.length})</h2>
          <div className="hidden overflow-x-auto sm:block print:block">
            <table className="w-full min-w-[820px] text-xs">
              <thead><tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-1.5">Asset ID</th><th className="py-1.5">UPS</th><th className="py-1.5">ยี่ห้อแบต/S-N</th>
                <th className="py-1.5">เปลี่ยนวันที่</th><th className="py-1.5">ครบกำหนดถัดไป</th><th className="py-1.5 text-right">จำนวนก้อน</th>
                <th className="py-1.5 text-right">ราคา</th><th className="py-1.5">ร้าน</th><th className="py-1.5">ผู้ดำเนินการ</th><th className="py-1.5">สถานะ</th>
              </tr></thead>
              <tbody>
                {upsReplacements.map((r) => (
                  <tr key={r.id} className="border-b border-border/60 align-top">
                    <td className="py-1.5 font-mono text-primary">{r.asset.assetId}</td>
                    <td className="py-1.5">{r.asset.deviceName ?? r.asset.brand ?? "-"}</td>
                    <td className="py-1.5 max-w-[200px]">{[r.batteryBrand, r.batterySerialNo ? `S/N ${r.batterySerialNo}` : null].filter(Boolean).join(" · ") || "-"}</td>
                    <td className="py-1.5">{formatDate(r.replacedDate)}</td>
                    <td className="py-1.5">{r.nextDueDate ? formatDate(r.nextDueDate) : "-"}</td>
                    <td className="py-1.5 text-right tabular-nums">{r.batteries.length || 1}</td>
                    <td className="py-1.5 text-right tabular-nums">{r.price != null ? formatCurrency(Number(r.price)) : "-"}</td>
                    <td className="py-1.5">{r.vendor?.name ?? "-"}</td>
                    <td className="py-1.5">{r.performer?.fullName ?? "-"}</td>
                    <td className="py-1.5">{statusLabel(r)}</td>
                  </tr>
                ))}
                {upsReplacements.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-muted-foreground">ไม่มีการเปลี่ยนแบตเตอรี่ UPS ในช่วงนี้</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="no-print space-y-2 sm:hidden">
            {upsReplacements.length === 0 ? (
              <p className="rounded-xl border border-border py-6 text-center text-xs text-muted-foreground">ไม่มีการเปลี่ยนแบตเตอรี่ UPS ในช่วงนี้</p>
            ) : (
              upsReplacements.map((r) => (
                <div key={r.id} className="space-y-1.5 rounded-xl border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs text-primary">{r.asset.assetId}</span>
                    <span className="shrink-0 text-2xs text-muted-foreground">{statusLabel(r)}</span>
                  </div>
                  <p className="text-sm text-foreground">{r.asset.deviceName ?? r.asset.brand ?? "-"}</p>
                  <p className="text-2xs text-muted-foreground">{[r.batteryBrand, r.batterySerialNo ? `S/N ${r.batterySerialNo}` : null].filter(Boolean).join(" · ") || "-"}</p>
                  <p className="flex items-center justify-between border-t border-border/60 pt-1.5 text-2xs text-muted-foreground">
                    <span>{formatDate(r.replacedDate)}{r.nextDueDate ? ` · ครบกำหนดถัดไป ${formatDate(r.nextDueDate)}` : ""}</span>
                    <span className="font-semibold tabular-nums text-foreground">{r.price != null ? formatCurrency(Number(r.price)) : "-"}</span>
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </PageShell>
    );
  }

  const totalValue = components.reduce((s, c) => s + (c.price ? Number(c.price) : 0), 0);
  const assetIds = new Set(components.map((c) => c.assetId));

  const typeMap = new Map<string, { n: number; cost: number }>();
  for (const c of components) {
    const cur = typeMap.get(c.componentType) ?? { n: 0, cost: 0 };
    cur.n++; cur.cost += c.price ? Number(c.price) : 0;
    typeMap.set(c.componentType, cur);
  }
  const byType = Array.from(typeMap.entries())
    .map(([type, v]) => ({ type, label: TYPE_LABEL[type] ?? type, ...v }))
    .sort((a, b) => b.n - a.n);
  const topType = byType[0];

  const monthMap = new Map<string, number>();
  for (const c of components) {
    const d = new Date(c.installedDate);
    const k = `${d.getFullYear()}-${d.getMonth()}`;
    monthMap.set(k, (monthMap.get(k) ?? 0) + 1);
  }
  const byMonth = Array.from(monthMap.entries())
    .map(([k, n]) => { const [y, m] = k.split("-").map(Number); return { label: `${TH_MONTHS[m]} ${y + 543}`, n, sort: y * 12 + m }; })
    .sort((a, b) => a.sort - b.sort);

  // สัญญาณ "เครื่องนี้เปลี่ยนชิ้นส่วนซ้ำหลายครั้ง" ต่ออุปกรณ์ — แหล่งเดียวกับ device-report/page.tsx
  // (thresholdCountInsight) แต่ทำต่ออุปกรณ์แต่ละเครื่องแทนค่าเดียวรวม เพราะรายงานนี้เป็นภาพรวมทั้งกอง
  const assetCounts = new Map<number, { label: string; count: number }>();
  for (const c of components) {
    const cur = assetCounts.get(c.assetId) ?? { label: `${c.asset.assetId} ${c.asset.deviceName ?? c.asset.brand ?? ""}`.trim(), count: 0 };
    cur.count++;
    assetCounts.set(c.assetId, cur);
  }
  const repeatInsights = Array.from(assetCounts.values())
    .sort((a, b) => b.count - a.count)
    .flatMap((a) => thresholdCountInsight(a.count, 3, { subject: `${a.label} เปลี่ยนชิ้นส่วน` }));

  const summary = [
    { Icon: RotateCcw, label: componentSource === "manual" ? "การเปลี่ยน/อัพเกรดทั้งหมด" : "Agent เพิ่ม BOM อัตโนมัติทั้งหมด", value: `${components.length} ครั้ง`, accent: "hsl(var(--violet))" },
    { Icon: Coins, label: "มูลค่ารวม", value: formatCurrency(totalValue), accent: "hsl(var(--warm))" },
    { Icon: Boxes, label: "อุปกรณ์ที่ได้รับผลกระทบ", value: `${assetIds.size} เครื่อง`, accent: "hsl(var(--violet))" },
    { Icon: Cpu, label: "ประเภทที่เปลี่ยนบ่อยสุด", value: topType ? `${topType.label} (${topType.n})` : "-", accent: "hsl(var(--primary))" },
  ];

  const sourceToggleQuery = `period=${range.period}${sp.from ? `&from=${sp.from}` : ""}${sp.to ? `&to=${sp.to}` : ""}`;
  const sourceToggle = (
    <div className="no-print mb-4 inline-flex items-center gap-1 rounded-xl border border-border bg-card/50 p-1">
      {([
        { key: "manual", label: "อัพเกรดจริง" },
        { key: "agent_sync", label: "Agent เพิ่มอัตโนมัติ" },
      ] as const).map((t) => (
        <Link
          key={t.key}
          href={`/repairs/component-report?type=component&source=${t.key}&${sourceToggleQuery}`}
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            componentSource === t.key
              ? "bg-foreground/10 text-foreground shadow-sm"
              : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );

  function statusLabel(c: (typeof components)[number]): string {
    if (c.replacedById) return "ถูกแทนที่";
    return c.status === "active" ? "ใช้งานอยู่" : "ถอดแล้ว";
  }
  function itemLabel(c: (typeof components)[number]): string {
    return [c.brand, c.model, c.serialNo ? `S/N ${c.serialNo}` : null].filter(Boolean).join(" · ") || "-";
  }

  const pdfSpec = {
    title: "รายงานอุปกรณ์ที่อัพเกรด/เปลี่ยนชิ้นส่วนภายใน",
    org: ORG,
    docSlug: "component-report",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    logo: true,
    kpis: summary.map((s) => ({ label: s.label, value: s.value })),
    callouts: repeatInsights,
    charts: [
      ...(byMonth.length ? [{ type: "column" as const, heading: "จำนวนการเปลี่ยนชิ้นส่วนรายเดือน", items: byMonth.map((m) => ({ name: m.label, count: m.n })) }] : []),
      ...(byType.length ? [{ type: "ranked" as const, heading: "จำนวนแยกตามประเภทชิ้นส่วน", items: byType.map((t) => ({ name: t.label, count: t.n })) }] : []),
    ],
    appendix: true,
    appendixOrientation: "landscape" as const,
    table: {
      heading: `รายการชิ้นส่วนที่เปลี่ยน/อัพเกรด (${components.length})`,
      columns: ["Asset ID", "อุปกรณ์", "ประเภทชิ้นส่วน", "ยี่ห้อ/รุ่น/S-N", "วันที่ติดตั้ง", "วันที่ถอด", "ราคา", "ร้าน", "ใบเคลม", "สถานะ"],
      colFlex: [0.9, 1.4, 1.1, 1.6, 1, 1, 0.9, 1.1, 1, 0.9],
      rows: components.map((c) => [
        c.asset.assetId,
        c.asset.deviceName ?? c.asset.brand ?? "-",
        TYPE_LABEL[c.componentType] ?? c.componentType,
        itemLabel(c),
        formatDate(c.installedDate),
        c.removedDate ? formatDate(c.removedDate) : "-",
        c.price != null ? formatCurrency(Number(c.price)) : "-",
        c.vendor?.name ?? "-",
        c.claimTickets.length ? c.claimTickets.map((t) => t.ticketNo).join(", ") : "-",
        statusLabel(c),
      ]),
    },
  };

  return (
    <PageShell
      subnav={<RepairSubnav />}
      title="รายงานอัพเกรด/เปลี่ยนชิ้นส่วน &amp; แบตเตอรี่ UPS"
      subtitle={
        componentSource === "manual"
          ? "สรุปอุปกรณ์ที่มีการเปลี่ยน/อัพเกรดชิ้นส่วนภายใน (RAM, SSD, ฯลฯ) ที่คนกรอกเอง — พิมพ์เป็น PDF ได้"
          : "รายการที่ agent สแกนเจอแล้วเพิ่มลง BOM ให้อัตโนมัติ (ไม่ใช่การอัพเกรด แค่บันทึกของเดิมที่มีอยู่แล้ว)"
      }
    >
      <BackLink href="/repairs" label="กลับหน้างานซ่อม" className="no-print" />
      {typeToggle}
      {sourceToggle}
      <ReportToolbar basePath="/repairs/component-report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="component-report" keepParams={{ type: "component", source: componentSource }} />

      <div className="print-root mt-4 rounded-xl border border-border bg-card p-6 text-foreground print:border-0">
        {/* หัวรายงาน */}
        <div className="mb-4 border-b border-border pb-3">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="font-manrope text-lg font-bold">{componentSource === "manual" ? "รายงานอุปกรณ์ที่อัพเกรด/เปลี่ยนชิ้นส่วนภายใน" : "รายการที่ Agent เพิ่ม BOM อัตโนมัติ"}</h1>
              <p className="text-sm text-muted-foreground">{ORG}</p>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b></p>
              <p>{range.label}</p>
              <p className="mt-1">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
            </div>
          </div>
        </div>

        {/* KPI tiles */}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {summary.map((s) => (
            <div key={s.label} className="relative overflow-hidden rounded-xl border border-border bg-foreground/[0.02] p-3.5 pl-4">
              <span className="absolute left-0 top-0 h-full w-1.5" style={{ background: s.accent }} />
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><s.Icon className="h-3.5 w-3.5" /> {s.label}</p>
              <p className="mt-0.5 font-manrope text-lg font-bold tabular-nums" style={{ color: s.accent }}>{s.value}</p>
            </div>
          ))}
        </div>

        {/* insight — ข้อความมาจาก report-insights.ts แหล่งเดียวกับ PDF เว็บกับ PDF จึงพูดตรงกัน */}
        {repeatInsights.length > 0 && (
          <div className="mb-4 space-y-1.5">
            {repeatInsights.map((ins, i) => (
              <p key={i} className="rounded-lg border border-warm/30 bg-warm/10 px-3 py-2 text-xs font-medium text-warm">
                ⚠ {ins.text}
              </p>
            ))}
          </div>
        )}

        {/* ตามประเภทชิ้นส่วน */}
        {byType.length > 0 && (
          <div className="mb-4">
            <h2 className="mb-2 text-sm font-semibold">แยกตามประเภทชิ้นส่วน</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-xs">
                <thead><tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-1.5">ประเภท</th><th className="py-1.5 text-right">จำนวน</th><th className="py-1.5 text-right">มูลค่ารวม</th>
                </tr></thead>
                <tbody>
                  {byType.map((t) => (
                    <tr key={t.type} className="border-b border-border/60">
                      <td className="py-1.5">{t.label}</td>
                      <td className="py-1.5 text-right tabular-nums">{t.n}</td>
                      <td className="py-1.5 text-right tabular-nums">{t.cost > 0 ? formatCurrency(t.cost) : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* รายการ */}
        <h2 className="mb-2 text-sm font-semibold">รายการชิ้นส่วนที่เปลี่ยน/อัพเกรด ({components.length})</h2>
        {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน; print ใช้ตารางเสมอ */}
        <div className="hidden overflow-x-auto sm:block print:block">
          <table className="w-full min-w-[760px] text-xs">
            <thead><tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1.5">Asset ID</th><th className="py-1.5">อุปกรณ์</th><th className="py-1.5">ประเภท</th>
              <th className="py-1.5">ยี่ห้อ/รุ่น/S-N</th><th className="py-1.5">ติดตั้ง</th><th className="py-1.5">ถอด</th>
              <th className="py-1.5 text-right">ราคา</th><th className="py-1.5">ร้าน</th><th className="py-1.5">ใบเคลม</th><th className="py-1.5">สถานะ</th>
            </tr></thead>
            <tbody>
              {components.map((c) => (
                <tr key={c.id} className="border-b border-border/60 align-top">
                  <td className="py-1.5 font-mono text-primary">{c.asset.assetId}</td>
                  <td className="py-1.5">{c.asset.deviceName ?? c.asset.brand ?? "-"}</td>
                  <td className="py-1.5">{TYPE_LABEL[c.componentType] ?? c.componentType}</td>
                  <td className="py-1.5 max-w-[200px]">{itemLabel(c)}</td>
                  <td className="py-1.5">{formatDate(c.installedDate)}</td>
                  <td className="py-1.5">{c.removedDate ? formatDate(c.removedDate) : "-"}</td>
                  <td className="py-1.5 text-right tabular-nums">{c.price != null ? formatCurrency(Number(c.price)) : "-"}</td>
                  <td className="py-1.5">{c.vendor?.name ?? "-"}</td>
                  <td className="py-1.5">{c.claimTickets.length ? c.claimTickets.map((t) => t.ticketNo).join(", ") : "-"}</td>
                  <td className="py-1.5">{statusLabel(c)}</td>
                </tr>
              ))}
              {components.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-muted-foreground">ไม่มีการเปลี่ยน/อัพเกรดชิ้นส่วนในช่วงนี้</td></tr>}
            </tbody>
          </table>
        </div>

        {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง ไม่พิมพ์ (มีตารางให้พิมพ์แล้วด้านบน) */}
        <div className="no-print space-y-2 sm:hidden">
          {components.length === 0 ? (
            <p className="rounded-xl border border-border py-6 text-center text-xs text-muted-foreground">ไม่มีการเปลี่ยน/อัพเกรดชิ้นส่วนในช่วงนี้</p>
          ) : (
            components.map((c) => (
              <div key={c.id} className="space-y-1.5 rounded-xl border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs text-primary">{c.asset.assetId}</span>
                  <span className="shrink-0 text-2xs text-muted-foreground">{statusLabel(c)}</span>
                </div>
                <p className="text-sm text-foreground">{c.asset.deviceName ?? c.asset.brand ?? "-"}</p>
                <p className="text-2xs text-muted-foreground">{TYPE_LABEL[c.componentType] ?? c.componentType} · {itemLabel(c)}</p>
                <p className="flex items-center justify-between border-t border-border/60 pt-1.5 text-2xs text-muted-foreground">
                  <span>{formatDate(c.installedDate)}{c.removedDate ? ` – ${formatDate(c.removedDate)}` : ""}</span>
                  <span className="font-semibold tabular-nums text-foreground">{c.price != null ? formatCurrency(Number(c.price)) : "-"}</span>
                </p>
                {c.claimTickets.length > 0 && <p className="text-2xs text-muted-foreground">ใบเคลม: {c.claimTickets.map((t) => t.ticketNo).join(", ")}</p>}
              </div>
            ))
          )}
        </div>
      </div>
    </PageShell>
  );
}
