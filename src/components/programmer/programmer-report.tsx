import Link from "next/link";
import { CalendarDays, CheckCircle2, Star, Timer, Inbox, Building2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { businessMinutesBetween } from "@/lib/business-hours";
import { formatDate, formatDateTime } from "@/lib/utils";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { resolveRange, trailingMonthKeysTh } from "@/lib/report-range";
import { getOperator } from "@/lib/actions/_session";
import { PRIORITY_META } from "@/app/(main)/repairs/requests/shared";
import { slaPercent } from "@/lib/kpi/compute";
import { mergeStreamSla } from "@/lib/stream-sla";
import {
  computeGroupSla, computeProgrammerCombinedSla, buildAllRequestsRows,
  type ReportTicketRow,
} from "@/lib/service-desk-report";
import { buildProgrammerRequestsSpec } from "@/lib/export/report-specs";

/**
 * รายงานคำร้อง HIS/CRM (/reports/his, /reports/crm) — ฐานเดียวกับ KPI (แจ้งเข้าในช่วงที่เลือก +
 * กฎ 3 กอง ทัน/ไม่ทัน/รอผล) ผ่าน computeGroupSla/computeProgrammerCombinedSla ที่ export จาก
 * src/lib/service-desk-report.ts เท่านั้น **ห้ามคำนวณ %SLA เองซ้ำที่นี่** (ดู docs/adr/0015)
 *
 * คนละหน้ากับ /his/history, /crm/history: หน้านั้นเป็น "ประวัติที่ปิดแล้วทั้งหมด" ไม่จำกัดช่วงเวลา
 * และไม่มี PDF — หน้านี้กรองช่วงเวลาได้ + ออก PDF ยื่น QMR ได้ ตามที่ผู้ใช้ขอ 2569-09-08
 */
export async function ProgrammerReport({ streamCode, streamName, backHref, backLabel, searchParams }: {
  streamCode: "his" | "crm"; streamName: string; backHref: string; backLabel: string;
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  const [cfg, bh, stream, operator] = await Promise.all([
    getTicketConfig(),
    loadBusinessHours(),
    prisma.requestStream.findUnique({
      where: { code: streamCode },
      select: { id: true, name: true, collectRating: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true },
    }),
    getOperator(),
  ]);

  if (!stream) {
    return (
      <PageShell title={`รายงานคำร้องระบบ ${streamName}`}>
        <BackLink href={backHref} label={backLabel} />
        <EmptyState icon={<Inbox className="h-6 w-6" />} title="ยังไม่ได้ตั้งค่าประเภทคำร้องนี้" description="ตั้งค่าได้ที่ /settings/request-streams" />
      </PageShell>
    );
  }

  const windowRows = await prisma.repairRequest.findMany({
    where: { deletedAt: null, streamId: stream.id, createdAt: { gte: range.from, lte: range.to } },
    select: {
      id: true, requestNo: true, status: true, priority: true, createdAt: true, closedAt: true,
      respondedAt: true, assignedToEmail: true, description: true, reporterName: true, reporterSurname: true,
      department: { select: { name: true } },
      pauses: { select: { startedAt: true, endedAt: true } },
    },
  });

  const tickets: ReportTicketRow[] = windowRows.map((r) => ({
    id: r.id, requestNo: r.requestNo, status: r.status, priority: r.priority, createdAt: r.createdAt,
    closedAt: r.closedAt, respondedAt: r.respondedAt, assignedToEmail: r.assignedToEmail,
    description: r.description, reporterName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
    departmentName: r.department?.name ?? null, streamCode, streamName, streamAccent: "neutral",
    convertedTicketCreatedAt: null, pauses: r.pauses,
  }));

  // mergeStreamSla ตัวเดียวกับที่กระดาน/ประวัติ/KPI ใช้ — ห้ามอ่านคอลัมน์ JSON ของ stream ตรง ๆ
  const sla = mergeStreamSla(stream, cfg);
  const slaCtx = {
    range, businessHours: bh.config, now: new Date(),
    slaMinutes: cfg.slaResolveMinutes, slaDefaultMinutes: cfg.slaDefaultMinutes,
    streamRespondMinutes: { [streamCode]: sla.respondMinutes },
    streamResolveMinutes: { [streamCode]: sla.resolveMinutes },
  };

  const slaResult = tickets.length > 0 ? computeGroupSla(tickets, [streamCode], slaCtx) : null;
  const slaPct = slaResult ? slaPercent(slaResult.inputs.ontime ?? null, slaResult.inputs.total ?? null) : null;
  const combined = tickets.length > 0 ? computeProgrammerCombinedSla(tickets, slaCtx) : { intake: 0, ontime: null, total: null, waiting: 0, pct: null };

  const finishedRows = tickets.filter((t) => t.closedAt);
  const respondedRows = tickets.filter((t) => t.respondedAt);
  const avg = (list: number[]) => (list.length > 0 ? list.reduce((s, x) => s + x, 0) / list.length : null);
  const avgRespond = avg(respondedRows.map((t) => businessMinutesBetween(t.createdAt, t.respondedAt as Date, bh.config)));
  const avgResolve = avg(finishedRows.map((t) => businessMinutesBetween(t.createdAt, t.closedAt as Date, bh.config)));

  const perDept = new Map<string, number>();
  for (const t of tickets) perDept.set(t.departmentName ?? "ไม่ระบุแผนก", (perDept.get(t.departmentName ?? "ไม่ระบุแผนก") ?? 0) + 1);
  const byDepartment = [...perDept.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 10);

  const statusLabels = cfg.statusLabels as Record<string, string | undefined>;
  const rows = buildAllRequestsRows(tickets, [], slaCtx, statusLabels);

  // แนวโน้ม %SLA รายเดือน — คงที่ 6 เดือนย้อนหลังจากวันนี้เสมอ (เหมือนกราฟใน /service-desk-overview)
  // ไม่ผูกกับ range ที่เลือก เพราะเป็นคนละคำถาม ("แนวโน้มระยะยาว" vs "ตัวเลขของช่วงที่เลือกตอนนี้")
  const monthKeys = trailingMonthKeysTh(6);
  const trendFrom = new Date(range.from);
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setDate(1);
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
  const trendQueryFrom = trendFrom < sixMonthsAgo ? trendFrom : sixMonthsAgo;
  const trendRows = trendQueryFrom < range.from
    ? await prisma.repairRequest.findMany({
      where: { deletedAt: null, streamId: stream.id, createdAt: { gte: trendQueryFrom, lt: range.from } },
      select: {
        id: true, requestNo: true, status: true, priority: true, createdAt: true, closedAt: true,
        respondedAt: true, assignedToEmail: true, description: true, reporterName: true, reporterSurname: true,
        department: { select: { name: true } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
    })
    : [];
  const trendTickets: ReportTicketRow[] = [...tickets, ...trendRows.map((r) => ({
    id: r.id, requestNo: r.requestNo, status: r.status, priority: r.priority, createdAt: r.createdAt,
    closedAt: r.closedAt, respondedAt: r.respondedAt, assignedToEmail: r.assignedToEmail,
    description: r.description, reporterName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
    departmentName: r.department?.name ?? null, streamCode, streamName, streamAccent: "neutral",
    convertedTicketCreatedAt: null, pauses: r.pauses,
  }))];
  const monthlyTrend = monthKeys.map(({ key, label }) => {
    const [y, m] = key.split("-").map(Number);
    const monthFrom = new Date(y, m, 1);
    const monthTo = new Date(y, m + 1, 0, 23, 59, 59, 999);
    const monthTickets = trendTickets.filter((t) => t.createdAt >= monthFrom && t.createdAt <= monthTo);
    if (monthTickets.length === 0) return { label, pct: null };
    const r = computeGroupSla(monthTickets, [streamCode], { ...slaCtx, range: { from: monthFrom, to: monthTo } });
    return { label, pct: slaPercent(r.inputs.ontime ?? null, r.inputs.total ?? null) };
  });

  const filterLabel = `ช่วงเวลา: ${range.label}`;
  const pdfSpec = buildProgrammerRequestsSpec({
    streamName,
    intake: tickets.length,
    finished: finishedRows.length,
    openNow: tickets.filter((t) => t.status !== "closed").length,
    slaPct, slaOntime: slaResult?.inputs.ontime ?? null, slaTotal: slaResult?.inputs.total ?? null,
    slaWaiting: slaResult ? (slaResult.extras?.find((e) => e.key === "waiting")?.value ?? 0) : 0,
    combinedSlaPct: combined.pct, combinedSlaOntime: combined.ontime, combinedSlaTotal: combined.total,
    avgRespondText: avgRespond == null ? "—" : fmtBusinessMinutes(avgRespond),
    avgResolveText: avgResolve == null ? "—" : fmtBusinessMinutes(avgResolve),
    avgRatingText: null,
    monthlyTrend,
    byDepartment,
    rows: rows.map((r) => ({
      requestNo: r.requestNo, reporterName: r.reporterName, departmentName: r.departmentName ?? "",
      description: r.title, priorityLabel: r.priority ? PRIORITY_META[r.priority]?.short ?? r.priority : "—",
      statusLabel: r.statusLabel, createdAtText: formatDate(r.createdAt), finishedAtText: r.finishedAt ? formatDate(r.finishedAt) : "—",
      slaOutcomeLabel: r.slaOutcomeLabel,
    })),
    generatedAt: formatDateTime(new Date()), // เดิมเป็น ISO ดิบ "2026-09-29T09:10:39.758Z" โผล่ในหัว PDF
    filterLabel,
    preparedBy: operator?.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  });

  return (
    <PageShell title={`รายงานคำร้องระบบ ${streamName}`} subtitle="ปริมาณคำร้อง สถานะ และ %ตอบรับทัน SLA — กรองช่วงเวลาได้ ออก PDF ยื่น QMR ได้">
      <BackLink href={backHref} label={backLabel} />
      <ReportToolbar
        basePath={`/reports/${streamCode}`}
        period={range.period} from={sp.from} to={sp.to}
        pdfSpec={pdfSpec} pdfName={`report-${streamCode}-requests`}
        excelRows={rows.map((r) => ({
          เลขที่: r.requestNo, ผู้แจ้ง: r.reporterName, แผนก: r.departmentName ?? "", เรื่อง: r.title,
          ความเร่งด่วน: r.priority ?? "", สถานะ: r.statusLabel, แจ้งเมื่อ: formatDate(r.createdAt),
          จบเมื่อ: r.finishedAt ? formatDate(r.finishedAt) : "", ผลตัดสินSLA: r.slaOutcomeLabel,
        }))}
        excelName={`report-${streamCode}-requests`}
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="รับเข้าในช่วงนี้" value={String(tickets.length)} sub={range.label} icon={Inbox} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="จบแล้ว" value={String(finishedRows.length)} sub={`ค้าง ${tickets.filter((t) => t.status !== "closed").length} ใบ`} icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile
          label={`ตอบรับทัน SLA (${streamName})`} value={slaPct != null ? `${Math.round(slaPct)}%` : "—"}
          sub={slaResult?.inputs.total != null ? `${slaResult.inputs.ontime}/${slaResult.inputs.total} ใบ` : "ยังไม่มีข้อมูลในช่วงนี้"}
          icon={CalendarDays} accent={STAT_TILE_ACCENTS.amber}
        />
        {stream.collectRating ? (
          <StatTile label="เวลาตอบรับเฉลี่ย" value={avgRespond == null ? "—" : fmtBusinessMinutes(avgRespond)} sub={`จาก ${respondedRows.length} ใบ`} icon={Timer} accent={STAT_TILE_ACCENTS.violet} />
        ) : (
          <StatTile label="เวลาตอบรับเฉลี่ย" value={avgRespond == null ? "—" : fmtBusinessMinutes(avgRespond)} sub={`จาก ${respondedRows.length} ใบ`} icon={Timer} accent={STAT_TILE_ACCENTS.violet} />
        )}
      </div>

      <p className="text-2xs text-muted-foreground">
        %ตอบรับทัน SLA รวม HIS+CRM เป็นก้อนเดียว (ตรงกับตัวชี้วัด KPI P1 เป๊ะ):{" "}
        <span className="font-semibold text-foreground">{combined.pct != null ? `${Math.round(combined.pct)}% (${combined.ontime}/${combined.total})` : "—"}</span>
        {" — "}
        <Link href="/kpi/p1_ack_sla" className="text-primary underline-offset-4 hover:underline">ดู KPI P1</Link>
      </p>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="surface p-4">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground"><Building2 className="h-4 w-4 text-primary" />แผนกที่แจ้งเข้ามามากที่สุด</h3>
          {byDepartment.length === 0 ? (
            <EmptyState icon={<Building2 className="h-6 w-6" />} title="ยังไม่มีคำร้องในช่วงเวลานี้" className="py-6" />
          ) : (
            <div className="space-y-2">
              {byDepartment.map((d) => (
                <div key={d.name} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-2"><span className="truncate text-xs text-foreground">{d.name}</span><span className="text-2xs tabular-nums text-muted-foreground">{d.count} ใบ</span></div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary/70" style={{ width: `${(d.count / byDepartment[0].count) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="surface p-4">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground"><Star className="h-4 w-4 text-warm" />%ตอบรับทัน SLA รายเดือน (6 เดือนล่าสุด)</h3>
          <div className="flex h-24 items-end gap-2" role="img" aria-label="แนวโน้ม %ตอบรับทัน SLA รายเดือน">
            {monthlyTrend.map((p) => (
              <div key={p.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={p.pct == null ? `${p.label}: ไม่มีข้อมูล` : `${p.label}: ${Math.round(p.pct)}%`}>
                <span className="text-2xs tabular-nums text-muted-foreground">{p.pct == null ? "—" : `${Math.round(p.pct)}%`}</span>
                <span className="w-full rounded-t-sm bg-primary/70" style={{ height: p.pct == null ? "2px" : `${Math.max(4, p.pct)}%` }} />
                <span className="w-full truncate text-center text-2xs text-muted-foreground">{p.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<Inbox className="h-6 w-6" />} title="ไม่มีคำร้องในช่วงเวลานี้" description="ลองเปลี่ยนช่วงเวลาดู" />
      ) : (
        <div className="surface overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-border text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2.5">เลขที่</th><th className="px-3 py-2.5">ผู้แจ้ง / แผนก</th><th className="px-3 py-2.5">เรื่อง</th>
                <th className="px-3 py-2.5">ความเร่งด่วน</th><th className="px-3 py-2.5">สถานะ</th><th className="px-3 py-2.5">แจ้งเมื่อ</th>
                <th className="px-3 py-2.5">ผลตัดสิน SLA</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 1000).map((r) => {
                const pm = r.priority ? PRIORITY_META[r.priority] ?? PRIORITY_META.medium : null;
                return (
                  <tr key={r.id} className="border-b border-border/50 hover:bg-muted/40">
                    <td className="px-3 py-2.5"><Link href={r.href} className="font-mono text-2xs text-primary hover:underline" translate="no">{r.requestNo}</Link></td>
                    <td className="px-3 py-2.5"><div className="truncate text-foreground">{r.reporterName}</div>{r.departmentName && <div className="truncate text-2xs text-muted-foreground">{r.departmentName}</div>}</td>
                    <td className="max-w-[240px] truncate px-3 py-2.5">{r.title || "—"}</td>
                    <td className="px-3 py-2.5">{pm ? <span className={`rounded-md px-1.5 py-0.5 text-2xs ${pm.className}`}>{pm.short}</span> : "—"}</td>
                    <td className="px-3 py-2.5">{r.statusLabel}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-2xs text-muted-foreground">{formatDate(r.createdAt)}</td>
                    <td className="px-3 py-2.5 text-2xs text-muted-foreground">{r.slaOutcomeLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </PageShell>
  );
}
