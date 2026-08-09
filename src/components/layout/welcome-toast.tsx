"use client";

import { useEffect, useState } from "react";
import { getWelcomeCard } from "@/lib/actions/welcome";

const ACCENT = "#3c78ff";

export type WelcomeCard = {
  name: string | null;
  jobTitle: string | null;
  department: string | null;
  email: string | null;
  permLabel: string;
  isAdmin: boolean;
  isActive: boolean;
  deviceCount: number;
  photoUrl: string | null;
};

function initials(name: string): string {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase() || "?";
}

/**
 * Popup ยินดีต้อนรับหลังล็อกอิน — แสดงการ์ดโปรไฟล์ครั้งเดียวต่อการล็อกอิน แล้วปิดเอง
 *
 * ข้อมูลการ์ดถูกดึง **หลัง** ผ่านเช็ค sessionStorage แล้วเท่านั้น (ไม่ใช่รับมาทาง prop จาก layout)
 * เพราะ layout รันใหม่ทุกครั้งที่เปลี่ยนหน้า การดึงไว้ก่อนจึงเสีย 1 query + 1 Storage call
 * ต่อการกดทุกครั้ง ทั้งที่ได้ใช้จริงครั้งเดียวตอนเพิ่งล็อกอิน
 */
export function WelcomeToast() {
  const [card, setCard] = useState<WelcomeCard | null>(null);
  const [show, setShow] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem("show_welcome") !== "1") return;
    sessionStorage.removeItem("show_welcome"); // แสดงครั้งเดียวต่อการล็อกอิน
    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    getWelcomeCard().then((c) => {
      if (!alive || !c) return;
      setCard(c);
      setShow(true);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      timers.push(setTimeout(() => setLeaving(true), 4300));
      timers.push(setTimeout(() => setShow(false), reduce ? 4300 : 4800));
    });
    return () => { alive = false; timers.forEach(clearTimeout); };
  }, []);

  if (!show || !card) return null;

  const name = card.name || "ผู้ใช้งาน";
  const subtitle = [card.jobTitle, card.department].filter(Boolean).join(" · ") || "—";
  const hasDv = card.deviceCount > 0;
  const status = card.isActive
    ? { label: "ใช้งาน", dot: ACCENT, text: "#9fc0ff", border: "rgba(60,120,255,.35)" }
    : { label: "ปิดใช้งาน", dot: "#5a6b85", text: "#9fb2d8", border: "rgba(255,255,255,.1)" };

  const close = () => { setLeaving(true); setTimeout(() => setShow(false), 380); };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ยินดีต้อนรับ"
      onClick={close}
      style={{
        position: "fixed", inset: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center",
        background: "radial-gradient(900px 700px at 50% 38%, rgba(60,90,220,.28), transparent 60%), rgba(4,6,16,.62)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
        animation: `wtFade .3s ease ${leaving ? "reverse forwards" : ""}`,
      }}
    >
      <style>{`
        @keyframes wtFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes wtPop { from { opacity: 0; transform: translateY(14px) scale(.96) } to { opacity: 1; transform: none } }
        @keyframes wtPulse { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
        @media (prefers-reduced-motion: reduce) { .wt-card, .wt-overlay { animation: none !important } }
      `}</style>

      <div
        className="wt-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 340, maxWidth: "90vw",
          background: "linear-gradient(150deg,rgba(70,120,255,0.16) 0%,rgba(110,80,225,0.12) 42%,rgba(24,28,54,0.55) 78%,rgba(10,14,30,0.82) 100%), #0b1020",
          backdropFilter: "blur(24px) saturate(150%)", WebkitBackdropFilter: "blur(24px) saturate(150%)",
          border: "1px solid rgba(150,175,255,.24)",
          borderRadius: 24, overflow: "hidden",
          boxShadow: "0 34px 84px -20px rgba(0,0,0,.82), 0 0 60px -6px rgba(120,90,230,.42), inset 0 1px 0 rgba(165,190,255,.18)",
          animation: leaving ? "wtFade .38s ease reverse forwards" : "wtPop .5s cubic-bezier(.22,1,.36,1)",
          fontFamily: "inherit", color: "#e3ecff",
        }}
      >
        {/* แถบยินดีต้อนรับ */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "11px 14px", background: "linear-gradient(90deg,rgba(90,120,235,.18),rgba(150,90,220,.12))", borderBottom: "1px solid rgba(150,175,255,.2)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}>
          <span style={{ fontSize: 15 }}>👋</span>
          <span style={{ fontSize: 13.5, fontWeight: 700, letterSpacing: .3, color: "#a7c8ff" }}>ยินดีต้อนรับเข้าสู่ระบบ</span>
        </div>

        {/* รูป + overlay ข้อมูล */}
        <div style={{ position: "relative", height: 440 }}>
          {card.photoUrl
            ? // eslint-disable-next-line @next/next/no-img-element
              <img src={card.photoUrl} alt={name} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center top" }} />
            : <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "radial-gradient(120% 90% at 50% 32%,#16203a,#0a1020)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 92, height: 92, borderRadius: 24, background: "linear-gradient(145deg,#1e2e5a,#121e36)", border: "1px solid rgba(60,120,255,.25)", color: "#9fc0ff", fontSize: 30, fontWeight: 700 }}>{initials(name)}</div>
              </div>}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(to bottom,transparent 42%,rgba(10,16,34,.55) 64%,rgba(10,16,34,.94) 84%,#0d1526 99%)" }} />

          {/* status badge */}
          <div style={{ position: "absolute", top: 12, left: 12, display: "flex", alignItems: "center", gap: 6, padding: "5px 10px 5px 8px", background: "rgba(8,12,26,.62)", backdropFilter: "blur(8px)", border: `1px solid ${status.border}`, borderRadius: 999 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: status.dot, animation: card.isActive ? "wtPulse 2s infinite" : undefined }} />
            <span style={{ fontSize: 10, fontWeight: 600, color: status.text }}>{status.label}</span>
          </div>
          {/* permission badge */}
          <div style={{ position: "absolute", top: 12, right: 12, display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", background: "rgba(8,12,26,.62)", backdropFilter: "blur(8px)", border: `1px solid ${card.isAdmin ? "rgba(60,120,255,.35)" : "rgba(255,255,255,.1)"}`, borderRadius: 999, fontSize: 10, fontWeight: 600, color: card.isAdmin ? "#9fc0ff" : "#b8c6e6" }}>
            <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
            {card.permLabel}
          </div>

          {/* ชื่อ + รายละเอียด */}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "0 18px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#eef3ff", textShadow: "0 1px 12px rgba(0,0,0,.5)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</h3>
              {card.isAdmin && (
                <svg width={16} height={16} viewBox="0 0 24 24" fill={ACCENT} aria-label="ผู้ดูแลระบบ"><path d="M12 2l2.4 1.8 3-.2 1 2.8 2.6 1.5-.9 2.9.9 2.9-2.6 1.5-1 2.8-3-.2L12 22l-2.4-1.8-3 .2-1-2.8L3 16.3l.9-2.9L3 10.5l2.6-1.5 1-2.8 3 .2L12 2z" /><path d="M9.5 12.5l1.8 1.8 3.4-3.6" fill="none" stroke="#050a1a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
            </div>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#9fb2d8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{subtitle}</p>

            <div style={{ marginTop: 10 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", background: "rgba(8,12,26,.5)", backdropFilter: "blur(6px)", border: `1px solid ${hasDv ? "rgba(60,120,255,.22)" : "rgba(255,255,255,.08)"}`, borderRadius: 999 }}>
                <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={hasDv ? "#9fc0ff" : "#5a6b85"} strokeWidth={1.8}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M2 20h20" /></svg>
                <span style={{ fontSize: 11, fontWeight: 600, color: hasDv ? "#9fc0ff" : "#5a6b85" }}>{hasDv ? `ถือครอง ${card.deviceCount}` : "ไม่มีอุปกรณ์"}</span>
              </span>
            </div>

            {card.email && (
              <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 12 }}>
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#5a6b85" strokeWidth={1.7}><path d="M3 5h18v14H3zM3 7l9 6 9-6" /></svg>
                <span style={{ fontSize: 12, color: "#b8c6e6", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{card.email}</span>
              </div>
            )}
          </div>
        </div>

        <button onClick={close} style={{ display: "block", width: "100%", padding: "11px", background: "linear-gradient(120deg,rgba(90,120,220,.22),rgba(160,110,255,.18))", border: "none", borderTop: "1px solid rgba(150,175,255,.2)", color: "#c3d4ff", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>
          เริ่มใช้งาน
        </button>
      </div>
    </div>
  );
}
