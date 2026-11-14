"use client";

import { useMemo, useState } from "react";
import Link from "@/components/ui/link";
import { ChevronRight, ChevronDown, Maximize2, Minimize2, Flag } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";
import "@/components/budget/nx-budget-money.css";
import "@/components/budget/nx-budget-projects.css";
import "@/components/budget/nx-budget-projects-list.extra.css";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { NxBudgetPdf } from "@/components/budget/nx-budget-pdf";
import { FullscreenPortal } from "@/components/ui/fullscreen-portal";
import { MONTHS_TH, SLOTS_PER_YEAR, currentSlot, slotLabel, groupRuns, type WeekRun } from "@/lib/utils/project-weeks";
import { projectProgress, portfolioProgress, projectTimelineRuns, varianceLabel, type ProgressTone, type ProjectProgress } from "@/lib/budget-project-progress";
import { estimatedRuns } from "@/lib/budget/dashboard-view.pure";
import type { ReportSpec } from "@/lib/export/report-document";
import type { BudgetDocStatus, BudgetProjectStatus } from "@prisma/client";

/**
 * Gantt รวมทุกโครงการ+กิจกรรมของทั้งปี ที่ความละเอียดรายสัปดาห์ — ธีม nx แบบ A
 * (docs/mockups/budget-projects-nx-minimal.src.html ฟังก์ชัน gantt())
 *
 * ต่างจากตารางในหน้ารายละเอียดโครงการตรงที่นี่ **อ่านอย่างเดียว** — เป็นมุมมองผู้บริหารสำหรับกวาดตา
 * ว่าทั้งปีมีอะไรทับซ้อนกันบ้าง ใครช้า ไม่ใช่ที่สำหรับกรอกผลงาน (กรอกที่หน้าโครงการ)
 * ตัวเลขและแถบทุกอันมาจาก src/lib/budget-project-progress.ts ห้ามคำนวณซ้ำเองที่นี่
 */

type GanttActivity = { id: number; name: string; startDate: string; targetDate: string; actualSlots: number[]; isMilestone: boolean };
type GanttProject = {
  id: number; name: string; team: string | null; picEmail: string | null;
  status: BudgetProjectStatus; docStatus: BudgetDocStatus;
  startDate: string; endDate: string; progress: number; issueCount: number;
  activities: GanttActivity[];
};

const PER_PAGE_CHOICES = [15, 25, 50, "all"] as const;
const toneClass = (tone: ProgressTone) => (tone === "behind" ? "warn" : tone === "ahead" || tone === "on-track" ? "ok" : "");
const toneMark = (tone: ProgressTone) => (tone === "behind" ? "▼ " : tone === "ahead" ? "▲ " : "");

export function ProjectsGanttClient({ projects, yearCe, nowMs, pdfSpec, pdfName }: {
  projects: GanttProject[]; yearCe: number; nowMs: number;
  /** รายงานภาพรวมที่ server ประกอบไว้แล้ว — ปุ่ม PDF อยู่ในแถบควบคุมของการ์ด */
  pdfSpec: ReportSpec; pdfName: string;
}) {
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const nowSlot = useMemo(() => currentSlot(now, yearCe), [now, yearCe]);
  const nowMonth = nowSlot == null ? -1 : Math.floor(nowSlot / 4);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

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

  // ช่อง "ต้องตรวจสอบ" กดเพื่อดูเฉพาะโครงการที่มีกิจกรรมต้องตรวจสอบ — ไม่มีรายการแล้วตัวกรองปิดเอง
  const [reviewOnly, setReviewOnly] = useState(false);
  const onlyReview = reviewOnly && portfolio.needsReviewCount > 0;
  const listed = useMemo(() => (onlyReview ? rows.filter((r) => r.progress.needsReviewCount > 0) : rows), [rows, onlyReview]);

  const [perPage, setPerPage] = useState<number | "all">(15);
  const [page, setPage] = useState(1);
  const totalPages = perPage === "all" ? 1 : Math.max(1, Math.ceil(listed.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => (perPage === "all" ? listed : listed.slice((safePage - 1) * perPage, safePage * perPage)),
    [listed, perPage, safePage],
  );

  const [full, setFull] = useState(false);
  // โครงการที่ยังไม่มีกิจกรรมกางไม่ได้ จึงไม่นับว่า "ยังไม่กาง"
  const allOpen = pagedRows.length > 0 && pagedRows.every((r) => expandedIds[r.project.id] || r.project.activities.length === 0);

  function toggleAll() {
    setExpandedIds(allOpen ? {} : Object.fromEntries(pagedRows.map((r) => [r.project.id, true])));
  }

  const card = (
    <section className={`nx-card nxgt-card nx-still${full ? " fs" : ""}`}>
      <div className="nxgt-head">
        <h2>Gantt Chart — โครงการและกิจกรรม ปี {yearCe + 543}</h2>
        <div className="nxgt-ctl">
          {projects.length > 0 && (
            <>
              <span>แสดงต่อหน้า</span>
              <div className="nx-seg" role="group" aria-label="จำนวนโครงการต่อหน้า">
                {PER_PAGE_CHOICES.map((n) => (
                  <button key={String(n)} type="button" aria-pressed={perPage === n} onClick={() => { setPerPage(n); setPage(1); }}>
                    {n === "all" ? "ทั้งหมด" : n}
                  </button>
                ))}
              </div>
              <button type="button" className="nxbg-btn" onClick={toggleAll}>{allOpen ? "ย่อทั้งหมด" : "ขยายทั้งหมด"}</button>
              {/* ตอนเต็มจอปุ่มนี้ลอยมุมขวาบน (.nxgt-x) — ตารางยาวได้มาก (ทุกโครงการ+กิจกรรมพร้อมกันเมื่อเลือก
                  "ทั้งหมด") ถ้าไหลตามเนื้อหาจะเลื่อนหายไปกับตาเหมือนที่เคยเป็นกับ ProjectWeekGrid */}
              <button type="button" className={`nxbg-btn${full ? " nxgt-x" : ""}`} aria-pressed={full} onClick={() => setFull((v) => !v)}>
                {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
                {full ? "ออกจากเต็มจอ" : "ดูเต็มจอ"}
              </button>
            </>
          )}
          <NxBudgetPdf spec={pdfSpec} name={pdfName} label="รายงานภาพรวม (PDF)" />
        </div>
      </div>

      {projects.length === 0 ? (
        <p className="nxbg-empty">ยังไม่มีโครงการในปีงบนี้</p>
      ) : (
        <>
          {/* ตอนเต็มจอ กล่องนี้เป็นตัวเลื่อนทั้งสองแกนเอง (ดู .extra.css) หัวตารางที่ sticky จึงปักหมุดได้จริง */}
          <div className="nxgt-scroll" tabIndex={0} role="group" aria-label="ตาราง Gantt เลื่อนแนวนอนได้">
            <div className="nxgt-tbl" role="table" aria-label={`Gantt โครงการและกิจกรรม ปี ${yearCe + 543}`}>
              <div className="nxgt-r hd" role="row">
                <span role="columnheader">โครงการ / กิจกรรม</span>
                <span className="nxgt-pc" role="columnheader">% ผลจริง</span>
                <span className="nxgt-mo" role="columnheader" aria-label="ไทม์ไลน์ 12 เดือน">
                  {MONTHS_TH.map((m, i) => <span key={m} className={i === nowMonth ? "cur" : undefined}>{m}</span>)}
                </span>
              </div>
              {pagedRows.length === 0 ? (
                <p className="nxbg-empty">ไม่มีโครงการที่มีกิจกรรมต้องตรวจสอบ</p>
              ) : pagedRows.map(({ project: p, progress }) => (
                <GanttRows
                  key={p.id}
                  project={p}
                  progress={progress}
                  expanded={!!expandedIds[p.id]}
                  nowSlot={nowSlot}
                  yearCe={yearCe}
                  onToggle={() => setExpandedIds((s) => ({ ...s, [p.id]: !s[p.id] }))}
                />
              ))}
            </div>
          </div>
          <div className="nxgt-foot">
            <div className="nx-lgd" style={{ margin: 0 }}>
              <span><i className="nxbg-lg-p" />แถบบน = แผน</span>
              <span><i className="nxbg-lg-a" />แถบล่าง = ผลจริง</span>
              <span><i className="nxgt-lg-off" />ผลจริงนอกช่วงแผน</span>
              {nowSlot != null && <span><i className="nxbg-lg-t" />วันนี้</span>}
              <span className="nxbg-flag"><Flag aria-hidden />Milestone</span>
            </div>
            {perPage !== "all" && listed.length > perPage && (
              <span className="nxbg-pager" style={{ padding: 0 }}>
                <span>หน้า {safePage}/{totalPages}</span>
                <span>
                  <button type="button" className="nxbg-btn" aria-label="หน้าก่อนหน้า" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>ก่อนหน้า</button>
                  <button type="button" className="nxbg-btn" aria-label="หน้าถัดไป" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>ถัดไป</button>
                </span>
              </span>
            )}
          </div>
          <p className="nx-note" style={{ padding: "8px 22px 0" }}>
            ทั้งหมด {projects.length} โครงการ · {activityCount} กิจกรรม · % = สัปดาห์ที่ทำจริง ÷ สัปดาห์ตามแผน · หน้านี้อ่านอย่างเดียว กดชื่อโครงการเพื่อเข้าไปติ๊กผลจริง
          </p>
        </>
      )}
    </section>
  );

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter">
          <div className="nxpl-strip">
            <div className="nxbg-cell">
              <span>โครงการทั้งหมด</span><b>{projects.length}</b><small>กิจกรรม {activityCount} รายการ</small>
            </div>
            <div className="nxbg-cell">
              <span>ภาพรวมทั้งหมด (ถ่วงตามสัปดาห์)</span><b>{portfolio.weightedResultPct}%</b>
              <small>ทำจริง {portfolio.totalActual} จาก {portfolio.totalPlanned} สัปดาห์ตามแผน</small>
            </div>
            <div className="nxbg-cell">
              <span>เทียบแผน ณ วันนี้</span><b>แผน {portfolio.weightedPlanPct}%</b>
              <small>
                <span className={`nxbg-tone ${toneClass(portfolio.weightedTone)}`}>{toneMark(portfolio.weightedTone)}{varianceLabel(portfolio.weightedTone, portfolio.weightedVariancePct)}</span>
              </small>
            </div>
            <button
              type="button"
              className={`nxbg-cell${portfolio.needsReviewCount ? "" : " z"}`}
              aria-pressed={onlyReview}
              onClick={() => { setReviewOnly((v) => !v); setPage(1); }}
            >
              <span>{portfolio.needsReviewCount > 0 && <i className="s-late" />}ต้องตรวจสอบ</span>
              <b>{portfolio.needsReviewCount}</b>
              <small>{portfolio.needsReviewCount > 0 ? "กิจกรรมที่ผลจริงไม่ตรงแผน · กดเพื่อดูเฉพาะโครงการเหล่านี้" : "ไม่มีรายการค้าง"}</small>
            </button>
          </div>

          {/* เต็มจอ: ต้องห่อด้วย <FullscreenPortal> (ดูคอมเมนต์ในไฟล์นั้น) — (main)/layout.tsx สร้าง stacking context
              ของตัวเอง ทำให้ fixed ข้างในสู้กับ sidebar นอกทรีไม่ได้เลยไม่ว่า z เท่าไร · z-40 ไม่ใช่ z-50 โดยตั้งใจ
              ต้องต่ำกว่า Dialog (z-50) แบบตายตัวด้วยกฎ ไม่ใช่ชนะแค่เพราะ mount ทีหลัง

              พอออกไปอยู่ที่ document.body ก็หลุดจาก .nasx/.nxbg ไปด้วย จึงห่อชุดเดิมซ้ำ (ฟอนต์ + token + container
              query) · กรอบเต็มจออยู่ที่ .nasx ตัวนอก ไม่ใช่ที่การ์ด: .nxbg เป็น container (layout containment)
              ซึ่งเป็นกรอบอ้างอิงของ position: fixed ข้างใน — ถ้า .nxbg ไม่สูงเท่าจอ การ์ด .fs จะสูง 0 */}
          {full ? (
            <FullscreenPortal active>
              <div className={`${nxFontVars} nasx`} style={{ position: "fixed", inset: 0, zIndex: 40, padding: 0 }}>
                <div className="nxbg" style={{ height: "100%" }}>{card}</div>
              </div>
            </FullscreenPortal>
          ) : card}
        </div>
      </div>
    </div>
  );
}

function runStyle(r: WeekRun) {
  return { left: `${(r.start / SLOTS_PER_YEAR) * 100}%`, width: `${((r.end - r.start + 1) / SLOTS_PER_YEAR) * 100}%` };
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
  const owner = p.team || p.picEmail;
  return (
    <>
      <div className="nxgt-r" role="row">
        <span role="rowheader">
          <button type="button" className="nxbg-ib" onClick={onToggle} disabled={p.activities.length === 0}
            aria-expanded={expanded} aria-label={`${expanded ? "ย่อ" : "ขยาย"}กิจกรรมของ ${p.name}`}>
            <Chevron aria-hidden />
          </button>
          <span className="nxgt-nm">
            <b><Link href={`/budget/projects/${p.id}`}>{p.name}</Link></b>
            <small>
              {owner && <span>{owner}</span>}
              <span>{p.activities.length} กิจกรรม</span>
              {p.issueCount > 0 && <span className="nxbg-warn">ปัญหา {p.issueCount} เรื่อง</span>}
              {milestoneSlots.length > 0 && <span className="nxbg-flag"><Flag aria-hidden />{milestoneSlots.length} milestone</span>}
              {progress.usesManual && <span>กรอก % เอง</span>}
            </small>
          </span>
        </span>
        <span className="nxgt-pc" role="cell">
          <b>{progress.resultPct}%</b>
          <small>แผน {progress.planPct}%</small>
        </span>
        {/* โครงการที่ยังไม่มีกิจกรรม (usesManual) ไม่มี planSlots ให้วาด — ถ้าปล่อยว่างจะเห็นเป็นแถวเปล่า
            ซึ่งอ่านเหมือนระบบพัง ทั้งที่ตัวโครงการมีวันเริ่ม-สิ้นสุดของตัวเองอยู่ วาดแผนจากช่วงนั้น และวาดผลจริง
            เป็นแถบลายตาม % ที่กรอกมือ (ประมาณ ไม่ใช่สัปดาห์ที่ติ๊กจริง) */}
        <TimelineTrack
          planRuns={timeline.planRuns}
          actualRuns={progress.usesManual ? estimatedRuns(timeline.planRuns, progress.resultPct) : timeline.actualRuns}
          estimated={progress.usesManual}
          nowSlot={nowSlot}
          milestoneSlots={milestoneSlots}
        />
      </div>
      {expanded && p.activities.map((a) => {
        const ap = progress.activities.find((x) => x.id === a.id);
        const planSlots = ap?.planSlots ?? [];
        const planned = new Set(planSlots);
        const actual = ap?.actualSlots ?? [];
        const activityMilestoneSlots = a.isMilestone && planSlots.length > 0 ? [Math.max(...planSlots)] : [];
        return (
          <div key={a.id} className="nxgt-r act" role="row">
            <span role="rowheader">
              <span className={`nxgt-nm${ap?.needsReview ? " rev" : ""}`}>
                <b>{a.name}</b>
                <small>
                  {a.isMilestone && <span className="nxbg-flag"><Flag aria-hidden />Milestone</span>}
                  {/* เหตุผลที่ต้องตรวจสอบ — เดิมอยู่ใน tooltip อย่างเดียว บนจอสัมผัสอ่านไม่ได้ */}
                  {ap?.needsReview && ap.reviewReason && <span className="nxbg-warn">{ap.reviewReason}</span>}
                </small>
              </span>
            </span>
            <span className="nxgt-pc" role="cell"><b>{ap?.resultPct ?? 0}%</b></span>
            <TimelineTrack
              planRuns={groupRuns(planSlots)}
              actualRuns={groupRuns(actual.filter((s) => planned.has(s)))}
              offPlanRuns={groupRuns(actual.filter((s) => !planned.has(s)))}
              nowSlot={nowSlot}
              milestoneSlots={activityMilestoneSlots}
            />
          </div>
        );
      })}
    </>
  );
}

/**
 * แกน 48 สัปดาห์ของ 1 แถว — แถบบน = แผน · แถบล่าง = ผลจริง วางด้วยตำแหน่ง % ตามสัดส่วน 48 สัปดาห์
 * จึงยืดตามพื้นที่ที่มีจริง (ความสูงของแถบแถวโครงการ/แถวกิจกรรมต่างกันด้วย CSS .nxgt-r.act)
 */
function TimelineTrack({ planRuns, actualRuns, offPlanRuns, estimated, nowSlot, milestoneSlots }: {
  planRuns: WeekRun[]; actualRuns: WeekRun[];
  /** ผลจริงที่ติ๊กไว้นอกช่วงแผน — วาดเป็นลายให้เห็นว่าต่างจากผลจริงในแผน */
  offPlanRuns?: WeekRun[];
  /** ผลจริงเป็นค่าประมาณจาก % ที่กรอกมือ (โครงการที่ยังไม่มีกิจกรรม) */
  estimated?: boolean;
  nowSlot: number | null;
  /** ช่องสัปดาห์ที่มี Milestone ปักไว้ (ปลายแผนของกิจกรรมที่ติ๊ก "เป็น Milestone") — วางธงที่ขอบขวา
   *  ของช่องนั้น ตำแหน่งเดียวกับที่ project-week-grid.tsx ใช้ในหน้ารายละเอียดโครงการ */
  milestoneSlots?: number[];
}) {
  return (
    // aria-hidden: อ่านอย่างเดียว/ตกแต่งสำหรับ screen reader — ตัวเลขที่มีความหมายจริง (%Result/%Plan)
    // มีคอลัมน์ "% ผลจริง" ข้าง ๆ เป็นข้อความอ่านได้อยู่แล้ว (audit เชิง a11y 2569-08-22 — ข้อสรุปเดิมยังใช้ได้)
    <span className="nxgt-tr" aria-hidden="true">
      <span className="nxbg-gr p">
        {planRuns.map((r) => <i key={r.start} title={`แผน: ${slotLabel(r.start)} – ${slotLabel(r.end)}`} style={runStyle(r)} />)}
      </span>
      <span className="nxbg-gr a">
        {actualRuns.map((r) => (
          <i key={r.start} className={estimated ? "est" : undefined}
            title={`${estimated ? "ผลจริง (ประมาณจาก % ที่กรอก)" : "ผลจริง"}: ${slotLabel(r.start)} – ${slotLabel(r.end)}`} style={runStyle(r)} />
        ))}
        {offPlanRuns?.map((r) => (
          <i key={`o${r.start}`} className="off" title={`ผลจริงนอกช่วงแผน: ${slotLabel(r.start)} – ${slotLabel(r.end)}`} style={runStyle(r)} />
        ))}
      </span>
      {nowSlot != null && <i className="nxbg-td" style={{ left: `${((nowSlot + 0.5) / SLOTS_PER_YEAR) * 100}%` }} />}
      {milestoneSlots?.map((s, i) => (
        <i key={i} className="nxgt-ms" title={`Milestone · ${slotLabel(s)}`} style={{ left: `${((s + 1) / SLOTS_PER_YEAR) * 100}%` }} />
      ))}
    </span>
  );
}
