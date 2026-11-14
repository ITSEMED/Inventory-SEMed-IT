import Link from "@/components/ui/link";
import type { ProgrammerStreamCode } from "@/lib/programmer-workflow";
import { prisma } from "@/lib/prisma";
import { ReportPage } from "@/components/reports/nx-report-page";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { Tag } from "@/components/settings/nx-data-parts";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { businessMinutesBetween, minutesPerDay, withStreamLeave } from "@/lib/business-hours";
import { formatDate, formatDateTime } from "@/lib/utils";
import { CHART_TONE, seriesSlots, slotOf } from "@/lib/chart-colors";
import { resolveRange, trailingMonthKeysTh, trailingMonthsRangeTh } from "@/lib/report-range";
import { getOperator } from "@/lib/actions/_session";
import { PRIORITY_META } from "@/app/(main)/repairs/requests/shared";
import { slaPercent } from "@/lib/kpi/compute";
import { mergeStreamSla } from "@/lib/stream-sla";
import {
  computeGroupSla, computeProgrammerCombinedSla, buildAllRequestsRows,
  type ReportTicketRow,
} from "@/lib/service-desk-report";
import { buildProgrammerRequestsSpec } from "@/lib/export/report-specs";
import "./nx-programmer-report.css";
import { previousRange } from "@/lib/report-compare";

const PAGE_SIZE = 50;
// โทนของป้ายความเร่งด่วน (จุดสี + ข้อความเสมอ) — ต่ำ = เทากลาง
const PRIORITY_TONE: Record<string, "warn" | "bad" | undefined> = { medium: "warn", high: "bad" };

/**
 * รายงานคำร้อง HIS/CRM (/reports/his, /reports/crm) — ฐานเดียวกับ KPI (แจ้งเข้าในช่วงที่เลือก +
 * กฎ 3 กอง ทัน/ไม่ทัน/รอผล) ผ่าน computeGroupSla/computeProgrammerCombinedSla ที่ export จาก
 * src/lib/service-desk-report.ts เท่านั้น **ห้ามคำนวณ %SLA เองซ้ำที่นี่** (ดู docs/adr/0015)
 *
 * คนละหน้ากับ /his/history, /crm/history: หน้านั้นเป็น "ประวัติที่ปิดแล้วทั้งหมด" ไม่จำกัดช่วงเวลา
 * และไม่มี PDF — หน้านี้กรองช่วงเวลาได้ + ออก PDF ยื่น QMR ได้ ตามที่ผู้ใช้ขอ 2569-09-08
 */
export async function ProgrammerReport({ streamCode, streamName, backHref, backLabel, searchParams }: {
  streamCode: ProgrammerStreamCode; streamName: string; backHref: string; backLabel: string;
  /** page = หน้าของตารางรายการ (เริ่มที่ 1) — page.tsx ของ /reports/his, /reports/crm ส่ง searchParams มาทั้งก้อน */
  searchParams: Promise<{ period?: string; from?: string; to?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const range = resolveRange(sp);
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน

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
      <ReportPage className="nxpr" title={`รายงานคำร้องระบบ ${streamName}`} sub={`ช่วงเวลา: ${range.label}`} back={{ href: backHref, label: backLabel }}>
        <section className="nx-card nx-still nxrt-pad">
          <div className="nxdm-empty"><b>ยังไม่ได้ตั้งค่าประเภทคำร้องนี้</b>ตั้งค่าได้ที่ /settings/service-desk</div>
        </section>
      </ReportPage>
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

  // งวดก่อน: query และ SLA ตัวเดียวกัน ต่างแค่ช่วงวัน (กติกา: ห้ามคิด % SLA เอง ใช้ computeGroupSla)
  const prevRows = await prisma.repairRequest.findMany({
    where: { deletedAt: null, streamId: stream.id, createdAt: { gte: prev.from, lte: prev.to } },
    select: { id: true, requestNo: true, status: true, priority: true, createdAt: true, closedAt: true, respondedAt: true, assignedToEmail: true, description: true, reporterName: true, reporterSurname: true, department: { select: { name: true } }, pauses: { select: { startedAt: true, endedAt: true } } },
  });
  const prevTickets: ReportTicketRow[] = prevRows.map((r) => ({
    id: r.id, requestNo: r.requestNo, status: r.status, priority: r.priority, createdAt: r.createdAt,
    closedAt: r.closedAt, respondedAt: r.respondedAt, assignedToEmail: r.assignedToEmail,
    description: r.description, reporterName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
    departmentName: r.department?.name ?? null, streamCode, streamName, streamAccent: "neutral",
    convertedTicketCreatedAt: null, pauses: r.pauses,
  }));
  const prevSla = prevTickets.length > 0 ? computeGroupSla(prevTickets, [streamCode], { ...slaCtx, range: prev }) : null;

  const finishedRows = tickets.filter((t) => t.closedAt);
  const respondedRows = tickets.filter((t) => t.respondedAt);
  const avg = (list: number[]) => (list.length > 0 ? list.reduce((s, x) => s + x, 0) / list.length : null);
  // วันลาของผู้ให้บริการของช่องนี้ไม่นับเป็นเวลาที่ใช้ — ตัวเดียวกับเส้นตายบนกระดาน
  const sbh = withStreamLeave(bh.config, streamCode);
  const avgRespond = avg(respondedRows.map((t) => businessMinutesBetween(t.createdAt, t.respondedAt as Date, sbh)));
  const avgResolve = avg(finishedRows.map((t) => businessMinutesBetween(t.createdAt, t.closedAt as Date, sbh)));

  const perDept = new Map<string, number>();
  for (const t of tickets) perDept.set(t.departmentName ?? "ไม่ระบุแผนก", (perDept.get(t.departmentName ?? "ไม่ระบุแผนก") ?? 0) + 1);
  const byDepartment = [...perDept.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 10);
  const deptSlots = seriesSlots(byDepartment.map((d) => d.name));

  const statusLabels = cfg.statusLabels as Record<string, string | undefined>;
  const rows = buildAllRequestsRows(tickets, [], slaCtx, statusLabels);

  // แนวโน้ม %SLA รายเดือน — คงที่ 6 เดือนย้อนหลังจากวันนี้เสมอ (เหมือนกราฟใน /service-desk-overview)
  // ไม่ผูกกับ range ที่เลือก เพราะเป็นคนละคำถาม ("แนวโน้มระยะยาว" vs "ตัวเลขของช่วงที่เลือกตอนนี้")
  const monthKeys = trailingMonthKeysTh(6);
  const trendFrom = new Date(range.from);
  // 00:00 น. เวลาไทยของวันที่ 1 เมื่อ 5 เดือนก่อน — ชุดเดียวกับ monthKeys ด้านบน (เดิมคิดตามเวลาเครื่อง + ติดเวลาของวันนี้)
  const sixMonthsAgo = trailingMonthsRangeTh(6).from;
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

  const filterLabel = `ช่วงเวลา: ${range.label} · เทียบกับ${prev.word} (${prev.label})`;
  const pdfSpec = buildProgrammerRequestsSpec({
    streamName,
    intake: tickets.length,
    finished: finishedRows.length,
    openNow: tickets.filter((t) => t.status !== "closed").length,
    slaPct, slaOntime: slaResult?.inputs.ontime ?? null, slaTotal: slaResult?.inputs.total ?? null,
    slaWaiting: slaResult ? (slaResult.extras?.find((e) => e.key === "waiting")?.value ?? 0) : 0,
    combinedSlaPct: combined.pct, combinedSlaOntime: combined.ontime, combinedSlaTotal: combined.total,
    avgRespondText: avgRespond == null ? "—" : fmtBusinessMinutes(avgRespond, minutesPerDay(bh.config)),
    avgResolveText: avgResolve == null ? "—" : fmtBusinessMinutes(avgResolve, minutesPerDay(bh.config)),
    avgRatingText: null,
    monthlyTrend,
    byDepartment,
    rows: rows.map((r) => ({
      requestNo: r.requestNo, reporterName: r.reporterName, departmentName: r.departmentName ?? "",
      description: r.title, priorityLabel: r.priority ? PRIORITY_META[r.priority]?.short ?? r.priority : "—",
      statusLabel: r.statusLabel, createdAtText: formatDate(r.createdAt), finishedAtText: r.finishedAt ? formatDate(r.finishedAt) : "—",
      slaOutcomeLabel: r.slaOutcomeLabel,
    })),
    prev: { word: prev.word, intake: prevTickets.length, finished: prevTickets.filter((t) => t.closedAt).length, slaPct: prevSla ? slaPercent(prevSla.inputs.ontime ?? null, prevSla.inputs.total ?? null) : null },
    generatedAt: formatDateTime(new Date()), // เดิมเป็น ISO ดิบ "2026-09-29T09:10:39.758Z" โผล่ในหัว PDF
    filterLabel,
    preparedBy: operator?.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  });

  // ตารางรายการ: แบ่งหน้าด้วย ?page= (เปลี่ยนช่วงเวลาจากแถบเครื่องมือ = กลับหน้าแรกเอง เพราะแถบไม่ส่ง page ต่อ)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const cur = Math.min(Math.max(0, (Number.parseInt(sp.page ?? "1", 10) || 1) - 1), pages - 1);
  const slice = rows.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  const pageHref = (n: number) => {
    const q = new URLSearchParams();
    if (sp.period) q.set("period", sp.period);
    if (sp.from) q.set("from", sp.from);
    if (sp.to) q.set("to", sp.to);
    if (n > 0) q.set("page", String(n + 1));
    const qs = q.toString();
    return `/reports/${streamCode}${qs ? `?${qs}` : ""}#nxpr-list`;
  };
  const openNow = tickets.filter((t) => t.status !== "closed").length;

  return (
    <ReportPage
      className="nxpr"
      title={`รายงานคำร้องระบบ ${streamName}`}
      subtitle="ปริมาณคำร้อง สถานะ และ %ตอบรับทัน SLA — กรองช่วงเวลาได้ ออก PDF ยื่น QMR ได้"
      sub={`${filterLabel} · รับเข้า ${tickets.length.toLocaleString("th-TH")} ใบ`}
      back={{ href: backHref, label: backLabel }}
    >
      <NxReportToolbar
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

      <div className="nxdm-tiles" style={{ ["--n" as string]: 4 }}>
        <section className="nx-card nx-still nxdm-tile">
          <h3>รับเข้าในช่วงนี้</h3>
          <strong>{tickets.length}</strong>
          <small>{range.label}</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>จบแล้ว</h3>
          <strong>{finishedRows.length}</strong>
          <small>{`ค้าง ${openNow} ใบ`}</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>{`ตอบรับทัน SLA (${streamName})`}</h3>
          <strong>{slaPct != null ? `${Math.round(slaPct)}%` : "—"}</strong>
          <small>{slaResult?.inputs.total != null ? `${slaResult.inputs.ontime}/${slaResult.inputs.total} ใบ` : "ยังไม่มีข้อมูลในช่วงนี้"}</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>เวลาตอบรับเฉลี่ย</h3>
          <strong className="md">{avgRespond == null ? "—" : fmtBusinessMinutes(avgRespond, minutesPerDay(bh.config))}</strong>
          <small>{`จาก ${respondedRows.length} ใบ`}</small>
        </section>
      </div>

      <div className="nxpr-p1">
        <p className="nxdm-note">
          %ตอบรับทัน SLA รวม HIS+CRM+รปภ/แม่บ้าน/ยานพาหนะ เป็นก้อนเดียว (ตรงกับตัวชี้วัด KPI P1 เป๊ะ):{" "}
          <b>{combined.pct != null ? `${Math.round(combined.pct)}% (${combined.ontime}/${combined.total})` : "—"}</b>
        </p>
        <Link href="/kpi/p1_ack_sla" className="nxr-btn no-print">ดู KPI P1</Link>
      </div>

      <div className="nxdm-two">
        <section className="nx-card nx-still nxrt-pad">
          <div className="nxdm-sec"><h2>แผนกที่แจ้งเข้ามามากที่สุด</h2></div>
          {byDepartment.length === 0 ? (
            <div className="nxdm-empty">ยังไม่มีคำร้องในช่วงเวลานี้</div>
          ) : (
            <div className="nxpr-depts">
              {byDepartment.map((d) => (
                <div key={d.name} data-c={slotOf(deptSlots, d.name)}>
                  <p><span>{d.name}</span><b>{d.count} ใบ</b></p>
                  <div className="nxdm-bar"><i style={{ ["--p" as string]: `${(d.count / byDepartment[0].count) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="nx-card nx-still nxrt-pad">
          <div className="nxdm-sec"><h2>%ตอบรับทัน SLA รายเดือน (6 เดือนล่าสุด)</h2></div>
          <div className="nxpr-months" data-c={CHART_TONE.rate} role="img" aria-label="แนวโน้ม %ตอบรับทัน SLA รายเดือน">
            {monthlyTrend.map((p) => (
              <div key={p.label} title={p.pct == null ? `${p.label}: ไม่มีข้อมูล` : `${p.label}: ${Math.round(p.pct)}%`}>
                <b>{p.pct == null ? "—" : `${Math.round(p.pct)}%`}</b>
                <i className={p.pct == null ? "nil" : undefined} style={{ ["--v" as string]: p.pct == null ? 0 : Math.max(4, p.pct) / 100 }} />
                <span>{p.label}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section id="nxpr-list" className="nx-card nx-still nxrt-tblc nxpr-list">
        {rows.length === 0 ? (
          <div className="nxdm-empty"><b>ไม่มีคำร้องในช่วงเวลานี้</b>ลองเปลี่ยนช่วงเวลาดู</div>
        ) : (
          <table className="nxrt-tbl">
            <thead>
              <tr>
                <th>เลขที่</th><th>ผู้แจ้ง / แผนก</th><th>เรื่อง</th>
                <th>ความเร่งด่วน</th><th>สถานะ</th><th>แจ้งเมื่อ</th>
                <th>ผลตัดสิน SLA</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((r) => {
                const pm = r.priority ? PRIORITY_META[r.priority] ?? PRIORITY_META.medium : null;
                const tone = PRIORITY_TONE[r.priority && PRIORITY_META[r.priority] ? r.priority : "medium"];
                return (
                  <tr key={r.id}>
                    <td><Link href={r.href} className="nxrt-mono nxpr-no" translate="no">{r.requestNo}</Link></td>
                    <td>{r.reporterName}{r.departmentName && <small>{r.departmentName}</small>}</td>
                    <td data-l="เรื่อง"><span className="nxpr-ttl">{r.title || "—"}</span></td>
                    <td data-l="ความเร่งด่วน">{pm ? <Tag tone={tone}>{pm.short}</Tag> : "—"}</td>
                    <td data-l="สถานะ">{r.statusLabel}</td>
                    <td className="nw" data-l="แจ้งเมื่อ">{formatDate(r.createdAt)}</td>
                    <td data-l="ผลตัดสิน SLA">{r.slaOutcomeLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {rows.length > PAGE_SIZE && (
          <div className="nxrt-pg">
            <span>{cur * PAGE_SIZE + 1}–{Math.min(rows.length, cur * PAGE_SIZE + PAGE_SIZE)} จาก {rows.length.toLocaleString("th-TH")}</span>
            <div>
              {cur === 0
                ? <span className="nxr-btn nxpr-off" aria-disabled="true">ก่อนหน้า</span>
                : <Link className="nxr-btn" href={pageHref(cur - 1)} scroll={false}>ก่อนหน้า</Link>}
              {cur >= pages - 1
                ? <span className="nxr-btn nxpr-off" aria-disabled="true">ถัดไป</span>
                : <Link className="nxr-btn" href={pageHref(cur + 1)} scroll={false}>ถัดไป</Link>}
            </div>
          </div>
        )}
      </section>
    </ReportPage>
  );
}
