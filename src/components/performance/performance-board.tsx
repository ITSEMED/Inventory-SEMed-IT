"use client";

import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/use-confirm";

import { Fragment, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { LeaveType } from "@prisma/client";
import { toast } from "sonner";
import {
  addLeaveEntry, addSkill, deleteLeaveEntry, deleteSkill, renameSkill, setSkillLevel,
} from "@/lib/actions/performance";
import { computeScore, gradeOf, isAwayToday, usedDays } from "@/lib/performance/scoring";
import { pointsToNextRank } from "@/lib/performance/rank";
import { isRated } from "@/lib/performance/summary";
import { GRADE_THRESHOLDS, LEAVE_LABELS, LEAVE_QUOTAS as DEFAULT_LEAVE_QUOTAS, LEAVE_TYPES } from "@/lib/performance/constants";
import { Tag } from "@/components/settings/nx-data-parts";
import { accentProps } from "./accent";
import { AccentPicker } from "./accent-picker";
import { usePersisted } from "./use-persisted";
import { ModeToggle, type Mode } from "./mode-toggle";
import { FullscreenButton } from "./fullscreen-button";
import { SkillRadar } from "./skill-radar";
import { SkillEditor } from "./skill-editor";
import { LeaveLog, LEAVE_TYPE_COLOR } from "./leave-log";
import { Portrait } from "./portrait";
import { ProfileClip } from "./profile-clip";
import { AddLeaveDialog } from "./add-leave-dialog";
import { SatisfactionCard, ServiceStars } from "./satisfaction-card";
import { SkillDialog } from "./skill-dialog";
import type { BoardEmployee, BoardSkill } from "./types";
import { TH_TIME_ZONE } from "@/lib/utils";

/** นาฬิกามุมหัวบอร์ด — คอมโพเนนต์ใบของตัวเอง ให้ re-render แค่ตรงนี้ทุกวินาที (เดิม state อยู่ใน PerformanceBoard ทั้งบอร์ด render ใหม่ทุก 1 วินาที) */
function BoardClock() {
  const [clock, setClock] = useState("");
  useEffect(() => {
    const fmt = () => new Date().toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: TH_TIME_ZONE });
    setClock(fmt());
    const t = setInterval(() => setClock(fmt()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span>{clock}</span>;
}

/** โหมด TV หมุนไปคนถัดไปทุกกี่มิลลิวินาที (แถบเวลาบนการ์ดหลักใช้ค่าเดียวกัน) */
const TV_ROTATE_MS = 15_000;

/** ขีดแบ่งขั้นบนแถบ EXP — มาจาก GRADE_THRESHOLDS ที่เดียว เรียงต่ำ → สูง */
const RANK_MARKS = [...GRADE_THRESHOLDS].reverse();

/** แท็บของแผงขวา — กดเลข 1–4 ตามลำดับนี้ */
const TABS = [
  { key: "stat", name: "ค่าสถานะ" },
  { key: "leave", name: "วันลา" },
  { key: "rate", name: "รีวิว" },
  { key: "clip", name: "คลิป" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

/**
 * หน้าสถานะตัวละคร แบบจอเกม (ผู้ใช้เลือก 2569-11-02) — แถบเครื่องมือ → สามช่อง: ชื่อ ดาว เลเวล EXP | คลิปกลางจอ | แท็บ
 * ค่าสถานะ+เรดาร์ · วันลา · รีวิว · คลิป → แถวตัวละครสลับคน · ทั้งหน้าพอดีจอ ส่วนแผงขวาเลื่อนในตัวเอง
 * โหมด TV: ดูอย่างเดียว ซ่อนปุ่มแก้ไข หมุนคนอัตโนมัติทุก 15 วิ (หยุดได้)
 * ข้อมูลทีมและปีอยู่ที่ performance-page-client.tsx · สลับคนไม่ใช่ navigation จริง
 */
export function PerformanceBoard({
  employees,
  setEmployees,
  skills,
  setSkills,
  year,
  years,
  onYearChange,
  canEdit,
  leaveQuotas = DEFAULT_LEAVE_QUOTAS,
  employeeId,
  accentCount,
  onSelect,
  onBack,
}: {
  employees: BoardEmployee[];
  setEmployees: Dispatch<SetStateAction<BoardEmployee[]>>;
  skills: BoardSkill[];
  setSkills: Dispatch<SetStateAction<BoardSkill[]>>;
  year: number;
  years: number[];
  onYearChange: (year: number) => void;
  canEdit: boolean;
  /** โควตาวันลาต่อปี ต่อประเภท — มาจาก Settings > ระบบ > โควตาวันลา (fallback เป็นค่า default ถ้าไม่ได้ส่งมา) */
  leaveQuotas?: Record<LeaveType, number>;
  /** คนที่กำลังดูอยู่ */
  employeeId: number;
  accentCount: number;
  /** สลับไปดูคนอื่น (แถวตัวละคร ปุ่มซ้าย/ขวา และลูกศรคีย์บอร์ด) */
  onSelect: (id: number) => void;
  /** กลับไปหน้าเลือกตัวละคร — สลับ state ฝั่ง client เฉยๆ ไม่ใช่ navigation จริง (ดู performance-page-client.tsx) */
  onBack: () => void;
}) {
  const { confirm, dialog } = useConfirm();
  const [mode, setMode] = usePersisted<Mode>("pb-mode", "desk");
  const [rotatePref, setRotatePref] = usePersisted<"on" | "off">("pb-tv-auto", "on");
  const autoRotate = rotatePref === "on";
  const tv = mode === "tv";
  // โหมด TV ดูอย่างเดียว — ซ่อนปุ่มแก้ไขทุกจุด (สิทธิ์จริงยังตรวจฝั่ง server ทุก action)
  const editable = canEdit && !tv;
  // ตัวกรองการลาต้อง deep-link ได้ (แชร์ลิงก์, back/forward คืนสถานะ) จึงอ่าน/เขียนผ่าน URL query
  const [filter, setFilter] = useState<LeaveType | null>(() => {
    const fromUrl = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("filter");
    return (LEAVE_TYPES as readonly string[]).includes(fromUrl ?? "") ? (fromUrl as LeaveType) : null;
  });
  const [tab, setTab] = useState<TabKey>(() => (filter ? "leave" : "stat"));
  const [clipHost, setClipHost] = useState<HTMLDivElement | null>(null);
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});
  const [replaySignal, setReplaySignal] = useState(0);
  const [scoreShown, setScoreShown] = useState(0);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [skillDialog, setSkillDialog] = useState<{ open: boolean; skill: BoardSkill | null }>({ open: false, skill: null });


  const me = useMemo(() => employees.find((e) => e.id === employeeId) ?? employees[0], [employees, employeeId]);

  const targetScore = me ? computeScore(skills.map((s) => me.skillLevels[s.id] ?? 0), me.leaveEntries, year).total : 0;
  const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // count-up animation ตอนเปลี่ยนคนที่เลือก (ข้ามถ้า reduced-motion)
  useEffect(() => {
    if (reducedMotion) { setScoreShown(targetScore); return; }
    const t0 = Date.now();
    setScoreShown(0);
    const iv = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / 1000);
      setScoreShown(Math.round(targetScore * (1 - Math.pow(1 - k, 3))));
      if (k >= 1) clearInterval(iv);
    }, 32);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeId, targetScore, replaySignal]);

  // ลูกศรซ้าย/ขวาสลับคน (นอกช่องกรอก/ตัวเลือก/หน้าต่างที่เปิดอยู่) — แย่งลูกศรของกลุ่มปุ่มวิทยุ (โหมด Desk/TV) ไม่ได้
  useEffect(() => {
    if (!me || employees.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, select, textarea, [role='dialog']") || document.querySelector("[role='dialog'][data-state='open']")) return;
      if (e.key === "Escape") { if (tv) return; onBack(); return; }
      const tabAt = TABS[Number(e.key) - 1];
      if (tabAt) { setTab(tabAt.key); return; }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (el?.closest("[role='radiogroup'], [role='slider'], [role='tablist']")) return;
      const i = employees.findIndex((x) => x.id === me.id);
      const n = employees.length;
      const next = employees[(i + (e.key === "ArrowLeft" ? -1 : 1) + n) % n];
      e.preventDefault();
      switchTo(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employees, me?.id, tv]);

  // โหมด TV: หมุนไปคนถัดไปเอง — เริ่มนับใหม่ทุกครั้งที่เปลี่ยนคน (กด ‹ › หรือลูกศรเองก็นับใหม่)
  useEffect(() => {
    if (!tv || !autoRotate || !me || employees.length < 2) return;
    const t = setTimeout(() => {
      const i = employees.findIndex((x) => x.id === me.id);
      switchTo(employees[(i + 1) % employees.length].id);
    }, TV_ROTATE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tv, autoRotate, employees, me?.id]);

  // อัปเดต URL แค่ให้แชร์ลิงก์ได้ — ใช้ history.replaceState เพราะ router.replace() สั่ง re-fetch ทั้งหน้าจากเซิร์ฟเวอร์ (/performance เป็น force-dynamic)
  const updateFilterUrl = (next: LeaveType | null) => {
    const params = new URLSearchParams(window.location.search);
    if (next) params.set("filter", next);
    else params.delete("filter");
    window.history.replaceState(null, "", `?${params.toString()}`);
  };

  // สลับไปดูคนอื่น — ตัวกรองประเภทการลาเป็นของคนเดิม ล้างทิ้งเพื่อไม่ให้เห็นรายการว่างเพราะกรองค้าง
  const switchTo = (id: number) => {
    if (id === employeeId) return;
    setFilter(null);
    updateFilterUrl(null);
    onSelect(id);
  };

  const away = employees.filter((e) => isAwayToday(e.leaveEntries));

  if (!me) {
    return <div className="nx-card nx-still nxdm-empty">ยังไม่มีพนักงานในแผนกไอที</div>;
  }

  const scoreBreak = computeScore(skills.map((s) => me.skillLevels[s.id] ?? 0), me.leaveEntries, year);
  const rated = isRated(me.skillLevels, skills);
  const grade = gradeOf(scoreBreak.total);
  const next = pointsToNextRank(scoreBreak.total);
  const nameWords = me.fullName.split(/\s+/).filter(Boolean);
  const idx = employees.findIndex((e) => e.id === me.id);
  const tabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = TABS[(i + (e.key === "ArrowLeft" ? -1 : 1) + TABS.length) % TABS.length].key;
    setTab(next);
    tabRefs.current[next]?.focus();
  };
  const prev = employees[(idx - 1 + employees.length) % employees.length];
  const following = employees[(idx + 1) % employees.length];
  const meAway = isAwayToday(me.leaveEntries);

  return (
    <>
    <div className="nxpb-st" data-mode={mode}>

        {/* ── แถบเครื่องมือ ── */}
        <div className="nxpb-bar">
          {!tv && (
            <button type="button" className="nxr-btn" onClick={onBack}>
              <ArrowLeft aria-hidden /> เลือกตัวละคร
            </button>
          )}
          <span className="nxpb-who">
            <button type="button" className="nxr-btn" onClick={() => switchTo(prev.id)} disabled={employees.length < 2} aria-label={`ก่อนหน้า: ${prev.fullName}`}>
              <ChevronLeft aria-hidden />
            </button>
            <span className="cnt">{String(idx + 1).padStart(2, "0")} / {String(employees.length).padStart(2, "0")}</span>
            <button type="button" className="nxr-btn" onClick={() => switchTo(following.id)} disabled={employees.length < 2} aria-label={`ถัดไป: ${following.fullName}`}>
              <ChevronRight aria-hidden />
            </button>
          </span>
          {tv && employees.length > 1 && (
            <button
              type="button"
              className="nxr-btn nxpb-auto"
              aria-pressed={autoRotate}
              aria-label={autoRotate ? "หยุดหมุนคนอัตโนมัติ" : "เริ่มหมุนคนอัตโนมัติ"}
              onClick={() => setRotatePref(autoRotate ? "off" : "on")}
            >
              {autoRotate ? <><Pause aria-hidden /> หมุนทุก {TV_ROTATE_MS / 1000} วิ</> : <><Play aria-hidden /> หยุดหมุนอยู่</>}
            </button>
          )}
          <span className="nxpb-away">
            <Tag tone={away.length ? "warn" : "ok"}>ลาวันนี้</Tag>
            {away.length ? away.map((x) => x.fullName).join(" · ") : "ไม่มีใครลา — ทีมครบ"}
          </span>
          <span className="nxpb-sp" />
          <span className="nxpb-clock"><i aria-hidden="true" /><BoardClock /></span>
          <ModeToggle mode={mode} setMode={setMode} />
          <FullscreenButton />
          {!tv && (
            <div className="nxr-selw nxpb-year">
              <Select aria-label="ปี" value={String(year)} onChange={(e) => onYearChange(Number(e.target.value))}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </Select>
            </div>
          )}
        </div>

        <div className="nxpb-stage">
          {/* ── ซ้าย: ชื่อ ดาวจากผู้แจ้ง เลเวล แถบ EXP ── */}
          <section className="nxpb-left">
            <span className="no">{String(idx + 1).padStart(2, "0")} / {String(employees.length).padStart(2, "0")}</span>
            {/* แยกคำให้ตัดบรรทัดที่ช่องว่างเท่านั้น — ชื่อไทยไม่มีช่องว่างในคำ เบราว์เซอร์ตัดกลางนามสกุลได้
                ช่องว่างต้องอยู่นอก .w: เป็น inline-block ช่องว่างท้ายกล่องจะถูกยุบ ชื่อกับนามสกุลติดกัน */}
            <h2 aria-live="polite">{nameWords.map((w, i) => <Fragment key={i}>{i > 0 ? " " : null}<span className="w">{w}</span></Fragment>)}</h2>
            <p className="rl">{me.jobTitle ?? me.departmentName ?? ""}{me.jobTitle && me.departmentName ? ` · ${me.departmentName}` : ""}</p>
            <div className="tags"><Tag tone={meAway ? "warn" : "ok"}>{meAway ? "ลาอยู่วันนี้" : "ว่าง พร้อมทำงาน"}</Tag></div>
            <ServiceStars ratings={me.ratings} closedCount={me.ratableClosedCount} />
            <div className="nxpb-lv">
              <b>{reducedMotion ? scoreBreak.total : scoreShown}</b>
              <span className="s">
                <span>LEVEL / 100</span>
                {rated ? <span className="g">{grade}</span> : <span className="g un">ยังไม่จัดอันดับ</span>}
              </span>
            </div>
            {/* แถบ EXP — บันไดอันดับยุบเป็นแถบเดียว ขีดแบ่งตามเกณฑ์จริงใน GRADE_THRESHOLDS */}
            <div className={rated ? "nxpb-exp" : "nxpb-exp un"}>
              <div
                className="track"
                style={{ "--p": scoreBreak.total / 100 } as React.CSSProperties}
                role="img"
                aria-label={`คะแนน ${scoreBreak.total} จาก 100${rated ? ` ขั้น ${grade}` : " ยังไม่จัดอันดับ"}`}
              >
                {RANK_MARKS.slice(1).map((t) => <i key={t.grade} style={{ left: `${t.min}%` }} />)}
              </div>
              <div className="marks" aria-hidden="true">
                {RANK_MARKS.map((t) => (
                  <span key={t.grade} style={{ left: `${t.min}%` }} className={rated && t.grade === grade ? "on" : undefined}>{t.grade}</span>
                ))}
              </div>
              <div className="cap">
                <span>
                  {!rated ? "ยังไม่จัดอันดับ — ให้ระดับทักษะเพื่อเริ่มจัดอันดับ" : next ? <>อีก <b>{next.points} คะแนน</b> ถึง {next.grade}</> : "อยู่ขั้นสูงสุดแล้ว"}
                </span>
                <span className="parts">
                  ทักษะ {scoreBreak.skillPart}/70 · วินัยการลา {scoreBreak.attendancePart}/30
                  {scoreBreak.unplannedDays ? ` · ลาไม่ล่วงหน้า ${scoreBreak.unplannedDays} วัน` : ""}
                </span>
              </div>
            </div>
          </section>

          {/* ── กลาง: คลิปตัวละคร ── */}
          <section className="nxpb-art" aria-label={`คลิปของ ${me.fullName}`}>
            {tv && employees.length > 1 && (
              <i key={me.id} className={autoRotate ? "nxpb-rot" : "nxpb-rot paused"} style={{ "--dur": `${TV_ROTATE_MS}ms` } as React.CSSProperties} aria-hidden="true" />
            )}
            <ProfileClip
              employee={me}
              canEdit={editable}
              replaySignal={replaySignal}
              toolsHost={tab === "clip" ? clipHost : null}
              onUploaded={(previewUrl, clipAccent) => {
                setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, clipUrl: previewUrl, clipAccent } : e)));
                setReplaySignal((n) => n + 1);
              }}
              onRemoved={() => {
                setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, clipUrl: null, clipAccent: null } : e)));
              }}
            />
            <svg className="nxpb-edge" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="6,0 100,0 94,100 0,100" /></svg>
          </section>

          {/* ── ขวา: แท็บ ── */}
          <section className="nxpb-right">
            <div className="nxpb-tabs" role="tablist" aria-label="ข้อมูลตัวละคร">
              {TABS.map((t, i) => (
                <button
                  key={t.key}
                  ref={(el) => { tabRefs.current[t.key] = el; }}
                  type="button"
                  role="tab"
                  id={`nxpb-tab-${t.key}`}
                  aria-selected={tab === t.key}
                  aria-controls="nxpb-pane"
                  tabIndex={tab === t.key ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  onKeyDown={(e) => tabKeyDown(e, i)}
                ><span>{t.name}</span></button>
              ))}
            </div>
            <div className={tab === "stat" ? "nxpb-pane st" : "nxpb-pane"} id="nxpb-pane" role="tabpanel" aria-labelledby={`nxpb-tab-${tab}`} tabIndex={0}>
              {tab === "stat" && (
                <>
                  <SkillEditor
                    rated={rated}
                    skills={skills}
                    employee={me}
                    canEdit={editable}
                    onAdd={() => setSkillDialog({ open: true, skill: null })}
                    onRename={(s) => setSkillDialog({ open: true, skill: s })}
                    onDelete={async (skillId) => {
                      if (!(await confirm({ title: "ลบทักษะนี้?", description: "ข้อมูลระดับทักษะของทุกคนในรายการนี้จะหายไปด้วย" }))) return;
                      const res = await deleteSkill(skillId);
                      if (!res.ok) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
                      setSkills((cur) => cur.filter((s) => s.id !== skillId));
                    }}
                    onLevelChange={async (skillId, level) => {
                      const prevLevel = me.skillLevels[skillId];
                      setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, skillLevels: { ...e.skillLevels, [skillId]: level } } : e)));
                      const res = await setSkillLevel({ employeeId: me.id, skillId, level });
                      if (!res.ok) {
                        toast.error(res.error ?? "บันทึกไม่สำเร็จ");
                        // เดิมค้างค่าที่บันทึกไม่สำเร็จไว้บนจอ — ต้อง revert กลับค่าจริงไม่งั้นคะแนนที่โชว์ไม่ตรงกับ DB
                        setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, skillLevels: { ...e.skillLevels, [skillId]: prevLevel } } : e)));
                      }
                    }}
                  />
                  <SkillRadar
                    data={skills.map((s) => ({ key: s.key, label: s.label, level: me.skillLevels[s.id] ?? 0 }))}
                    rated={rated}
                    emptyHint={editable ? "กด “แก้ค่าสถานะ” ด้านบน" : "ผู้มีสิทธิ์ยังไม่ได้ให้ระดับ"}
                  />
                </>
              )}
              {tab === "leave" && (
                <>
                  <h3 className="nxpb-ph">วันลาคงเหลือ {year} <small>กดช่องเพื่อกรองประวัติด้านล่าง</small></h3>
                  <div className="nxpb-res" role="group" aria-label="โควตาวันลา">
                    {LEAVE_TYPES.map((type) => {
                      const quota = leaveQuotas[type];
                      const used = usedDays(me.leaveEntries, type, year);
                      const count = me.leaveEntries.filter((e) => e.type === type && e.date.startsWith(String(year))).length;
                      const left = quota - used;
                      const on = filter === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          aria-pressed={on}
                          style={{ "--p": quota > 0 ? Math.min(1, used / quota) : 0, "--c": LEAVE_TYPE_COLOR[type] } as React.CSSProperties}
                          onClick={() => {
                            const nextFilter = on ? null : type;
                            setFilter(nextFilter);
                            updateFilterUrl(nextFilter);
                          }}
                        >
                          <span className="k">{LEAVE_LABELS[type]}<i aria-hidden="true" /></span>
                          <span className="n">{left >= 0 ? left : `เกิน ${-left}`}<small>/ {quota} วัน</small></span>
                          <span className="bar" aria-hidden="true" />
                          <span className="u">ใช้ {used} · {count} ครั้ง</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="nxpb-card">
                    <LeaveLog
                      entries={me.leaveEntries}
                      year={year}
                      filter={filter}
                      canEdit={editable}
                      onAdd={() => setLeaveDialogOpen(true)}
                      onDelete={async (id) => {
                        if (!(await confirm({ title: "ลบบันทึกการลานี้?", description: "โควตาวันลาคงเหลือจะถูกคำนวณใหม่" }))) return;
                        const res = await deleteLeaveEntry(id);
                        if (!res.ok) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
                        setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, leaveEntries: e.leaveEntries.filter((x) => x.id !== id) } : e)));
                      }}
                    />
                  </div>
                </>
              )}
              {/* คะแนนจากผู้แจ้ง (แสดงอย่างเดียว ไม่นับในคะแนนรวมด้านบน) */}
              {tab === "rate" && <SatisfactionCard key={me.id} ratings={me.ratings} closedCount={me.ratableClosedCount} year={year} />}
              {tab === "clip" && (
                <>
                  <h3 className="nxpb-ph">คลิปตัวละคร</h3>
                  <div ref={setClipHost} />
                  <AccentPicker
                    key={me.id}
                    employee={me}
                    canEdit={editable}
                    onChange={(accentColor) => setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, accentColor } : e)))}
                  />
                </>
              )}
            </div>
          </section>
        </div>

        {/* ── แถวตัวละคร ── */}
        <div className="nxpb-dock">
          <div className="nxpb-roster" role="group" aria-label="เลือกตัวละคร">
            {employees.map((e, i) => (
              <button
                key={e.id}
                type="button"
                className="t"
                {...accentProps(e, i % accentCount)}
                aria-pressed={e.id === me.id}
                aria-label={`ดูสถานะของ ${e.fullName}`}
                onClick={() => switchTo(e.id)}
              >
                <span className="in"><Portrait employee={e} sizes="170px" /></span>
                <span className="lb">
                  <span>{e.fullName.trim().split(/\s+/)[0]}</span>
                  <b>{computeScore(skills.map((s) => e.skillLevels[s.id] ?? 0), e.leaveEntries, year).total}</b>
                </span>
              </button>
            ))}
          </div>
          <div className="nxpb-keys">
            <span><kbd>←</kbd><kbd>→</kbd>เปลี่ยนตัวละคร</span>
            <span><kbd>1</kbd><kbd>4</kbd>เปลี่ยนแท็บ</span>
            {!tv && <span><kbd>Esc</kbd>กลับไปเลือก</span>}
          </div>
        </div>

      <AddLeaveDialog
        open={leaveDialogOpen}
        onOpenChange={setLeaveDialogOpen}
        defaultType={filter ?? "annual"}
        onSubmit={async (input) => {
          const res = await addLeaveEntry({ employeeId: me.id, ...input });
          if (!res.ok || !res.entry) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return false; }
          setEmployees((cur) => cur.map((e) => (e.id === me.id ? { ...e, leaveEntries: [res.entry!, ...e.leaveEntries] } : e)));
          toast.success("บันทึกการลาแล้ว");
          return true;
        }}
      />
      <SkillDialog
        open={skillDialog.open}
        onOpenChange={(open) => setSkillDialog((s) => ({ ...s, open }))}
        skill={skillDialog.skill}
        onSubmit={async ({ skillId, label }) => {
          if (skillId) {
            const res = await renameSkill({ skillId, label });
            if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return false; }
            setSkills((cur) => cur.map((s) => (s.id === skillId ? { ...s, label: label.trim() } : s)));
          } else {
            const res = await addSkill(label);
            if (!res.ok || !res.skill) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return false; }
            setSkills((cur) => [...cur, res.skill!]);
          }
          return true;
        }}
      />
    </div>
    {dialog}
    </>
  );
}
