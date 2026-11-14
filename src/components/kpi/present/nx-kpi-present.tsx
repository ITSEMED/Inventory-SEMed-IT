"use client";

import { Select } from "@/components/ui/select";
import * as React from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { ChevronLeft, ChevronRight, CircleHelp, Crosshair, ExternalLink, Filter, LayoutGrid, List, Maximize, Moon, Play, Sun, X } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/kpi/nx-kpi.css";
import "./nx-kpi-present.css";
import { FullscreenPortal } from "@/components/ui/fullscreen-portal";
import { KPI_STATUS_META } from "@/components/kpi/kpi-status";
import { Status } from "@/components/kpi/nx-kpi-parts";
import { getKpiPeriodRecords } from "@/lib/actions/kpi-records";
import type { KpiRecord, KpiStatus } from "@/lib/kpi/compute";
import {
  average, axisMax, buildSlides, chartPeriods, compareMetric, compareTypes, countStatus, deltaVsPrev, pctChange, pctText, donutArcs, emptyLabel, matchReq, REQ_FILTER_DIM, failStreak, formatMinutes, keepSlide, metricsInMonth, passRateByMonth, periodOf, rankBy, rulerMax, teamRequests, workload,
  type MetricCompare, type PresentMetric, type PresentRequest, type PresentSlide, type ReqFilter,
} from "@/lib/kpi/present-view.pure";
import { PresentChart, type PresentChartPoint } from "./present-chart";

type View = "value" | "parts" | "table";
type Range = "all" | 6 | 3;
type Overlay = null | { kind: "toc" } | { kind: "help" } | { kind: "records"; key: string } | { kind: "requests"; by: "d" | "w" | "t" | "p" | "s"; key: string; label: string };
type StatusFilter = "" | "pass" | "fail" | "empty";
/** กลุ่มของสไลด์ KPI เทียบเดือนก่อน — "na" รวมข้อที่ยังไม่มีค่าเดือนใดเดือนหนึ่งและข้อที่เพิ่งเริ่มใช้ */
type CmpGroup = "" | "better" | "worse" | "flat" | "na";
const cmpGroup = (k: MetricCompare["kind"]): CmpGroup => (k === "new" ? "na" : k);
const CMP_CHIPS: [CmpGroup, string][] = [["", "ทั้งหมด"], ["better", "ดีขึ้น"], ["worse", "แย่ลง"], ["flat", "เท่าเดิม"], ["na", "ยังเทียบไม่ได้"]];
const gapUnit = (u: PresentMetric["unit"]) => (u === "percent" ? " จุด" : u === "minutes" ? " นาที" : u === "hours" ? " ชม." : "");
const round1 = (v: number) => Math.round(v * 10) / 10;
/** ป้ายเป้าสั้นใต้ไม้บรรทัด — ตัวเลขล้วน (targetText เต็มอาจยาวเป็นประโยค เช่น "การสำรองข้อมูลที่สำเร็จ 100%" อยู่หัวการ์ดแล้ว) */
const targetNum = (m: PresentMetric) => `${m.targetValue}${m.unit === "percent" ? "%" : m.unit === "minutes" ? " นาที" : m.unit === "hours" ? " ชม." : ""}${m.yearTarget ? " /ปี" : ""}`;

const STATUS_CHIPS: [StatusFilter, string][] = [["", "ทั้งหมด"], ["pass", "ถึงเป้า"], ["fail", "ไม่ถึงเป้า"], ["empty", "ยังไม่มีผล"]];
const PRIORITIES = ["high", "medium", "low"] as const;
const LEGEND: KpiStatus[] = ["pass", "fail", "empty", "annual_target", "no_target", "future"];
const withGlyph = (s: KpiStatus) => `${KPI_STATUS_META[s].glyph ? `${KPI_STATUS_META[s].glyph} ` : ""}${KPI_STATUS_META[s].label}`;
/** ป้ายสถานะของตัวชี้วัดข้อหนึ่ง — สูตรอัตโนมัติที่ยังไม่มีผลขึ้น "ไม่มีข้อมูล" แทน "ยังไม่กรอก" (emptyLabel) */
const statusText = (m: { auto: boolean }, s: KpiStatus) => (s === "empty" ? `${KPI_STATUS_META.empty.glyph ? `${KPI_STATUS_META.empty.glyph} ` : ""}${emptyLabel(m.auto)}` : withGlyph(s));
/** ป้ายสรุปจำนวนของเดือน: ถึงเป้า · ไม่ถึงเป้า · ยังไม่กรอก (กรอกมือ) · ไม่มีข้อมูล (สูตรอัตโนมัติ) */
const countPills = (c: { pass: number; fail: number; empty: number; noData: number }, unit = "") =>
  ([["pass", KPI_STATUS_META.pass.label, c.pass], ["fail", KPI_STATUS_META.fail.label, c.fail], ["empty", emptyLabel(false), c.empty - c.noData], ["empty", emptyLabel(true), c.noData]] as const)
    .filter(([, , n]) => n > 0).map(([st, label, n]) => <Pill key={label} status={st}>{label} {n}{unit}</Pill>);
/** ชื่อทีมแบบสั้นสำหรับแถบตัวกรอง ("ฝ่ายสนับสนุน IT (IT Support)" → "ฝ่ายสนับสนุน IT") */
const subscribeNever = () => () => undefined;
const shortRole = (label: string) => label.replace(/\s*\(.*\)\s*$/, "");

/**
 * โหมดนำเสนอ KPI ประจำเดือน (/kpi/present) — แบบ A "ห้องประชุมทบทวนประจำเดือน" (docs/mockups/kpi-present.html)
 * ปก → สรุปเดือน → สถิติคำร้อง 5 หน้า (ข้อมูลประกอบ) → KPI ข้อละหน้า → ข้อที่ต้องติดตาม → ภาพรวมทั้งปี → ปิด
 * อ่านอย่างเดียว: ตัวเลข KPI ทุกตัวมาจาก loadKpiYear() ผ่าน page.tsx ไฟล์นี้ไม่ตัดสินผลเอง · ลำดับสไลด์และตัวเลขสรุปอยู่ที่ lib/kpi/present-view.pure.ts
 */
export function NxKpiPresent({ year, metrics, requests, initialMonth, maxMonth, inProgressMonth, initialKey, presenter, dateText, exitHref, monthNames, fontVars }: {
  year: number;
  metrics: PresentMetric[];
  requests: PresentRequest[];
  initialMonth: number;
  /** เดือนสุดท้ายที่เลือกได้ (เดือนปัจจุบันของปีนี้ หรือ 12 ของปีก่อน) */
  maxMonth: number;
  /** เดือนที่ยังไม่จบ (ปีปัจจุบันเท่านั้น) — คิดฝั่ง server ตามเวลาไทย */
  inProgressMonth: number | null;
  initialKey: string | null;
  presenter: string | null;
  dateText: string;
  exitHref: string;
  monthNames: { full: string[]; short: string[] };
  /** คลาสตัวแปรฟอนต์ของธีม nx — ชั้นเต็มจอถูก portal ออกนอกกล่องของหน้า จึงต้องใส่เอง */
  fontVars: string;
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const be = year + 543;
  const TF = (m: number) => monthNames.full[m - 1] ?? "";
  const TM = (m: number) => monthNames.short[m - 1] ?? "";

  // ชั้นเต็มจอ portal ไป document.body — วาดหลัง hydrate เท่านั้น (server กับ client รอบแรกต้องได้ผลเดียวกัน)
  const mounted = React.useSyncExternalStore(subscribeNever, () => true, () => false);
  const [month, setMonth] = React.useState(initialMonth);
  const [team, setTeam] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("");
  const [slideIndex, setSlideIndex] = React.useState(() => {
    const first = buildSlides({ metrics, requests, month: initialMonth, team: "", status: "" });
    const i = initialKey ? first.findIndex((s) => s.type === "kpi" && s.key === initialKey) : -1;
    return i >= 0 ? i : 0;
  });
  const [view, setView] = React.useState<View>("value");
  const [range, setRange] = React.useState<Range>("all");
  const [overlay, setOverlay] = React.useState<Overlay>(null);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [scope, setScope] = React.useState<"month" | "ytd">("month");
  /** ตัวกรองคำร้องที่ใช้ร่วมทุกสไลด์สถิติ — คลิกแท่ง/ชิ้นโดนัทเพื่อกรอง คลิกซ้ำหรือ ✕ เพื่อล้าง (แบบ: docs/mockups/kpi-present-donut.html) */
  const [xf, setXf] = React.useState<ReqFilter | null>(null);
  const [speedGroup, setSpeedGroup] = React.useState<"" | "it" | "prog">("");
  /** ชิ้นสรุปของสไลด์ "KPI เทียบเดือนก่อน" — กรองการ์ดตามการเปลี่ยนแปลง ("" = ทั้งหมด) */
  const [cmpFilter, setCmpFilter] = React.useState<CmpGroup>("");
  const [pointer, setPointer] = React.useState(false);
  const [bare, setBare] = React.useState(false);
  const stageRef = React.useRef<HTMLElement>(null);
  const dotRef = React.useRef<HTMLDivElement>(null);
  const touchX = React.useRef<number | null>(null);

  const slides = React.useMemo(() => buildSlides({ metrics, requests, month, team, status: statusFilter }), [metrics, requests, month, team, statusFilter]);
  const index = Math.max(0, Math.min(slides.length - 1, slideIndex));
  const slide = slides[index];
  const inMonth = metricsInMonth(metrics, month, team);
  const shown = inMonth.filter((m) => !statusFilter || periodOf(m, month)?.status === statusFilter);
  const counts = countStatus(inMonth, month);
  const judged = counts.pass + counts.fail;
  const inScope = (r: PresentRequest) => (scope === "ytd" ? r.month <= month : r.month === month);
  const baseTeamReqs = teamRequests(requests, team);
  const teamReqs = xf ? baseTeamReqs.filter((r) => matchReq(r, xf)) : baseTeamReqs;
  const scopeReqs = teamReqs.filter(inScope);
  // กราฟที่เป็นต้นทางของตัวกรองยังแสดงครบทุกแท่ง (เน้นแท่งที่เลือก) แบบ Power BI — กราฟอื่นนับเฉพาะที่กรอง
  const scopeFor = (by: ReqFilter["by"]) => (xf?.by === by ? baseTeamReqs.filter(inScope) : scopeReqs);
  const teamFor = (by: ReqFilter["by"]) => (xf?.by === by ? baseTeamReqs : teamReqs);
  const roles = [...new Map(metrics.map((m) => [m.role, m.roleLabel]))];
  const teamLabel = team ? roles.find((r) => r[0] === team)?.[1] ?? team : "";

  const go = React.useCallback((i: number) => {
    setSlideIndex(Math.max(0, i));
    setOverlay(null);
    setView("value");
    stageRef.current?.scrollTo({ top: 0 });
  }, []);
  /** เปลี่ยนตัวกรองแล้วอยู่ที่สไลด์เดิมถ้ายังมี */
  const refilter = (next: { month?: number; team?: string; status?: StatusFilter }) => {
    const m = next.month ?? month, t = next.team ?? team, s = next.status ?? statusFilter;
    if (m < 1 || m > maxMonth) return;
    const nextSlides = buildSlides({ metrics, requests, month: m, team: t, status: s });
    setMonth(m); setTeam(t); setStatusFilter(s);
    if (t !== team) setXf(null); // เปลี่ยนทีมแล้วค่าที่กรองไว้อาจไม่มีในทีมใหม่
    setSlideIndex(keepSlide(slide, nextSlides));
  };
  const openKpi = (key: string, atMonth?: number) => {
    const m = atMonth ?? month, s = atMonth != null ? "" : statusFilter;
    const nextSlides = buildSlides({ metrics, requests, month: m, team, status: s });
    const i = nextSlides.findIndex((x) => x.type === "kpi" && x.key === key);
    if (i < 0) return;
    setMonth(m); setStatusFilter(s); go(i);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  // ปุ่มลัด — รีโมตกดสไลด์ส่ง PageUp/PageDown · ใช้ ref ของสถานะล่าสุดเพื่อไม่ต้องผูก listener ใหม่ทุกครั้งที่ state เปลี่ยน
  const live = React.useRef({ index, count: slides.length, overlay, bare, month });
  const refilterRef = React.useRef(refilter);
  React.useEffect(() => {
    live.current = { index, count: slides.length, overlay, bare, month };
    refilterRef.current = refilter;
  });
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.matches?.("select, input, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
      const s = live.current, k = e.key;
      if (k === "Escape") {
        if (s.overlay) setOverlay(null);
        else if (s.bare) setBare(false);
        return;
      }
      if (s.overlay) return;
      if (k === "ArrowRight" || k === "PageDown" || (k === " " && !el?.matches?.("button, a"))) { e.preventDefault(); go(Math.min(s.count - 1, s.index + 1)); }
      else if (k === "ArrowLeft" || k === "PageUp") { e.preventDefault(); go(s.index - 1); }
      else if (k === "Home") go(0);
      else if (k === "End") go(s.count - 1);
      else if (k === "[") refilterRef.current({ month: s.month - 1 });
      else if (k === "]") refilterRef.current({ month: s.month + 1 });
      else if (k === "g" || k === "G") setOverlay({ kind: "toc" });
      else if (k === "?") setOverlay({ kind: "help" });
      else if (k === "f" || k === "F") toggleFullscreen();
      else if (k === "p" || k === "P") setPointer((v) => !v);
      else if (k === "h" || k === "H") setBare((v) => !v);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go]);

  React.useEffect(() => {
    if (!pointer) return;
    const move = (e: MouseEvent) => { if (dotRef.current) { dotRef.current.style.left = `${e.clientX}px`; dotRef.current.style.top = `${e.clientY}px`; } };
    document.addEventListener("mousemove", move);
    return () => document.removeEventListener("mousemove", move);
  }, [pointer]);

  // ───────── ชิ้นส่วนร่วม ─────────
  const chip = (value: StatusFilter, label: string) => {
    const n = value === "" ? inMonth.length : counts[value];
    return (
      <button key={value || "all"} type="button" className="nxpz-chip" data-s={value || "all"} aria-pressed={statusFilter === value} onClick={() => refilter({ status: statusFilter === value ? "" : value })}>
        <i />{label} <b>{n}</b>
      </button>
    );
  };
  const statusChips = STATUS_CHIPS.map(([v, l]) => chip(v, l));
  const scopeSeg = (
    <div className="nx-seg" role="group" aria-label="ช่วงข้อมูล">
      <button type="button" aria-pressed={scope === "month"} onClick={() => setScope("month")}>เฉพาะ {TM(month)}</button>
      <button type="button" aria-pressed={scope === "ytd"} onClick={() => setScope("ytd")}>สะสมถึง {TM(month)}</button>
    </div>
  );
  const firstReqMonth = teamReqs.length ? Math.min(...teamReqs.map((r) => r.month)) : month;
  const scopeText = scope === "ytd" && firstReqMonth < month ? `สะสม ${TM(firstReqMonth)}–${TM(month)} ${be}` : `${TF(month)} ${be}`;
  const statEye = (title: string, extra?: React.ReactNode) => (
    <div className="nxpz-kh">
      <div className="nxpz-eye"><span>{title}</span><span>{scopeText}</span>{teamLabel && <span>{shortRole(teamLabel)}</span>}<span>ข้อมูลประกอบ ไม่ใช่ค่า KPI</span></div>
      <div className="nxpz-chips">{xfPill}{extra}{scopeSeg}</div>
    </div>
  );
  const toggleXf = (by: ReqFilter["by"], key: string, label: string) => setXf((cur) => (cur && cur.by === by && cur.key === key ? null : { by, key, label }));
  // "ดูรายการ" ของตัวกรอง: ปริมาณงาน (s) นับเฉพาะเดือนที่เลือกเสมอ ที่เหลือตามปุ่มเฉพาะเดือน/สะสม
  const xfCount = xf ? (xf.by === "s" ? teamReqs.filter((r) => r.month === month).length : scopeReqs.length) : 0;
  const xfPill = xf && (
    <span className="nxpz-xf">
      กรองอยู่: <b>{REQ_FILTER_DIM[xf.by]} {xf.label}</b>
      <button type="button" onClick={() => setOverlay({ kind: "requests", by: xf.by, key: xf.key, label: `${REQ_FILTER_DIM[xf.by]} ${xf.label}` })}>ดูรายการ {xfCount} ใบ</button>
      <button type="button" className="x" aria-label={`ล้างตัวกรอง ${REQ_FILTER_DIM[xf.by]} ${xf.label}`} onClick={() => setXf(null)}><X aria-hidden="true" /></button>
    </span>
  );
  const hbars = (rows: [string, number][], by: ReqFilter["by"], labelOf?: (k: string) => string) => {
    const mx = Math.max(1, ...rows.map((r) => r[1]));
    if (!rows.length) return <p className="nxpz-empty">ไม่มีคำร้องในช่วงนี้</p>;
    const here = xf?.by === by;
    return (
      <div className={`nxpz-hb${here ? " has" : ""}`}>
        {rows.map(([k, n], i) => {
          const label = labelOf ? labelOf(k) : k;
          const on = here && xf!.key === k;
          return (
            <button key={k} type="button" aria-pressed={on} aria-label={`${label} ${n} ใบ — ${on ? "ล้างตัวกรอง" : "กรองทุกสไลด์สถิติ"}`} onClick={() => toggleXf(by, k, label)}>
              <span>{i + 1}</span><b>{label}</b><u><i style={{ width: `${(n / mx) * 100}%` }} /></u><em>{n}</em>
            </button>
          );
        })}
      </div>
    );
  };

  // ───────── สไลด์ ─────────
  const cover = () => (
    <div className="nxpz-slide nxpz-cover">
      <div className="nxpz-eye"><span>ใบบันทึก KPI (FM-MR-16-1)</span><span>ปี {be}</span></div>
      <h1><em>สรุปผลตัวชี้วัด KPI ประจำเดือน</em>{TF(month)} {be}</h1>
      <div className="nxpz-who">
        <span>{teamLabel || "ทุกทีม"}</span>
        {presenter && <span>นำเสนอโดย <b>{presenter}</b></span>}
        <span>{dateText}</span>
      </div>
      <div className="nxpz-glance">
        <Pill>{inMonth.length} ตัวชี้วัด</Pill>
        {countPills(counts)}
        {month === inProgressMonth && <Pill status="empty">เดือนนี้ยังไม่จบ ตัวเลขยังเปลี่ยนได้</Pill>}
      </div>
      <div className="nxpz-acts"><button type="button" className="nxr-btn pri" onClick={() => go(1)}><Play aria-hidden="true" />เริ่มนำเสนอ</button></div>
      <p className="nxpz-keys"><span><kbd>→</kbd> <kbd>Space</kbd> ถัดไป</span><span><kbd>←</kbd> ย้อนกลับ</span><span><kbd>G</kbd> สารบัญ</span><span><kbd>F</kbd> เต็มจอ</span><span><kbd>?</kbd> ปุ่มลัดทั้งหมด</span></p>
    </div>
  );

  const spark = (m: PresentMetric) => {
    const ps = m.periods.filter((p) => p.value != null && p.status !== "future");
    if (ps.length < 2) return null;
    const vs = ps.map((p) => p.value!), mx = Math.max(...vs, m.targetValue ?? 0) || 1, mn = Math.min(...vs, 0);
    const px = (i: number) => 4 + (88 * i) / (ps.length - 1), py = (v: number) => 26 - (22 * (v - mn)) / (mx - mn || 1);
    return (
      <svg className="nxpz-spark" viewBox="0 0 96 30" aria-hidden="true">
        <path d={vs.map((v, i) => `${i ? "L" : "M"}${px(i)} ${py(v)}`).join("")} />
        <circle cx={px(vs.length - 1)} cy={py(vs[vs.length - 1])} r={3} />
      </svg>
    );
  };
  const summary = () => (
    <div className="nxpz-slide">
      <div className="nxpz-eye"><span>สรุปเดือน</span><span>{TF(month)} {be}</span>{teamLabel && <span>{shortRole(teamLabel)}</span>}</div>
      <div className="nxpz-sum">
        <div className="nxpz-big">
          {/* โดนัทสถานะของเดือน (แบบ: docs/mockups/kpi-present-donut.html) — กลางวง = ถึงเป้า / ข้อที่ตัดสินผล ฐานเดียวกับกราฟทั้งปี
              คำอธิบายสีกดกรองการ์ดได้ (ยังไม่กรอก กับ ไม่มีข้อมูล ใช้ตัวกรอง "ยังไม่มีผล" ชุดเดียวกัน) */}
          {(() => {
            const parts = [
              { key: "pass", label: KPI_STATUS_META.pass.label, n: counts.pass, s: "pass", f: "pass" as StatusFilter },
              { key: "fail", label: KPI_STATUS_META.fail.label, n: counts.fail, s: "fail", f: "fail" as StatusFilter },
              { key: "empty", label: emptyLabel(false), n: counts.empty - counts.noData, s: "empty", f: "empty" as StatusFilter },
              { key: "nodata", label: emptyLabel(true), n: counts.noData, s: "unavailable", f: "empty" as StatusFilter },
            ].filter((x) => x.n > 0).map((x) => ({ ...x, on: !!statusFilter && statusFilter === x.f }));
            return parts.length ? (
              <div className="nxpz-dnw stack">
                <Donut parts={parts} dim={!!statusFilter} ariaLabel={parts.map((x) => `${x.label} ${x.n}`).join(" ")}
                  center={<><b>{judged ? counts.pass : "—"}{judged > 0 && <small>/{judged}</small>}</b><span>ถึงเป้า</span></>} />
                <DonutLegend parts={parts} label="กรองการ์ดตามสถานะ" onPick={(x) => refilter({ status: statusFilter === x.f ? "" : x.f })} />
              </div>
            ) : <span className="nxpz-num">—</span>;
          })()}
          <p className="nxpz-lead">{judged ? "ข้อที่ถึงเป้า จากข้อที่ตัดสินผลแล้วในเดือนนี้" : "เดือนนี้ยังไม่มีข้อที่ตัดสินผล"}{counts.empty - counts.noData > 0 && ` · ยังไม่กรอก ${counts.empty - counts.noData} ข้อ`}{counts.noData > 0 && ` · ไม่มีข้อมูลให้คำนวณ ${counts.noData} ข้อ`}</p>

        </div>
        <div className="nxpz-tiles">
          {shown.length ? (
            <div className="nxpz-grid">
              {shown.map((m) => {
                const p = periodOf(m, month)!;
                return (
                  <button key={m.key} type="button" className="nxpz-tile" data-s={p.status} onClick={() => openKpi(m.key)}>
                    <header><Code m={m} /><span><b>{m.name}</b><em>{shortRole(m.roleLabel)}</em></span></header>
                    <strong>{p.value == null ? "—" : p.valueText}</strong>
                    <small>เป้า {m.targetText ?? "—"}</small>
                    <footer><Pill status={p.status}>{statusText(m, p.status)}</Pill>{spark(m)}</footer>
                  </button>
                );
              })}
            </div>
          ) : <p className="nxpz-empty">ไม่มีตัวชี้วัดที่ตรงกับตัวกรองในเดือน{TF(month)}</p>}
        </div>
      </div>
    </div>
  );

  const kpiSlide = (m: PresentMetric) => {
    const p = periodOf(m, month)!;
    const ps = chartPeriods(m, month, range), multi = m.inputs.length > 1, streak = failStreak(m, month), d = deltaVsPrev(m, month);
    const views: [View, string][] = [["value", "ค่า KPI"], ...(multi ? [["parts", "ตัวเลขที่นำมาคิด"] as [View, string]] : []), ["table", "ตาราง"]];
    const v: View = views.some((x) => x[0] === view) ? view : "value";
    const pct = m.unit === "percent", target = m.yearTarget ? null : m.targetValue;
    const unitWord = m.unit === "percent" ? " จุด" : m.unit === "minutes" ? " นาที" : "";
    // เทียบเดือนก่อนแบบ B (docs/mockups/kpi-present-pctchange.src.html, ผู้ใช้เลือก 2569-11-06) — ค่า KPI ร้อยละบอกเป็น "จุด" ไม่ใส่ %
    const q = periodOf(m, month - 1);
    const dpc = d && m.unit !== "percent" ? pctChange(p.value, q?.value) : null;
    const noteRows = p.note ? ([["สาเหตุ / รายละเอียด", p.note.cause], ["แนวทางแก้ไข", p.note.fix], ["ผู้รับผิดชอบ", p.note.owner], ["กำหนดเสร็จ", p.note.due], ["หมายเหตุ", p.note.remark]] as const).filter((r) => r[1]) : [];
    const needWhy = p.status === "fail" || noteRows.length > 0;

    let chart: React.ReactNode;
    if (v === "table") {
      chart = (
        <div className="nxpz-tblw">
          <table className="nxpz-tbl">
            <thead><tr><th>เดือน</th>{m.inputs.map((x) => <th key={x.key}>{x.label}</th>)}<th>ค่า KPI</th><th>ผล</th></tr></thead>
            <tbody>
              {ps.map((q) => (
                <tr key={q.month} className={q.month === month ? "on" : undefined}>
                  <td>{q.label}</td>{m.inputs.map((x) => <td key={x.key}>{q.inputs[x.key] ?? "—"}</td>)}
                  <td>{q.value == null ? "—" : q.valueText}</td><td><Status status={q.status} label={q.status === "empty" ? statusText(m, q.status) : undefined} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    } else if (v === "parts") {
      const stacked = m.valueMode === "sum" || m.valueMode === "auto";
      const pts: PresentChartPoint[] = ps.map((q) => ({ month: q.month, label: q.short, full: `${q.label} ${be}`, vals: m.inputs.map((x) => q.inputs[x.key] ?? null) }));
      const mx = Math.max(1, ...pts.map((q) => stacked ? q.vals!.reduce<number>((a, b) => a + (b ?? 0), 0) : Math.max(...q.vals!.map((x) => x ?? 0))));
      chart = (
        <>
          <div className="nxpz-lgd">{m.inputs.map((x, i) => <span key={x.key} data-c={i + 1}><i />{x.label}</span>)}</div>
          <PresentChart points={pts} kind={stacked ? "stack" : "group"} max={axisMax(mx * 1.1)} series={m.inputs.map((x) => x.label)} selected={month} onPick={(mo) => refilter({ month: mo })} ariaLabel={`ตัวเลขที่นำมาคิดของ ${m.name} รายเดือน`} />
        </>
      );
    } else {
      const pts: PresentChartPoint[] = ps.map((q) => ({
        month: q.month, label: q.short, full: `${q.label} ${be}`, v: q.status === "future" ? null : q.value, valueText: q.valueText,
        statusLabel: q.status === "empty" ? emptyLabel(m.auto) : KPI_STATUS_META[q.status].label, empty: q.status === "empty", part: q.month === inProgressMonth,
      }));
      const mx = pct ? 100 : axisMax(Math.max(target ?? 0, ...pts.map((q) => q.v ?? 0)) * 1.2);
      chart = (
        <>
          <div className="nxpz-lgd">
            <span data-c={1}><i />{m.name}</span>
            {target != null && <><span><i className="l" />เป้า {m.targetText}</span><span><i className="z" />ช่วงที่ถึงเป้า</span></>}
          </div>
          <PresentChart points={pts} kind={m.unit === "count" ? "bar" : "line"} max={mx} suffix={pct ? "%" : ""} target={target} direction={m.direction} selected={month} onPick={(mo) => refilter({ month: mo })} ariaLabel={`${m.name} รายเดือนเทียบเป้า`} />
        </>
      );
    }

    return (
      <div className="nxpz-slide">
        <div className={`nxpz-kpi${needWhy ? " why" : ""}`}>
          <div className="nxpz-kl">
            <div className="nxpz-eye"><Code m={m} /><span>{shortRole(m.roleLabel)}</span><span>{TF(month)} {be}</span>{m.auto && <span>ระบบคำนวณจากข้อมูลจริง</span>}</div>
            <h1 className="nxpz-h1">{m.name}</h1>
            {m.indicator && <p className="nxpz-lead">{m.indicator}</p>}
            <div className="nxpz-hero" data-s={p.status}>
              {p.value == null ? <span className="nxpz-num">ยังไม่มีผล</span> : <BigNum text={p.valueText} />}
              <div className="nxpz-hmeta">
                <Pill status={p.status}>{statusText(m, p.status)}</Pill>
                <span>เป้า <b>{m.targetText ?? "—"}</b></span>
                {d && (d.diff === 0
                  ? <span className="nxpz-delta">เท่ากับ {d.prevShort}</span>
                  : <span className="nxpz-delta" data-d={d.good ? "good" : "bad"}>{d.diff > 0 ? "▲" : "▼"} {Math.abs(d.diff)}{unitWord}{dpc != null && ` (${pctText(dpc)})`} จาก {d.prevShort} ({d.good ? "ดีขึ้น" : "แย่ลง"})</span>)}
              </div>
            </div>
            {q ? (
              <table className="nxpz-vs" aria-label={`เทียบ${TF(month)}กับ${TF(month - 1)}`}>
                <thead><tr><th scope="col">ตัวเลข</th><th scope="col">{q.short}</th><th scope="col">{p.short}</th><th scope="col">เปลี่ยนแปลง</th></tr></thead>
                <tbody>
                  {m.inputs.map((x, i) => {
                    const a = q.inputs[x.key], b = p.inputs[x.key];
                    return (
                      <tr key={x.key} data-c={i + 1}>
                        <th scope="row">{multi && <i />}{x.label}</th><td>{a ?? "—"}</td><td className="now">{b ?? "—"}</td>
                        <VsChange now={b} prev={a} unit="" prevShort={q.short} pct />
                      </tr>
                    );
                  })}
                  <tr className="kpi">
                    <th scope="row">ค่า KPI</th><td>{q.value == null ? "—" : q.valueText}</td><td className="now">{p.value == null ? "—" : p.valueText}</td>
                    <VsChange now={p.value} prev={q.value} unit={unitWord} prevShort={q.short} pct={m.unit !== "percent"} />
                  </tr>
                </tbody>
              </table>
            ) : (
              <dl className="nxpz-facts">
                {m.inputs.map((x, i) => <div key={x.key} data-c={i + 1}><dt>{multi && <i />}{x.label}</dt><dd>{p.inputs[x.key] ?? "—"}</dd></div>)}
              </dl>
            )}
            {(p.extras.length > 0 || m.yearTarget) && (
              <dl className="nxpz-facts">
                {p.extras.map((e) => <div key={e.label}><dt title={e.hint}>{e.label}</dt><dd>{e.value}</dd></div>)}
                {m.yearTarget && <div><dt>สะสมทั้งปี</dt><dd>{m.totalText}</dd></div>}
              </dl>
            )}
            <div className="nxpz-acts">
              {m.hasRecords && p.recordCount > 0 && <button type="button" className="nxr-btn" onClick={() => setOverlay({ kind: "records", key: m.key })}><List aria-hidden="true" />ดูรายการที่นับ {p.recordCount} รายการ</button>}
              <Link className="nxr-btn" href={`/kpi/${m.key}?year=${year}`} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />เปิดใบ KPI</Link>
            </div>
          </div>
          <section className="nx-card nx-still nxpz-kr">
            <div className="nxpz-kh">
              <h2>{v === "parts" ? "ตัวเลขที่นำมาคิด" : v === "table" ? "ตัวเลขรายเดือน" : "ค่า KPI เทียบเป้า"} · {ps[0].short}–{ps[ps.length - 1].short} {be}</h2>
              <div className="nxpz-chips">
                {m.periods.length > 4 && (
                  <div className="nx-seg" role="group" aria-label="ช่วงเวลา">
                    {([["all", "ทั้งปี"], [6, "6 เดือน"], [3, "3 เดือน"]] as [Range, string][]).map(([r, l]) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{l}</button>)}
                  </div>
                )}
                <div className="nx-seg" role="group" aria-label="มุมมองของกราฟ">
                  {views.map(([k, l]) => <button key={k} type="button" aria-pressed={v === k} onClick={() => setView(k)}>{l}</button>)}
                </div>
              </div>
            </div>
            {chart}
            <div className="nxpz-strip" style={{ "--n": ps.length } as React.CSSProperties} role="group" aria-label="เลือกเดือน">
              {ps.map((q) => (
                <button key={q.month} type="button" className="nxpz-mo" data-s={q.status} disabled={q.month > maxMonth} aria-pressed={q.month === month}
                  aria-label={`${q.label}: ${KPI_STATUS_META[q.status].label}${q.value != null ? ` ${q.valueText}` : ""}`} onClick={() => refilter({ month: q.month })}>
                  {q.short}<b>{q.value != null ? q.valueText.replace(" นาที", "น.") : KPI_STATUS_META[q.status].glyph || "·"}</b>
                </button>
              ))}
            </div>
          </section>
          {needWhy && (
            <section className="nxpz-why" data-s={p.status}>
              {noteRows.length
                ? noteRows.map(([h, t]) => <div key={h}><h3>{h}</h3><p>{t}</p></div>)
                : <div><h3>คำอธิบายของข้อที่ไม่ถึงเป้า</h3><p className="no">ยังไม่ได้เขียนคำอธิบายของงวดนี้ เขียนได้ที่ใบ KPI</p></div>}
              {streak >= 2 && <div><h3>ต่อเนื่อง</h3><p>ไม่ถึงเป้า {streak} เดือนติดกัน</p></div>}
            </section>
          )}
        </div>
      </div>
    );
  };

  const work = () => {
    const w = workload(teamReqs, month), prev = teamReqs.filter((r) => r.month === month - 1).length, diff = w.incoming.length - prev;
    const wStream = workload(teamFor("s"), month);
    const months = [...new Set(teamReqs.map((r) => r.month))].filter((m) => m <= maxMonth).sort((a, b) => a - b);
    const pts: PresentChartPoint[] = months.map((m) => { const x = workload(teamReqs, m); return { month: m, label: TM(m), full: `${TF(m)} ${be}`, vals: [x.incoming.length, x.carried.length, x.closed.length] }; });
    const streamName = new Map(baseTeamReqs.map((r) => [r.streamCode, r.streamName]));
    return (
      <div className="nxpz-slide">
        <div className="nxpz-kh"><div className="nxpz-eye"><span>ปริมาณงาน</span><span>{TF(month)} {be}</span>{teamLabel && <span>{shortRole(teamLabel)}</span>}<span>ข้อมูลประกอบ ไม่ใช่ค่า KPI</span></div>{xfPill && <div className="nxpz-chips">{xfPill}</div>}</div>
        <h1 className="nxpz-h1">แจ้งเข้า {w.incoming.length} ใบ ปิดแล้ว {w.closed.length} ใบ{w.carried.length ? ` ค้างยกไปเดือนหน้า ${w.carried.length} ใบ` : " ไม่มีงานค้าง"}</h1>
        <div className="nxpz-two">
          <div className="nxpz-box" style={{ padding: 0 }}>
            <dl className="nxpz-stat3">
              <div data-c={1}><dt><i />แจ้งเข้า</dt><dd>{w.incoming.length}</dd><small>{prev ? (diff === 0 ? `เท่ากับ ${TM(month - 1)}` : `${diff > 0 ? "▲ เพิ่ม" : "▼ ลด"} ${Math.abs(diff)} ใบจาก ${TM(month - 1)}`) : "ไม่มีคำร้องในเดือนก่อน"}</small></div>
              <div data-c={3}><dt><i />ปิดในเดือนนี้</dt><dd>{w.closed.length}</dd><small>รวมใบที่แจ้งไว้เดือนก่อน</small></div>
              <div data-c={2}><dt><i />ค้างยกไป</dt><dd>{w.carried.length}</dd><small>{w.carried.length ? [...new Set(w.carried.map((r) => r.statusLabel))].join(" · ") : "ปิดครบทุกใบ"}</small></div>
            </dl>
            <section className="nx-card nx-still nxpz-box">
              <div className="nxpz-kh"><h2>แยกตามช่องรับงาน</h2></div>
              {hbars(rankBy(wStream.incoming, (r) => r.streamCode), "s", (k) => streamName.get(k) ?? k)}
            </section>
          </div>
          <section className="nx-card nx-still nxpz-kr">
            <div className="nxpz-kh"><h2>แจ้งเข้า ปิด และค้าง รายเดือน</h2></div>
            <div className="nxpz-lgd"><span data-c={1}><i />แจ้งเข้า</span><span data-c={2}><i />ค้างยกไป</span><span data-c={3}><i />ปิดในเดือน</span></div>
            <PresentChart points={pts} kind="group" max={axisMax(Math.max(1, ...pts.flatMap((q) => q.vals!.map((x) => x ?? 0))) * 1.1)} series={["แจ้งเข้า", "ค้างยกไป", "ปิดในเดือน"]} unitWord=" ใบ" selected={month} onPick={(mo) => refilter({ month: mo })} ariaLabel="จำนวนคำร้องที่แจ้งเข้า ค้าง และปิด รายเดือน" />
          </section>
        </div>
      </div>
    );
  };
  const who = () => {
    const l = scopeReqs, dept = rankBy(scopeFor("d"), (r) => r.department), people = rankBy(scopeFor("w"), (r) => r.reporter), a = rankBy(l, (r) => r.department)[0];
    return (
      <div className="nxpz-slide">
        {statEye("ใครแจ้งมากที่สุด")}
        <h1 className="nxpz-h1">{a ? `${a[0]} แจ้งมากที่สุด ${a[1]} ใบ จาก ${l.length} ใบ (${Math.round((a[1] / l.length) * 100)}%)` : "ไม่มีคำร้องในช่วงนี้"}</h1>
        <div className="nxpz-two">
          <section className="nx-card nx-still nxpz-box">
            <div className="nxpz-kh"><h2>แผนกที่แจ้งมากที่สุด</h2><span className="nxpz-aside">{rankBy(scopeFor("d"), (r) => r.department, 999).length} แผนก · กดเพื่อกรอง</span></div>
            {hbars(dept, "d")}
          </section>
          <section className="nx-card nx-still nxpz-box">
            <div className="nxpz-kh"><h2>ผู้แจ้งมากที่สุด</h2><span className="nxpz-aside">{rankBy(scopeFor("w"), (r) => r.reporter, 999).length} คน</span></div>
            {hbars(people, "w")}
            <p className="nxpz-aside">ชื่อผู้แจ้งพิมพ์เองในฟอร์ม คนเดียวกันที่สะกดต่างกันจะถูกนับแยก</p>
          </section>
        </div>
      </div>
    );
  };
  const types = () => {
    const l = scopeReqs, t = rankBy(scopeFor("t"), (r) => r.types), a = rankBy(l, (r) => r.types)[0];
    const lp = scopeFor("p");
    const priLabel = new Map(baseTeamReqs.map((r) => [r.priority as string, r.priorityLabel]));
    const priParts = PRIORITIES.map((p, i) => ({ key: p, label: priLabel.get(p) ?? p, n: lp.filter((r) => r.priority === p).length, c: i + 1 }));
    const priTotal = priParts.reduce((x, y) => x + y.n, 0);
    return (
      <div className="nxpz-slide">
        {statEye("แจ้งเรื่องอะไร")}
        <h1 className="nxpz-h1">{a ? `เรื่องที่แจ้งมากที่สุดคือ ${a[0]} ${a[1]} ใบ` : "ไม่มีคำร้องในช่วงนี้"}</h1>
        <div className="nxpz-two">
          <section className="nx-card nx-still nxpz-box">
            <div className="nxpz-kh"><h2>ประเภทปัญหา</h2><span className="nxpz-aside">กดเพื่อกรอง · หนึ่งใบเลือกได้หลายประเภท</span></div>
            {hbars(t, "t")}
          </section>
          <section className="nx-card nx-still nxpz-box">
            <div className="nxpz-kh"><h2>ความสำคัญของใบที่แจ้ง</h2><span className="nxpz-aside">{priTotal} ใบ</span></div>
            {priTotal ? (
              <div className="nxpz-dnw">
                <Donut parts={priParts.map((x) => ({ ...x, on: xf?.by === "p" && xf.key === x.key }))} dim={xf?.by === "p"}
                  ariaLabel={`ความสำคัญ ${priParts.map((x) => `${x.label} ${x.n}`).join(" ")}`} center={<><b>{priTotal}</b><span>ใบ</span></>} />
                <DonutLegend parts={priParts.map((x) => ({ ...x, on: xf?.by === "p" && xf.key === x.key, sub: `${Math.round((x.n / priTotal) * 100)}%` }))}
                  label="กรองตามความสำคัญ" onPick={(x) => toggleXf("p", x.key, x.label)} />
              </div>
            ) : <p className="nxpz-empty">ไม่มีคำร้องในช่วงนี้</p>}
          </section>
        </div>
      </div>
    );
  };
  // ── เทียบเดือนก่อน (ผู้ใช้ขอ 2569-10-29) ──
  // ประเภทปัญหา: แบบ A ของ docs/mockups/kpi-present-compare.html — แถวละประเภท เดือนก่อน/เดือนนี้/เปลี่ยนแปลง/แถบ 12 เดือน
  // กดแถว = ตัวกรองคำร้องร่วม (มิติ t) แบบเดียวกับสไลด์ "แจ้งเรื่องอะไร" · แถวต้นทางของตัวกรองยังแสดงครบ (teamFor)
  const typesCompare = () => {
    const src = teamFor("t"), c = compareTypes(src, month), prevM = month - 1;
    const firstM = src.length ? Math.min(...src.map((r) => r.month)) : month;
    const mx = Math.max(1, ...c.rows.flatMap((r) => r.months));
    const here = xf?.by === "t";
    const named = c.rows.filter((r) => r.key !== "ไม่ระบุ");
    const fresh = named.filter((r) => r.now && !r.prev).map((r) => r.key);
    const drop = [...named].filter((r) => r.prev).sort((a, b) => (a.now - a.prev) - (b.now - b.prev))[0];
    const diff = c.now - c.prev;
    const head = xf && xf.by !== "t"
      ? `${REQ_FILTER_DIM[xf.by]} ${xf.label}: ${TM(month)} ${c.now} ใบ · ${TM(prevM)} ${c.prev} ใบ`
      : `${TM(month)} แจ้ง ${c.now} ใบ ${diff === 0 ? `เท่ากับ ${TM(prevM)}` : `${diff > 0 ? "เพิ่มขึ้น" : "ลดลง"} ${Math.abs(diff)} ใบจาก ${TM(prevM)}`}`;
    const lead = fresh.length ? `${fresh.join(", ")} เป็นเรื่องใหม่ของเดือนนี้` : drop && drop.now < drop.prev ? `${drop.key} ลดลงมากที่สุด (${drop.prev} → ${drop.now} ใบ)` : null;
    return (
      <div className="nxpz-slide nxpz-mc">
        <div className="nxpz-kh">
          <div className="nxpz-eye"><span>ประเภทปัญหา เทียบเดือนก่อน</span><span>{TM(month)} เทียบ {TM(prevM)} {be}</span>{teamLabel && <span>{shortRole(teamLabel)}</span>}<span>ข้อมูลประกอบ ไม่ใช่ค่า KPI</span></div>
          {xfPill && <div className="nxpz-chips">{xfPill}</div>}
        </div>
        <h1 className="nxpz-h1">{head}</h1>
        {lead && <p className="nxpz-lead">{lead}</p>}
        <section className="nx-card nx-still nxpz-box">
          <div className="nxpz-kh">
            <div className="nxpz-mc-tot">
              <div><b>{c.now}</b><span>ใบ · {TF(month)}</span></div>
              <div className="prev"><b>{c.prev}</b><span>ใบ · {TF(prevM)}</span></div>
            </div>
            <span className="nxpz-aside">กดแถวเพื่อกรองทุกสไลด์สถิติ · หนึ่งใบเลือกได้หลายประเภท ผลรวมของแถวจึงอาจมากกว่าจำนวนใบ</span>
          </div>
          {c.rows.length ? (
            <div>
              <div className="nxpz-mc-head" aria-hidden="true"><span>ประเภทปัญหา</span><span>{TM(prevM)}</span><span>{TM(month)}</span><span>เปลี่ยนแปลง</span><span>{TM(1)} – {TM(12)}</span></div>
              <div className={`nxpz-mc-list${here ? " has" : ""}`}>
                {c.rows.map((r, i) => {
                  const d = r.now - r.prev, on = here && xf!.key === r.key;
                  const change = !r.prev ? ["up", "ใหม่", `ไม่มีใน ${TM(prevM)}`] : d === 0 ? ["flat", "เท่าเดิม", ""] : [d > 0 ? "up" : "down", `${d > 0 ? "▲ +" : "▼ −"}${Math.abs(d)}`, `${d > 0 ? "+" : "−"}${Math.round((Math.abs(d) / r.prev) * 100)}%`];
                  return (
                    <button key={r.key} type="button" className="nxpz-mc-row" data-c={r.key === "ไม่ระบุ" ? 0 : (i % 8) + 1} aria-pressed={on}
                      aria-label={`${r.key}: ${TM(prevM)} ${r.prev} ใบ ${TM(month)} ${r.now} ใบ ${change[1]} — ${on ? "ล้างตัวกรอง" : "กรองทุกสไลด์สถิติ"}`} onClick={() => toggleXf("t", r.key, r.key)}>
                      <span className="nxpz-mc-name"><i /><span><b>{r.key === "ไม่ระบุ" ? "ไม่ระบุประเภท" : r.key}</b>{r.key === "ไม่ระบุ" && <small>รวมใบ HIS/CRM ที่ฟอร์มไม่มีช่องนี้</small>}</span></span>
                      <span className="nxpz-mc-v prev" data-l={TM(prevM)}><strong>{r.prev}</strong></span>
                      <span className="nxpz-mc-v now" data-l={TM(month)}><strong>{r.now}</strong></span>
                      <span className="nxpz-mc-d" data-d={change[0]}><b>{change[1]}</b>{change[2] && <small>{change[2]}</small>}</span>
                      <span className="nxpz-mc-yrw"><span className="nxpz-mc-yr" aria-hidden="true">
                        {r.months.map((n, j) => {
                          const mo = j + 1, off = mo < firstM || mo > month;
                          return <i key={mo} className={off ? "off" : mo === month ? "cur" : mo === prevM ? "prev" : undefined} style={off ? undefined : { height: `${Math.max(2, (n / mx) * 34)}px` }} title={`${TM(mo)} ${off ? (mo > month ? "ยังไม่ถึง" : "ยังไม่รับคำร้องในระบบ") : `${n} ใบ`}`} />;
                        })}
                      </span></span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : <p className="nxpz-empty">ไม่มีคำร้องในสองเดือนนี้</p>}
          <p className="nxpz-aside">แถบขวาสุด: จำนวนใบรายเดือนของประเภทนั้น · แท่งเข้ม = {TM(month)} · เส้นบาง = เดือนที่ยังไม่รับคำร้องในระบบหรือยังไม่ถึง (ไม่ใช่ศูนย์)</p>
        </section>
      </div>
    );
  };

  // KPI ทุกข้อ: แบบผสมที่ผู้ใช้เลือก (docs/mockups/kpi-present-compare-c.html) — การ์ด + ไม้บรรทัดเทียบเป้า + แถบผล 12 เดือน
  // ผลผ่าน/ไม่ผ่านมาจากงวด (loadKpiYear) · ดีขึ้น/แย่ลงจาก compareMetric() ตามทิศของเป้า · กดการ์ด = ไปสไลด์ของข้อนั้น
  const kpiCompare = () => {
    const prevM = month - 1;
    const rows = inMonth.map((m) => ({ m, c: compareMetric(m, month) }));
    const judgedIn = (mo: number) => inMonth.filter((m) => ["pass", "fail"].includes(periodOf(m, mo)?.status ?? ""));
    const passIn = (mo: number) => judgedIn(mo).filter((m) => periodOf(m, mo)!.status === "pass").length;
    const jn = judgedIn(month).length, jp = judgedIn(prevM).length, pn = passIn(month), pp = passIn(prevM);
    const toPass = inMonth.filter((m) => periodOf(m, prevM)?.status === "fail" && periodOf(m, month)!.status === "pass").map((m) => m.code);
    const toFail = inMonth.filter((m) => periodOf(m, month)!.status === "fail" && periodOf(m, prevM)?.status !== "fail").map((m) => m.code);
    const rate = (p: number, j: number) => (j ? p / j : 0);
    const head = !jn ? `${TM(month)} ยังไม่มีข้อที่ตัดสินผล`
      : jp ? `${TM(month)} ถึงเป้า ${pn} จาก ${jn} ข้อ ${rate(pn, jn) > rate(pp, jp) ? "ดีกว่า" : rate(pn, jn) < rate(pp, jp) ? "น้อยกว่า" : "เท่ากับ"} ${TM(prevM)} (${pp} จาก ${jp})`
      : `${TM(month)} ถึงเป้า ${pn} จาก ${jn} ข้อ`;
    const lead = [toPass.length && `${toPass.join(", ")} ขึ้นมาถึงเป้า`, toFail.length && `${toFail.join(", ")} ไม่ถึงเป้า`].filter(Boolean).join(" · ");
    const shownRows = rows.filter((r) => !cmpFilter || cmpGroup(r.c.kind) === cmpFilter);
    const showVal = (m: PresentMetric, v: number | null, mo: number) => (v == null ? "—" : m.yearTarget ? `สะสม ${round1(v)}` : periodOf(m, mo)?.valueText ?? String(v));
    const chgText = (m: PresentMetric, c: MetricCompare) => {
      if (c.kind === "new") return "เพิ่งเริ่มใช้";
      if (c.kind === "na") return "ยังเทียบไม่ได้";
      if (c.kind === "flat") return "เท่าเดิม";
      if (m.yearTarget) return `สะสมเพิ่ม ${round1(c.diff!)}`;
      // ร้อยละที่เปลี่ยน: เฉพาะจำนวน/นาที — ค่า KPI ร้อยละบอกเป็น "จุด" อย่างเดียว (แบบ B 2569-11-06)
      const pc = m.unit === "percent" ? null : pctChange(c.now, c.prev);
      return `${c.kind === "better" ? "▲ ดีขึ้น" : "▼ แย่ลง"} ${Math.abs(round1(c.diff!))}${gapUnit(m.unit)}${pc == null ? "" : ` · ${pctText(pc)}`}`;
    };
    const gapText = (m: PresentMetric, c: MetricCompare) => {
      if (c.now == null) return m.auto ? `${TM(month)} ไม่มีรายการให้นับ` : `${TM(month)} ยังไม่ได้กรอกผล`;
      if (m.targetValue == null) return "ข้อนี้ไม่มีเป้า";
      if (m.yearTarget) return c.now >= m.targetValue ? "ถึงเป้าทั้งปีแล้ว" : `ต้องมีอีก ${round1(m.targetValue - c.now)} ภายในสิ้นปี`;
      const gap = round1(m.direction === "higher" ? c.now - m.targetValue : m.targetValue - c.now);
      return gap === 0 ? "พอดีเป้า" : gap > 0 ? `ดีกว่าเป้า ${gap}${gapUnit(m.unit)}` : `ยังขาดอีก ${-gap}${gapUnit(m.unit)} จึงถึงเป้า`;
    };
    return (
      <div className="nxpz-slide nxpz-cr">
        <div className="nxpz-eye"><span>KPI เทียบเดือนก่อน</span><span>{TF(month)} เทียบ {TF(prevM)} {be}</span>{teamLabel && <span>{shortRole(teamLabel)}</span>}</div>
        <h1 className="nxpz-h1">{head}</h1>
        {lead && <p className="nxpz-lead">{lead}</p>}
        <div className="nxpz-cr-top">
          <div className="nxpz-cr-score">
            {jp > 0 && <><div className="prev"><b>{pp}<small>/{jp}</small></b><span>{TM(prevM)} ถึงเป้า</span></div><span className="arw" aria-hidden="true">→</span></>}
            <div><b>{jn ? pn : "—"}{jn > 0 && <small>/{jn}</small>}</b><span>{TM(month)} ถึงเป้า</span></div>
          </div>
          <div className="nxpz-cr-chips" role="group" aria-label="กรองการ์ดตามการเปลี่ยนแปลง">
            {CMP_CHIPS.map(([g, l]) => (
              <button key={l} type="button" aria-pressed={cmpFilter === g} onClick={() => setCmpFilter(cmpFilter === g ? "" : g)}>
                {l} <b>{g ? rows.filter((r) => cmpGroup(r.c.kind) === g).length : rows.length}</b>
              </button>
            ))}
          </div>
        </div>
        {shownRows.length ? (
          <div className="nxpz-cr-grid">
            {shownRows.map(({ m, c }) => {
              const p = periodOf(m, month)!, q = periodOf(m, prevM);
              const max = rulerMax(m, [c.now, c.prev, m.targetValue]);
              const at = (v: number) => Math.max(0, Math.min(100, (v / max) * 100));
              const t = m.targetValue != null ? at(m.targetValue) : null;
              const x1 = c.prev != null ? at(c.prev) : null, x2 = c.now != null ? at(c.now) : null;
              return (
                <button key={m.key} type="button" className="nxpz-cr-card" onClick={() => openKpi(m.key)}
                  aria-label={`${m.code} ${m.name}: ${TM(month)} ${showVal(m, c.now, month)} ${statusText(m, p.status)}, ${chgText(m, c)} — เปิดสไลด์ของข้อนี้`}>
                  <header><Code m={m} /><span><b>{m.name}</b><em>{shortRole(m.roleLabel)} · เป้า {m.targetText ?? "—"}</em></span></header>
                  <span className="nxpz-cr-now">
                    <span className="nxpz-cr-mo">{TM(month)}</span>
                    <strong>{c.now == null ? <span className="nil">—</span> : showVal(m, c.now, month)}</strong>
                    <Pill status={p.status}>{statusText(m, p.status)}</Pill>
                  </span>
                  <span className="nxpz-cr-prev">
                    <span className="nxpz-cr-mo">{TM(prevM)}</span>
                    {q ? <><b>{showVal(m, c.prev, prevM)}</b><i data-s={q.status}>{q.status === "empty" ? emptyLabel(m.auto) : KPI_STATUS_META[q.status].label}</i></> : <span>ข้อนี้ยังไม่ได้ใช้</span>}
                    <span className="nxpz-cr-chg" data-d={c.kind}>{chgText(m, c)}</span>
                  </span>
                  {t != null && (
                    <span className="nxpz-cr-rule" aria-hidden="true">
                      <span className="trk" />
                      <span className="zone" style={m.direction === "higher" ? { left: `${t}%`, right: 0 } : { left: 0, width: `${t}%` }} />
                      <span className="tgt" style={{ left: `${t}%` }} />
                      <span className={`tl${t > 88 ? " end" : t < 12 ? " start" : ""}`} style={{ left: `${t}%` }}>เป้า {targetNum(m)}</span>
                      {x1 != null && x2 != null && x1 !== x2 && <>
                        <span className="mv" style={{ left: `${Math.min(x1, x2)}%`, width: `${Math.abs(x2 - x1)}%` }} />
                        <span className={`head ${x2 > x1 ? "r" : "l"}`} style={{ left: `calc(${x2}% ${x2 > x1 ? "- 8px" : "+ 8px"})` }} />
                      </>}
                      {x1 != null && x1 !== x2 && <span className="dot p" style={{ left: `${x1}%` }} />}
                      {x2 != null && <span className="dot n" style={{ left: `${x2}%` }} />}
                    </span>
                  )}
                  <span className="nxpz-cr-gap">{gapText(m, c)}</span>
                  <span className="nxpz-cr-yr">
                    <span>ผลรายเดือนทั้งปี</span>
                    <span className="nxpz-cr-cells" aria-hidden="true">
                      {Array.from({ length: 12 }, (_, i) => {
                        const pr = periodOf(m, i + 1);
                        return <i key={i} data-s={pr ? pr.status : "not_effective"} className={i + 1 === month ? "cur" : undefined}
                          title={`${TM(i + 1)} ${pr ? (pr.value != null ? `${pr.valueText} · ` : "") + (pr.status === "empty" ? emptyLabel(m.auto) : KPI_STATUS_META[pr.status].label) : "ยังไม่ได้ใช้ข้อนี้"}`} />;
                      })}
                    </span>
                    <span className="nxpz-cr-ax" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <span key={i} className={i + 1 === month ? "cur" : undefined}>{i + 1}</span>)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : <p className="nxpz-empty">ไม่มีข้อในกลุ่มนี้</p>}
        <div className="nxpz-cr-legend">
          <span><i className="lp" />เดือนก่อน</span><span><i className="ln" />เดือนนี้</span><span><i className="lt" />เป้า</span><span><i className="lz" />ช่วงที่ถึงเป้า</span>
          <i className="sep" />
          {(["pass", "fail", "empty", "annual_target", "future"] as const).map((s) => <span key={s}><i className="ls" data-s={s} />{s === "empty" ? "ยังไม่มีผล" : s === "future" ? "ยังไม่ถึง / ไม่ได้ใช้" : KPI_STATUS_META[s].label}</span>)}
        </div>
      </div>
    );
  };

  const speed = () => {
    const hasIt = scopeReqs.some((r) => !r.programmer), hasProg = scopeReqs.some((r) => r.programmer);
    const g = speedGroup || (hasIt || !hasProg ? "it" : "prog");
    const l = scopeReqs.filter((r) => (g === "prog") === r.programmer);
    const progLabel = [...new Set(teamReqs.filter((r) => r.programmer).map((r) => r.streamCode.toUpperCase()))].join(" / ") || "โปรแกรมเมอร์";
    const block = (key: "ackMin" | "resMin", slaKey: "ackSla" | "resSla", title: string, sub: string) => (
      <section className="nx-card nx-still nxpz-box">
        <div className="nxpz-kh"><h2>{title}</h2><span className="nxpz-aside">{sub}</span></div>
        <div className="nxpz-sp">
          {PRIORITIES.map((p) => {
            const rows = l.filter((r) => r.priority === p), vals = rows.map((r) => r[key]).filter((x): x is number => x != null), a = average(vals);
            const slas = [...new Set(rows.map((r) => r[slaKey]))], sla = slas.length === 1 ? slas[0] : null;
            const mx = Math.max(a ?? 0, sla ?? 0, 1) * 1.15;
            return (
              <div key={p} className="nxpz-spr">
                <b>{rows[0]?.priorityLabel ?? l.find((r) => r.priority === p)?.priorityLabel ?? p}<small>{vals.length}{key === "resMin" ? " ใบที่เสร็จแล้ว" : " ใบ"}</small></b>
                <div className="nxpz-trk" role="img" aria-label={`เฉลี่ย ${formatMinutes(a)}${sla != null ? ` เกณฑ์ ${formatMinutes(sla)}` : ""}`}>
                  <i style={{ width: `${a == null ? 0 : (a / mx) * 100}%` }} />
                  {sla != null && <s style={{ left: `${(sla / mx) * 100}%` }} />}
                </div>
                <span>{formatMinutes(a)}<small>{vals.length ? `ช้าสุด ${formatMinutes(Math.max(...vals))}` : "ไม่มีใบ"}{sla != null ? ` · เกณฑ์ ${formatMinutes(sla)}` : ""}</small></span>
              </div>
            );
          })}
        </div>
      </section>
    );
    const ack = average(l.map((r) => r.ackMin).filter((x): x is number => x != null));
    return (
      <div className="nxpz-slide">
        {statEye("ความเร็ว", hasIt && hasProg && (
          <div className="nx-seg" role="group" aria-label="ช่องรับงาน">
            <button type="button" aria-pressed={g === "it"} onClick={() => setSpeedGroup("it")}>IT ทั่วไป</button>
            <button type="button" aria-pressed={g === "prog"} onClick={() => setSpeedGroup("prog")}>{progLabel}</button>
          </div>
        ))}
        <h1 className="nxpz-h1">{l.length ? `ตอบรับเฉลี่ย ${formatMinutes(ack)} จาก ${l.length} ใบ` : "ไม่มีคำร้องของช่องนี้ในช่วงนี้"}</h1>
        <div className="nxpz-two">
          {block("ackMin", "ackSla", "เวลาตอบรับเฉลี่ย", "ตั้งแต่แจ้งถึงเจ้าหน้าที่ตอบรับ")}
          {block("resMin", "resSla", "เวลาแก้เสร็จเฉลี่ย", g === "prog" ? "ถึงส่งทดสอบหรือปิดงาน" : "ถึงปิดงานหรือส่งซ่อม ไม่นับช่วงรออะไหล่")}
        </div>
        <p className="nxpz-aside">นับเป็นเวลาทำการ · เส้นประ = เกณฑ์ SLA ของความสำคัญนั้น (ไว้อ้างอิง) · ผลตัดสินว่าทัน SLA กี่เปอร์เซ็นต์อยู่ที่สไลด์ของตัวชี้วัด SLA</p>
      </div>
    );
  };
  const satisfaction = () => {
    const l = scopeReqs, closed = l.filter((r) => r.status === "closed"), rated = l.filter((r) => r.rating != null), a = average(rated.map((r) => r.rating!));
    const comments = rated.filter((r) => r.comment);
    return (
      <div className="nxpz-slide">
        {statEye("ความพึงพอใจ")}
        <h1 className="nxpz-h1">{a != null ? `คะแนนเฉลี่ย ${a.toFixed(1)} จาก 5 · ให้คะแนน ${rated.length} จาก ${closed.length} ใบที่ปิดแล้ว` : "ยังไม่มีผู้แจ้งให้คะแนนในช่วงนี้"}</h1>
        <div className="nxpz-two">
          <section className="nx-card nx-still nxpz-box">
            <div className="nxpz-kh"><h2>การกระจายของคะแนน</h2><span className="nxpz-aside">ให้คะแนน {rated.length} จาก {closed.length} ใบที่ปิดแล้ว</span></div>
            <div className="nxpz-stars">
              {[5, 4, 3, 2, 1].map((n) => { const c = rated.filter((r) => r.rating === n).length; return <div key={n}><span>{n} ดาว</span><u><i style={{ width: `${rated.length ? (c / rated.length) * 100 : 0}%` }} /></u><span>{c}</span></div>; })}
            </div>
          </section>
          <section className="nx-card nx-still nxpz-box">
            <div className="nxpz-kh"><h2>ความเห็นจากผู้แจ้ง</h2></div>
            {comments.length
              ? comments.slice(0, 4).map((r) => <p key={r.no} className="nxpz-lead">“{r.comment}” <small className="nxpz-aside">{r.rating} ดาว{r.department ? ` · ${r.department}` : ""}</small></p>)
              : <p className="nxpz-empty">ยังไม่มีความเห็น ผู้แจ้งให้คะแนนได้จากหน้าติดตามคำร้องหลังปิดงาน</p>}
          </section>
        </div>
      </div>
    );
  };

  const follow = () => {
    const l = inMonth.filter((m) => { const s = periodOf(m, month)!.status; return (s === "fail" || s === "empty") && (!statusFilter || s === statusFilter); });
    return (
      <div className="nxpz-slide">
        <div className="nxpz-eye"><span>ข้อที่ต้องติดตาม</span><span>{TF(month)} {be}</span></div>
        <h1 className="nxpz-h1">{l.length ? `${l.length} ข้อที่ต้องติดตามต่อ` : "เดือนนี้ไม่มีข้อที่ต้องติดตาม"}</h1>
        {l.length ? (
          <div className="nxpz-follow">
            {l.map((m) => {
              const p = periodOf(m, month)!, n = p.note, st = failStreak(m, month);
              return (
                <article key={m.key} className="nxpz-fi" data-s={p.status}>
                  <Code m={m} />
                  <div><h3>{m.name}</h3><small>{p.value != null ? `${p.valueText} · ` : ""}เป้า {m.targetText ?? "—"}{st >= 2 ? ` · ไม่ถึงเป้า ${st} เดือนติดกัน` : ""}</small></div>
                  <p>
                    {p.status === "empty" ? (m.auto ? "ระบบยังไม่มีข้อมูลของเดือนนี้ให้คำนวณ" : "ยังไม่ได้กรอกผลของเดือนนี้")
                      : n && (n.cause || n.fix || n.owner || n.due) ? (
                        <>
                          {n.cause && <><b>สาเหตุ</b> {n.cause} </>}{n.fix && <>· <b>แก้ไข</b> {n.fix} </>}{n.owner && <>· <b>ผู้รับผิดชอบ</b> {n.owner} </>}{n.due && <>· <b>กำหนด</b> {n.due}</>}
                        </>
                      ) : "ยังไม่ได้เขียนคำอธิบายของงวดนี้"}
                  </p>
                  <button type="button" className="nxr-btn" onClick={() => openKpi(m.key)}>ดูข้อนี้<ChevronRight aria-hidden="true" /></button>
                </article>
              );
            })}
          </div>
        ) : <p className="nxpz-empty">ทุกข้อที่ตัดสินผลแล้วถึงเป้า และไม่มีข้อที่ค้างกรอก</p>}
      </div>
    );
  };

  const yearSlide = () => {
    const trend = passRateByMonth(metrics.filter((m) => !team || m.role === team));
    // เดือนที่คิดจากตัวชี้วัดชุดอื่นทั้งหมด (ชุดเดิมก่อนเปลี่ยน) — ตารางข้างกันแสดงเฉพาะชุดของเดือนที่นำเสนอ
    // ถ้าไม่บอก คนดูจะงงว่าเส้นช่วงนั้นมาจากไหน (ตรวจบน production 2569-10-17: ม.ค.–ส.ค. มาจากชุด legacy)
    const nowKeys = new Set(inMonth.map((m) => m.key));
    const otherSet = trend.filter((t) => t.keys.length > 0 && t.keys.every((k) => !nowKeys.has(k))).map((t) => t.month);
    const pts: PresentChartPoint[] = trend.map((t) => ({
      month: t.month, label: TM(t.month), full: `${TF(t.month)} ${be}`, v: t.month <= maxMonth ? t.rate : null, valueText: t.rate != null ? `${t.rate}%` : undefined,
      part: t.month === inProgressMonth,
      tip: t.due || t.empty
        ? [t.due ? `ถึงเป้า ${t.pass} จาก ${t.due} ข้อที่ตัดสินผลแล้ว` : "ยังไม่มีข้อที่ตัดสินผล", t.empty ? `ยังไม่มีผล ${t.empty} ข้อ` : "", otherSet.includes(t.month) ? "คิดจากตัวชี้วัดชุดเดิม" : ""].filter(Boolean).join(" · ")
        : undefined,
    }));
    const otherText = otherSet.length ? (otherSet.length === 1 ? TM(otherSet[0]) : `${TM(otherSet[0])}–${TM(otherSet[otherSet.length - 1])}`) : "";
    return (
      <div className="nxpz-slide">
        <div className="nxpz-eye"><span>ภาพรวมทั้งปี</span><span>ปี {be}</span></div>
        <div className="nxpz-year">
          <section className="nx-card nx-still nxpz-mx">
            <div className="nxpz-kh"><h2>ผลรายเดือนของชุดที่นำเสนอ</h2><span className="nxpz-aside">กดช่องเพื่อไปที่ข้อและเดือนนั้น</span></div>
            <div className="nxpz-mxr hd"><span>ตัวชี้วัด</span>{monthNames.short.map((t, i) => <em key={t} className={i + 1 === month ? "on" : undefined}>{t}</em>)}</div>
            {shown.length ? shown.map((m) => (
              <div key={m.key} className="nxpz-mxr">
                <span><Code m={m} />{m.name}</span>
                {monthNames.short.map((t, i) => {
                  const q = periodOf(m, i + 1);
                  return q
                    ? <button key={t} type="button" className={`nxpz-cell${i + 1 === month ? " on" : ""}`} data-s={q.status} disabled={i + 1 > maxMonth} aria-label={`${m.name} ${q.label}: ${KPI_STATUS_META[q.status].label}${q.value != null ? ` ${q.valueText}` : ""}`} onClick={() => openKpi(m.key, i + 1)}>{KPI_STATUS_META[q.status].glyph}</button>
                    : <span key={t} className="nxpz-na" title="ไม่ได้บังคับใช้ในงวดนี้">·</span>;
                })}
              </div>
            )) : <p className="nxpz-empty">ไม่มีตัวชี้วัดที่ตรงกับตัวกรอง</p>}
            <div className="nxpz-lgd" style={{ marginTop: 10 }}>{LEGEND.map((s) => <Status key={s} status={s} label={withGlyph(s)} />)}</div>
          </section>
          <section className="nx-card nx-still nxpz-kr">
            <div className="nxpz-kh"><h2>% ถึงเป้า รายเดือน</h2></div>
            <div className="nxpz-lgd"><span data-c={1}><i />ร้อยละของข้อที่ถึงเป้า จากข้อที่ตัดสินผลแล้ว{teamLabel ? ` · ${shortRole(teamLabel)}` : ""}</span><span>เส้นประ = เดือนที่ยังไม่จบ</span>{otherText && <span>{otherText} คิดจากตัวชี้วัดชุดเดิม</span>}</div>
            <PresentChart points={pts} kind="line" max={100} suffix="%" selected={month} onPick={(mo) => refilter({ month: mo })} ariaLabel="ร้อยละของข้อที่ถึงเป้า รายเดือน" />
          </section>
        </div>
      </div>
    );
  };

  const end = () => (
    <div className="nxpz-slide nxpz-cover">
      <div className="nxpz-eye"><span>จบการนำเสนอ</span><span>{TF(month)} {be}</span></div>
      <h1>คำถามและข้อเสนอแนะ</h1>
      <div className="nxpz-glance">{countPills(counts, " ข้อ")}</div>
      <div className="nxpz-acts">
        <button type="button" className="nxr-btn" onClick={() => go(1)}>กลับไปหน้าสรุปเดือน</button>
        <button type="button" className="nxr-btn" onClick={() => setOverlay({ kind: "toc" })}><LayoutGrid aria-hidden="true" />เปิดสารบัญ</button>
        <button type="button" className="nxr-btn" onClick={() => router.push(exitHref)}>ออกจากการนำเสนอ</button>
      </div>
    </div>
  );

  const body = (s: PresentSlide) => {
    switch (s.type) {
      case "cover": return cover();
      case "summary": return summary();
      case "work": return work();
      case "who": return who();
      case "types": return types();
      case "typesCompare": return typesCompare();
      case "speed": return speed();
      case "kpiCompare": return kpiCompare();
      case "satisfaction": return satisfaction();
      case "kpi": { const m = metrics.find((x) => x.key === s.key); return m && periodOf(m, month) ? kpiSlide(m) : summary(); }
      case "follow": return follow();
      case "year": return yearSlide();
      default: return end();
    }
  };

  // ───────── หน้าต่าง ─────────
  const closeOverlay = () => setOverlay(null);
  const overlayNode = () => {
    if (!overlay) return null;
    if (overlay.kind === "toc") return (
      <Panel onClose={closeOverlay} label="สารบัญ" title={`สารบัญ · ${TF(month)} ${be}`}>
        <div className="nxpz-toc">
          {slides.map((s, i) => (
            <button key={`${s.type}:${"key" in s ? s.key : ""}`} type="button" data-s={s.type === "kpi" ? s.status : undefined} aria-current={i === index} onClick={() => go(i)}>
              <small>{i + 1}{s.type === "kpi" ? ` · ${s.code}` : ""}</small><b>{s.title}</b>{s.type === "kpi" && <Status status={s.status} />}
            </button>
          ))}
        </div>
      </Panel>
    );
    if (overlay.kind === "help") return (
      <Panel onClose={closeOverlay} label="ปุ่มลัด" title="ปุ่มลัดระหว่างนำเสนอ" narrow>
        <ul className="nxpz-help">
          {[["ถัดไป", "→ · Space · PageDown"], ["ย้อนกลับ", "← · PageUp"], ["หน้าแรก / หน้าสุดท้าย", "Home · End"], ["เดือนก่อนหน้า / เดือนถัดไป", "[ · ]"], ["สารบัญ", "G"], ["เต็มจอ", "F"], ["ตัวชี้ (จุดแดง)", "P"], ["ซ่อนแถบควบคุม", "H"], ["ปิดหน้าต่าง / แสดงแถบควบคุม", "Esc"]].map(([a, b]) => <li key={a}><span>{a}</span><kbd>{b}</kbd></li>)}
        </ul>
        <p className="nxpz-lead" style={{ fontSize: 14.5 }}>รีโมตกดสไลด์ (clicker) ใช้ได้ทันที เพราะส่งปุ่ม PageUp / PageDown · ออกจากการนำเสนอด้วยปุ่ม “ออก” มุมขวาบน</p>
      </Panel>
    );
    if (overlay.kind === "records") {
      const m = metrics.find((x) => x.key === overlay.key);
      return m ? <Panel onClose={closeOverlay} label="รายการที่นับ" title={`${m.code} ${m.name} · รายการที่นับ ${TF(month)}`}><RecordsBody metricKey={m.key} year={year} month={month} /></Panel> : null;
    }
    const o = overlay;
    const rows = scopeReqs.filter((r) => matchReq(r, o));
    // "ปริมาณงาน" นับเฉพาะเดือนที่เลือกเสมอ (ไม่ตามปุ่มสะสม)
    const list = o.by === "s" ? teamReqs.filter((r) => r.month === month && r.streamCode === o.key) : rows;
    return (
      <Panel onClose={closeOverlay} label="รายการคำร้อง" title={`${o.label} · ${list.length} ใบ`}>
        <div style={{ overflowX: "auto" }}>
          <table className="nxpz-rt">
            <thead><tr><th>เลขที่</th><th>เรื่องที่แจ้ง</th><th>ผู้แจ้ง</th><th>แผนก</th><th>ความสำคัญ</th><th>สถานะ</th><th>ตอบรับใน</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.no}>
                  <td className="no">{r.no}</td><td className="w">{r.summary}</td><td data-l="ผู้แจ้ง">{r.reporter}</td><td data-l="แผนก">{r.department ?? "—"}</td>
                  <td data-l="ความสำคัญ">{r.priorityLabel}</td><td data-l="สถานะ">{r.statusLabel}</td><td data-l="ตอบรับใน">{formatMinutes(r.ackMin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    );
  };

  if (!mounted) return <p className="nxkpi-empty" role="status">กำลังเปิดโหมดนำเสนอ…</p>;
  const isDark = resolvedTheme === "dark";

  return (
    <FullscreenPortal active>
      <div className={fontVars}>
      <div className="nasx nxpz-root">
        <div className={`nxr nxkpi nxpz${bare ? " bare" : ""}${pointer ? " pointing" : ""}`}>
          <header className="nxpz-top">
            <div className="nxpz-brand"><b>นำเสนอ KPI</b><span>{teamLabel ? shortRole(teamLabel) : "ทุกทีม"} · {shown.length} ตัวชี้วัด</span></div>
            <div className="nxpz-month">
              <button type="button" className="nxr-btn ico" aria-label="เดือนก่อนหน้า" disabled={month <= 1} onClick={() => refilter({ month: month - 1 })}><ChevronLeft aria-hidden="true" /></button>
              <Select className="nxpz-sel" aria-label="เดือนที่นำเสนอ" value={month} onChange={(e) => refilter({ month: Number(e.target.value) })}>
                {monthNames.full.slice(0, maxMonth).map((t, i) => <option key={t} value={i + 1}>{t} {be}{i + 1 === inProgressMonth ? " (ยังไม่จบ)" : ""}</option>)}
              </Select>
              <button type="button" className="nxr-btn ico" aria-label="เดือนถัดไป" disabled={month >= maxMonth} onClick={() => refilter({ month: month + 1 })}><ChevronRight aria-hidden="true" /></button>
            </div>
            <button type="button" className="nxr-btn nxpz-ftoggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)}><Filter aria-hidden="true" />ตัวกรอง{team || statusFilter ? " · ใช้อยู่" : ""}</button>
            <div className={`nxpz-filters${filtersOpen ? " open" : ""}`}>
              <div className="nx-seg" role="group" aria-label="ทีม">
                <button type="button" aria-pressed={team === ""} onClick={() => refilter({ team: "" })}>ทุกทีม</button>
                {roles.map(([k, l]) => <button key={k} type="button" aria-pressed={team === k} onClick={() => refilter({ team: k })}>{shortRole(l)}</button>)}
              </div>
              <div className="nxpz-chips" role="group" aria-label="สถานะ">{statusChips}</div>
            </div>
            <div className="nxpz-tools">
              <button type="button" className="nxr-btn ico" aria-label={isDark ? "เปลี่ยนเป็นโหมดสว่าง" : "เปลี่ยนเป็นโหมดมืด"} title="โหมดสว่างเหมาะกับห้องที่โปรเจกเตอร์สู้แสงไม่ได้" onClick={() => setTheme(isDark ? "light" : "dark")}>{isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}</button>
              <button type="button" className="nxr-btn ico" aria-label="เต็มจอ" title="เต็มจอ (F)" onClick={toggleFullscreen}><Maximize aria-hidden="true" /></button>
              <button type="button" className="nxr-btn" aria-label="ออกจากการนำเสนอ" onClick={() => router.push(exitHref)}><X aria-hidden="true" /><span className="lbl">ออก</span></button>
            </div>
          </header>

          <main className="nxpz-stage" ref={stageRef}
            onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => {
              const x0 = touchX.current; touchX.current = null;
              if (x0 == null || overlay || (e.target as HTMLElement).closest(".nxpz-plot, .nxpz-tblw, select")) return;
              const dx = e.changedTouches[0].clientX - x0;
              if (Math.abs(dx) > 70) go(Math.min(slides.length - 1, index + (dx < 0 ? 1 : -1)));
            }}>
            <React.Fragment key={`${index}:${month}:${team}:${statusFilter}`}>{body(slide)}</React.Fragment>
          </main>

          <footer className="nxpz-nav">
            <div className="nxpz-navl">
              <button type="button" className="nxr-btn" disabled={index === 0} aria-label="สไลด์ก่อนหน้า" onClick={() => go(index - 1)}><ChevronLeft aria-hidden="true" /><span className="lbl">ย้อนกลับ</span></button>
              <button type="button" className="nxr-btn" aria-label={`สารบัญ สไลด์ ${index + 1} จาก ${slides.length}`} onClick={() => setOverlay({ kind: "toc" })}><LayoutGrid aria-hidden="true" />{index + 1} / {slides.length}</button>
            </div>
            <div className="nxpz-prog" role="group" aria-label="ไปที่สไลด์">
              {slides.map((s, i) => (
                <button key={`${s.type}:${"key" in s ? s.key : ""}`} type="button" className="nxpz-seg" data-s={s.type === "kpi" ? s.status : undefined} aria-current={i === index} aria-label={`${i + 1}. ${s.title}`} title={`${i + 1}. ${s.title}`} onClick={() => go(i)}><i /></button>
              ))}
            </div>
            <div className="nxpz-navr">
              <button type="button" className="nxr-btn ico wide" aria-pressed={pointer} aria-label="ตัวชี้ จุดแดงตามเมาส์" title="ตัวชี้ (P)" onClick={() => setPointer((v) => !v)}><Crosshair aria-hidden="true" /></button>
              <button type="button" className="nxr-btn ico wide" aria-label="ปุ่มลัดทั้งหมด" title="ปุ่มลัด (?)" onClick={() => setOverlay({ kind: "help" })}><CircleHelp aria-hidden="true" /></button>
              <Elapsed />
              <button type="button" className="nxr-btn pri" disabled={index >= slides.length - 1} aria-label="สไลด์ถัดไป" onClick={() => go(index + 1)}><span className="lbl">ถัดไป</span><ChevronRight aria-hidden="true" /></button>
            </div>
          </footer>

          {overlayNode()}
          {pointer && <div ref={dotRef} className="nxpz-dot" style={{ left: -99 }} />}
        </div>
      </div>
      </div>
    </FullscreenPortal>
  );
}

type DonutPart = { key: string; label: string; n: number; s?: string; c?: number; on?: boolean; sub?: string };
/** โดนัทของโหมดนำเสนอ — SVG วงเดียว สีจาก data-s (สถานะ) หรือ data-c (ชุดข้อมูล --nx-c*) ห้ามใส่สีตรง ๆ */
function Donut({ parts, center, ariaLabel, dim }: { parts: DonutPart[]; center: React.ReactNode; ariaLabel: string; dim?: boolean }) {
  const arcs = donutArcs(parts.map((x) => x.n));
  return (
    <div className={`nxpz-dn${dim ? " dim" : ""}`} role="img" aria-label={ariaLabel}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="bg" cx="60" cy="60" r="50" />
        {arcs.map((a) => { const x = parts[a.i]; return <circle key={x.key} className={`seg${x.on ? " on" : ""}`} data-s={x.s} data-c={x.c} cx="60" cy="60" r="50" strokeDasharray={a.dash} strokeDashoffset={a.offset} />; })}
      </svg>
      <div className="nxpz-dnc">{center}</div>
    </div>
  );
}
function DonutLegend<T extends DonutPart>({ parts, label, onPick }: { parts: T[]; label: string; onPick: (x: T) => void }) {
  return (
    <div className="nxpz-dnl" role="group" aria-label={label}>
      {parts.map((x) => (
        <button key={x.key} type="button" data-s={x.s} data-c={x.c} aria-pressed={!!x.on} onClick={() => onPick(x)}>
          <i aria-hidden="true" /><span>{x.label}{x.sub && <small>{x.sub}</small>}</span><b>{x.n}</b>
        </button>
      ))}
    </div>
  );
}
function Pill({ status, children }: { status?: string; children?: React.ReactNode }) {
  return <span className="nxpz-pill" data-s={status}>{children ?? (status ? withGlyph(status as KpiStatus) : null)}</span>;
}
/** ช่อง "เปลี่ยนแปลง" ของตารางเทียบเดือนก่อน — สีกลางเสมอ (ตัวเลขที่นำมาคิดไม่มีทิศดี/แย่ของตัวเอง ทิศของ KPI อยู่ที่บรรทัดใต้ตัวเลขใหญ่แล้ว) */
function VsChange({ now, prev, unit, prevShort, pct }: { now: number | null | undefined; prev: number | null | undefined; unit: string; prevShort: string; pct: boolean }) {
  if (now == null || prev == null) return <td className="chg"><b>—</b></td>;
  const diff = Math.round((now - prev) * 100) / 100;
  const pc = pct ? pctChange(now, prev) : null;
  const sub = diff === 0 ? (unit.trim() === "จุด" ? "0 จุด" : null) : pc != null ? pctText(pc) : pct && prev === 0 ? `${prevShort} เป็น 0` : null;
  return (
    <td className="chg">
      <b>{diff === 0 ? "เท่าเดิม" : `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)}${unit}`}</b>
      {sub && <small>{sub}</small>}
    </td>
  );
}
function Code({ m }: { m: { code: string } }) {
  return <span className="nxkpi-code">{m.code}</span>;
}
/** ตัวเลขพระเอก: แยกหน่วย ("100%" / "10 นาที") ไปเป็นตัวเล็ก */
function BigNum({ text }: { text: string }) {
  const r = /^([\d.,]+)\s*(.*)$/.exec(text);
  return <span className="nxpz-num">{r ? <>{r[1]}{r[2] && <small>{r[2]}</small>}</> : text}</span>;
}
function Panel({ label, title, narrow, onClose, children }: { label: string; title: React.ReactNode; narrow?: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="nxpz-ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="nxpz-panel" role="dialog" aria-modal="true" aria-label={label} style={narrow ? { width: "min(100%, 760px)" } : undefined}>
        <div className="nxpz-ph"><h2>{title}</h2><button type="button" className="nxr-btn ico" autoFocus onClick={onClose} aria-label={`ปิด${label}`}><X aria-hidden="true" /></button></div>
        {children}
      </section>
    </div>
  );
}

/** เวลาที่ใช้ไปตั้งแต่เปิดโหมดนำเสนอ — เริ่มนับหลัง mount (ห้ามอ่านนาฬิกาตอน render) */
function Elapsed() {
  const [sec, setSec] = React.useState(0);
  React.useEffect(() => {
    const t0 = Date.now();
    const id = window.setInterval(() => setSec(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="nxpz-clock" title="เวลาที่ใช้ไป">{String(Math.floor(sec / 60)).padStart(2, "0")}:{String(sec % 60).padStart(2, "0")}</span>;
}

/** รายการที่นับของงวด — โหลดเมื่อเปิด (getKpiPeriodRecords ชุดเดียวกับใบ KPI) กรองตามผลได้ */
function RecordsBody({ metricKey, year, month }: { metricKey: string; year: number; month: number }) {
  const [state, setState] = React.useState<{ loading: boolean; error?: string; columns: string[]; records: KpiRecord[] }>({ loading: true, columns: [], records: [] });
  const [outcome, setOutcome] = React.useState<"" | "missed" | "excluded" | "counted">("");
  React.useEffect(() => {
    let alive = true;
    getKpiPeriodRecords({ metricKey, year, month }).then((res) => {
      if (!alive) return;
      if (res.success && res.data) setState({ loading: false, columns: res.data.columns, records: res.data.records });
      else setState({ loading: false, error: res.error ?? "โหลดรายการไม่สำเร็จ", columns: [], records: [] });
    }).catch(() => { if (alive) setState({ loading: false, error: "โหลดรายการไม่สำเร็จ ลองเปิดใหม่อีกครั้ง", columns: [], records: [] }); });
    return () => { alive = false; };
  }, [metricKey, year, month]);

  if (state.loading) return <p className="nxpz-empty" role="status">กำลังโหลดรายการ…</p>;
  if (state.error) return <p className="nxpz-empty" role="alert">{state.error}</p>;
  const count = (o: string) => state.records.filter((r) => !o || r.outcome === o).length;
  const list = state.records.filter((r) => !outcome || r.outcome === outcome);
  const wide = (c: string) => /เรื่อง|ชื่องาน/.test(c);
  return (
    <>
      <div className="nxpz-chips" role="group" aria-label="กรองรายการตามผล">
        {([["", "ทั้งหมด", "all"], ["missed", "ไม่ถึงเป้า", "fail"], ["excluded", "ตัดออก / รอผล", "excluded"], ["counted", "นับเข้าเป้า", "pass"]] as const).map(([o, l, s]) => (
          <button key={s} type="button" className="nxpz-chip" data-s={s} aria-pressed={outcome === o} onClick={() => setOutcome(o)}><i />{l} <b>{count(o)}</b></button>
        ))}
      </div>
      {list.length ? (
        <div style={{ overflowX: "auto" }}>
          <table className="nxpz-rt">
            <thead><tr><th>รายการ</th><th>ผล</th>{state.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className="no">{r.label}</td>
                  <td><Status status={r.outcome} label={r.outcomeLabel} /></td>
                  {r.cells.map((c, i) => <td key={state.columns[i] ?? i} data-l={state.columns[i]} className={wide(state.columns[i] ?? "") ? "w" : undefined}>{c ?? "—"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="nxpz-empty">ไม่มีรายการที่ตรงกับตัวกรองนี้</p>}
    </>
  );
}
