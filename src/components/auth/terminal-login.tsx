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
}

const MONO = "'IBM Plex Mono', ui-monospace, Menlo, monospace";
const SANS = "'IBM Plex Sans Thai', system-ui, sans-serif";

const STYLE = `
@keyframes tlCur{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes tlDrift{0%,100%{transform:translate(0,0)}50%{transform:translate(40px,-30px)}}
@keyframes tlDrift2{0%,100%{transform:translate(0,0)}50%{transform:translate(-50px,40px)}}
@keyframes tlScan{0%{transform:translateY(-140px)}100%{transform:translateY(560px)}}
@keyframes tlFlicker{0%,100%{opacity:1}47%{opacity:.98}48%{opacity:.93}49%{opacity:.99}92%{opacity:.95}}
.tl-input{background:transparent;border:0;outline:0;color:#eafff2;font-family:${MONO};font-size:16px;caret-color:#7ef0a8;flex:1;min-width:0;padding:2px 0}
.tl-input::placeholder{color:rgba(134,239,172,.35)}
.tl-input:focus,.tl-input:focus-visible{outline:none}
@keyframes tlSpin{to{transform:rotate(360deg)}}
@keyframes tlPop{from{opacity:0;transform:scale(.9)}to{opacity:1;transform:none}}
@keyframes tlRing{0%,100%{box-shadow:0 0 0 0 rgba(52,214,122,.5)}50%{box-shadow:0 0 0 10px rgba(52,214,122,0)}}
`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const d = (s: string) => `<span style="color:rgba(134,239,172,.45)">${s}</span>`;
const w = (s: string) => `<span style="color:#dcfce7">${s}</span>`;
const g = (s: string) => `<span style="color:#a3e635">${s}</span>`;
const r = (s: string) => `<span style="color:#fb7185">${s}</span>`;
const OK = `<span style="color:#a3e635">[  ok  ]</span> `;
const PROMPT = '<span style="color:rgba(134,239,172,.45)">semed-it@inventory:~$</span> ';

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

export default function TerminalLogin({ onSubmit, onReset, onFallback, reduced = false, emailDomain = "semed.co.th" }: TerminalLoginProps) {
  const [phase, setPhase] = useState<Phase>(reduced ? "login" : "idle");
  const [lines, setLines] = useState<Line[]>(reduced ? [{ html: w("SEMed IT — เข้าสู่ระบบ") }] : []);
  const [success, setSuccess] = useState(false);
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onFallback(); return; }
      if (phase === "idle" && e.key === "Enter") { e.preventDefault(); boot(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // เคลียร์ timer เฉพาะตอน unmount (ไม่ใช่ทุกครั้งที่ phase เปลี่ยน — กันบูตถูกหยุดกลางคัน)
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => { window.clearTimeout(t); window.clearInterval(t); });
  }, []);

  const reveal = () => {
    // ไม่จางจอเป็นโปร่งใส (จะเผยพื้นหลังดำระหว่าง layout โหลด) — โชว์ overlay success ทึบแทน
    // page นำทางเอง หลัง onSubmit สำเร็จ · overlay ค้างจนหน้า unmount ตอน navigate
    setSuccess(true);
  };

  const submitLogin = async () => {
    const val = emailVal.trim();
    if (!val) return;
    if (val.toLowerCase() === "reset") {
      setEmailVal(""); push('<span style="color:#4ade80">login as:</span> reset');
      push(d("&gt; โหมดรีเซ็ตรหัสผ่าน — กรอกอีเมลที่ลงทะเบียนไว้")); setPhase("reset"); return;
    }
    const em = val.includes("@") ? val : val + "@" + emailDomain;
    emailKept.current = em;
    push('<span style="color:#4ade80">login as:</span> ' + w(esc(em)));
    setEmailVal(""); setPhase("password");
  };

  const submitPassword = async () => {
    if (busy) return;
    const pw = pwVal;
    if (!pw) return;
    push('<span style="color:#4ade80">password:</span> ' + w("•".repeat(Math.min(pw.length, 24))));
    setBusy(true); setPhase("working"); push(d("&gt; กำลังตรวจสอบสิทธิ์ …"));
    const res = await onSubmit(emailKept.current, pw);
    setBusy(false);
    if (res.ok) {
      push(g("&gt; ยินดีต้อนรับ, " + esc(emailKept.current.split("@")[0]) + " — เข้าสู่ระบบสำเร็จ"));
      setPhase("done"); setPwVal(""); window.setTimeout(reveal, 500);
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
    push('<span style="color:#4ade80">reset email:</span> ' + w(esc(em)));
    setBusy(true); push(d("&gt; กำลังส่งลิงก์รีเซ็ต …"));
    const res = await onReset(em);
    setBusy(false); setEmailVal("");
    if (res.ok) {
      push(g("&gt; ส่งลิงก์รีเซ็ตไปที่ " + esc(em) + " แล้ว — เช็คกล่องจดหมาย (รวมสแปม)"));
      push(d("&gt; คลิกลิงก์ในอีเมลเพื่อตั้งรหัสใหม่ · กด ESC เพื่อกลับไปฟอร์มปกติ"));
      setPhase("sent");
    } else {
      push(r("&gt; " + esc(res.error || "ส่งลิงก์ไม่สำเร็จ") + " — ลองใหม่")); setPhase("reset");
    }
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (phase === "login") submitLogin();
      else if (phase === "password") submitPassword();
      else if (phase === "reset") submitReset();
    }
  };

  const inputRow = (() => {
    if (phase === "login") return { label: "login as:", type: "text", val: emailVal, set: setEmailVal, ph: "อีเมล หรือ username", ac: "username", aria: "อีเมลหรือชื่อผู้ใช้" };
    if (phase === "password") return { label: "password:", type: "password", val: pwVal, set: setPwVal, ph: "รหัสผ่าน", ac: "current-password", aria: "รหัสผ่าน" };
    if (phase === "reset") return { label: "reset email:", type: "text", val: emailVal, set: setEmailVal, ph: "อีเมลที่ลงทะเบียน", ac: "username", aria: "อีเมลสำหรับรีเซ็ตรหัส" };
    return null;
  })();

  return (
    <div className="tl-root" role="dialog" aria-label="เข้าสู่ระบบ SEMed IT (เทอร์มินัล)"
      style={{ position: "fixed", inset: 0, zIndex: 60, overflow: "hidden", fontFamily: SANS,
        background: "radial-gradient(ellipse 90% 70% at 50% 34%, #061710 0%, #04100a 48%, #020a06 100%)" }}>
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />

      {/* glows */}
      <div style={{ position: "absolute", left: "-6%", top: "0%", width: 640, height: 640, borderRadius: "50%", background: "radial-gradient(circle,rgba(34,197,94,.3),transparent 62%)", filter: "blur(46px)", pointerEvents: "none", opacity: 0.6, animation: reduced ? undefined : "tlDrift 22s ease-in-out infinite" }} />
      <div style={{ position: "absolute", right: "-8%", bottom: "-6%", width: 620, height: 620, borderRadius: "50%", background: "radial-gradient(circle,rgba(163,230,53,.2),transparent 60%)", filter: "blur(50px)", pointerEvents: "none", opacity: 0.5, animation: reduced ? undefined : "tlDrift2 26s ease-in-out infinite" }} />

      {/* terminal window */}
      <div onClick={() => { if (phase === "idle") boot(); else inputRef.current?.focus(); }}
        style={{ position: "absolute", left: "50%", top: "50%", width: "min(880px,94vw)", height: "min(600px,90vh)", zIndex: 30, cursor: phase === "idle" ? "pointer" : "text",
          transform: success ? "translate(-50%,-50%) scale(.96)" : "translate(-50%,-50%)", transition: "transform .6s cubic-bezier(.22,.61,.36,1)" }}>
        <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%", borderRadius: 14, overflow: "hidden", background: "#020c07", border: "1px solid rgba(52,214,122,.25)", boxShadow: "0 30px 90px rgba(0,0,0,.65),0 0 70px rgba(34,197,94,.1)" }}>
          {/* title bar */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", background: "rgba(52,214,122,.05)", borderBottom: "1px solid rgba(52,214,122,.14)", zIndex: 6 }}>
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#e0533a" }} />
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#e0b13a" }} />
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#34d67a" }} />
            <span style={{ marginLeft: 10, fontFamily: MONO, fontSize: 12, color: "rgba(134,239,172,.6)", letterSpacing: 1 }}>semed-it@inventory: ~/login</span>
            <button type="button" onClick={(e) => { e.stopPropagation(); onFallback(); }}
              style={{ marginLeft: "auto", cursor: "pointer", background: "transparent", border: "1px solid rgba(52,214,122,.3)", borderRadius: 6, color: "rgba(134,239,172,.7)", fontFamily: MONO, fontSize: 11, padding: "3px 9px" }}>
              ใช้ฟอร์มปกติ (ESC)
            </button>
          </div>

          {/* body */}
          <div ref={bodyRef} aria-live="polite" style={{ flex: 1, overflow: "auto", padding: "22px 24px", fontFamily: MONO, fontSize: 14, lineHeight: 1.7, color: "#7ef0a8", whiteSpace: "pre-wrap", wordBreak: "break-word", textShadow: "0 0 6px rgba(126,240,168,.35)", zIndex: 2, animation: reduced ? undefined : "tlFlicker 6s linear infinite" }}>
            {lines.map((l, i) => <div key={i} dangerouslySetInnerHTML={{ __html: l.html }} />)}
            {phase === "idle" && <div style={{ color: "rgba(134,239,172,.6)" }}>{PROMPT.replace(/<[^>]+>/g, "")}<span style={{ display: "inline-block", width: 8, height: 15, background: "#7ef0a8", verticalAlign: "-3px", animation: "tlCur 1s steps(1) infinite" }} /></div>}
            {inputRow && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: "#4ade80", whiteSpace: "nowrap" }}>{inputRow.label}</span>
                <input ref={inputRef} className="tl-input" type={inputRow.type} value={inputRow.val}
                  onChange={(e) => inputRow.set(e.target.value)} onKeyDown={onInputKey}
                  placeholder={inputRow.ph} aria-label={inputRow.aria} autoComplete={inputRow.ac}
                  inputMode={inputRow.type === "text" ? "email" : undefined} autoCapitalize="none" spellCheck={false} disabled={busy} enterKeyHint="go" />
              </div>
            )}
          </div>

          {/* hint bar */}
          <div style={{ padding: "12px 24px", borderTop: "1px solid rgba(52,214,122,.12)", fontFamily: MONO, fontSize: 12, color: "rgba(134,239,172,.7)", display: "flex", alignItems: "center", gap: 9, zIndex: 6, flexWrap: "wrap" }}>
            <span style={{ padding: "3px 9px", border: "1px solid rgba(52,214,122,.4)", borderRadius: 6, fontSize: 10.5, background: "rgba(52,214,122,.06)" }}>ENTER</span>
            {phase === "idle" && <span>กด ENTER หรือคลิกเพื่อบูตระบบ · ESC เพื่อข้ามไปฟอร์มปกติ</span>}
            {phase === "login" && <span>กรอกอีเมลแล้ว ENTER · พิมพ์ <b style={{ color: "#a3e635" }}>reset</b> เพื่อรีเซ็ตรหัส · ESC ใช้ฟอร์มปกติ</span>}
            {phase === "password" && <span>กรอกรหัสผ่านแล้ว ENTER · ESC ใช้ฟอร์มปกติ</span>}
            {phase === "reset" && <span>กรอกอีเมลเพื่อรับลิงก์รีเซ็ต แล้ว ENTER · ESC ยกเลิก</span>}
            {(phase === "sent" || phase === "done" || phase === "working" || phase === "booting") && <span>โปรดรอสักครู่ …</span>}
          </div>

          {/* CRT overlay */}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 4, borderRadius: 14, overflow: "hidden" }}>
            <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(rgba(2,10,6,0) 0 2px, rgba(0,0,0,.20) 2px 4px)" }} />
            {!reduced && <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 140, background: "linear-gradient(rgba(163,230,53,0), rgba(163,230,53,.05), rgba(163,230,53,0))", animation: "tlScan 5.5s linear infinite" }} />}
            <div style={{ position: "absolute", inset: 0, boxShadow: "inset 0 0 120px rgba(0,0,0,.55)" }} />
          </div>
        </div>
      </div>

      {/* success + loading interstitial — ทึบ ค้างจนหน้า unmount กันจอดำระหว่างโหลดแดชบอร์ด */}
      {success && (
        <div
          role="status"
          aria-label="เข้าสู่ระบบสำเร็จ กำลังโหลด"
          style={{
            position: "absolute", inset: 0, zIndex: 80, display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", gap: 22, textAlign: "center",
            background: "radial-gradient(ellipse 90% 70% at 50% 40%, #072016 0%, #04100a 52%, #020a06 100%)",
            animation: reduced ? undefined : "tlPop .4s cubic-bezier(.22,1,.36,1)",
          }}
        >
          <div
            style={{
              display: "flex", alignItems: "center", justifyContent: "center", width: 84, height: 84,
              borderRadius: "50%", background: "rgba(52,214,122,.12)", border: "1.5px solid rgba(52,214,122,.5)",
              animation: reduced ? undefined : "tlRing 1.8s ease-out infinite",
            }}
          >
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#7ef0a8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </div>
          <div>
            <p style={{ margin: 0, fontFamily: SANS, fontSize: 19, fontWeight: 700, color: "#eafff2", letterSpacing: .3 }}>เข้าสู่ระบบสำเร็จ</p>
            <p style={{ margin: "8px 0 0", fontFamily: MONO, fontSize: 12.5, color: "rgba(134,239,172,.7)", display: "flex", alignItems: "center", justifyContent: "center", gap: 9 }}>
              {!reduced && (
                <span style={{ display: "inline-block", width: 13, height: 13, border: "2px solid rgba(126,240,168,.3)", borderTopColor: "#7ef0a8", borderRadius: "50%", animation: "tlSpin .7s linear infinite" }} />
              )}
              กำลังโหลดแดชบอร์ด …
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
