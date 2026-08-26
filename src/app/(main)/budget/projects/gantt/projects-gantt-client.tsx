"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, ChevronDown, GanttChartSquare, ListChecks, TrendingUp, AlertTriangle, Maximize2, Minimize2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { cn } from "@/lib/utils";
import { MONTHS_TH, WEEKS_PER_MONTH, SLOTS_PER_YEAR, currentSlot, slotLabel, planSlots } from "@/lib/utils/project-weeks";
import { projectProgress, portfolioProgress, varianceLabel, type ProjectProgress } from "@/lib/budget-project-progress";
import type { BudgetDocStatus, BudgetProjectStatus } from "@prisma/client";

/**
 * Gantt รวมทุกโครงการ+กิจกรรมของทั้งปี ที่ความละเอียดรายสัปดาห์
 *
 * ต่างจากตารางในหน้ารายละเอียดโครงการตรงที่นี่ **อ่านอย่างเดียว** — เป็นมุมมองผู้บริหารสำหรับกวาดตา
 * ว่าทั้งปีมีอะไรทับซ้อนกันบ้าง ใครช้า ไม่ใช่ที่สำหรับกรอกผลงาน (กรอกที่หน้าโครงการ)
 */

type GanttActivity = { id: number; name: string; startDate: string; targetDate: string; actualSlots: number[] };
type GanttProject = {
  id: number; name: string; team: string | null; picEmail: string | null;
  status: BudgetProjectStatus; docStatus: BudgetDocStatus;
  startDate: string; endDate: string; progress: number; issueCount: number;
  activities: GanttActivity[];
};

const accents = STAT_TILE_ACCENTS;
const CELL = "w-[14px] min-w-[14px]";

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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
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

      <Card className={cn("space-y-3 p-4", full && "fixed inset-0 z-40 overflow-auto rounded-none")}>
        {/* z-40 ไม่ใช่ z-50 โดยตั้งใจ — เหตุผลเดียวกับ ProjectWeekGrid: ต้องต่ำกว่า Dialog (z-50)
            แบบตายตัวด้วยกฎ ไม่ใช่ชนะแค่เพราะ mount ทีหลัง */}
        <div className="flex flex-wrap items-center justify-between gap-2">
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
          <div className="overflow-x-auto rounded-xl border border-border scroll-fade-x-right">
            {/* scroll-fade-x-right: บอกใบ้ว่าเลื่อนขวาดูเดือนอื่นได้ (เดิมล้นขอบเงียบ ๆ ไม่มีสัญญาณ —
                ใช้ตัวเฟดขอบเดียวเพราะคอลัมน์ "โครงการ / กิจกรรม" ซ้ายสุด sticky ค้างอยู่กับที่เสมอ) */}
            {/* border-separate เพื่อให้เส้นขอบติดไปกับคอลัมน์ชื่อที่ sticky (ดูเหตุผลใน project-week-grid.tsx) */}
            <table className="w-max border-separate border-spacing-0 text-2xs">
              <thead className={cn(full && "sticky top-0 z-30")}>
                <tr className={cn("bg-foreground/[0.03]", full && "bg-card")}>
                  <th scope="col" className="sticky left-0 z-20 w-[260px] min-w-[260px] border-b border-r border-border bg-card px-3 py-2 text-left font-semibold text-foreground">
                    โครงการ / กิจกรรม
                  </th>
                  <th scope="col" className={cn("border-b border-r border-border px-2 py-2 text-center font-medium text-muted-foreground", full && "bg-card")}>%</th>
                  {MONTHS_TH.map((m, i) => (
                    <th key={m} colSpan={WEEKS_PER_MONTH} scope="colgroup"
                      className={cn("border-b border-l border-border px-1 py-2 text-center font-medium text-muted-foreground", i % 2 === 1 && "bg-foreground/[0.02]", full && "bg-card")}>
                      {m}
                    </th>
                  ))}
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

        <p className="text-2xs text-muted-foreground">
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
          ทั้งหมด {projects.length} โครงการ · {activityCount} กิจกรรม · แถบเข้ม = แผน · แถบอ่อน = ผลจริง ·
          คอลัมน์แดง = สัปดาห์ปัจจุบัน · % = สัปดาห์ที่ทำจริง ÷ สัปดาห์ตามแผน
        </p>
      </Card>
    </div>
  );
}

function GanttRows({ project: p, progress, expanded, nowSlot, yearCe, onToggle }: {
  project: GanttProject; progress: ProjectProgress; expanded: boolean;
  nowSlot: number | null; yearCe: number; onToggle: () => void;
}) {
  const Chevron = expanded ? ChevronDown : ChevronRight;
  // ช่วงเวลาของตัวโครงการเอง — ใช้เฉพาะตอนยังไม่มีกิจกรรมย่อย
  const projectOwnSlots = useMemo(
    () => (progress.usesManual ? planSlots(p.startDate, p.endDate, yearCe).slots : []),
    [progress.usesManual, p.startDate, p.endDate, yearCe],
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
                {[p.team || p.picEmail, `${p.activities.length} กิจกรรม`, p.issueCount > 0 ? `⚠ ${p.issueCount} ปัญหา` : null]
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
            48 ช่อง ซึ่งอ่านเหมือนระบบพัง ทั้งที่ตัวโครงการมีวันเริ่ม-สิ้นสุดของตัวเองอยู่ วาดจากช่วงนั้นแทน */}
        <BarCells
          planSet={new Set(progress.usesManual ? projectOwnSlots : progress.activities.flatMap((a) => a.planSlots))}
          actualSet={new Set(progress.usesManual ? [] : progress.activities.flatMap((a) => a.actualSlots))}
          nowSlot={nowSlot} strong muted={progress.usesManual} />
      </tr>
      {expanded && p.activities.map((a) => {
        const ap = progress.activities.find((x) => x.id === a.id);
        return (
          <tr key={a.id}>
            <th scope="row" className="sticky left-0 z-10 border-r border-border bg-card py-1.5 pl-8 pr-2 text-left font-normal">
              <p className={cn("truncate text-2xs", ap?.needsReview ? "text-warm" : "text-muted-foreground")} title={ap?.reviewReason ?? undefined}>
                {ap?.needsReview && <AlertTriangle className="mr-1 inline h-3 w-3" aria-hidden />}
                {a.name}
              </p>
            </th>
            <td className="border-r border-border px-2 py-1.5 text-center align-top tabular-nums text-muted-foreground">{ap?.resultPct ?? 0}%</td>
            <BarCells planSet={new Set(ap?.planSlots ?? [])} actualSet={new Set(ap?.actualSlots ?? [])} nowSlot={nowSlot} />
          </tr>
        );
      })}
    </>
  );
}

function BarCells({ planSet, actualSet, nowSlot, strong, muted }: {
  planSet: Set<number>; actualSet: Set<number>; nowSlot: number | null; strong?: boolean;
  /** แถบจางสำหรับโครงการที่ยังไม่มีกิจกรรม — บอกช่วงเวลาได้ แต่ไม่ให้ดูเท่ากับแผนที่วางไว้จริง */
  muted?: boolean;
}) {
  return (
    <>
      {Array.from({ length: SLOTS_PER_YEAR }, (_, s) => {
        const plan = planSet.has(s);
        const actual = actualSet.has(s);
        return (
          // aria-hidden: อ่านอย่างเดียว/ตกแต่งสำหรับ screen reader — ตัวเลขที่มีความหมายจริง (%Result/
          // %Plan) มีคอลัมน์ "%" ข้าง ๆ เป็นข้อความอ่านได้อยู่แล้ว (ต่างจากตารางรายสัปดาห์ของ
          // ProjectWeekGrid ที่ปุ่มแต่ละช่องกดจริงจึงต้องมี aria-label เต็ม) — เดิมไม่ทำเครื่องหมาย
          // อะไรเลย screen reader จะเจอ 48 เซลล์ที่มีแค่ title (เมาส์อย่างเดียว) ไม่มีข้อความให้อ่าน
          // (audit เชิง a11y 2569-08-22)
          <td key={s} aria-hidden="true" className={cn(CELL, "border-l border-border/30 p-0", s === nowSlot && "bg-destructive/10")}>
            {(plan || actual) && (
              <span className="flex h-full flex-col justify-center gap-px py-1" title={slotLabel(s)}>
                <span className={cn("block h-1.5 rounded-sm", plan ? (muted ? "bg-muted-foreground/40" : strong ? "bg-primary" : "bg-primary/80") : "bg-transparent")} />
                <span className={cn("block h-1.5 rounded-sm", actual ? (plan ? "bg-primary/40" : "bg-warm") : "bg-transparent")} />
              </span>
            )}
          </td>
        );
      })}
    </>
  );
}
