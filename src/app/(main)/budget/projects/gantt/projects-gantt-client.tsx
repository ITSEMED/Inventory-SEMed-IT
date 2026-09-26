"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, ChevronDown, GanttChartSquare, ListChecks, TrendingUp, AlertTriangle, Maximize2, Minimize2, Flag } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { FullscreenPortal } from "@/components/ui/fullscreen-portal";
import { cn } from "@/lib/utils";
import { MONTHS_TH, SLOTS_PER_YEAR, currentSlot, slotLabel, groupRuns, type WeekRun } from "@/lib/utils/project-weeks";
import { projectProgress, portfolioProgress, projectTimelineRuns, varianceLabel, type ProjectProgress } from "@/lib/budget-project-progress";
import type { BudgetDocStatus, BudgetProjectStatus } from "@prisma/client";

/**
 * Gantt รวมทุกโครงการ+กิจกรรมของทั้งปี ที่ความละเอียดรายสัปดาห์
 *
 * ต่างจากตารางในหน้ารายละเอียดโครงการตรงที่นี่ **อ่านอย่างเดียว** — เป็นมุมมองผู้บริหารสำหรับกวาดตา
 * ว่าทั้งปีมีอะไรทับซ้อนกันบ้าง ใครช้า ไม่ใช่ที่สำหรับกรอกผลงาน (กรอกที่หน้าโครงการ)
 */

type GanttActivity = { id: number; name: string; startDate: string; targetDate: string; actualSlots: number[]; isMilestone: boolean };
type GanttProject = {
  id: number; name: string; team: string | null; picEmail: string | null;
  status: BudgetProjectStatus; docStatus: BudgetDocStatus;
  startDate: string; endDate: string; progress: number; issueCount: number;
  activities: GanttActivity[];
};

const accents = STAT_TILE_ACCENTS;

export function ProjectsGanttClient({ projects, yearCe, nowMs }: { projects: GanttProject[]; yearCe: number; nowMs: number }) {
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const nowSlot = useMemo(() => currentSlot(now, yearCe), [now, yearCe]);
  const [open, setOpen] = useState<Record<number, boolean>>({});

  const rows = useMemo(() => projects.map((p) => ({
    project: p,
    progress: projectProgress({
      startDate: p.startDate, endDate: p.endDate, manualProgress: p.progress,
      activities: p.activities.map((a) => ({ id: a.id, name: a.name, startDate: a.startDate, targetDate: a.targetDate, actualSlots: a.actualSlots })),
      yearCe, now,
    }),
  })), [projects, yearCe, now]);

  // สถิติด้านบนคิดจาก "ทุกโครงการ" เสมอ ไม่ใช่เฉพาะหน้าที่กำลังดู — ไม่งั้นตัวเลขภาพรวมจะเปลี่ยนไปมา
  // ตามการเลือกจำนวนแถวต่อหน้า ซึ่งไม่มีความหมายอะไรเลย
  const portfolio = useMemo(() => portfolioProgress(rows.map((r) => r.progress)), [rows]);
  const activityCount = projects.reduce((s, p) => s + p.activities.length, 0);

  const [perPage, setPerPage] = useState<number | "all">(15);
  const [page, setPage] = useState(1);
  const totalPages = perPage === "all" ? 1 : Math.max(1, Math.ceil(rows.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => (perPage === "all" ? rows : rows.slice((safePage - 1) * perPage, safePage * perPage)),
    [rows, perPage, safePage],
  );
  useEffect(() => { setPage(1); }, [perPage]);

  const [full, setFull] = useState(false);
  const allOpen = pagedRows.length > 0 && pagedRows.every((r) => open[r.project.id]);

  function toggleAll() {
    setOpen(allOpen ? {} : Object.fromEntries(pagedRows.map((r) => [r.project.id, true])));
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="โครงการทั้งหมด" value={String(projects.length)} sub={`กิจกรรม ${activityCount} รายการ`} icon={GanttChartSquare} accent={accents.primary} />
        <StatTile
          label="ภาพรวมทั้งหมด"
          value={`${portfolio.weightedResultPct}%`}
          sub={`ทำจริง ${portfolio.totalActual} จาก ${portfolio.totalPlanned} สัปดาห์ตามแผน`}
          icon={TrendingUp}
          accent={accents.emerald}
        />
        <StatTile
          label="เทียบแผน ณ วันนี้"
          value={`แผน ${portfolio.weightedPlanPct}%`}
          sub={varianceLabel(portfolio.weightedTone, portfolio.weightedVariancePct)}
          icon={ListChecks}
          accent={portfolio.weightedTone === "behind" ? accents.amber : accents.violet}
        />
        <StatTile
          label="ต้องตรวจสอบ"
          value={String(portfolio.needsReviewCount)}
          sub={portfolio.needsReviewCount > 0 ? "กิจกรรมที่ผลจริงไม่ตรงแผน" : "ไม่มีรายการค้าง"}
          icon={AlertTriangle}
          accent={portfolio.needsReviewCount > 0 ? accents.amber : accents.emerald}
        />
      </div>

      <FullscreenPortal active={full}>
      <Card className={cn("space-y-3 p-4", full && "fixed inset-0 z-40 flex flex-col overflow-hidden rounded-none bg-background")}>
        {/* z-40 ไม่ใช่ z-50 โดยตั้งใจ — เหตุผลเดียวกับ ProjectWeekGrid: ต้องต่ำกว่า Dialog (z-50)
            แบบตายตัวด้วยกฎ ไม่ใช่ชนะแค่เพราะ mount ทีหลัง

            ต้องห่อด้วย <FullscreenPortal> ด้วย (ดูคอมเมนต์ในไฟล์นั้น) — ไม่งั้นต่อให้ z-index สูง
            แค่ไหน sidebar (z-40 เหมือนกัน แต่ผูกกับ stacking context อื่น) ก็ยังทับอยู่ครึ่งจอเสมอ
            เพราะ (main)/layout.tsx ห่อเนื้อหาทุกหน้าด้วย div ที่มี position:relative + z-index ซึ่ง
            สร้าง stacking context ใหม่ ทำให้ fixed ข้างในสู้กับ sidebar นอกทรีไม่ได้เลยไม่ว่า z เท่าไร
            bg-background: Card ใช้คลาส .surface ซึ่งโปร่งแสงตั้งใจ (การ์ดทั่วไปวางซ้อนพื้นหลังได้)
            แต่พอกลายเป็น fixed inset-0 เต็มจอ ความโปร่งนั้นทำให้เนื้อหาข้างหลัง (topbar/sidebar/
            การ์ดสรุป) แสดงทะลุปนกันยุ่งเหยิงมองไม่ออกว่าอันไหนคืออันไหน — ของเดิมไม่เคยใส่จุดนี้เลย
            (ProjectWeekGrid ใส่ไว้ตั้งแต่แรกจึงไม่เจอปัญหาเดียวกัน) ผู้ใช้แจ้งว่าตาราง "โชว์ได้ไม่สุด"
            ตอนกดเต็มจอ — นี่คือสาเหตุจริง ไม่ใช่แค่ตารางกว้างเกิน

            flex flex-col overflow-hidden (แทน overflow-auto เดิม): บั๊กจริงรอบสอง — Card เดิม scroll
            เองทั้งก้อน (overflow-auto) ในขณะที่ตารางอยู่ในลูก <div overflow-x-auto> อีกชั้น ตาม
            สเปก CSS ถ้า overflow-x ไม่ใช่ visible เบราว์เซอร์จะบังคับ overflow-y ของ div นั้นเป็น
            "auto" ไปด้วยเสมอ (แม้ไม่ได้ตั้งเอง) ทำให้ div ลูกกลายเป็น scroll container ของตัวเอง —
            thead ที่ sticky top-0 จึงอ้างอิงกับ div ลูกนั้น (ซึ่งไม่เคย scroll จริงเพราะไม่ได้จำกัด
            ความสูงไว้) แทนที่จะอ้างอิงกับ Card ที่ scroll จริง ผลคือหัวตารางไม่ปักหมุดเลย เลื่อนหายไป
            พร้อมเนื้อหาทันทีที่ scroll ลง (ยืนยันด้วย repro ภายนอกแล้วว่า pattern นี้ทำให้ sticky ใช้
            งานไม่ได้จริง) แก้โดยให้ div ลูก (บรรทัดล่าง) เป็นตัว scroll จริงเองแทน (flex-1 min-h-0
            overflow-y-auto คู่กับ overflow-x-auto เดิม) ส่วน Card แค่ประกอบเป็นกรอบเต็มจอ (flex-col)
            ไม่ scroll เอง — แถบหัว/ท้ายด้านนอกเลย shrink-0 ไม่ให้ยุบเมื่อพื้นที่ไม่พอ */}
        <div className={cn("flex flex-wrap items-center justify-between gap-2", full && "shrink-0")}>
          <h3 className="text-sm font-semibold text-foreground">Gantt Chart — โครงการและกิจกรรม ปี {yearCe + 543}</h3>
          {projects.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xs text-muted-foreground">แสดงต่อหน้า</span>
              {([15, 25, 50, "all"] as const).map((n) => (
                <button
                  key={String(n)}
                  type="button"
                  onClick={() => setPerPage(n)}
                  aria-pressed={perPage === n}
                  className={cn(
                    "rounded-lg border px-2 py-1 text-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    perPage === n ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {n === "all" ? "ทั้งหมด" : n}
                </button>
              ))}
              <Button size="sm" variant="outline" onClick={toggleAll}>{allOpen ? "ย่อทั้งหมด" : "ขยายทั้งหมด"}</Button>
              <button
                type="button"
                onClick={() => setFull((v) => !v)}
                aria-pressed={full}
                // fixed แทนที่จะไหลตามเนื้อหาตอนเต็มจอ — ตารางนี้ยาวได้มาก (ทุกโครงการ+กิจกรรมพร้อมกัน
                // เมื่อเลือก "ทั้งหมด") เดิมปุ่มเลื่อนหายไปกับตาเหมือนกันกับ ProjectWeekGrid
                //
                // h-11 sm:h-8 = เกณฑ์เป้ากดเดียวกับ <Button size="sm"> — เดิม py-1 เล็กกว่ามาตรฐาน
                // แตะ ≥44px ของแอปบนมือถือ (audit เชิง touch-target 2569-08-22)
                className={cn(
                  "inline-flex h-11 items-center gap-1.5 rounded-lg border border-border px-2.5 text-2xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:h-8",
                  full && "fixed right-6 top-6 z-40 bg-background shadow-md",
                )}
              >
                {full ? <Minimize2 className="h-3.5 w-3.5" aria-hidden /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden />}
                {full ? "ออกจากเต็มจอ" : "ดูเต็มจอ"}
              </button>
            </div>
          )}
        </div>

        {projects.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">ยังไม่มีโครงการในปีงบนี้</p>
        ) : (
          <div className={cn("overflow-x-auto rounded-xl border border-border scroll-fade-x-right", full && "min-h-0 flex-1 overflow-y-auto")}>
            {/* scroll-fade-x-right: บอกใบ้ว่าเลื่อนขวาดูต่อได้ — เหลือไว้เป็นเซฟตี้เน็ตสำหรับจอแคบมาก
                (มือถือ) เท่านั้น ปกติคอลัมน์ไทม์ไลน์ยืดเต็มพื้นที่ที่เหลือแล้วไม่ต้องเลื่อนอีกต่อไป
                (เดิมตารางกว้างตายตัว 48 ช่อง × 14px ≈ 970px+ บังคับเลื่อนแนวนอนแทบทุกจอ ผู้ใช้แจ้งว่า
                "โชว์ได้ไม่สุด" — สาเหตุจริงคือความกว้างคงที่ ไม่ใช่ตารางพัง) */}
            {/* border-separate เพื่อให้เส้นขอบติดไปกับคอลัมน์ชื่อที่ sticky (ดูเหตุผลใน project-week-grid.tsx) */}
            <table className="w-full min-w-[640px] border-separate border-spacing-0 text-2xs">
              <thead className={cn(full && "sticky top-0 z-30")}>
                <tr className={cn("bg-foreground/[0.03]", full && "bg-card")}>
                  <th scope="col" className="sticky left-0 z-20 w-[220px] min-w-[220px] border-b border-r border-border bg-card px-3 py-2 text-left font-semibold text-foreground">
                    โครงการ / กิจกรรม
                  </th>
                  <th scope="col" className={cn("w-14 border-b border-r border-border px-2 py-2 text-center font-medium text-muted-foreground", full && "bg-card")}>%</th>
                  <th scope="col" className={cn("border-b border-border px-3 py-2 font-medium text-muted-foreground", full && "bg-card")}>
                    <div className="relative">
                      <div className="grid grid-cols-12">
                        {MONTHS_TH.map((m, i) => (
                          <span key={m} className={cn("text-center", i > 0 && "border-l border-border/25")}>{m}</span>
                        ))}
                      </div>
                      {nowSlot != null && (
                        <span
                          className="pointer-events-none absolute -top-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-destructive/15 px-1.5 py-px text-[9px] font-semibold text-destructive"
                          style={{ left: `${((nowSlot + 0.5) / SLOTS_PER_YEAR) * 100}%` }}
                        >
                          วันนี้
                        </span>
                      )}
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pagedRows.map(({ project: p, progress }) => (
                  <GanttRows
                    key={p.id}
                    project={p}
                    progress={progress}
                    expanded={!!open[p.id]}
                    nowSlot={nowSlot}
                    yearCe={yearCe}
                    onToggle={() => setOpen((s) => ({ ...s, [p.id]: !s[p.id] }))}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className={cn("text-2xs text-muted-foreground", full && "shrink-0")}>
          {perPage !== "all" && rows.length > perPage && (
            <span className="mr-2 inline-flex items-center gap-1.5 align-middle">
              {/* ขนาด/aria-label ตามมาตรฐานปุ่มเพจของ <Pagination> ใน data-table.tsx (h-7 min-w-7) —
                  เดิมไม่มี aria-label เลย (glyph "‹"/"›" ล้วน) และเล็กกว่าปุ่มเพจมาตรฐานของแอป
                  (audit เชิง a11y/touch-target 2569-08-22) */}
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}
                aria-label="หน้าก่อนหน้า"
                className="flex h-7 min-w-7 items-center justify-center rounded-lg border border-border px-2 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">‹</button>
              <span className="tabular-nums">หน้า {safePage}/{totalPages}</span>
              <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}
                aria-label="หน้าถัดไป"
                className="flex h-7 min-w-7 items-center justify-center rounded-lg border border-border px-2 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">›</button>
              ·
            </span>
          )}
          ทั้งหมด {projects.length} โครงการ · {activityCount} กิจกรรม · แท่งบน = แผน · แท่งล่าง = ผลจริง ·
          เส้นแดง = วันนี้ · 🚩 = Milestone · % = สัปดาห์ที่ทำจริง ÷ สัปดาห์ตามแผน
        </p>
      </Card>
      </FullscreenPortal>
    </div>
  );
}

function GanttRows({ project: p, progress, expanded, nowSlot, yearCe, onToggle }: {
  project: GanttProject; progress: ProjectProgress; expanded: boolean;
  nowSlot: number | null; yearCe: number; onToggle: () => void;
}) {
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const timeline = useMemo(
    () => projectTimelineRuns({ startDate: p.startDate, endDate: p.endDate, progress, yearCe }),
    [p.startDate, p.endDate, progress, yearCe],
  );
  // ช่องสัปดาห์สุดท้ายของแผนกิจกรรมที่ติ๊ก "เป็น Milestone" ไว้ (มีได้หลายจุดต่อโครงการ) — ตำแหน่งเดียวกับ
  // ที่ /budget/projects/[id] ใช้ปักธง (Math.max ของ planSlots) เพื่อให้ Gantt รวมตรงกับหน้ารายละเอียด
  // โครงการเป๊ะ ไม่คำนวณตำแหน่งเอง (wayfinder #8 "Not yet specified" — Milestone ยังไม่โผล่บน Gantt รวม)
  const milestoneSlots = useMemo(
    () => p.activities
      .filter((a) => a.isMilestone)
      .map((a) => progress.activities.find((x) => x.id === a.id)?.planSlots ?? [])
      .filter((slots) => slots.length > 0)
      .map((slots) => Math.max(...slots)),
    [p.activities, progress.activities],
  );
  return (
    <>
      <tr className="bg-foreground/[0.02]">
        <th scope="row" className="sticky left-0 z-10 border-r border-border bg-card px-2 py-2 text-left font-normal">
          <div className="flex items-start gap-1">
            <button type="button" onClick={onToggle} disabled={p.activities.length === 0}
              aria-expanded={expanded} aria-label={`${expanded ? "ย่อ" : "ขยาย"}กิจกรรมของ ${p.name}`}
              className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-30">
              <Chevron className="h-3.5 w-3.5" aria-hidden />
            </button>
            <div className="min-w-0">
              <Link href={`/budget/projects/${p.id}`} className="block truncate text-xs font-semibold text-foreground hover:text-primary hover:underline">
                {p.name}
              </Link>
              <p className="truncate text-2xs text-muted-foreground">
                {[p.team || p.picEmail, `${p.activities.length} กิจกรรม`, p.issueCount > 0 ? `⚠ ${p.issueCount} ปัญหา` : null, milestoneSlots.length > 0 ? `🚩 ${milestoneSlots.length} milestone` : null]
                  .filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
        </th>
        <td className="border-r border-border px-2 py-2 text-center align-top">
          <span className="tabular-nums font-semibold text-foreground">{progress.resultPct}%</span>
          <span className="block text-2xs text-muted-foreground">แผน {progress.planPct}%</span>
        </td>
        {/* โครงการที่ยังไม่มีกิจกรรม (usesManual) ไม่มี planSlots ให้วาด — ถ้าปล่อยว่างจะเห็นเป็นแถวเปล่า
            ซึ่งอ่านเหมือนระบบพัง ทั้งที่ตัวโครงการมีวันเริ่ม-สิ้นสุดของตัวเองอยู่ วาดจากช่วงนั้นแทน */}
        <td className="px-3 py-2 align-middle">
          <TimelineTrack
            planRuns={timeline.planRuns}
            actualRuns={timeline.actualRuns}
            nowSlot={nowSlot} strong muted={progress.usesManual}
            milestoneSlots={milestoneSlots}
          />
        </td>
      </tr>
      {expanded && p.activities.map((a) => {
        const ap = progress.activities.find((x) => x.id === a.id);
        const planSlots = ap?.planSlots ?? [];
        const activityMilestoneSlots = a.isMilestone && planSlots.length > 0 ? [Math.max(...planSlots)] : [];
        return (
          <tr key={a.id}>
            <th scope="row" className="sticky left-0 z-10 border-r border-border bg-card py-1.5 pl-8 pr-2 text-left font-normal">
              <p className={cn("truncate text-2xs", ap?.needsReview ? "text-warm" : "text-muted-foreground")} title={ap?.reviewReason ?? undefined}>
                {ap?.needsReview && <AlertTriangle className="mr-1 inline h-3 w-3" aria-hidden />}
                {a.isMilestone && <Flag className="mr-1 inline h-3 w-3 text-violet" aria-hidden />}
                {a.name}
              </p>
            </th>
            <td className="border-r border-border px-2 py-1.5 text-center align-top tabular-nums text-muted-foreground">{ap?.resultPct ?? 0}%</td>
            <td className="px-3 py-1.5 align-middle">
              <TimelineTrack planRuns={groupRuns(planSlots)} actualRuns={groupRuns(ap?.actualSlots ?? [])} nowSlot={nowSlot} dense milestoneSlots={activityMilestoneSlots} />
            </td>
          </tr>
        );
      })}
    </>
  );
}

/**
 * แถบเวลาต่อเนื่อง (แทนที่ตาราง 48 ช่องเดิม) — แผน/ผลจริงวางด้วยตำแหน่ง % ตามสัดส่วน 48 สัปดาห์
 * แทนที่จะเป็นตารางที่กว้างคงที่ ทำให้ยืดตามพื้นที่ที่มีจริงและไม่ต้องเลื่อนแนวนอนอีกต่อไปในจอทั่วไป
 * (ต้นเหตุจริงของ "ตารางโชว์ได้ไม่สุด" คือความกว้างคงที่ 48×14px ของช่องเดิม ไม่ใช่บั๊กการคำนวณ)
 */
function TimelineTrack({ planRuns, actualRuns, nowSlot, strong, muted, dense, milestoneSlots }: {
  planRuns: WeekRun[]; actualRuns: WeekRun[]; nowSlot: number | null; strong?: boolean;
  /** แถบจางสำหรับโครงการที่ยังไม่มีกิจกรรม — บอกช่วงเวลาได้ แต่ไม่ให้ดูเท่ากับแผนที่วางไว้จริง */
  muted?: boolean;
  /** แถวกิจกรรมย่อย — บางกว่าแถวโครงการหลัก */
  dense?: boolean;
  /** ช่องสัปดาห์ที่มี Milestone ปักไว้ (ปลายแผนของกิจกรรมที่ติ๊ก "เป็น Milestone") — วางธงที่ขอบขวา
   *  ของช่องนั้น ตำแหน่งเดียวกับที่ project-week-grid.tsx ใช้ในหน้ารายละเอียดโครงการ */
  milestoneSlots?: number[];
}) {
  const pctOf = (start: number, endExclusive: number) => ({
    left: `${(start / SLOTS_PER_YEAR) * 100}%`,
    width: `${((endExclusive - start) / SLOTS_PER_YEAR) * 100}%`,
  });
  const trackH = dense ? "h-5" : "h-7";
  const barH = dense ? "h-1.5" : "h-2";
  const planTop = dense ? "top-0" : "top-0.5";
  const actualTop = dense ? "top-3" : "top-4";
  return (
    // aria-hidden: อ่านอย่างเดียว/ตกแต่งสำหรับ screen reader — ตัวเลขที่มีความหมายจริง (%Result/%Plan)
    // มีคอลัมน์ "%" ข้าง ๆ เป็นข้อความอ่านได้อยู่แล้ว (audit เชิง a11y 2569-08-22 — ข้อสรุปเดิมยังใช้ได้)
    <div aria-hidden="true" className={cn("relative w-full", trackH)}>
      {/* เส้นแบ่งเดือน 12 ช่อง เป็นพื้นหลังอ้างอิงตำแหน่งเท่านั้น ไม่ผูกกับข้อมูล */}
      <div className="pointer-events-none absolute inset-0 grid grid-cols-12">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className={cn(i > 0 && "border-l border-border/15")} />
        ))}
      </div>
      {nowSlot != null && (
        <div className="pointer-events-none absolute inset-y-0 w-px bg-destructive/50" style={{ left: `${((nowSlot + 0.5) / SLOTS_PER_YEAR) * 100}%` }} />
      )}
      {planRuns.map((r, i) => (
        <div
          key={`p${i}`}
          title={`แผน: ${slotLabel(r.start)} – ${slotLabel(r.end)}`}
          className={cn("absolute rounded-full", planTop, barH, muted ? "bg-muted-foreground/35" : strong ? "bg-primary/45" : "bg-primary/35")}
          style={pctOf(r.start, r.end + 1)}
        />
      ))}
      {actualRuns.map((r, i) => (
        <div
          key={`a${i}`}
          title={`ผลจริง: ${slotLabel(r.start)} – ${slotLabel(r.end)}`}
          className={cn("absolute rounded-full", actualTop, barH, strong ? "bg-primary" : "bg-warm")}
          style={pctOf(r.start, r.end + 1)}
        />
      ))}
      {milestoneSlots?.map((s, i) => (
        <span
          key={`m${i}`}
          title={`Milestone · ${slotLabel(s)}`}
          className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${((s + 1) / SLOTS_PER_YEAR) * 100}%` }}
        >
          <Flag className="h-3 w-3 text-violet" aria-hidden />
        </span>
      ))}
    </div>
  );
}
