"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { checkLoginGuard, recordLoginFailure } from "@/lib/actions/login-guard";
import { Loader2, AlertCircle, ShieldCheck, Zap, Clock, ArrowLeft } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import TerminalLogin from "@/components/auth/terminal-login";
import "./aurora-login.css";

/** ปุ่มย้อนกลับหน้าเลือกระบบ (Portal) — มุมบนซ้าย */
function BackToPortal() {
  return (
    <Link
      href="/"
      aria-label="กลับหน้าเลือกระบบ"
      className="fixed left-4 top-4 z-[70] inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[rgba(120,160,255,0.28)] bg-[rgba(12,18,38,0.55)] px-3 py-2 text-xs font-medium text-[rgba(165,195,255,0.75)] backdrop-blur-md transition-all hover:border-[rgba(120,160,255,0.55)] hover:text-white hover:shadow-[0_0_20px_-6px_rgba(60,120,255,0.7)] sm:min-h-0"
    >
      <ArrowLeft className="h-3.5 w-3.5" /> หน้าหลัก
    </Link>
  );
}

const PARTICLES = [
  { left: "22%", delay: "0s" },
  { left: "38%", delay: "2.4s" },
  { left: "63%", delay: "4.1s" },
  { left: "78%", delay: "1.3s" },
  { left: "50%", delay: "5.6s" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [logoOk, setLogoOk] = useState(true);
  // หน้า login หลัก = เทอร์มินัล · ESC/ปุ่ม → ฟอร์ม aurora (สำรอง/a11y)
  const [mode, setMode] = useState<"terminal" | "form">("terminal");
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("timeout") === "1") setNotice("เซสชันหมดเวลา (ไม่มีการใช้งานเกิน 15 นาที) กรุณาเข้าสู่ระบบใหม่");
    if (q.get("reset") === "1") setNotice("ตั้งรหัสผ่านใหม่แล้ว เข้าสู่ระบบด้วยรหัสใหม่ได้เลย");
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const sceneRef = useRef<HTMLDivElement>(null);
  const interactiveRef = useRef(false);

  useEffect(() => {
    interactiveRef.current =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = sceneRef.current;
    if (!el || !interactiveRef.current) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width; // 0..1
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
    el.style.setProperty("--dx", (px - 0.5).toFixed(3));
    el.style.setProperty("--dy", (py - 0.5).toFixed(3));
  };

  const handleLeave = () => {
    const el = sceneRef.current;
    if (!el) return;
    el.style.setProperty("--dx", "0");
    el.style.setProperty("--dy", "0");
  };

  /** เข้าสู่ระบบ — ใช้ร่วมกันทั้งเทอร์มินัลและฟอร์ม (คืนผลให้ผู้เรียกแสดง) */
  const doSignIn = async (em: string, pw: string): Promise<{ ok: boolean; error?: string }> => {
    // กันเดารหัสซ้ำๆ — ตรวจเพดานความพยายามที่ล้มเหลวก่อน (server-side, DB-backed)
    const guard = await checkLoginGuard(em);
    if (guard.locked) {
      const mins = Math.ceil((guard.retryAfterSec ?? 900) / 60);
      return { ok: false, error: `พยายามเข้าสู่ระบบไม่สำเร็จหลายครั้งเกินไป กรุณาลองใหม่ในอีก ${mins} นาที` };
    }
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email: em, password: pw });
    if (error) {
      await recordLoginFailure(em);
      return { ok: false, error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
    }
    try { sessionStorage.setItem("show_welcome", "1"); } catch { /* ignore */ }
    router.push("/dashboard");
    router.refresh();
    return { ok: true };
  };

  /** ส่งลิงก์รีเซ็ตรหัสทางอีเมล */
  const doReset = async (em: string): Promise<{ ok: boolean; error?: string }> => {
    const supabase = createClient();
    // ส่งลิงก์รีเซ็ต แต่ไม่เปิดเผยว่าอีเมลมีอยู่จริงหรือไม่ (กัน account enumeration) — คืน ok เสมอ
    try {
      await supabase.auth.resetPasswordForEmail(em, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
    } catch { /* swallow */ }
    return { ok: true };
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await doSignIn(email, password);
    if (!res.ok) { setError(res.error ?? "เข้าสู่ระบบไม่สำเร็จ"); setLoading(false); }
  };

  const handleForgot = async () => {
    setError(""); setNotice("");
    if (!email.trim()) { setError("กรอกอีเมลก่อน แล้วกด “ลืมรหัสผ่าน?”"); return; }
    await doReset(email.trim());
    setNotice("ถ้าอีเมลนี้มีอยู่ในระบบ จะได้รับลิงก์รีเซ็ตรหัส — เช็คอีเมล (รวมสแปม)");
  };

  if (mode === "terminal") {
    return (
      <>
        <BackToPortal />
        <TerminalLogin
          reduced={reduced}
          onSubmit={doSignIn}
          onReset={doReset}
          onFallback={() => setMode("form")}
        />
      </>
    );
  }

  return (
    <div ref={sceneRef} className="aurora-scene grid-lines spot" onMouseMove={handleMove} onMouseLeave={handleLeave}>
      <BackToPortal />
      {/* aurora blobs */}
      <div className="blob b1" aria-hidden="true" />
      <div className="blob b2" aria-hidden="true" />
      <div className="blob b3" aria-hidden="true" />
      {/* rising particles */}
      {PARTICLES.map((p, i) => (
        <div key={i} className="particle" style={{ left: p.left, animationDelay: p.delay }} aria-hidden="true" />
      ))}

      {/* theme toggle */}
      <div className="absolute right-5 top-5 z-20">
        <ThemeToggle />
      </div>

      {/* glass card */}
      <div className="glass">
        <div className="logochip" style={{ marginBottom: 24 }}>
          {logoOk ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/semed-logo.png"
              alt="SEMed Living Care Hospital"
              width={120}
              height={46}
              onError={() => setLogoOk(false)}
            />
          ) : (
            <span style={{ font: "700 20px/1 var(--a-disp)", color: "hsl(var(--primary))" }}>SEMed</span>
          )}
        </div>

        <h1 className="sr-only">SEMed IT Inventory — เข้าสู่ระบบ</h1>
        <div className="eyebrow">Intelligent Inventory</div>
        <div className="h-title" aria-hidden="true">เข้าสู่ระบบทรัพย์สินสารสนเทศ</div>
        <p className="h-sub">จัดการอุปกรณ์อย่างอัจฉริยะ · SEMed IT</p>

        <form onSubmit={handleLogin}>
          {/* Email */}
          <div className="field">
            <div className="inp">
              <svg className="pre" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="10" cy="7" r="3.2" />
                <path d="M4 17c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
              </svg>
              <input
                type="email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@semed.co.th"
                aria-label="อีเมล"
                required
                autoComplete="email"
                inputMode="email"
                spellCheck={false}
                autoCapitalize="none"
                autoFocus
              />
            </div>
          </div>

          {/* Password */}
          <div className="field">
            <div className="inp">
              <svg className="pre" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <rect x="4" y="9" width="12" height="8" rx="2" />
                <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
              </svg>
              <input
                type={showPass ? "text" : "password"}
                name="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="รหัสผ่าน"
                aria-label="รหัสผ่าน"
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                className="eyebtn"
                data-showing={showPass}
                aria-label={showPass ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                aria-pressed={showPass}
                onClick={() => setShowPass(!showPass)}
              >
                <svg width="18" height="18" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <ellipse cx="11" cy="11" rx="9" ry="6" />
                  <circle cx="11" cy="11" r="2.6" fill="currentColor" stroke="none" />
                  <line className="slash" x1="3" y1="19" x2="19" y2="3" />
                </svg>
              </button>
            </div>
          </div>

          <div className="row-mid">
            <label className="remember">
              <input type="checkbox" defaultChecked />
              <span className="box">
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="#fff" strokeWidth="2.2" aria-hidden="true">
                  <path d="M2.5 7.5 5.5 10.5 11.5 3.5" />
                </svg>
              </span>
              จำฉันไว้
            </label>
            <button type="button" className="forgot" onClick={handleForgot} style={{ background: "none", border: 0, cursor: "pointer", font: "inherit" }}>
              ลืมรหัสผ่าน?
            </button>
          </div>

          {/* Session-timeout notice */}
          {notice && !error && (
            <div className="err" role="status" aria-live="polite" style={{ background: "rgba(245,158,11,0.12)", borderColor: "rgba(245,158,11,0.4)", color: "#d97706" }}>
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              {notice}
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="err" role="alert" aria-live="polite">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </div>
          )}

          <button type="submit" className="btn-primary" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {loading ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
          </button>
        </form>

        <div className="divider">หรือ</div>

        {/* Microsoft 365 SSO */}
        <a className="sso" href="/auth/sso">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="0" y="0" width="7" height="7" fill="#F25022" />
            <rect x="9" y="0" width="7" height="7" fill="#7FBA00" />
            <rect x="0" y="9" width="7" height="7" fill="#00A4EF" />
            <rect x="9" y="9" width="7" height="7" fill="#FFB900" />
          </svg>
          เข้าสู่ระบบด้วย Microsoft 365
        </a>

        {/* brand chips */}
        <div className="brand-chips">
          <div className="chip">
            <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            <span>ปลอดภัย</span>
          </div>
          <div className="chip">
            <Zap className="h-[18px] w-[18px]" aria-hidden="true" />
            <span>เรียลไทม์</span>
          </div>
          <div className="chip">
            <Clock className="h-[18px] w-[18px]" aria-hidden="true" />
            <span>24·7</span>
          </div>
        </div>

        <p className="footer-note">SEMed Living Care Hospital</p>
      </div>
    </div>
  );
}
