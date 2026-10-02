import { Suspense } from "react";
import Link from "next/link";
import {
  AlarmClock, ArrowRight, Building2, CalendarDays, CheckCircle2, ChevronRight, Gauge, Inbox,
  Layers, Palette, Sparkles, Timer, TrendingUp, UserPlus, Users,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { Badge } from "@/components/ui/badge";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { cn } from "@/lib/utils";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { ACCENT, PRIORITY_META } from "@/app/(main)/repairs/requests/shared";
import { requireAuth } from "@/lib/actions/_session";
import { resolveRange, type ReportRange } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import {
  loadServiceDeskOverview,
  type DepartmentLoad, type DesignStat, type IntakePoint, type IntakeUnit, type SlaTrendPoint,
  type StreamStat, type UrgentRow, type WorkloadRow,
} from "@/lib/service-desk-overview";
import { OverviewTabs } from "./tabs";
import { AllRequestsTable } from "./requests-table";

export const dynamic = "force-dynamic";

type SearchParams = { tab?: string; period?: string; from?: string; to?: string; streamFilter?: string };

/**
 * แดชบอร์ดรวมงานบริการทั้ง 3 ประเภท (IT support / HIS / CRM) + งานกราฟิก — **อ่านอย่างเดียว ไม่ใช่
 * กระดานปฏิบัติการ** (ตกลงกับผู้ใช้ 2569-09-05 ตอนแยก /his, /crm ออกจาก /repairs/requests) ทุกตัวเลข
 * บนหน้านี้กดลงไปถึงงานจริงได้เสมอ
 *
 * 2 แท็บ (ผู้ใช้ยืนยัน 2569-09-08): "ภาพรวม" (ค้าง/แนวโน้ม/ความเร็ว) กับ "คำร้องทั้งหมด" (ตารางรวม
 * ทุกส่วนงานที่แจ้งเข้ามาในช่วงเวลาที่เลือก) ทั้งคู่กรองช่วงเวลาผ่าน ReportToolbar เดียวกัน — ตัวเลข
 * snapshot (ค้าง/เกินกำหนด/ยังไม่มอบหมาย/แจ้งเข้าวันนี้) ยังคงเป็นค่าสดเสมอ ไม่ผูกกับช่วงที่เลือก
 *
 * page.tsx เองไม่ await ข้อมูลหนัก — ส่งต่อให้ &lt;OverviewData&gt; (แยกด้าน dynamic import ด้านล่าง)
 * ทำใน &lt;Suspense&gt; แทน กัน PageShell/แท็บ/toolbar กะพริบหายทุกครั้งที่กดเปลี่ยนช่วงเวลา/สลับแท็บ
 *
 * ไม่ใช้ Recharts เลยโดยตั้งใจ — กราฟบนหน้านี้เป็นแท่งเดียว/สัดส่วนเดียว วาดด้วย CSS ได้ตรง ๆ
 * ไม่ต้องแลกด้วย client bundle + ปัญหาโหมดพิมพ์ที่เคยเจอกับกราฟในแท็บที่ซ่อนอยู่
 */
export default async function ServiceDeskOverviewPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAuth();
  const sp = await searchParams;
  const tab: "overview" | "requests" = sp.tab === "requests" ? "requests" : "overview";
  const range = resolveRange(sp);
  const streamFilter = sp.streamFilter ?? null;

  // query string ที่ต้องคงไว้เวลาสลับแท็บ/ตัวกรองส่วนงาน (period/from/to) — ไม่รวม tab/streamFilter
  // เพราะสองตัวนั้นแต่ละจุด (tabs.tsx/requests-table.tsx) กำหนดค่าของตัวเองอยู่แล้ว
  const carry = new URLSearchParams();
  if (sp.period) carry.set("period", sp.period);
  if (sp.from) carry.set("from", sp.from);
  if (sp.to) carry.set("to", sp.to);
  const query = carry.toString() ? `&${carry.toString()}` : "";

  return (
    <PageShell
      title="ภาพรวมงานบริการ"
      subtitle="สรุปงานที่ยังไม่จบ + คำร้องที่ได้รับทุกช่องรับงาน — กดตัวเลขหรือใบงานเพื่อไปทำงานจริง"
      subnav={<OverviewTabs tab={tab} query={query} />}
    >
      <div className="space-y-4">
        <ReportToolbar
          basePath="/service-desk-overview"
          period={range.period}
          from={sp.from}
          to={sp.to}
          keepParams={{ tab, streamFilter: streamFilter ?? undefined }}
          showPrint={false}
        />
        <Suspense fallback={<TableSkeleton rows={6} />}>
          <OverviewData range={range} tab={tab} streamFilter={streamFilter} query={query} />
        </Suspense>
      </div>
    </PageShell>
  );
}

/** ส่วนที่ await ข้อมูลหนักจริง — แยกออกมาให้ &lt;Suspense&gt; ครอบเฉพาะตรงนี้ (ดูคอมเมนต์บน) */
async function OverviewData({ range, tab, streamFilter, query }: {
  range: ReportRange; tab: "overview" | "requests"; streamFilter: string | null; query: string;
}) {
  const data = await loadServiceDeskOverview(range);
  if (tab === "requests") {
    return <AllRequestsTable data={data.requestsTab} streamFilter={streamFilter} query={query} />;
  }

  const { streams, design, totals, urgent, workload, intake, intakeUnit, intakeMax, slaTrend, speed, topDepartments } = data;
  const intakeTotal = intake.reduce((s, d) => s + d.total, 0);

  return (
    <div className="space-y-4">
      {/* ---------- 1. ตอนนี้หนักแค่ไหน (สด — ไม่ผูกช่วงเวลาที่เลือก) ---------- */}
      <div className="stat-compact grid grid-cols-2 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="งานค้างทั้งหมด (ณ ตอนนี้)" value={`${totals.open}`} sub={`แจ้งเข้ามาวันนี้ ${totals.newToday} ใบ`} icon={Inbox} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="เกินกำหนด SLA (ณ ตอนนี้)" value={`${totals.overdue}`} sub={totals.overdue > 0 ? "ต้องจัดการก่อนงานอื่น" : "ไม่มีใบที่เลยกำหนด"} icon={AlarmClock} accent={totals.overdue > 0 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.emerald} />
        <StatTile label="ยังไม่มอบหมาย (ณ ตอนนี้)" value={`${totals.unassigned}`} sub={totals.unassigned > 0 ? "ยังไม่มีเจ้าของงาน" : "มีเจ้าของครบทุกใบ"} icon={UserPlus} accent={totals.unassigned > 0 ? STAT_TILE_ACCENTS.amber : STAT_TILE_ACCENTS.emerald} />
        <StatTile label={`ปิดงานแล้ว (${range.label})`} value={`${totals.finished}`} sub={`รับเข้ามา ${intakeTotal} ใบในช่วงนี้`} icon={CheckCircle2} accent={STAT_TILE_ACCENTS.violet} />
      </div>

      {/* ---------- 2. หนักที่ทีมไหน ---------- */}
      {streams.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title="ยังไม่มีประเภทคำร้องที่เปิดใช้งาน"
          description="เปิดใช้งานประเภทคำร้องได้ที่ ตั้งค่า → ประเภทคำร้อง"
          action={<Link href="/settings/service-desk?tab=streams" className="text-xs font-medium text-primary hover:underline">ไปที่หน้าตั้งค่า</Link>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-4">
          {streams.map((s) => <StreamCard key={s.code} stat={s} rangeLabel={range.label} />)}
          <DesignCard stat={design} rangeLabel={range.label} />
        </div>
      )}

      {/* ---------- 3. ต้องหยิบใบไหนก่อน + งานไหลเข้าเท่าไร ---------- */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <SectionCard
          className="xl:col-span-2"
          title="ต้องหยิบก่อน"
          icon={<Sparkles className="h-4 w-4 text-warm" />}
          actions={<span className="text-2xs text-muted-foreground">เกินกำหนด → ด่วนสูง → ค้างนานสุด · ณ ตอนนี้</span>}
          contentClassName="space-y-1.5"
        >
          {urgent.length === 0 ? (
            <EmptyState icon={<CheckCircle2 className="h-6 w-6 text-primary" />} title="ไม่มีงานค้างเลย" description="ทุกคำร้องถูกปิดหรือส่งต่อไปแล้ว" className="py-8" />
          ) : (
            urgent.map((r) => <UrgentItem key={r.id} row={r} />)
          )}
        </SectionCard>

        <div className="space-y-3">
          <SectionCard title="งานที่แจ้งเข้ามา" icon={<TrendingUp className="h-4 w-4 text-primary" />} actions={<span className="text-2xs text-muted-foreground">{range.label}</span>}>
            <IntakeChart intake={intake} unit={intakeUnit} max={intakeMax} total={intakeTotal} />
          </SectionCard>

          <SectionCard
            title="ความเร็วในการทำงาน"
            icon={<Timer className="h-4 w-4 text-warm" />}
            actions={<span className="text-2xs text-muted-foreground">เทียบกับช่วงก่อนหน้าที่ยาวเท่ากัน</span>}
            contentClassName="grid grid-cols-2 gap-3"
          >
            <SpeedCell label="ตอบรับเฉลี่ย" value={speed.respondMinutes} prev={speed.prevRespondMinutes} sample={speed.respondSample} prevSample={speed.prevRespondSample} />
            <SpeedCell label="ปิดงานเฉลี่ย" value={speed.resolveMinutes} prev={speed.prevResolveMinutes} sample={speed.resolveSample} prevSample={speed.prevResolveSample} />
          </SectionCard>
        </div>
      </div>

      {/* ---------- 4. ทำได้ตามเกณฑ์ไหม / ใครรับไหว / แผนกไหนแจ้งเยอะ ---------- */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <SectionCard
          className="xl:col-span-2"
          title="ทันตามกำหนด SLA รายเดือน"
          icon={<Gauge className="h-4 w-4 text-primary" />}
          actions={<span className="text-2xs text-muted-foreground">นับจากใบที่ปิดในเดือนนั้น · 6 เดือนล่าสุดเสมอ (ไม่ผูกกับตัวกรองช่วงเวลา)</span>}
        >
          <SlaTrend points={slaTrend} />
          {/* ตัวเลขนี้ดูแนวโน้มการทำงาน ไม่ใช่ตัวเลข KPI ที่ส่ง QMR (รวมทุก stream ปนกัน ใช้
              closedAt/convertedTicket ไม่ใช่ handedOffAt ผ่าน judge()/เป้า/การล็อกงวดของ KPI จริง) */}
          <p className="mt-2 text-2xs text-muted-foreground">
            ตัวเลขนี้ดูแนวโน้มการทำงาน ไม่ใช่ตัวเลข KPI ที่ส่ง QMR — ดูตัวเลขทางการที่{" "}
            <Link href="/kpi" className="text-primary underline-offset-4 hover:underline">ตัวชี้วัด KPI</Link>
          </p>
        </SectionCard>

        <div className="space-y-3">
          <SectionCard
            title="ภาระงานที่ถืออยู่"
            icon={<Users className="h-4 w-4 text-violet" />}
            actions={<span className="text-2xs text-muted-foreground">เฉพาะงานที่ยังไม่จบ · ณ ตอนนี้</span>}
            contentClassName="space-y-2.5"
          >
            {workload.length === 0 ? (
              <EmptyState icon={<Users className="h-6 w-6" />} title="ยังไม่มีใบไหนถูกมอบหมาย" className="py-6" />
            ) : (
              workload.map((w) => <WorkloadBar key={w.email} row={w} max={Math.max(...workload.map((x) => x.open))} />)
            )}
          </SectionCard>

          <SectionCard
            title="แผนกที่แจ้งมากที่สุด"
            icon={<Building2 className="h-4 w-4 text-primary" />}
            actions={<span className="text-2xs text-muted-foreground">{range.label}</span>}
            contentClassName="space-y-2.5"
          >
            {topDepartments.length === 0 ? (
              <EmptyState icon={<Building2 className="h-6 w-6" />} title="ยังไม่มีคำร้องในช่วงเวลานี้" className="py-6" />
            ) : (
              topDepartments.map((d) => <DepartmentBar key={d.name} row={d} max={topDepartments[0].count} />)
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

/** อายุงานแบบสั้น — เกิน 48 ชม. อ่านเป็นวันง่ายกว่า */
function fmtAge(hours: number): string {
  if (hours < 1) return "< 1 ชม.";
  if (hours < 48) return `${Math.floor(hours)} ชม.`;
  return `${Math.floor(hours / 24)} วัน`;
}

/**
 * การ์ดสรุปต่อประเภทคำร้อง — กดทั้งใบเพื่อไปบอร์ดจริง
 * แถบสัดส่วนบอก "งานค้างกองอยู่ขั้นไหน" ซึ่งเป็นคำถามที่ตัวเลขรวมตัวเดียวตอบไม่ได้
 * (ค้าง 12 ใบที่ยังไม่มีใครแตะ ต่างจากค้าง 12 ใบที่ส่งซ่อมไปแล้วโดยสิ้นเชิง)
 */
function StreamCard({ stat: s, rangeLabel }: { stat: StreamStat; rangeLabel: string }) {
  return (
    <Link
      href={s.href}
      aria-label={`เปิดบอร์ด${s.name} (ค้าง ${s.open} ใบ)`}
      className="surface surface-interactive group relative flex flex-col gap-3.5 p-5 transition-colors hover:border-primary/40"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-manrope text-base font-semibold text-foreground">{s.name}</h2>
          <p className="mt-0.5 text-2xs text-muted-foreground">
            แจ้งเข้าวันนี้ {s.newToday} · ปิดไปแล้ว {s.finished} ({rangeLabel})
          </p>
        </div>
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
      </div>

      <div className="flex items-end gap-2">
        <span className="font-manrope text-3xl font-bold leading-none tabular-nums text-foreground">{s.open}</span>
        <span className="pb-0.5 text-xs text-muted-foreground">ใบที่ยังไม่จบ</span>
      </div>

      {/* แถบสัดส่วนขั้นของงาน — สีอย่างเดียวไม่พอ จึงมีป้ายชื่อ+ตัวเลขกำกับใต้แถบเสมอ */}
      {s.open > 0 ? (
        <div className="space-y-2">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" role="img"
            aria-label={s.byStatus.map((x) => `${x.label} ${x.count}`).join(", ")}>
            {s.byStatus.map((x) => (
              <span key={x.key} className={cn("h-full", (ACCENT[x.accent] ?? ACCENT.neutral).bar)} style={{ width: `${(x.count / s.open) * 100}%` }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {s.byStatus.map((x) => (
              <span key={x.key} className="flex min-w-0 items-center gap-1 text-2xs text-muted-foreground">
                <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", (ACCENT[x.accent] ?? ACCENT.neutral).dot)} />
                <span className="truncate">{x.label}</span>
                <span className="font-semibold tabular-nums text-foreground">{x.count}</span>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border px-3 py-2.5 text-2xs text-muted-foreground">คิวว่าง — ไม่มีงานค้างในประเภทนี้</p>
      )}

      <div className="mt-auto grid grid-cols-3 gap-2 border-t border-border pt-3">
        <MiniStat label="เกินกำหนด" value={`${s.overdue}`} tone={s.overdue > 0 ? "text-destructive" : "text-muted-foreground"} />
        <MiniStat label="ยังไม่มอบหมาย" value={`${s.unassigned}`} tone={s.unassigned > 0 ? "text-warm" : "text-muted-foreground"} />
        <MiniStat label="ค้างนานสุด" value={s.oldestOpenHours === null ? "—" : fmtAge(s.oldestOpenHours)} tone="text-foreground" />
      </div>
    </Link>
  );
}

/** การ์ดงานกราฟิก (DesignRequest) — คนละชนิดจาก StreamCard โดยตั้งใจ (byStatus/ป้ายมาจาก
 *  DESIGN_STATUS_META คนละชุดจากกระดานซ่อม, MiniStat ช่องที่ 3 เป็น "ยังไม่ยืนยันวันส่ง" แทน
 *  "ยังไม่มอบหมาย" — ทีมกราฟิกตอนนี้มีคนเดียว มอบหมายไม่ใช่คอขวดจริง) */
function DesignCard({ stat: s, rangeLabel }: { stat: DesignStat; rangeLabel: string }) {
  return (
    <Link
      href={s.href}
      aria-label={`เปิดกระดานงานกราฟิก (ค้าง ${s.open} ใบ)`}
      className="surface surface-interactive group relative flex flex-col gap-3.5 p-5 transition-colors hover:border-primary/40"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 truncate font-manrope text-base font-semibold text-foreground">
            <Palette className="h-4 w-4 shrink-0 text-violet" aria-hidden />
            งานกราฟิก
          </h2>
          <p className="mt-0.5 text-2xs text-muted-foreground">
            แจ้งเข้าวันนี้ {s.newToday} · ส่งมอบไปแล้ว {s.finished} ({rangeLabel})
          </p>
        </div>
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
      </div>

      <div className="flex items-end gap-2">
        <span className="font-manrope text-3xl font-bold leading-none tabular-nums text-foreground">{s.open}</span>
        <span className="pb-0.5 text-xs text-muted-foreground">ใบที่ยังไม่จบ</span>
      </div>

      {s.open > 0 ? (
        <div className="space-y-2">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" role="img"
            aria-label={s.byStatus.map((x) => `${x.label} ${x.count}`).join(", ")}>
            {s.byStatus.map((x) => (
              <span key={x.key} className={cn("h-full", (ACCENT[x.accent] ?? ACCENT.neutral).bar)} style={{ width: `${(x.count / s.open) * 100}%` }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {s.byStatus.map((x) => (
              <span key={x.key} className="flex min-w-0 items-center gap-1 text-2xs text-muted-foreground">
                <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", (ACCENT[x.accent] ?? ACCENT.neutral).dot)} />
                <span className="truncate">{x.label}</span>
                <span className="font-semibold tabular-nums text-foreground">{x.count}</span>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border px-3 py-2.5 text-2xs text-muted-foreground">คิวว่าง — ไม่มีงานค้าง</p>
      )}

      <div className="mt-auto grid grid-cols-3 gap-2 border-t border-border pt-3">
        <MiniStat label="เกินกำหนด" value={`${s.overdue}`} tone={s.overdue > 0 ? "text-destructive" : "text-muted-foreground"} />
        <MiniStat label="ยังไม่ยืนยันวันส่ง" value={`${s.unconfirmed}`} tone={s.unconfirmed > 0 ? "text-warm" : "text-muted-foreground"} />
        <MiniStat label="ค้างนานสุด" value={s.oldestOpenHours === null ? "—" : fmtAge(s.oldestOpenHours)} tone="text-foreground" />
      </div>
    </Link>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-2xs text-muted-foreground">{label}</p>
      <p className={cn("truncate font-manrope text-sm font-bold tabular-nums", tone)}>{value}</p>
    </div>
  );
}

/** หนึ่งใบในคิว "ต้องหยิบก่อน" — กดแล้วไปหน้ารายละเอียดคำร้องใบนั้นตรง ๆ */
function UrgentItem({ row: r }: { row: UrgentRow }) {
  const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  const accent = ACCENT[r.streamAccent] ?? ACCENT.neutral;
  return (
    <Link
      href={`/repairs/requests/${r.id}`}
      className="group/item flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2.5 transition-colors hover:border-border hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <span aria-hidden className={cn("h-8 w-1 shrink-0 rounded-full", r.overdue ? "bg-destructive" : accent.bar)} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="font-mono text-2xs text-foreground" translate="no">{r.requestNo}</span>
          <Badge className={cn("shrink-0", pm.className)}>{pm.short}</Badge>
          {r.overdue && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-2xs font-medium text-destructive">
              <AlarmClock className="h-3 w-3" />เกินกำหนด
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-xs text-foreground">{r.description || "—"}</p>
        <p className="mt-0.5 truncate text-2xs text-muted-foreground">
          {r.streamName} · {r.reporterName}
          {r.departmentName ? ` · ${r.departmentName}` : ""} · {r.statusLabel} · ค้าง {fmtAge(r.ageHours)}
          {r.assigneeName ? ` · ${r.assigneeName}` : " · ยังไม่มอบหมาย"}
        </p>
      </div>
      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover/item:translate-x-0.5 group-hover/item:text-primary" />
    </Link>
  );
}

const INTAKE_UNIT_LABEL: Record<IntakeUnit, string> = { day: "วัน", week: "สัปดาห์", month: "เดือน" };

/**
 * กราฟแท่งงานเข้า — CSS ล้วน ไม่มี Recharts หน่วยแท่ง (วัน/สัปดาห์/เดือน) เปลี่ยนตามความยาวช่วงเวลาที่
 * เลือก (ดู pickIntakeUnit ใน service-desk-overview.ts) กันแท่งล้นจอเวลาเลือกช่วงยาว
 * ป้ายวันที่โชว์แค่หัว-ท้าย (คอลัมน์แคบอ่านไม่ออกถ้าใส่ทุกแท่ง) แต่ทุกแท่งมี title/aria-label เต็ม
 */
function IntakeChart({ intake, unit, max, total }: { intake: IntakePoint[]; unit: IntakeUnit; max: number; total: number }) {
  const avg = total / Math.max(1, intake.length);
  const unitLabel = INTAKE_UNIT_LABEL[unit];
  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline gap-2">
        <span className="font-manrope text-2xl font-bold leading-none tabular-nums text-foreground">{total}</span>
        <span className="text-2xs text-muted-foreground">ใบ · เฉลี่ย {avg.toFixed(1)} ใบ/{unitLabel}</span>
      </div>
      <div className="flex h-24 items-end gap-1" role="img" aria-label={`งานที่แจ้งเข้ามารายละ${unitLabel} ${intake.length} ช่วง`}>
        {intake.map((d) => (
          <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col justify-end"
            title={`${d.label}: ${d.total} ใบ`} aria-label={`${d.label} ${d.total} ใบ`}>
            <span
              className={cn("w-full rounded-t-sm", d.total > 0 ? "bg-primary/70" : "bg-muted")}
              style={{ height: d.total > 0 ? `${Math.max(6, (d.total / max) * 100)}%` : "2px" }}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between text-2xs text-muted-foreground">
        <span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" />{intake[0]?.label}</span>
        <span>{intake[intake.length - 1]?.label}</span>
      </div>
    </div>
  );
}

/** เวลาเฉลี่ยหนึ่งค่า + ทิศทางเทียบกับช่วงก่อนหน้า — เร็วขึ้น (ตัวเลขลดลง) = ดี ซ่อน %เทียบเมื่อกลุ่ม
 *  ตัวอย่างฝั่งใดฝั่งหนึ่งน้อยกว่า 5 ใบ (เช่น "วันนี้" เทียบ "เมื่อวาน" ได้ 1 vs 3 ใบ — %เปลี่ยนที่ได้
 *  ไม่มีความหมายทางสถิติ แสดง "จาก N ใบ" เฉย ๆ แทน) */
function SpeedCell({ label, value, prev, sample, prevSample }: {
  label: string; value: number | null; prev: number | null; sample: number; prevSample: number;
}) {
  const enoughSample = sample >= 5 && prevSample >= 5;
  const delta = enoughSample && value !== null && prev !== null && prev > 0 ? ((value - prev) / prev) * 100 : null;
  return (
    <div className="min-w-0 rounded-xl border border-border bg-background/40 p-3">
      <p className="truncate text-2xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-manrope text-lg font-bold leading-none tabular-nums text-foreground">
        {value === null ? "—" : fmtBusinessMinutes(value)}
      </p>
      <p className="mt-1.5 text-2xs text-muted-foreground">
        {sample === 0 ? "ไม่มีข้อมูลในช่วงนี้" : delta === null ? `จาก ${sample} ใบ` : (
          <span className={cn(Math.abs(delta) < 1 ? "text-muted-foreground" : delta < 0 ? "text-primary" : "text-destructive")}>
            {Math.abs(delta) < 1 ? "เท่าเดิม" : delta < 0 ? `เร็วขึ้น ${Math.abs(Math.round(delta))}%` : `ช้าลง ${Math.round(delta)}%`}
            <span className="text-muted-foreground"> · จาก {sample} ใบ</span>
          </span>
        )}
      </p>
    </div>
  );
}

/**
 * แนวโน้ม % ทันกำหนดรายเดือน — แท่งแนวตั้ง CSS ล้วน (คงที่ 6 เดือนย้อนหลังจากวันนี้เสมอ ไม่ผูกกับ
 * ตัวกรองช่วงเวลาของหน้า — ดูคอมเมนต์ที่ SlaTrendPoint ใน service-desk-overview.ts)
 * เดือนที่ไม่มีใบปิดเลยต้องขึ้น "—" ไม่ใช่ 0% (คนละเรื่องกัน: ไม่มีข้อมูล vs ทำไม่ทันทุกใบ)
 */
function SlaTrend({ points }: { points: SlaTrendPoint[] }) {
  const latest = [...points].reverse().find((p) => p.pct !== null);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-manrope text-2xl font-bold leading-none tabular-nums text-foreground">
          {latest?.pct != null ? `${latest.pct}%` : "—"}
        </span>
        <span className="text-2xs text-muted-foreground">
          {latest ? `${latest.label} · ปิดทันกำหนด ${latest.onTime} จาก ${latest.closed} ใบ` : "ยังไม่มีใบที่ปิดในช่วงนี้"}
        </span>
      </div>
      <div className="flex h-28 items-end gap-2" role="img"
        aria-label={`แนวโน้มทันกำหนด SLA รายเดือน: ${points.map((p) => `${p.label} ${p.pct === null ? "ไม่มีใบที่ปิด" : `${p.pct}%`}`).join(", ")}`}>
        {points.map((p) => (
          <div key={p.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            title={p.pct === null ? `${p.label}: ไม่มีใบที่ปิด` : `${p.label}: ทันกำหนด ${p.onTime}/${p.closed} ใบ (${p.pct}%)`}>
            <span className="text-2xs tabular-nums text-muted-foreground">{p.pct === null ? "—" : `${p.pct}%`}</span>
            <span
              aria-hidden
              className={cn("w-full rounded-t-md", p.pct === null ? "bg-muted" : p.pct >= 90 ? "bg-primary/70" : p.pct >= 70 ? "bg-warm/70" : "bg-destructive/70")}
              style={{ height: p.pct === null ? "3px" : `${Math.max(4, p.pct)}%` }}
            />
            <span className="w-full truncate text-center text-2xs text-muted-foreground">{p.label}</span>
          </div>
        ))}
      </div>
      <p className="text-2xs text-muted-foreground">เกณฑ์อ่านเร็ว: เขียว ≥ 90% · เหลือง 70–89% · แดงต่ำกว่า 70%</p>
    </div>
  );
}

/** ภาระงานรายคน — แท่งบอกสัดส่วนเทียบกับคนที่ถืองานมากที่สุด */
function WorkloadBar({ row: w, max }: { row: WorkloadRow; max: number }) {
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-xs text-foreground">{w.name}</span>
        <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
          {w.overdue > 0 && <span className="font-semibold text-destructive">เกินกำหนด {w.overdue} · </span>}
          {w.open} ใบ
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <span className={cn("block h-full rounded-full", w.overdue > 0 ? "bg-destructive/70" : "bg-primary/70")}
          style={{ width: `${(w.open / Math.max(1, max)) * 100}%` }} />
      </div>
    </div>
  );
}

/** แผนกที่แจ้งเข้ามามากที่สุด — แท่งเทียบกับแผนกอันดับหนึ่ง */
function DepartmentBar({ row: d, max }: { row: DepartmentLoad; max: number }) {
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-xs text-foreground">{d.name}</span>
        <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">{d.count} ใบ</span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-violet/70" style={{ width: `${(d.count / Math.max(1, max)) * 100}%` }} />
      </div>
    </div>
  );
}
