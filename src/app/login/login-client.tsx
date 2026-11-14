"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "@/components/ui/link";
import "@/styles/nx-theme.css";
import "./login-nx.css";
import { nxFontVars } from "@/styles/nx-fonts";
import { createClient } from "@/lib/supabase/client";
import { signIn } from "@/lib/actions/login-guard";
import { IDLE_TIMEOUT_MS, REMEMBER_DAYS } from "@/lib/session-config";
import { TH_TIME_ZONE } from "@/lib/utils";
import { LoginNetwork, type LoginNetworkApi } from "@/components/auth/login-network";
import { PUBLIC_SHORTCUTS } from "@/components/auth/login-network-data";

// ข้อความแจ้งเตือนต้องตรงกับ IDLE_TIMEOUT_MS จริงเสมอ — เดิม hardcode "15 นาที" ไว้ตรงๆ แล้วหลุด sync
// ตอนแก้ค่า timeout (เจอจริง 2569-09-03 ตอนปรับเป็น 2 ชม.) คำนวณจากค่าคงที่แทนเพื่อไม่ให้เพี้ยนอีก
const IDLE_TIMEOUT_LABEL = IDLE_TIMEOUT_MS % (60 * 60 * 1000) === 0
  ? `${IDLE_TIMEOUT_MS / (60 * 60 * 1000)} ชั่วโมง`
  : `${Math.round(IDLE_TIMEOUT_MS / (60 * 1000))} นาที`;

/**
 * หน้า /login — ธีมดาร์กมินิมอล (nx) · แบบที่อนุมัติ docs/mockups/login-nx-minimal.html (2569-10-07)
 * ซ้าย = โครงข่ายของ Nexus (components/auth/login-network.tsx) · ขวา = แผ่นฟอร์มกระจก · CSS: ./login-nx.css (ตัวย่อ nxlg-)
 *
 * ข้อตกลงของหน้านี้ (ผู้ใช้สั่ง — ดู DESIGN.md §15):
 *   - มืดเสมอ ไม่ตามโหมดของแอป และไม่มีปุ่มสลับธีม (ครอบด้วย .dark เหมือนหน้าเลือกระบบ)
 *   - ไม่มีโลโก้/ชื่อระบบมุมซ้ายบน ไม่มีเลขรุ่น ไม่มีวันที่ปรับปรุง ไม่มีตัวเลขโฆษณา ("900+ อุปกรณ์" ฯลฯ)
 *   - ไม่มีไอคอนหรือเส้นที่เกาะขอบแผ่นฟอร์ม (เคยมี "พอร์ต" ที่ขอบซ้าย ผู้ใช้ให้เอาออก)
 *   - แถวทางลัดด้านล่างพาคนที่ไม่ใช่เจ้าหน้าที่ IT ไปหน้าสาธารณะ
 *
 * สถานะของฟอร์ม:
 *   fieldError = ผิดที่ช่องอีเมล (ตรวจฝั่งเบราว์เซอร์ก่อนส่ง) → ข้อความใต้ช่อง
 *   error      = ผิดพลาดรวมจากเซิร์ฟเวอร์ / Microsoft 365 → กล่องแดงเหนือปุ่ม
 *   notice     = แจ้งข่าว (เซสชันหมดเวลา · ตั้งรหัสใหม่แล้ว · ส่งลิงก์รีเซ็ตแล้ว) → กล่องเหลืองเหนือปุ่ม
 *   phase      = busy กำลังตรวจ · ok ผ่านแล้ว กำลังพาเข้า Dashboard
 * id ของช่องกรอก (lgc-email / lgc-password) ห้ามเปลี่ยน — สคริปต์ทดสอบล็อกอินอ้างอยู่
 */

const FOOTER_LABEL = "Information Technology Department";
/** อีเมลของคนที่เปิด "จดจำฉัน" บนเครื่องนี้ — ไม่มีรหัสผ่าน · มีค่า = เปิดสวิตช์ไว้ให้ในรอบถัดไป ปิดแล้วเข้าสู่ระบบ = ลบทิ้ง */
const REMEMBER_EMAIL_KEY = "nexus_login_email";

/** ชั่วโมงตามเวลาไทย · server กับรอบ hydrate แรกได้ -1 (แสดง "สวัสดี") แล้วค่อยเป็นค่าจริง — ไม่ setState ใน effect */
const fmtHour = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });
const subscribeHour = (onTick: () => void) => {
  const id = window.setInterval(onTick, 60_000);
  return () => window.clearInterval(id);
};
const getHour = () => Number(fmtHour.format(new Date())) % 24;
const getServerHour = () => -1;

const ICON = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const ALERT_ICON = (
  <svg {...ICON} width="16" height="16" strokeWidth="1.6">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 8v4.6M12 15.8v.1" />
  </svg>
);

export default function LoginClient() {
  const router = useRouter();
  const params = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [remember, setRemember] = useState(false);
  const [phase, setPhase] = useState<"" | "busy" | "ok">("");
  const [fieldError, setFieldError] = useState("");
  /** ค่าเริ่มต้นอ่านจาก ?error=sso_failed — /auth/sso/route.ts เด้งกลับมาที่นี่พร้อม query นี้เมื่อ
   *  Supabase OAuth (provider "azure") ล้มเหลว (เช่น ยังไม่ได้ตั้งค่า Azure provider ฝั่ง Supabase) */
  const [error, setError] = useState(() =>
    params.get("error") === "sso_failed"
      ? "เข้าสู่ระบบด้วย Microsoft 365 ไม่สำเร็จ ลองใหม่อีกครั้ง หรือเข้าสู่ระบบด้วยอีเมล/รหัสผ่านแทน"
      : ""
  );
  /** null = ยังไม่มีใครแตะ ให้ใช้ข้อความจาก URL · string = ผู้ใช้ทำอะไรบางอย่างแล้ว (รวม "" คือเคลียร์) */
  const [ownNotice, setOwnNotice] = useState<string | null>(null);

  const urlNotice =
    params.get("timeout") === "1"
      ? `เซสชันหมดเวลา (ไม่มีการใช้งานเกิน ${IDLE_TIMEOUT_LABEL}) กรุณาเข้าสู่ระบบใหม่`
      : params.get("reset") === "1"
        ? "ตั้งรหัสผ่านใหม่แล้ว เข้าสู่ระบบด้วยรหัสใหม่ได้เลย"
        : params.get("inactive") === "1"
          ? "บัญชีนี้ยังไม่ได้เปิดใช้งานในระบบ หรือถูกปิดใช้งานแล้ว — ติดต่อฝ่าย IT"
          : "";
  const notice = ownNotice ?? urlNotice;

  const hour = useSyncExternalStore(subscribeHour, getHour, getServerHour);
  const greeting = hour < 0 ? "สวัสดี" : hour >= 5 && hour < 12 ? "อรุณสวัสดิ์" : hour >= 12 && hour < 18 ? "สวัสดีตอนบ่าย" : "สวัสดีตอนค่ำ";

  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const net = useRef<LoginNetworkApi>(null);

  // โฟกัสช่องอีเมลเฉพาะจอใหญ่ — บนมือถือฟอร์มเต็มจอ การเด้งคีย์บอร์ดขึ้นมาเองบังเนื้อหา
  // (ใช้ effect เพราะ autoFocus เป็นแอตทริบิวต์ตอน render จะดูขนาดจอฝั่งเซิร์ฟเวอร์ไม่ได้)
  // ⚠️ ผลข้างเคียงที่รู้แล้วและ "ตั้งใจคงไว้": Tab แรกหลังโหลดหน้าจะข้ามทางลัดและ "หน้าหลัก" ไป (ยังกดถึงได้ด้วย Shift+Tab)
  useEffect(() => {
    let saved = "";
    try { saved = localStorage.getItem(REMEMBER_EMAIL_KEY) ?? ""; } catch { /* ignore */ }
    if (saved) {
      setEmail(saved);
      setRemember(true);
    }
    if (window.matchMedia("(min-width: 641px)").matches) (saved ? passRef : emailRef).current?.focus();
    // เตรียม route /dashboard ไว้ล่วงหน้าตั้งแต่ยังไม่กดเข้าสู่ระบบ (โค้ด + payload ของ RSC)
    // เพราะ /login อยู่นอกกลุ่ม layout (main) ทั้งหมด สลับหน้าไปแดชบอร์ดจึงต้องโหลด layout+sidebar ใหม่ทั้งชุด
    router.prefetch("/dashboard");
  }, [router]);

  const failField = (msg: string) => {
    setError("");
    setFieldError(msg);
    emailRef.current?.focus();
  };

  /** เข้าสู่ระบบ — ตรวจเพดานความพยายาม/รหัสผ่าน/นับ failure ทำฝั่ง server ทั้งหมดใน signIn()
   *  (ดูเหตุผลด้านความปลอดภัยที่หัวไฟล์ src/lib/actions/login-guard.ts) */
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phase) return;
    const em = email.trim();
    // ฟอร์มใส่ noValidate ไว้ (คุม submit เองทั้งหมด) — ต้องแยกข้อความให้ตรงปัญหาจริงก่อนยิง network เสมอ
    // ไม่งั้นคนที่กดส่งเปล่า ๆ จะถูกบอกว่า "รหัสผ่านผิด" ทั้งที่ยังไม่ได้กรอกอะไร
    if (!em || !password) return failField("กรุณากรอกอีเมลและรหัสผ่าน");
    if (!/^\S+@\S+\.\S+$/.test(em)) return failField("รูปแบบอีเมลไม่ถูกต้อง");
    setPhase("busy");
    setError("");
    setFieldError("");
    net.current?.converge();
    const res = await signIn(em, password, remember);
    if (!res.ok) {
      setError(res.error ?? "เข้าสู่ระบบไม่สำเร็จ");
      setPhase("");
      emailRef.current?.focus();
      return;
    }
    setPhase("ok");
    net.current?.setSuccess(true);
    net.current?.converge();
    try {
      if (remember) localStorage.setItem(REMEMBER_EMAIL_KEY, em);
      else localStorage.removeItem(REMEMBER_EMAIL_KEY);
      sessionStorage.setItem("show_welcome", "1");
    } catch { /* ignore */ }
    router.push("/dashboard");
    router.refresh();
  };

  /** ส่งลิงก์รีเซ็ตรหัสทางอีเมล — ไม่เปิดเผยว่าอีเมลมีอยู่จริงหรือไม่ (กัน account enumeration) */
  const handleForgot = async () => {
    setError("");
    setFieldError("");
    setOwnNotice("");
    const em = email.trim();
    if (!em) return failField("กรอกอีเมลก่อน แล้วกด “ลืมรหัสผ่าน?”");
    const supabase = createClient();
    try {
      await supabase.auth.resetPasswordForEmail(em, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
    } catch { /* swallow */ }
    setOwnNotice("ถ้าอีเมลนี้มีอยู่ในระบบ จะได้รับลิงก์รีเซ็ตรหัส — เช็คอีเมล (รวมสแปม)");
  };

  /** ลูกเล่นของโครงข่าย (ของเสริมล้วน): ตื่นเมื่อโฟกัสช่องกรอก · สัญญาณวิ่งเมื่อพิมพ์ */
  const wakeProps = {
    onFocus: () => net.current?.setWake(true),
    onBlur: () => net.current?.setWake(false),
  };
  const capsCheck = (e: React.KeyboardEvent) => setCapsOn(e.getModifierState("CapsLock"));
  const busy = phase !== "";

  return (
    <div className={`dark ${nxFontVars}`}>
      <div className={`nasx nxlg${phase ? ` ${phase}` : ""}`}>
        <i className="nxlg-env" aria-hidden />
        <i className="nxlg-grain" aria-hidden />
        <LoginNetwork ref={net} />

        <aside className="nxlg-pub">
          <p>ไม่ใช่เจ้าหน้าที่ IT? ใช้ได้เลยโดยไม่ต้องเข้าสู่ระบบ</p>
          <nav aria-label="บริการสำหรับพนักงาน">
            {PUBLIC_SHORTCUTS.map((s) => (
              <Link key={s.href} href={s.href} prefetch={false}>
                <svg {...ICON} width="17" height="17" strokeWidth="1.4" dangerouslySetInnerHTML={{ __html: s.icon }} />
                {s.label}
              </Link>
            ))}
          </nav>
        </aside>

        <div className="nxlg-side">
          <main className="nx-card nxlg-card">
            <Link className="nxlg-back" href="/">
              <svg {...ICON} width="16" height="16" strokeWidth="2">
                <path d="m15 18-6-6 6-6" />
              </svg>
              หน้าหลัก
            </Link>
            <i className="nxlg-edge" aria-hidden />
            <div>
              <p className="nxlg-hi">{greeting}</p>
              <h1>เข้าสู่ระบบ</h1>
              <p>สำหรับเจ้าหน้าที่แผนกสารสนเทศเท่านั้น</p>
            </div>

            <form className="nxlg-form" onSubmit={handleLogin} noValidate>
              <div className="nxlg-fld">
                <div>
                  <label htmlFor="lgc-email">อีเมล</label>
                </div>
                <div className="nxlg-in">
                  <svg {...ICON} width="18" height="18" strokeWidth="1.8">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21a8 8 0 0 1 16 0" />
                  </svg>
                  <input
                    ref={emailRef}
                    id="lgc-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldError) setFieldError("");
                      net.current?.key();
                    }}
                    placeholder="name@semed.co.th"
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    aria-invalid={fieldError ? true : undefined}
                    aria-describedby={fieldError ? "lgc-email-err" : undefined}
                    {...wakeProps}
                  />
                </div>
                {fieldError && (
                  <p className="nxlg-err" id="lgc-email-err" role="alert">
                    {ALERT_ICON}
                    <span>{fieldError}</span>
                  </p>
                )}
              </div>

              <div className="nxlg-fld">
                <div>
                  <label htmlFor="lgc-password">รหัสผ่าน</label>
                  <button type="button" className="nxlg-link" onClick={handleForgot}>
                    ลืมรหัสผ่าน?
                  </button>
                </div>
                <div className="nxlg-in">
                  <svg {...ICON} width="18" height="18" strokeWidth="1.8">
                    <rect x="4" y="10.5" width="16" height="10.5" rx="2" />
                    <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
                  </svg>
                  <input
                    ref={passRef}
                    id="lgc-password"
                    name="password"
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      net.current?.key();
                    }}
                    onKeyDown={capsCheck}
                    onKeyUp={capsCheck}
                    placeholder="รหัสผ่าน"
                    autoComplete="current-password"
                    required
                    aria-describedby={capsOn ? "lgc-caps" : undefined}
                    onFocus={wakeProps.onFocus}
                    onBlur={() => {
                      setCapsOn(false);
                      wakeProps.onBlur();
                    }}
                  />
                  <button
                    type="button"
                    className="nxlg-eye"
                    aria-label={showPass ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                    aria-pressed={showPass}
                    onClick={() => setShowPass((v) => !v)}
                  >
                    <svg {...ICON} width="18" height="18" strokeWidth="1.8">
                      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                      <circle cx="12" cy="12" r="3" />
                      {showPass && <path d="M4 20 20 4" />}
                    </svg>
                  </button>
                </div>
                {capsOn && (
                  <p className="nxlg-caps" id="lgc-caps">
                    <svg {...ICON} width="15" height="15" strokeWidth="2">
                      <path d="M12 4 4 13h4v4h8v-4h4z" />
                      <path d="M8 21h8" />
                    </svg>
                    <span>เปิด Caps Lock อยู่</span>
                  </p>
                )}
              </div>

              <label className="nxlg-rem">
                <span className="nxlg-rem-t">จดจำฉัน {REMEMBER_DAYS} วัน</span>
                <input
                  type="checkbox"
                  role="switch"
                  name="remember"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <i className="nxlg-sw" aria-hidden><i /></i>
              </label>

              {/* แจ้งเซสชันหมดเวลา / ตั้งรหัสใหม่แล้ว / ส่งลิงก์รีเซ็ตแล้ว */}
              {notice && !error && !fieldError && (
                <div className="nxlg-alert" data-tone="warn" role="status" aria-live="polite">
                  {ALERT_ICON}
                  <span>{notice}</span>
                </div>
              )}
              {error && (
                <div className="nxlg-alert" data-tone="error" role="alert" aria-live="assertive">
                  {ALERT_ICON}
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" className={`nxlg-go${busy ? " busy" : ""}`} aria-disabled={busy || undefined}>
                {phase === "busy" ? "กำลังตรวจสอบ…" : phase === "ok" ? "กำลังเข้าสู่ Nexus…" : "เข้าสู่ระบบ"}
                <svg {...ICON} width="18" height="18" strokeWidth="2">
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              </button>
              <div className="nxlg-or">หรือ</div>
              <a className="nxlg-ms" href="/auth/sso">
                <svg width="18" height="18" viewBox="0 0 21 21" aria-hidden>
                  <rect x="0" y="0" width="10" height="10" fill="#f25022" />
                  <rect x="11" y="0" width="10" height="10" fill="#7fba00" />
                  <rect x="0" y="11" width="10" height="10" fill="#00a4ef" />
                  <rect x="11" y="11" width="10" height="10" fill="#ffb900" />
                </svg>
                เข้าสู่ระบบด้วย Microsoft 365
              </a>
            </form>
            <p className="nxlg-org" translate="no">{FOOTER_LABEL}</p>
          </main>
        </div>
      </div>
    </div>
  );
}
