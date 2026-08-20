"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import "@/app/(main)/performance/select.css";
import { ModeToggle, type Mode } from "./mode-toggle";
import type { BoardEmployee } from "./types";

const ATTRACT_IDLE_MS = 15000;
const ATTRACT_STEP_MS = 1800;
const CONFIRM_MS = 380;
const PLAY_MODE_KEY = "pb-cs-play-mode";

type PlayMode = "hover" | "all";

/** สีประจำตัวการ์ดคงที่ต่อคน — derive จาก id ตรงๆ ไม่ต้องเก็บในฐานข้อมูล
 *  เดิมสุ่มทั้งวงล้อสี (id*47 % 360) ได้สีที่ไม่มีความหมายอะไร แถมบางค่าไปชนโทนแดง/ส้มที่ธีมใช้สื่อ
 *  สถานะ (destructive/warm) พอดี — ตอนนี้จำกัดให้อยู่ในตระกูลเขียวของธีมเท่านั้น (2569-08-20) */
const CARD_HUES = [160, 168, 152, 174, 145] as const;
function hueOf(id: number): number {
  return CARD_HUES[id % CARD_HUES.length];
}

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
  const hue = hueOf(employee.id);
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
      className={`cs-fighter${confirming ? " cs-confirming" : ""}${spotlit ? " cs-spotlit" : ""}`}
      style={{ "--hue": hue } as React.CSSProperties}
      onClick={onSelect}
      onMouseEnter={useHover ? play : undefined}
      onMouseLeave={useHover ? stop : undefined}
      onFocus={useHover ? play : undefined}
      onBlur={useHover ? stop : undefined}
      aria-label={`เลือกดูข้อมูลของ ${employee.fullName}`}
    >
      <div className="cs-attract-ring" aria-hidden />
      <div className="cs-portrait">
        {employee.clipUrl ? (
          <>
            <span className="cs-play-hint">{useHover ? "HOVER · PLAY" : ""}</span>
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
          <div className="cs-portrait-fallback" aria-hidden>{initials(employee.fullName)}</div>
        )}
      </div>
      <div className="cs-plate">
        <span className="cs-name">{employee.fullName}</span>
        <span className="cs-role">{employee.jobTitle ?? employee.departmentName ?? ""}</span>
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
    <div role="radiogroup" aria-label="รูปแบบการเล่นวิดีโอ" style={{ display: "flex", gap: 6, padding: 4, border: "1px solid var(--cs-line)", borderRadius: 999 }}>
      {OPTIONS.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={mode === o.key}
          onClick={() => setMode(o.key)}
          style={{
            padding: "6px 14px", borderRadius: 999, fontSize: 11.5, letterSpacing: ".04em", whiteSpace: "nowrap",
            // ตัวที่เลือกอยู่มีพื้นเป็นสี accent — ตัวหนังสือต้องเป็นสีพื้นเวที (ไม่ใช่ดำตายตัว
            // ไม่งั้นในโหมดสว่างจะได้ดำบนแดงเข้ม อ่านไม่ออก)
            color: mode === o.key ? "var(--cs-void)" : "var(--cs-muted)",
            background: mode === o.key ? "var(--cs-volt)" : "transparent",
            fontWeight: mode === o.key ? 700 : 400,
          }}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

export function CharacterSelect({ employees }: { employees: BoardEmployee[] }) {
  const router = useRouter();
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
    setTimeout(() => router.push(`/performance?employee=${id}`), CONFIRM_MS);
  };

  if (employees.length === 0) {
    return (
      <div className="cs-root" data-cs-mode={mode}>
        <div className="cs-bg" aria-hidden />
        <div className="cs-grain" aria-hidden />
        <div className="cs-content" style={{ alignItems: "center", justifyContent: "center" }}>
          <p style={{ color: "var(--cs-muted)", fontSize: 14 }}>ยังไม่มีพนักงานในแผนกไอที</p>
        </div>
      </div>
    );
  }

  return (
    <div className="cs-root" data-cs-mode={mode}>
      <div className="cs-bg" aria-hidden />
      <div className="cs-grain" aria-hidden />
      <div className="cs-content">
        <div className="cs-masthead">
          <div>
            <div className="cs-ribbon"><span>SEMed IT PERFORMANCE BOARD - เลือกดูข้อมูลพนักงาน</span></div>
            <div className="cs-ribbon-sub">ทีมไอที · {employees.length} คน</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <PlayModeToggle mode={playMode} setMode={setPlayModeAndSave} />
            <ModeToggle mode={mode} setMode={setModeAndSave} />
          </div>
        </div>

        <div className="cs-roster-wrap">
          <div className="cs-roster">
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
      </div>
    </div>
  );
}
