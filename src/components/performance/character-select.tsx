"use client";

import { useEffect, useRef, useState } from "react";
import { ModeToggle, type Mode } from "./mode-toggle";
import type { BoardEmployee } from "./types";

const ATTRACT_IDLE_MS = 15000;
const ATTRACT_STEP_MS = 1800;
const CONFIRM_MS = 380;
const PLAY_MODE_KEY = "pb-cs-play-mode";

type PlayMode = "hover" | "all";

function initials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase();
}

function FighterCard({
  employee,
  spotlit,
  confirming,
  playAll,
  onSelect,
  onHoverPlay,
}: {
  employee: BoardEmployee;
  spotlit: boolean;
  confirming: boolean;
  playAll: boolean;
  onSelect: () => void;
  onHoverPlay: (playing: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hoverCapable, setHoverCapable] = useState(true);

  useEffect(() => {
    setHoverCapable(window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  }, []);

  useEffect(() => {
    if (spotlit) videoRef.current?.play().catch(() => {});
  }, [spotlit]);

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

  // สลับไปโหมด "เล่นพร้อมกันทั้งหมด" → เล่นทันที ไม่ต้องรอ hover
  useEffect(() => {
    if (playAll) videoRef.current?.play().catch(() => {});
  }, [playAll]);

  const play = () => { onHoverPlay(true); videoRef.current?.play().catch(() => {}); };
  const stop = () => {
    onHoverPlay(false);
    if (playAll) return; // โหมดเล่นพร้อมกัน — ไม่หยุดตอนเมาส์ออก
    const v = videoRef.current;
    if (v) { v.pause(); v.currentTime = 0; }
  };

  const useHover = hoverCapable && !playAll;

  return (
    <button
      type="button"
      className={`nxpb-fighter${confirming ? " confirm" : ""}${spotlit ? " spot" : ""}`}
      onClick={onSelect}
      onMouseEnter={useHover ? play : undefined}
      onMouseLeave={useHover ? stop : undefined}
      onFocus={useHover ? play : undefined}
      onBlur={useHover ? stop : undefined}
      aria-label={`เลือกดูข้อมูลของ ${employee.fullName}`}
    >
      <div className="nxpb-portrait">
        {employee.clipUrl ? (
          <>
            <span className="nxpb-hint">{useHover ? "HOVER · PLAY" : ""}</span>
            <video
              ref={videoRef}
              src={employee.clipUrl}
              poster={employee.clipPosterUrl ?? undefined}
              muted
              loop
              playsInline
              preload="metadata"
              autoPlay={!useHover}
              aria-hidden
            />
          </>
        ) : (
          <div className="nxpb-initial" aria-hidden>{initials(employee.fullName)}</div>
        )}
      </div>
      <div className="nxpb-plate">
        <b>{employee.fullName}</b>
        <small>{employee.jobTitle ?? employee.departmentName ?? ""}</small>
      </div>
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

export function CharacterSelect({ employees, onSelect }: { employees: BoardEmployee[]; onSelect: (id: number) => void }) {
  const [mode, setMode] = useState<Mode>("desk");
  const [playMode, setPlayMode] = useState<PlayMode>("hover");
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [spotlitIndex, setSpotlitIndex] = useState<number | null>(null);
  const [userHovering, setUserHovering] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attractTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("pb-mode") as Mode | null;
    if (saved) setMode(saved);
    const savedPlay = window.localStorage.getItem(PLAY_MODE_KEY) as PlayMode | null;
    if (savedPlay) setPlayMode(savedPlay);
  }, []);
  const setModeAndSave = (m: Mode) => { setMode(m); window.localStorage.setItem("pb-mode", m); };
  const setPlayModeAndSave = (m: PlayMode) => { setPlayMode(m); window.localStorage.setItem(PLAY_MODE_KEY, m); };
  const playAll = playMode === "all";

  // attract mode: ไม่มีใครโต้ตอบนานพอ → ไล่ spotlight ทีละการ์ด, มีการโต้ตอบเมื่อไหร่หยุดทันที
  const stopAttract = () => {
    if (attractTimer.current) { clearInterval(attractTimer.current); attractTimer.current = null; }
    setSpotlitIndex(null);
  };
  const armIdleTimer = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      let i = 0;
      attractTimer.current = setInterval(() => {
        setSpotlitIndex(i % employees.length);
        i += 1;
      }, ATTRACT_STEP_MS);
    }, ATTRACT_IDLE_MS);
  };

  useEffect(() => {
    if (playAll) { stopAttract(); return; } // ทุกการ์ดเล่นพร้อมกันอยู่แล้ว — ไม่ต้องมี attract mode มาไล่ spotlight ซ้ำ
    if (userHovering) return; // ระหว่างชี้การ์ดอยู่ ไม่ต้องนับถอยหลัง attract
    armIdleTimer();
    const onActivity = () => { stopAttract(); armIdleTimer(); };
    // สลับไปแท็บอื่น = ไม่มีใครแตะจอ ก็ยังนับเป็น "idle" ได้ ทำให้ attract mode เผลอไล่ spotlight/เล่นวิดีโอ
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
      window.removeEventListener("pointermove", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("touchstart", onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (attractTimer.current) clearInterval(attractTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userHovering, employees.length, playAll]);

  const handleSelect = (id: number) => {
    stopAttract();
    setConfirmingId(id);
    setTimeout(() => onSelect(id), CONFIRM_MS);
  };

  if (employees.length === 0) {
    return (
      <div className="nxpb-cs" data-mode={mode}>
        <div className="nx-card nx-still nxdm-empty">ยังไม่มีพนักงานในแผนกไอที</div>
      </div>
    );
  }

  return (
    <div className="nxpb-cs" data-mode={mode}>
      <div className="nxpb-bar">
        <h2>SEMed IT PERFORMANCE BOARD · ทีมไอที · {employees.length} คน</h2>
        <span className="nxpb-sp" />
        <PlayModeToggle mode={playMode} setMode={setPlayModeAndSave} />
        <ModeToggle mode={mode} setMode={setModeAndSave} />
      </div>

      <div className="nxpb-roster">
        {employees.map((emp, i) => (
          <FighterCard
            key={emp.id}
            employee={emp}
            playAll={playAll}
            spotlit={spotlitIndex === i}
            confirming={confirmingId === emp.id}
            onSelect={() => handleSelect(emp.id)}
            onHoverPlay={setUserHovering}
          />
        ))}
      </div>
    </div>
  );
}
