"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Tag } from "@/components/settings/nx-data-parts";
import { computeScore, gradeOf, isAwayToday } from "@/lib/performance/scoring";
import { MAX_SKILL_LEVEL } from "@/lib/performance/constants";
import { isRated, topSkill } from "@/lib/performance/summary";
import { accentProps } from "./accent";
import { ModeToggle, type Mode } from "./mode-toggle";
import { Portrait } from "./portrait";
import { ServiceStars } from "./satisfaction-card";
import type { BoardEmployee, BoardSkill } from "./types";

const ATTRACT_IDLE_MS = 15000;
const ATTRACT_STEP_MS = 1800;
const CONFIRM_MS = 380;
const PLAY_MODE_KEY = "pb-cs-play-mode";

type PlayMode = "hover" | "all";

const CORNERS = ["lt", "rt", "lb", "rb"] as const;
/** แถวทักษะที่แผงข้างภาพรับได้ — เกินนี้เลือกตัวระดับสูงสุดก่อน (เพิ่มทักษะได้ที่ "จัดการทักษะ") */
const PANEL_SKILL_ROWS = 7;
const PIPS = Array.from({ length: MAX_SKILL_LEVEL }, (_, i) => i + 1);

/** แถบทักษะในแผงข้างภาพ — ใช้เงื่อนไขป้าย "เด่น" แบบเดียวกับ skill-editor (ระดับเท่ากันทุกด้าน = ไม่มีตัวเด่น) */
function PanelSkills({ levels, skills }: { levels: Record<number, number>; skills: BoardSkill[] }) {
  const levelOf = (s: BoardSkill) => Math.min(MAX_SKILL_LEVEL, levels[s.id] ?? 0);
  const all = skills.map(levelOf);
  const max = Math.max(0, ...all);
  const hasTop = max > 0 && new Set(all).size > 1;
  const shown = skills.length > PANEL_SKILL_ROWS
    ? [...skills].sort((a, b) => levelOf(b) - levelOf(a)).slice(0, PANEL_SKILL_ROWS)
    : skills;
  return (
    <span className="mid">
      <span className="h">{shown.length < skills.length ? `ทักษะสูงสุด ${shown.length} จาก ${skills.length} ด้าน` : `ทักษะ ${skills.length} ด้าน`}</span>
      {shown.map((s) => {
        const level = levelOf(s);
        return (
          <span key={s.id} className={hasTop && level === max ? "row top" : "row"}>
            <span className="lb">{s.label}</span>
            <span className="nxpb-pips" aria-hidden="true">{PIPS.map((n) => <i key={n} className={n <= level ? "on" : undefined} />)}</span>
            <b>{level}</b>
          </span>
        );
      })}
    </span>
  );
}

/**
 * แผ่นตัวละครหนึ่งแผ่นในแถวยืนเรียง — แผ่นที่ชี้อยู่ (cur) กางกว้างและโชว์ข้อมูลครบ แผ่นอื่นหุบ
 * ทั้งแผ่นเป็นปุ่มเดียว (ปุ่ม "ดูสถานะ" ข้างในเป็นแค่ป้าย ห้ามซ้อน button ใน button)
 */
function Panel({
  employee, index, accent, skills, year, current, confirming, playing, hoverCapable, onPoint, onChoose,
}: {
  employee: BoardEmployee;
  index: number;
  accent: number;
  skills: BoardSkill[];
  year: number;
  current: boolean;
  confirming: boolean;
  playing: boolean;
  /** อุปกรณ์มีเมาส์ — จอสัมผัสจำลอง mouseenter ตอนแตะ ถ้าให้ชี้แล้วย้ายเคอร์เซอร์ แตะครั้งแรกจะกลายเป็นเลือกทันที */
  hoverCapable: boolean;
  /** เมาส์/คีย์บอร์ดชี้มาที่แผ่นนี้ — แค่ย้ายเคอร์เซอร์ ยังไม่เลือก */
  onPoint: () => void;
  onChoose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const levels = employee.skillLevels;
  const rated = isRated(levels, skills);
  const score = computeScore(skills.map((s) => levels[s.id] ?? 0), employee.leaveEntries, year).total;
  const top = topSkill(levels, skills);
  const away = isAwayToday(employee.leaveEntries);
  const firstName = employee.fullName.trim().split(/\s+/)[0] ?? employee.fullName;

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (playing) v.play().catch(() => {});
    else { v.pause(); v.currentTime = 0; }
  }, [playing]);

  // สลับแท็บออกไป → เบราว์เซอร์ pause/reclaim วิดีโอพื้นหลังเอง แล้วตอนกลับมามักกระพริบดำก่อนเฟรมใหม่จะ decode ทัน
  // ป้องกันโดย pause เองล่วงหน้าตอนแท็บซ่อน แล้วค่อย resume เฉพาะตัวที่กำลังเล่นอยู่จริงตอนแท็บกลับมา
  useEffect(() => {
    const wasPlaying = { current: false };
    const onVisibility = () => {
      const v = videoRef.current;
      if (!v) return;
      if (document.hidden) {
        wasPlaying.current = !v.paused;
        v.pause();
      } else if (wasPlaying.current) {
        v.play().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return (
    <button
      type="button"
      className={`nxpb-pan${current ? " cur" : ""}${confirming ? " go" : ""}`}
      data-pan={employee.id}
      {...accentProps(employee, accent, { animationDelay: `${Math.min(index, 10) * 0.05}s` })}
      aria-current={current}
      aria-label={current ? `ดูสถานะของ ${employee.fullName}` : `เลือก ${employee.fullName}`}
      onClick={onChoose}
      onMouseEnter={hoverCapable ? onPoint : undefined}
      onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) onPoint(); }}
    >
      <span className="in">
      {employee.clipUrl ? (
        <video
          ref={videoRef}
          src={employee.clipUrl}
          poster={employee.clipPosterUrl ?? undefined}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden
        />
      ) : (
        <Portrait employee={employee} sizes="(max-width: 700px) 100vw, 460px" />
      )}
      {CORNERS.map((c) => <i key={c} className={`nxpb-corner ${c}`} aria-hidden="true" />)}
      <span className="no">{String(index + 1).padStart(2, "0")}</span>
      {away && <span className="away"><Tag tone="warn">ลาอยู่</Tag></span>}
      <span className="foot">
        <span className="mini">
          <b>{firstName}</b>
          <small>{score}{rated ? "" : " · ยังไม่ประเมิน"}</small>
        </span>
        <span className="full">
          <span>
            <span className="nm">{employee.fullName}</span>
            <span className="rl">{employee.jobTitle ?? employee.departmentName ?? ""}</span>
          </span>
          <PanelSkills levels={levels} skills={skills} />
          <span className="nxpb-facts">
            <span><span>คะแนน</span><b>{score}</b></span>
            <span><span>อันดับ</span><b className="sm">{rated ? gradeOf(score) : "ยังไม่ประเมิน"}</b></span>
            <span className="f-top"><span>ทักษะเด่น</span><b className="sm">{top ? `${top.label} ${top.level}/${MAX_SKILL_LEVEL}` : "—"}</b></span>
            {/* แสดงอย่างเดียว ไม่นับเข้าคะแนนรวม/เกรด */}
            <span className="f-rate"><ServiceStars ratings={employee.ratings} closedCount={employee.ratableClosedCount} compact /></span>
            <span className="f-today"><span>วันนี้</span><b className="sm">{away ? "ลาอยู่" : "ว่าง"}</b></span>
            <span className="push nxr-btn pri">ดูสถานะ<ChevronRight aria-hidden="true" /></span>
          </span>
        </span>
      </span>
      </span>
    </button>
  );
}

/** สวิตช์ "เล่นพร้อมกันทั้งหมด" vs "เล่นเฉพาะตอนชี้" — ตัวจริงที่จำค่าไว้ (ไม่ใช่ปุ่ม preview ชั่วคราวแบบ mockup) */
function PlayModeToggle({ mode, setMode }: { mode: PlayMode; setMode: (m: PlayMode) => void }) {
  const OPTIONS: { key: PlayMode; name: string }[] = [
    { key: "hover", name: "เล่นเฉพาะตอนชี้" },
    { key: "all", name: "เล่นพร้อมกันทั้งหมด" },
  ];
  return (
    <div role="radiogroup" aria-label="รูปแบบการเล่นวิดีโอ" className="nxpb-seg">
      {OPTIONS.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={mode === o.key}
          onClick={() => setMode(o.key)}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

export function CharacterSelect({
  employees, skills, year, initialId, accentCount, onPoint, onSelect,
}: {
  employees: BoardEmployee[];
  skills: BoardSkill[];
  year: number;
  /** ตัวที่เคอร์เซอร์อยู่ตอนเปิดหน้า (กลับมาจากหน้าสถานะ = คนที่เพิ่งดู) */
  initialId: number | null;
  accentCount: number;
  /** แจ้งคนที่เคอร์เซอร์อยู่ ให้ทั้งจอเปลี่ยนสีและพื้นหลังตาม */
  onPoint: (id: number | null) => void;
  onSelect: (id: number) => void;
}) {
  const [mode, setMode] = useState<Mode>("desk");
  const [playMode, setPlayMode] = useState<PlayMode>("hover");
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [cursorId, setCursorId] = useState<number | null>(() =>
    initialId != null && employees.some((e) => e.id === initialId) ? initialId : (employees[0]?.id ?? null));
  const [hoverCapable, setHoverCapable] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attractTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lineRef = useRef<HTMLDivElement>(null);

  useEffect(() => { onPoint(cursorId); }, [cursorId, onPoint]);

  useEffect(() => {
    const saved = window.localStorage.getItem("pb-mode") as Mode | null;
    if (saved) setMode(saved);
    const savedPlay = window.localStorage.getItem(PLAY_MODE_KEY) as PlayMode | null;
    if (savedPlay) setPlayMode(savedPlay);
    setHoverCapable(window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  }, []);
  const setModeAndSave = (m: Mode) => { setMode(m); window.localStorage.setItem("pb-mode", m); };
  const setPlayModeAndSave = (m: PlayMode) => { setPlayMode(m); window.localStorage.setItem(PLAY_MODE_KEY, m); };
  const playAll = playMode === "all";

  // attract mode: ไม่มีใครโต้ตอบนานพอ → ไล่เคอร์เซอร์ทีละแผ่น, มีการโต้ตอบเมื่อไหร่หยุดทันที
  const stopAttract = () => {
    if (attractTimer.current) { clearInterval(attractTimer.current); attractTimer.current = null; }
  };
  const armIdleTimer = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      let i = 0;
      attractTimer.current = setInterval(() => {
        setCursorId(employees[i % employees.length]?.id ?? null);
        i += 1;
      }, ATTRACT_STEP_MS);
    }, ATTRACT_IDLE_MS);
  };

  useEffect(() => {
    if (playAll) return; // ทุกแผ่นเล่นพร้อมกันอยู่แล้ว — ไม่ต้องมี attract mode มาไล่เคอร์เซอร์ซ้ำ
    armIdleTimer();
    const onActivity = () => { stopAttract(); armIdleTimer(); };
    // สลับไปแท็บอื่น = ไม่มีใครแตะจอ ก็ยังนับเป็น "idle" ได้ ทำให้ attract mode เผลอไล่เคอร์เซอร์/เล่นวิดีโอ
    // อยู่หลังฉากตอนแท็บถูกซ่อน — ตัดตรงนี้: ซ่อนแท็บให้หยุดเลย, กลับมาให้นับเวลาใหม่เหมือนเพิ่งมีการโต้ตอบ
    const onVisibility = () => {
      if (document.hidden) { stopAttract(); if (idleTimer.current) clearTimeout(idleTimer.current); }
      else onActivity();
    };
    window.addEventListener("pointermove", onActivity);
    window.addEventListener("keydown", onActivity);
    window.addEventListener("touchstart", onActivity);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopAttract();
      window.removeEventListener("pointermove", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("touchstart", onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employees.length, playAll]);

  const point = (id: number) => { stopAttract(); setCursorId(id); };

  const choose = (id: number) => {
    // แตะครั้งแรกบนจอสัมผัส = ย้ายเคอร์เซอร์ไปแผ่นนั้น (กางออกให้ดูก่อน) แตะซ้ำที่แผ่นเดิมถึงจะเลือก
    // เมาส์ชี้แล้วเคอร์เซอร์อยู่ที่แผ่นนั้นอยู่แล้ว คลิกครั้งเดียวเลือกเลย
    if (id !== cursorId) { point(id); return; }
    stopAttract();
    setConfirmingId(id);
    setTimeout(() => onSelect(id), CONFIRM_MS);
  };

  // ลูกศรเลื่อนเคอร์เซอร์ (วนรอบ) — ดักเฉพาะตอนโฟกัสอยู่ในแถวแผ่น ไม่แย่งลูกศรของสวิตช์ด้านบน
  const onLineKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    const i = employees.findIndex((x) => x.id === cursorId);
    const n = employees.length;
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1
      : (i + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1) + n) % n;
    e.preventDefault();
    point(employees[next].id);
    lineRef.current?.querySelectorAll<HTMLButtonElement>("[data-pan]")[next]?.focus({ preventScroll: true });
  };

  // คีย์บอร์ดใช้ได้ทั้งจอ ไม่ต้องกดแท็บเข้าแถวก่อน — ถ้าโฟกัสอยู่บนแผ่นหรือปุ่มอื่น ให้ตัวนั้นจัดการเอง
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Enter") return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, select, textarea, button, a, [role='dialog']") || document.querySelector("[role='dialog'][data-state='open']")) return;
      e.preventDefault();
      if (e.key === "Enter") { if (cursorId != null) choose(cursorId); return; }
      const i = employees.findIndex((x) => x.id === cursorId);
      const n = employees.length;
      point(employees[(i + (e.key === "ArrowLeft" ? -1 : 1) + n) % n].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employees, cursorId]);

  if (employees.length === 0) {
    return (
      <div className="nxpb-cs" data-mode={mode}>
        <div className="nx-card nx-still nxdm-empty">ยังไม่มีพนักงานในแผนกไอที</div>
      </div>
    );
  }

  const awayCount = employees.filter((e) => isAwayToday(e.leaveEntries)).length;

  return (
    <div className="nxpb-cs" data-mode={mode}>
      <div className="nxpb-bar">
        <h2>ทีมไอที {employees.length} คน · {awayCount > 0 ? `${awayCount} คนลาวันนี้` : "ไม่มีใครลาวันนี้"}</h2>
        <span className="nxpb-sp" />
        <PlayModeToggle mode={playMode} setMode={setPlayModeAndSave} />
        <ModeToggle mode={mode} setMode={setModeAndSave} />
      </div>

      <div ref={lineRef} className="nxpb-line" role="group" aria-label="รายชื่อทีมไอที" onKeyDown={onLineKeyDown}>
        {employees.map((emp, i) => (
          <Panel
            key={emp.id}
            employee={emp}
            index={i}
            accent={i % accentCount}
            skills={skills}
            year={year}
            current={cursorId === emp.id}
            confirming={confirmingId === emp.id}
            playing={playAll || cursorId === emp.id}
            hoverCapable={hoverCapable}
            onPoint={() => point(emp.id)}
            onChoose={() => choose(emp.id)}
          />
        ))}
      </div>

      <div className="nxpb-keys">
        <span><kbd>←</kbd><kbd>→</kbd>เลื่อน</span>
        <span><kbd>Enter</kbd>ดูสถานะ</span>
      </div>
    </div>
  );
}
