"use client";

/**
 * TerminalIntro — SEMed IT "boot console" ที่เล่นก่อนหน้า login (aurora)
 *
 * แยกมาจากดีไซน์ Login/SEMedTerminalLogin.tsx โดยตัดการ์ด login ในตัวออก
 * (ใช้การ์ด aurora เดิมแทน) — พอ terminal ถาม login as/password เสร็จ
 * จะ `onComplete(email, password)` เพื่อเติมค่าในฟอร์ม aurora แล้วจางตัวเอง
 * ออก (`onExit()` ให้ parent ถอดออกจาก DOM)
 *
 * Flow: กด ENTER / คลิก → พิมพ์ ./boot.sh → boot log วิ่ง →
 * ถาม `login as:` แล้ว `password:` → onComplete → จางออก → onExit
 * เว้นว่างแล้ว ENTER = ข้ามไปที่ฟอร์ม
 */

import { useEffect, useRef, useState } from "react";

type Phase = "idle" | "booting" | "ask" | "askpw" | "done";

export interface TerminalIntroProps {
  /** เรียกเมื่อ terminal ได้ email/password (autofill ฟอร์ม aurora) */
  onComplete: (email: string, password: string) => void;
  /** เรียกหลัง terminal จางออกจนสุด — ให้ parent ถอดออกจาก DOM */
  onExit: () => void;
  /** เล่นเสียงบูต/พิมพ์ (default true) */
  enableSound?: boolean;
  /** โดเมนต่อท้าย username ที่พิมพ์แบบไม่มี @ (default "semed.co.th") */
  emailDomain?: string;
}

const STYLE = `
@keyframes semedBoot{0%,12%,20%,55%,58%{opacity:.12}8%,18%,50%,57%,100%{opacity:1}}
@keyframes semedCur{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes semedDrift{0%,100%{transform:translate(0,0)}50%{transform:translate(40px,-30px)}}
@keyframes semedDrift2{0%,100%{transform:translate(0,0)}50%{transform:translate(-50px,40px)}}
@keyframes semedHintPulse{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes semedScan{0%{transform:translateY(-140px)}100%{transform:translateY(560px)}}
@keyframes semedFlicker{0%,100%{opacity:1}47%{opacity:.98}48%{opacity:.93}49%{opacity:.99}92%{opacity:.95}}
`;

const MONO = "'IBM Plex Mono', ui-monospace, Menlo, monospace";
const SANS = "'IBM Plex Sans Thai', system-ui, sans-serif";

export default function TerminalIntro({
  onComplete,
  onExit,
  enableSound = true,
  emailDomain = "semed.co.th",
}: TerminalIntroProps) {
  const [lit, setLit] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [muted, setMuted] = useState(!enableSound);

  const bodyRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const winRef = useRef<HTMLDivElement>(null);

  const phaseRef = useRef<Phase>("idle");
  const unameRef = useRef("");
  const pwbufRef = useRef("");
  const bufRef = useRef("");
  const timersRef = useRef<number[]>([]);
  const mutedRef = useRef(!enableSound);
  const actxRef = useRef<AudioContext | null>(null);
  const exitedRef = useRef(false);

  // keep latest callbacks (effect below runs once)
  const cbRef = useRef({ done: onComplete, exit: onExit });
  useEffect(() => {
    cbRef.current = { done: onComplete, exit: onExit };
  });

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    const CUR =
      '<span style="display:inline-block;width:8px;height:15px;background:#7ef0a8;vertical-align:-3px;animation:semedCur 1s steps(1) infinite"></span>';
    const d = (s: string) => `<span style="color:rgba(134,239,172,.45)">${s}</span>`;
    const w = (s: string) => `<span style="color:#dcfce7">${s}</span>`;
    const g = (s: string) => `<span style="color:#a3e635">${s}</span>`;
    const OK = `<span style="color:#a3e635">[  ok  ]</span> `;
    const prompt =
      '<span style="color:rgba(134,239,172,.45)">semed-it@inventory:~$</span> ';
    const askPrompt = '<span style="color:#4ade80">login as:</span> ';
    const pwPrompt = '<span style="color:#4ade80">password:</span> ';

    const lines = [
      d("[ 0.00 ]") + " SEMed IT · Intelligent Inventory  " + d("v4.2.1 (build 20260710)"),
      d("[ 0.03 ]") + " BIOS POST … " + g("OK") + "   ·  RAM 32768 MB  ·  CPU 8×",
      OK + "kernel: loading semed-core modules",
      OK + "udev: detecting asset scanners … " + w("4 readers"),
      OK + "mounting /var/inventory … " + g("done"),
      OK + "fsck /var/inventory … clean, " + w("0 errors"),
      OK + "network: eth0 up · " + w("10.20.4.11/24") + " · link " + w("1 Gbps"),
      OK + "resolving auth.semed.co.th … " + w("10.20.4.2"),
      OK + "security: TLS 1.3 handshake · cert " + g("valid"),
      OK + "connecting asset database (PostgreSQL) … " + g("connected"),
      OK + "loading catalog … " + w("12,480 devices · 3 sites"),
      OK + "syncing real-time telemetry … " + g("live"),
      OK + "cache warm-up … " + w("98%") + " … " + g("done"),
      OK + "starting intelligent-inventory.service … " + g("active"),
      OK + "starting web-login gateway … " + g("active"),
      d("[  ok  ]") + " system ready in " + w("1.84s"),
      g("&gt; SEMed IT พร้อมใช้งาน"),
    ];

    // ---- sound ----
    const ac = () => {
      if (!actxRef.current) {
        try {
          const Ctx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          actxRef.current = new Ctx();
        } catch {
          /* noop */
        }
      }
      if (actxRef.current && actxRef.current.state === "suspended")
        actxRef.current.resume();
      return actxRef.current;
    };
    const blip = (freq: number, dur: number, vol: number, type: OscillatorType) => {
      if (mutedRef.current) return;
      const c = ac();
      if (!c) return;
      const o = c.createOscillator();
      const gain = c.createGain();
      o.type = type;
      o.frequency.value = freq;
      o.connect(gain);
      gain.connect(c.destination);
      const t = c.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t);
      o.stop(t + dur + 0.02);
    };
    const keyBlip = () => blip(820 + Math.random() * 160, 0.028, 0.02, "triangle");
    const lineBlip = () => blip(500, 0.045, 0.028, "sine");
    const chord = () => {
      blip(660, 0.14, 0.05, "sine");
      window.setTimeout(() => blip(880, 0.2, 0.05, "sine"), 110);
      window.setTimeout(() => blip(1174, 0.28, 0.045, "sine"), 230);
    };

    const render = (tail = "") => {
      const el = bodyRef.current;
      if (!el) return;
      el.innerHTML = bufRef.current + tail;
      el.scrollTop = el.scrollHeight;
    };
    const setHint = (html: string) => {
      const h = hintRef.current;
      if (!h) return;
      h.style.animation = "none";
      h.style.opacity = "1";
      h.innerHTML = html;
    };
    const keycap =
      '<span style="display:inline-block;padding:3px 9px;border:1px solid rgba(52,214,122,.4);border-radius:6px;font-size:10.5px;background:rgba(52,214,122,.06)">ENTER</span>';

    /** จางออก + แจ้ง parent ให้ถอดออก */
    const reveal = () => {
      chord();
      setLit(true);
      setRevealed(true);
      window.setTimeout(() => {
        if (exitedRef.current) return;
        exitedRef.current = true;
        cbRef.current.exit();
      }, 720);
    };

    const renderAsk = () =>
      render(
        askPrompt +
          '<span style="color:#eafff2">' +
          unameRef.current.replace(/</g, "&lt;") +
          "</span>" +
          CUR
      );
    const renderPw = () =>
      render(
        pwPrompt +
          '<span style="color:#eafff2">' +
          "•".repeat(pwbufRef.current.length) +
          "</span>" +
          CUR
      );

    const askUser = () => {
      phaseRef.current = "ask";
      bufRef.current += "\n" + w("SEMed IT — เข้าสู่ระบบ") + "\n";
      render(askPrompt + CUR);
      setLit(true);
      setHint(
        keycap +
          " พิมพ์ชื่อผู้ใช้/อีเมล แล้ว ENTER · เว้นว่างแล้ว ENTER เพื่อไปกรอกในฟอร์ม"
      );
    };
    const askPw = () => {
      phaseRef.current = "askpw";
      pwbufRef.current = "";
      setHint(keycap + " พิมพ์รหัสผ่าน แล้ว ENTER · เว้นว่างเพื่อไปกรอกในฟอร์ม");
      renderPw();
    };
    const skipToForm = () => {
      phaseRef.current = "done";
      bufRef.current +=
        askPrompt + "\n" + d("&gt; ข้ามการกรอก — ไปที่ฟอร์มเข้าสู่ระบบ") + "\n";
      render("");
      cbRef.current.done("", "");
      window.setTimeout(reveal, 420);
    };
    const submitUser = () => {
      const name = unameRef.current.trim();
      if (!name) {
        skipToForm();
        return;
      }
      bufRef.current +=
        askPrompt +
        '<span style="color:#eafff2">' +
        name.replace(/</g, "&lt;") +
        "</span>\n";
      render("");
      askPw();
    };
    const finalize = () => {
      phaseRef.current = "done";
      const name = unameRef.current.trim();
      const em = name.includes("@") ? name : name + "@" + emailDomain;
      bufRef.current +=
        pwPrompt +
        '<span style="color:#eafff2">' +
        "•".repeat(pwbufRef.current.length) +
        "</span>\n";
      bufRef.current +=
        g("&gt; ยินดีต้อนรับ, " + name.split("@")[0] + " — เปิดหน้าเข้าสู่ระบบ") + "\n";
      render("");
      cbRef.current.done(em, pwbufRef.current);
      window.setTimeout(reveal, 520);
    };

    const runLines = () => {
      let k = 0;
      const li = window.setInterval(() => {
        bufRef.current += lines[k] + "\n";
        k++;
        render(CUR);
        lineBlip();
        if (k >= lines.length) {
          window.clearInterval(li);
          render("");
          timersRef.current.push(window.setTimeout(askUser, 420));
        }
      }, 125);
      timersRef.current.push(li);
    };
    const boot = () => {
      if (phaseRef.current !== "idle") return;
      phaseRef.current = "booting";
      ac();
      if (hintRef.current) {
        hintRef.current.style.opacity = "0";
        hintRef.current.style.animation = "none";
      }
      bufRef.current = prompt;
      render(CUR);
      const cmd = "./boot.sh";
      let i = 0;
      const typer = window.setInterval(() => {
        bufRef.current = prompt + cmd.slice(0, ++i);
        render(CUR);
        keyBlip();
        if (i >= cmd.length) {
          window.clearInterval(typer);
          bufRef.current += "\n";
          timersRef.current.push(window.setTimeout(runLines, 260));
        }
      }, 70);
      timersRef.current.push(typer);
    };

    const onClick = () => {
      const p = phaseRef.current;
      if (p === "idle") boot();
      else if (p === "ask") submitUser();
      else if (p === "askpw") finalize();
    };
    const onKey = (e: KeyboardEvent) => {
      const p = phaseRef.current;
      if (p === "idle") {
        if (e.key === "Enter") {
          e.preventDefault();
          boot();
        } else if (e.key === "Escape") {
          e.preventDefault();
          skipToForm();
        }
        return;
      }
      if (p === "ask") {
        if (e.key === "Enter") {
          e.preventDefault();
          submitUser();
        } else if (e.key === "Backspace") {
          e.preventDefault();
          unameRef.current = unameRef.current.slice(0, -1);
          renderAsk();
          keyBlip();
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (unameRef.current.length < 48) {
            unameRef.current += e.key;
            renderAsk();
            keyBlip();
          }
        }
      } else if (p === "askpw") {
        if (e.key === "Enter") {
          e.preventDefault();
          finalize();
        } else if (e.key === "Backspace") {
          e.preventDefault();
          pwbufRef.current = pwbufRef.current.slice(0, -1);
          renderPw();
          keyBlip();
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (pwbufRef.current.length < 48) {
            pwbufRef.current += e.key;
            renderPw();
            keyBlip();
          }
        }
      }
    };

    const win = winRef.current;
    win?.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    const timers = timersRef.current;
    return () => {
      win?.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      timers.forEach((t) => window.clearTimeout(t));
      timers.forEach((t) => window.clearInterval(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="semed-root"
      role="dialog"
      aria-label="กำลังบูตระบบ SEMed IT"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        overflow: "hidden",
        fontFamily: SANS,
        background:
          "radial-gradient(ellipse 90% 70% at 50% 34%, #061710 0%, #04100a 48%, #020a06 100%)",
        opacity: revealed ? 0 : 1,
        pointerEvents: revealed ? "none" : "auto",
        transition: "opacity .7s cubic-bezier(.22,.61,.36,1)",
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />

      {/* grid + glows */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          transition: "opacity 1.3s ease",
          opacity: lit ? 0.55 : 0.08,
          backgroundSize: "42px 42px",
          backgroundImage: lit
            ? "linear-gradient(rgba(52,214,122,.09) 1px,transparent 1px),linear-gradient(90deg,rgba(52,214,122,.09) 1px,transparent 1px)"
            : "linear-gradient(rgba(52,214,122,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(52,214,122,.05) 1px,transparent 1px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "-6%",
          top: "0%",
          width: 640,
          height: 640,
          borderRadius: "50%",
          background: "radial-gradient(circle,rgba(34,197,94,.35),transparent 62%)",
          filter: "blur(46px)",
          pointerEvents: "none",
          transition: "opacity 1.4s ease",
          opacity: lit ? 0.7 : 0.12,
          animation: "semedDrift 22s ease-in-out infinite",
        }}
      />
      <div
        style={{
          position: "absolute",
          right: "-8%",
          bottom: "-6%",
          width: 620,
          height: 620,
          borderRadius: "50%",
          background: "radial-gradient(circle,rgba(163,230,53,.22),transparent 60%)",
          filter: "blur(50px)",
          pointerEvents: "none",
          transition: "opacity 1.4s ease",
          opacity: lit ? 0.55 : 0.1,
          animation: "semedDrift2 26s ease-in-out infinite",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%,-50%)",
          width: 520,
          height: 520,
          borderRadius: "50%",
          background: "radial-gradient(circle,rgba(52,214,122,.5),transparent 60%)",
          filter: "blur(60px)",
          pointerEvents: "none",
          transition: "opacity 1.4s ease",
          opacity: lit ? 1 : 0,
        }}
      />

      {/* ===== terminal ===== */}
      <div
        ref={winRef}
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: "min(880px,94vw)",
          height: "min(576px,88vh)",
          zIndex: 30,
          cursor: "pointer",
          transform: revealed
            ? "translate(-50%,-50%) scale(.96)"
            : "translate(-50%,-50%)",
          transition: "transform .6s cubic-bezier(.22,.61,.36,1)",
        }}
      >
        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            height: "100%",
            borderRadius: 14,
            overflow: "hidden",
            background: "#020c07",
            border: "1px solid rgba(52,214,122,.25)",
            boxShadow: "0 30px 90px rgba(0,0,0,.65),0 0 70px rgba(34,197,94,.1)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "12px 16px",
              background: "rgba(52,214,122,.05)",
              borderBottom: "1px solid rgba(52,214,122,.14)",
              position: "relative",
              zIndex: 6,
            }}
          >
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#e0533a" }} />
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#e0b13a" }} />
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#34d67a" }} />
            <span
              style={{
                marginLeft: 10,
                fontFamily: MONO,
                fontSize: 12,
                color: "rgba(134,239,172,.6)",
                letterSpacing: 1,
              }}
            >
              semed-it@inventory: ~/boot
            </span>
            <span
              title="เสียง"
              role="button"
              aria-label={muted ? "เปิดเสียง" : "ปิดเสียง"}
              onClick={(e) => {
                e.stopPropagation();
                setMuted((m) => !m);
              }}
              style={{
                marginLeft: "auto",
                cursor: "pointer",
                display: "flex",
                padding: 2,
                color: muted ? "rgba(134,239,172,.35)" : "rgba(134,239,172,.6)",
              }}
            >
              {muted ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  <path d="M18.5 5.5a9 9 0 0 1 0 13" />
                </svg>
              )}
            </span>
          </div>

          <div
            ref={bodyRef}
            style={{
              flex: 1,
              overflow: "auto",
              padding: "22px 24px",
              fontFamily: MONO,
              fontSize: 14,
              lineHeight: 1.7,
              color: "#7ef0a8",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              textShadow: "0 0 6px rgba(126,240,168,.35)",
              position: "relative",
              zIndex: 2,
              animation: "semedFlicker 6s linear infinite",
            }}
          />

          <div
            ref={hintRef}
            style={{
              padding: "13px 24px",
              borderTop: "1px solid rgba(52,214,122,.12)",
              fontFamily: MONO,
              fontSize: 12.5,
              color: "rgba(134,239,172,.7)",
              display: "flex",
              alignItems: "center",
              gap: 9,
              position: "relative",
              zIndex: 6,
              transition: "opacity .4s ease",
              animation: "semedHintPulse 2s ease-in-out infinite",
            }}
          >
            <span
              style={{
                display: "inline-block",
                padding: "3px 9px",
                border: "1px solid rgba(52,214,122,.4)",
                borderRadius: 6,
                fontSize: 10.5,
                background: "rgba(52,214,122,.06)",
              }}
            >
              ENTER
            </span>
            กด ENTER หรือคลิกเพื่อบูตระบบ · ESC เพื่อข้าม
          </div>

          {/* CRT overlay */}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 4, borderRadius: 14, overflow: "hidden" }}>
            <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(rgba(2,10,6,0) 0 2px, rgba(0,0,0,.20) 2px 4px)" }} />
            <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 140, background: "linear-gradient(rgba(163,230,53,0), rgba(163,230,53,.05), rgba(163,230,53,0))", animation: "semedScan 5.5s linear infinite" }} />
            <div style={{ position: "absolute", inset: 0, boxShadow: "inset 0 0 120px rgba(0,0,0,.55)" }} />
          </div>
        </div>
      </div>
    </div>
  );
}
