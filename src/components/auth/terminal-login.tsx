"use client";

/**
 * TerminalLogin — หน้า login แบบเทอร์มินัลเต็มตัว (ทำ auth จริง)
 *
 * - boot animation → prompt `login as:` (input จริง) → `password:` (input จริง)
 * - พิมพ์ `reset` ที่ login as: → โหมดรีเซ็ตรหัส (ขออีเมล → ส่งลิงก์)
 * - ESC / ปุ่ม "ใช้ฟอร์มปกติ" → onFallback() (การ์ด aurora — a11y)
 * - ใช้ <input> จริง → รองรับ password manager / วางรหัส / คีย์บอร์ดมือถือ / screen reader
 *
 * page เป็นคนคุย Supabase ผ่าน onSubmit/onReset (คืน {ok,error})
 */

import { useEffect, useRef, useState } from "react";

type Phase = "idle" | "booting" | "login" | "password" | "reset" | "working" | "sent" | "done";
type Line = { html: string };

export interface TerminalLoginProps {
  onSubmit: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  onFallback: () => void;
  reduced?: boolean;
  emailDomain?: string;
  /** ทำพื้นหลัง .tl-root โปร่งใส + ซ่อน glow ในตัว — ให้ HUD ด้านหลัง (InventoryHud) โผล่รอบกรอบเทอร์มินัล */
  rootTransparent?: boolean;
}

const MONO = "var(--font-plex-mono), ui-monospace, Menlo, monospace";
const SANS = "var(--font-noto-thai), system-ui, sans-serif";

const STARS_A = `
  radial-gradient(1.1px 1.1px at 12% 18%, rgba(255,255,255,.9), transparent 60%),
  radial-gradient(1.4px 1.4px at 78% 12%, rgba(200,220,255,.85), transparent 60%),
  radial-gradient(1px 1px at 28% 82%, rgba(255,255,255,.75), transparent 60%),
  radial-gradient(1.2px 1.2px at 92% 58%, rgba(190,210,255,.8), transparent 60%),
  radial-gradient(0.9px 0.9px at 84% 40%, rgba(220,230,255,.65), transparent 60%),
  radial-gradient(1px 1px at 40% 8%, rgba(255,255,255,.75), transparent 60%),
  radial-gradient(1px 1px at 60% 46%, rgba(210,225,255,.7), transparent 60%),
  radial-gradient(0.9px 0.9px at 16% 66%, rgba(255,240,235,.6), transparent 60%),
  radial-gradient(1.2px 1.2px at 70% 90%, rgba(255,255,255,.7), transparent 60%),
  radial-gradient(0.8px 0.8px at 4% 34%, rgba(200,180,255,.62), transparent 60%)`;
const STARS_B = `
  radial-gradient(1px 1px at 48% 34%, rgba(190,215,255,.8), transparent 60%),
  radial-gradient(1px 1px at 66% 72%, rgba(200,220,255,.8), transparent 60%),
  radial-gradient(1px 1px at 5% 55%, rgba(255,255,255,.7), transparent 60%),
  radial-gradient(0.9px 0.9px at 35% 55%, rgba(255,225,215,.6), transparent 60%),
  radial-gradient(1px 1px at 88% 24%, rgba(255,255,255,.72), transparent 60%),
  radial-gradient(1.1px 1.1px at 30% 40%, rgba(210,190,255,.65), transparent 60%),
  radial-gradient(0.9px 0.9px at 74% 52%, rgba(255,245,240,.6), transparent 60%),
  radial-gradient(1px 1px at 10% 88%, rgba(200,220,255,.62), transparent 60%)`;

const STYLE = `
@keyframes tlCur{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes tlDrift{0%,100%{transform:translate(0,0)}50%{transform:translate(40px,-30px)}}
@keyframes tlDrift2{0%,100%{transform:translate(0,0)}50%{transform:translate(-50px,40px)}}
@keyframes tlDrift3{0%,100%{transform:translate(0,0)}50%{transform:translate(34px,44px)}}
@keyframes tlFlicker{0%,100%{opacity:1}47%{opacity:.98}48%{opacity:.93}49%{opacity:.99}92%{opacity:.95}}
@keyframes tlTwinkle{0%,100%{opacity:.55}50%{opacity:.95}}
@keyframes tlTwinkle2{0%,100%{opacity:.4}50%{opacity:.8}}
@keyframes tlStar1{from{background-position:0 0}to{background-position:0 -1200px}}
@keyframes tlStar2{from{background-position:0 0}to{background-position:160px 1200px}}
@keyframes tlMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.tl-input{background:transparent;border:0;outline:0;color:#eafff2;font-family:${MONO};font-size:16px;caret-color:#8fb6ff;flex:1;min-width:0;padding:2px 0}
.tl-input::placeholder{color:rgba(165,195,255,.35)}
.tl-input:focus,.tl-input:focus-visible{outline:none}
@keyframes tlSpin{to{transform:rotate(360deg)}}
.tl-stars,.tl-stars2{position:absolute;inset:0;pointer-events:none;background-repeat:repeat}
.tl-stars{background-size:210px 190px;background-image:${STARS_A};animation:tlTwinkle 3.6s ease-in-out infinite, tlStar1 120s linear infinite}
.tl-stars2{background-size:270px 250px;background-image:${STARS_B};animation:tlTwinkle2 5s ease-in-out infinite -2s, tlStar2 165s linear infinite}
.tl-mask{overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent);mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent)}
.tl-marquee{display:inline-block;white-space:nowrap;animation:tlMarquee 28s linear infinite;will-change:transform}
`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const d = (s: string) => `<span style="color:rgba(165,195,255,.45)">${s}</span>`;
const w = (s: string) => `<span style="color:#dcfce7">${s}</span>`;
const g = (s: string) => `<span style="color:#6f9dff">${s}</span>`;
const r = (s: string) => `<span style="color:#fb7185">${s}</span>`;
const OK = `<span style="color:#6f9dff">[  ok  ]</span> `;
const PROMPT = '<span style="color:rgba(165,195,255,.45)">semed-it@inventory:~$</span> ';

const BOOT_LINES = [
  d("[ 0.00 ]") + " SEMed IT · Intelligent Inventory  " + d("v4.2.1 (build 20260710)"),
  d("[ 0.03 ]") + " BIOS POST … " + g("OK") + "   ·  RAM 32768 MB  ·  CPU 8×",
  OK + "kernel: loading semed-core modules",
  OK + "network: eth0 up · " + w("10.20.4.11/24") + " · link " + w("1 Gbps"),
  OK + "security: TLS 1.3 handshake · cert " + g("valid"),
  OK + "connecting asset database (PostgreSQL) … " + g("connected"),
  OK + "loading catalog … " + w("12,480 devices · 3 sites"),
  OK + "starting web-login gateway … " + g("active"),
  d("[  ok  ]") + " system ready in " + w("1.84s"),
  g("&gt; SEMed IT พร้อมใช้งาน"),
];

const HEAD_TICKER = "SEMED IT · INTELLIGENT INVENTORY MANAGEMENT · SECURE ACCESS TERMINAL · TLS 1.3 ENCRYPTED · ASSET DATABASE ONLINE · v4.2.1 ·    ";
const FOOT_TICKER = "STATUS: OPERATIONAL · 3 SITES · 12,480 DEVICES · PostgreSQL CONNECTED · UPTIME 99.9% · SECURE CHANNEL ·    ";

export default function TerminalLogin({ onSubmit, onReset, onFallback, reduced = false, emailDomain = "semed.co.th", rootTransparent = false }: TerminalLoginProps) {
  const [phase, setPhase] = useState<Phase>(reduced ? "login" : "idle");
  const [lines, setLines] = useState<Line[]>(reduced ? [{ html: w("SEMed IT — เข้าสู่ระบบ") }] : []);
  const [emailVal, setEmailVal] = useState("");
  const [pwVal, setPwVal] = useState("");
  const [busy, setBusy] = useState(false);

  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);
  const emailKept = useRef("");

  const push = (html: string) => setLines((ls) => [...ls, { html }]);

  // auto-scroll log
  useEffect(() => { const el = bodyRef.current; if (el) el.scrollTop = el.scrollHeight; }, [lines, phase]);
  // focus the active input
  useEffect(() => {
    if ((phase === "login" || phase === "password" || phase === "reset") && inputRef.current) {
      if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) inputRef.current.focus();
    }
  }, [phase]);

  // boot sequence
  const boot = () => {
    if (phase !== "idle") return;
    setPhase("booting");
    push(PROMPT + "./boot.sh");
    let k = 0;
    const li = window.setInterval(() => {
      push(BOOT_LINES[k]); k++;
      if (k >= BOOT_LINES.length) {
        window.clearInterval(li);
        timers.current.push(window.setTimeout(() => { push(w("SEMed IT — เข้าสู่ระบบ")); setPhase("login"); }, 380));
      }
    }, 120);
    timers.current.push(li);
  };

  // เก็บ onFallback (ฟอร์ม aurora) ไว้เผื่อเปิดใช้ภายหลัง — ปัจจุบันปิดการเรียกจาก ESC/ปุ่มไว้
  void onFallback;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase === "idle" && e.key === "Enter") { e.preventDefault(); boot(); }
      // ESC = ย้อนกลับ 1 ขั้น (เผื่อ input ไม่ได้โฟกัส) — onInputKey จัดการตอนโฟกัสอยู่แล้ว
      else if (e.key === "Escape" && (phase === "password" || phase === "reset")) { e.preventDefault(); goBack(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, busy]);

  // เคลียร์ timer เฉพาะตอน unmount (ไม่ใช่ทุกครั้งที่ phase เปลี่ยน — กันบูตถูกหยุดกลางคัน)
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => { window.clearTimeout(t); window.clearInterval(t); });
  }, []);

  // ต่อ log แบบบูตหลัง login ผ่าน — คงหน้าต่าง terminal ไว้ (root เขียวทึบบังจอดำ) จนหน้า unmount ตอน navigate
  const successTail = () => {
    timers.current.push(window.setTimeout(() => push(OK + "authenticating session … " + g("done")), 200));
    timers.current.push(window.setTimeout(() => push(OK + "loading workspace … " + g("done")), 460));
    timers.current.push(window.setTimeout(() => push(d("[  ok  ]") + " redirecting → /dashboard"), 720));
  };

  const submitLogin = async () => {
    const val = emailVal.trim();
    if (!val) return;
    if (val.toLowerCase() === "reset") {
      setEmailVal(""); push('<span style="color:#5b9dff">login as:</span> reset');
      push(d("&gt; โหมดรีเซ็ตรหัสผ่าน — กรอกอีเมลที่ลงทะเบียนไว้")); setPhase("reset"); return;
    }
    const em = val.includes("@") ? val : val + "@" + emailDomain;
    emailKept.current = em;
    push('<span style="color:#5b9dff">login as:</span> ' + w(esc(em)));
    setEmailVal(""); setPhase("password");
  };

  const submitPassword = async () => {
    if (busy) return;
    const pw = pwVal;
    if (!pw) return;
    // ความยาวคงที่เสมอ (ไม่ใช่ Math.min(pw.length,24)) — เดิมจำนวนจุดบอกความยาวรหัสผ่านจริง
    // ทั้งในสายตา (นับจุดได้) และในสิ่งที่ screen reader อ่านออกเสียงจาก aria-live log นี้
    push('<span style="color:#5b9dff">password:</span> ' + w("•".repeat(8)));
    setBusy(true); setPhase("working"); push(d("&gt; กำลังตรวจสอบสิทธิ์ …"));
    const res = await onSubmit(emailKept.current, pw);
    setBusy(false);
    if (res.ok) {
      push(g("&gt; ยินดีต้อนรับ, " + esc(emailKept.current.split("@")[0]) + " — เข้าสู่ระบบสำเร็จ"));
      setPhase("done"); setPwVal(""); successTail();
    } else {
      push(r("&gt; " + esc(res.error || "อีเมลหรือรหัสผ่านไม่ถูกต้อง") + " — ลองใหม่อีกครั้ง"));
      setPwVal(""); setPhase("password");
    }
  };

  const submitReset = async () => {
    if (busy) return;
    const val = emailVal.trim();
    if (!val) return;
    const em = val.includes("@") ? val : val + "@" + emailDomain;
    push('<span style="color:#5b9dff">reset email:</span> ' + w(esc(em)));
    setBusy(true); push(d("&gt; กำลังส่งลิงก์รีเซ็ต …"));
    const res = await onReset(em);
    setBusy(false); setEmailVal("");
    // คืน ok เสมอ (กัน account enumeration) — ข้อความไม่ยืนยันว่าอีเมลมีจริง
    void res;
    push(g("&gt; ถ้าอีเมลนี้มีอยู่ในระบบ จะได้รับลิงก์รีเซ็ตรหัส — เช็คกล่องจดหมาย (รวมสแปม)"));
    push(d("&gt; คลิกลิงก์ในอีเมลเพื่อตั้งรหัสใหม่ · กด ESC เพื่อกลับไปฟอร์มปกติ"));
    setPhase("sent");
  };

  // ย้อนกลับ 1 ขั้น (แก้ไขอีเมล/ยกเลิกรีเซ็ต) — ไม่ต้องรีเฟรชหน้า
  const goBack = () => {
    if (busy) return;
    if (phase === "password") {
      setLines((ls) => ls.slice(0, -1));           // ลบ echo "login as:" ล่าสุด
      setEmailVal(emailKept.current);              // เติมอีเมลเดิมกลับให้แก้
      setPwVal(""); setPhase("login");
    } else if (phase === "reset") {
      setLines((ls) => ls.slice(0, -2));           // ลบ echo "reset" + บรรทัดโหมดรีเซ็ต
      setEmailVal(""); setPhase("login");
    }
  };

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (phase === "login") submitLogin();
      else if (phase === "password") submitPassword();
      else if (phase === "reset") submitReset();
    } else if (e.key === "Escape") {
      e.preventDefault(); goBack();
    } else if (e.key === "Backspace" && e.currentTarget.value === "") {
      e.preventDefault(); goBack();               // Backspace ตอนช่องว่าง → ย้อนกลับ
    }
  };

  const inputRow = (() => {
    if (phase === "login") return { label: "login as:", type: "text", val: emailVal, set: setEmailVal, ph: "อีเมล หรือ username", ac: "username", aria: "อีเมลหรือชื่อผู้ใช้" };
    if (phase === "password") return { label: "password:", type: "password", val: pwVal, set: setPwVal, ph: "รหัสผ่าน", ac: "current-password", aria: "รหัสผ่าน" };
    if (phase === "reset") return { label: "reset email:", type: "text", val: emailVal, set: setEmailVal, ph: "อีเมลที่ลงทะเบียน", ac: "username", aria: "อีเมลสำหรับรีเซ็ตรหัส" };
    return null;
  })();

  return (
    <div className="tl-root" role="dialog" aria-modal="true" aria-label="เข้าสู่ระบบ SEMed IT (เทอร์มินัล)"
      style={{ position: "fixed", inset: 0, zIndex: 60, overflow: "hidden", fontFamily: SANS,
        background: rootTransparent ? "transparent" : "radial-gradient(ellipse 120% 80% at 72% 12%, #12163a 0%, transparent 52%), radial-gradient(ellipse 100% 70% at 20% 96%, #241541 0%, transparent 55%), radial-gradient(ellipse 90% 70% at 50% 40%, #0a1330 0%, #070c22 46%, #04050f 100%)" }}>
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />

      {/* nebula glows + starfield — ซ่อนเมื่อมี HUD ด้านหลัง (กัน ambient ซ้อนสองชั้น) */}
      {!rootTransparent && (
        <>
          {/* เหลือบแก๊ส nebula: น้ำเงิน · ม่วง · ส้ม · cyan */}
          <div style={{ position: "absolute", left: "-6%", top: "-4%", width: 680, height: 680, borderRadius: "50%", background: "radial-gradient(circle,rgba(60,120,255,.34),transparent 62%)", filter: "blur(52px)", pointerEvents: "none", opacity: 0.65, animation: reduced ? undefined : "tlDrift 22s ease-in-out infinite" }} />
          <div style={{ position: "absolute", right: "-8%", top: "-6%", width: 560, height: 560, borderRadius: "50%", background: "radial-gradient(circle,rgba(255,120,45,.22),transparent 60%)", filter: "blur(70px)", pointerEvents: "none", opacity: 0.55, animation: reduced ? undefined : "tlDrift2 30s ease-in-out infinite" }} />
          <div style={{ position: "absolute", left: "-10%", bottom: "-12%", width: 640, height: 640, borderRadius: "50%", background: "radial-gradient(circle,rgba(120,80,220,.30),transparent 62%)", filter: "blur(64px)", pointerEvents: "none", opacity: 0.6, animation: reduced ? undefined : "tlDrift3 34s ease-in-out infinite" }} />
          <div style={{ position: "absolute", right: "-6%", bottom: "-8%", width: 560, height: 560, borderRadius: "50%", background: "radial-gradient(circle,rgba(60,200,220,.16),transparent 60%)", filter: "blur(72px)", pointerEvents: "none", opacity: 0.5, animation: reduced ? undefined : "tlDrift2 26s ease-in-out infinite" }} />
          {/* ดาวระยิบระยับลอยไปมา (2 ชั้น) */}
          <div className="tl-stars" style={{ zIndex: 1, opacity: 0.75 }} />
          <div className="tl-stars2" style={{ zIndex: 1, opacity: 0.6 }} />
          {/* vignette ให้ terminal เด่น */}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1, background: "radial-gradient(120% 100% at 50% 45%, transparent 48%, rgba(3,4,12,0.6) 100%)" }} />
          {/* ข้อความวิ่ง — wallpaper บน/ล่างจอ (นอกกรอบ terminal) */}
          <div className="tl-mask" style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 2, padding: "12px 0", pointerEvents: "none" }} aria-hidden>
            <span className="tl-marquee" style={{ fontFamily: MONO, fontSize: 13, letterSpacing: 5, color: "rgba(130,165,255,.26)", textTransform: "uppercase" }}>{HEAD_TICKER + HEAD_TICKER}</span>
          </div>
          <div className="tl-mask" style={{ position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 2, padding: "12px 0", pointerEvents: "none" }} aria-hidden>
            <span className="tl-marquee" style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 4, color: "rgba(120,155,255,.22)", textTransform: "uppercase", animationDuration: "38s" }}>{FOOT_TICKER + FOOT_TICKER}</span>
          </div>
        </>
      )}

      {/* terminal window — phase idle มี document-level Enter listener ข้างบนอยู่แล้ว (ดู onKey)
          แต่ผู้ใช้ที่กด Tab ไล่หน้า (แทนที่จะอ่าน "กด ENTER..." เป็น text) ยังต้องหาปุ่มนี้เจอด้วย
          จึงเพิ่ม role/tabIndex เฉพาะตอน idle ให้ Tab แวะเจอ + Space/Enter ที่โฟกัสอยู่ก็ใช้ได้ */}
      <div onClick={() => { if (phase === "idle") boot(); else inputRef.current?.focus(); }}
        role={phase === "idle" ? "button" : undefined}
        tabIndex={phase === "idle" ? 0 : undefined}
        aria-label={phase === "idle" ? "บูตระบบเข้าสู่ระบบ" : undefined}
        onKeyDown={(e) => { if (phase === "idle" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); boot(); } }}
        style={{ position: "absolute", left: "50%", top: "50%", width: "min(880px,94vw)", height: "min(600px,90vh)", zIndex: 30, cursor: phase === "idle" ? "pointer" : "text",
          transform: "translate(-50%,-50%)" }}>
        <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%", borderRadius: 16, overflow: "hidden", background: "rgba(12,18,38,0.40)", backdropFilter: "blur(26px) saturate(150%)", WebkitBackdropFilter: "blur(26px) saturate(150%)", border: "1px solid rgba(140,175,255,.3)", boxShadow: "0 40px 110px rgba(0,0,0,.6),0 0 110px rgba(60,120,255,.18), inset 0 1px 0 rgba(180,205,255,.14)" }}>
          {/* ดาวลอยจางๆ ในตัว terminal (กระจก) */}
          <div className="tl-stars" style={{ zIndex: 0, opacity: 0.22 }} />
          {/* title bar */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", background: "rgba(60,120,255,.06)", borderBottom: "1px solid rgba(120,160,255,.16)", zIndex: 6 }}>
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#e0533a" }} />
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#e0b13a" }} />
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#34d67a" }} />
            <span style={{ marginLeft: 10, fontFamily: MONO, fontSize: 12, color: "rgba(165,195,255,.6)", letterSpacing: 1, whiteSpace: "nowrap" }}>semed-it@inventory: ~/login</span>
          </div>

          {/* body */}
          <div ref={bodyRef} aria-live="polite" style={{ position: "relative", flex: 1, overflow: "auto", padding: "22px 24px", fontFamily: MONO, fontSize: 14, lineHeight: 1.7, color: "#8fb6ff", whiteSpace: "pre-wrap", wordBreak: "break-word", textShadow: "0 0 6px rgba(124,157,255,.32)", zIndex: 2, animation: reduced ? undefined : "tlFlicker 6s linear infinite" }}>
            {lines.map((l, i) => <div key={i} dangerouslySetInnerHTML={{ __html: l.html }} />)}
            {phase === "idle" && <div style={{ color: "rgba(165,195,255,.6)" }}>{PROMPT.replace(/<[^>]+>/g, "")}<span style={{ display: "inline-block", width: 8, height: 15, background: "#8fb6ff", verticalAlign: "-3px", animation: "tlCur 1s steps(1) infinite" }} /></div>}
            {phase === "done" && (
              <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#6f9dff", marginTop: 2 }}>
                {!reduced && <span style={{ display: "inline-block", width: 12, height: 12, border: "2px solid rgba(126,240,168,.3)", borderTopColor: "#8fb6ff", borderRadius: "50%", animation: "tlSpin .7s linear infinite" }} />}
                <span>กำลังโหลดแดชบอร์ด …</span>
                <span style={{ display: "inline-block", width: 8, height: 15, background: "#8fb6ff", verticalAlign: "-3px", animation: reduced ? undefined : "tlCur 1s steps(1) infinite" }} />
              </div>
            )}
            {inputRow && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: "#5b9dff", whiteSpace: "nowrap" }}>{inputRow.label}</span>
                <input ref={inputRef} className="tl-input" type={inputRow.type} value={inputRow.val}
                  onChange={(e) => inputRow.set(e.target.value)} onKeyDown={onInputKey}
                  placeholder={inputRow.ph} aria-label={inputRow.aria} autoComplete={inputRow.ac}
                  inputMode={inputRow.type === "text" ? "email" : undefined} autoCapitalize="none" spellCheck={false} disabled={busy} enterKeyHint="go" />
              </div>
            )}
          </div>

          {/* hint bar */}
          <div style={{ padding: "12px 24px", borderTop: "1px solid rgba(120,160,255,.14)", fontFamily: MONO, fontSize: 12, color: "rgba(165,195,255,.7)", display: "flex", alignItems: "center", gap: 9, zIndex: 6, flexWrap: "wrap" }}>
            <span style={{ padding: "3px 9px", border: "1px solid rgba(60,120,255,.4)", borderRadius: 6, fontSize: 10.5, background: "rgba(60,120,255,.06)", flexShrink: 0 }}>ENTER</span>
            <span>
              {phase === "idle" && "กด ENTER หรือคลิกเพื่อบูตระบบ"}
              {phase === "login" && <>กรอกอีเมลแล้ว ENTER · พิมพ์ <b style={{ color: "#6f9dff" }}>reset</b> เพื่อรีเซ็ตรหัส</>}
              {phase === "password" && <>กรอกรหัสผ่านแล้ว ENTER · <b style={{ color: "#6f9dff" }}>ESC</b> ย้อนกลับแก้อีเมล</>}
              {phase === "reset" && <>กรอกอีเมลเพื่อรับลิงก์รีเซ็ต แล้ว ENTER · <b style={{ color: "#6f9dff" }}>ESC</b> ยกเลิก</>}
              {(phase === "sent" || phase === "done" || phase === "working" || phase === "booting") && "โปรดรอสักครู่ …"}
            </span>
          </div>

          {/* premium glass overlay — vignette + top highlight + diagonal sheen (ไม่มีเส้นขวาง) */}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 4, borderRadius: 14, overflow: "hidden" }}>
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(120deg, rgba(160,190,255,.06) 0%, transparent 30%, transparent 68%, rgba(120,90,220,.05) 100%)" }} />
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 90, background: "linear-gradient(rgba(180,205,255,.08), transparent)" }} />
            <div style={{ position: "absolute", inset: 0, boxShadow: "inset 0 1px 0 rgba(180,205,255,.14), inset 0 0 120px rgba(0,0,0,.42)" }} />
          </div>
        </div>
      </div>

    </div>
  );
}
