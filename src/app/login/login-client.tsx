"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTheme } from "next-themes";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { signIn } from "@/lib/actions/login-guard";
import { IDLE_TIMEOUT_MS } from "@/lib/session-config";
import CircuitScene from "@/components/auth/circuit-scene";
import "./login-circuit.css";

// ข้อความแจ้งเตือนต้องตรงกับ IDLE_TIMEOUT_MS จริงเสมอ — เดิม hardcode "15 นาที" ไว้ตรงๆ แล้วหลุด sync
// ตอนแก้ค่า timeout (เจอจริง 2569-09-03 ตอนปรับเป็น 2 ชม.) คำนวณจากค่าคงที่แทนเพื่อไม่ให้เพี้ยนอีก
const IDLE_TIMEOUT_LABEL = IDLE_TIMEOUT_MS % (60 * 60 * 1000) === 0
  ? `${IDLE_TIMEOUT_MS / (60 * 60 * 1000)} ชั่วโมง`
  : `${Math.round(IDLE_TIMEOUT_MS / (60 * 1000))} นาที`;

/**
 * หน้า /login — ทิศทาง CIRCUIT รีสกินตาม Lumen Console (DESIGN.md §0, อนุมัติ 2569-08-20)
 * โครง/อัลกอริทึมของฉาก circuit ยังพอร์ตมาจาก design handoff เดิม
 * `design_handoff_login_circuit/` (ไฟล์ `login.html`) แต่สี/พื้นผิวการ์ด/แสง เปลี่ยนไปใช้ธีมเป้าหมายแล้ว
 * สี/ตัวอักษร/ระยะ/เงา/จังหวะ อยู่ใน ./login-circuit.css · ฉากอยู่ใน components/auth/circuit-scene.tsx
 *
 * ต่างจากไฟล์อ้างอิงโดยตั้งใจ (ไฟล์อ้างอิงเป็นต้นแบบ ไม่ได้ต่อ auth จริง):
 *   1. ผูก auth จริง — signIn(), สถานะกำลังโหลด, ข้อความผิดพลาด, ?timeout=1, ?reset=1
 *   2. "ลืมรหัสผ่าน?" ส่งลิงก์รีเซ็ตจริง (ในแบบเป็น <a href="#">) จึงเป็น <button> ไม่ใช่ลิงก์
 *   3. <label> ผูกกับ input ด้วย htmlFor/id (ในแบบลอยอยู่ ตัวอ่านหน้าจอหาไม่เจอ)
 *   4. หัวเรื่อง h1 อยู่ที่ "เข้าสู่ระบบ" ไม่ใช่คำโปรยฝั่งซ้าย เพราะคำโปรยถูกซ่อนบนมือถือ
 *   5. ปุ่มสลับธีมผูกกับ next-themes ของแอป ไม่ใช่ localStorage แยกของหน้านี้
 */

// เดิม "SEMED NEXUS · v2.4 · SEMED LIVING CARE HOSPITAL" — ชื่อระบบ+เวอร์ชันซ้ำกับที่เห็นอยู่แล้วทั้ง
// โลโก้มุมจอและหัวข้อใหญ่ ตัดเหลือแค่ชื่อองค์กร (ข้อมูลเดียวที่ไม่มีที่อื่นในหน้าบอกไว้) ตามที่ผู้ใช้ขอ
// (2569-09-17) ส่วนเลขเวอร์ชันย้ายไปต่อท้าย "Nexus" แทน (ดู .lgc-version ใน login-circuit.css)
const FOOTER_LABEL = "SEMed Living Care Hospital";
// ตั้งใจแยกค่าคงที่นี้จาก FOOTER_LABEL แม้จะมาจากจุดเดียวกันเดิม เผื่ออนาคตมีคนอยากผูกกับเลขเวอร์ชัน
// จริงของแอป (package.json ปัจจุบันคือ "0.1.0" ไม่ตรงกับเลขนี้เลย — นี่เป็นเลขนับรุ่นของหน้า /login
// เองที่ดูแลด้วยมือ ไม่ใช่ build version จริง)
const APP_VERSION = "v2.4";

/** เนื้อหาโลโก้ (ไอคอน + ชื่อแบรนด์) ใช้ร่วมกัน 2 จุด: `.lgc-logo` (จอกว้าง ลอยปักหมุดมุมจอ)
 *  กับ `.lgc-mob-logo` (มือถือ อยู่ในเนื้อหาที่เลื่อนได้ของแผงฟอร์ม ไม่ลอยค้างอีกต่อไป) */
function LogoMark() {
  return (
    // เดิมไอคอน+ชื่อ+แท็กไลน์เป็นแถวเดียว (ไอคอน | คอลัมน์ข้อความแคบ 168px) ทำให้แท็กไลน์ยาว
    // ("Unified Infrastructure & Asset Intelligence Platform") ต้องหักบรรทัดถึง 4 บรรทัดเบียดกัน
    // ทั้งที่มีพื้นที่ว่างด้านขวาเหลือเยอะ (ทั้งเดสก์ท็อปและมือถือ — ผู้ใช้ทักเรื่องนี้ 2569-09-17)
    // แก้เป็น "ไอคอน+ชื่อ" แถวบน แล้วแท็กไลน์แถวล่างเต็มความกว้างของตัวเองแทน ไม่ต้องเบียดกับไอคอน
    <div className="lgc-brand">
      <div className="lgc-brand-top">
        <div className="lgc-mark" aria-hidden="true">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="7" y="7" width="10" height="10" rx="1.5" />
            <rect x="10" y="10" width="4" height="4" />
            <path d="M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3" />
          </svg>
        </div>
        <div className="lgc-name">
          SEMed Nexus<span className="lgc-version">{APP_VERSION}</span>
        </div>
      </div>
      <div className="lgc-sub">UNIFIED INFRASTRUCTURE &amp; ASSET INTELLIGENCE PLATFORM</div>
    </div>
  );
}

function ChipIcons() {
  return (
    <>
      {/* เดิม "ปลอดภัย" — คำโฆษณากว้างๆ ใส่ระบบไหนก็ได้ ไม่ได้บอกอะไรเกี่ยวกับ Nexus จริง
          เปลี่ยนเป็นตัวเลขจริงแทน (934 เครื่องตามที่บันทึกไว้ล่าสุดใน CLAUDE.md, ปัดเป็น 900+ กันตัวเลข
          ต้องตามแก้บ่อยเวลาจำนวนอุปกรณ์ขยับ) — ผู้ใช้ยืนยันแนวทางนี้ 2569-09-17 */}
      <span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2 3 7l9 5 9-5-9-5Z" />
          <path d="M3 12l9 5 9-5" />
          <path d="M12 12v9" />
        </svg>
        900+ อุปกรณ์
      </span>
      <span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 2L5 14h6l-2 8 8-12h-6z" />
        </svg>
        เรียลไทม์
      </span>
      <span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        24·7
      </span>
    </>
  );
}

export default function LoginClient() {
  const router = useRouter();
  const params = useSearchParams();
  const { setTheme, resolvedTheme } = useTheme();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  /** ค่าเริ่มต้นอ่านจาก ?error=sso_failed — /auth/sso/route.ts เด้งกลับมาที่นี่พร้อม query นี้เมื่อ
   *  Supabase OAuth (provider "azure") ล้มเหลว (เช่น ยังไม่ได้ตั้งค่า Azure provider ฝั่ง Supabase)
   *  เดิมไม่มีใครอ่านค่านี้เลย ปุ่ม "เข้าสู่ระบบด้วย Microsoft 365" จึงเด้งกลับมาแบบเงียบๆ ไม่มีข้อความ
   *  ใดๆ เลย (พบจาก /impeccable critique 2569-09-17) — ใช้กล่อง error เดียวกับ signIn() ปกติ */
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
        : "";
  const notice = ownNotice ?? urlNotice;

  const emailRef = useRef<HTMLInputElement>(null);

  // โฟกัสช่องอีเมลเฉพาะจอใหญ่ — บนมือถือฟอร์มเต็มจอ การเด้งคีย์บอร์ดขึ้นมาเองบังเนื้อหา
  // (ใช้ effect เพราะ autoFocus เป็นแอตทริบิวต์ตอน render จะดูขนาดจอฝั่งเซิร์ฟเวอร์ไม่ได้)
  // ⚠️ ผลข้างเคียงที่รู้แล้วและ "ตั้งใจคงไว้" (พบจาก /impeccable critique 2569-09-17): Tab แรกหลัง
  // โหลดหน้าเสร็จจะกระโดดไปที่ "ลืมรหัสผ่าน?" เลย ข้าม "‹ หน้าหลัก"/ปุ่มสลับธีมไปโดยสิ้นเชิง (ยังกด
  // ถึงได้ด้วย Shift+Tab) เลือกไม่ตัด auto-focus ทิ้งเพราะจะทำให้ทุกคนที่ล็อกอินพิมพ์อีเมลช้าลงหนึ่ง
  // Tab เพื่อแลกกับประโยชน์ discoverability ของปุ่มรองแค่ 2 ปุ่ม — ถ้าจะแก้จริงต้องคิดเรื่อง focus
  // order ใหม่ทั้งชุด ไม่ใช่แค่ตัด .focus() บรรทัดเดียว
  useEffect(() => {
    if (window.matchMedia("(min-width: 641px)").matches) emailRef.current?.focus();
    // เตรียม route /dashboard ไว้ล่วงหน้าตั้งแต่ยังไม่กดเข้าสู่ระบบ (โค้ด + payload ของ RSC)
    // เพราะ /login อยู่นอกกลุ่ม layout (main) ทั้งหมด สลับหน้าไปแดชบอร์ดจึงต้องโหลด layout+sidebar
    // ใหม่ทั้งชุด prefetch ล่วงหน้าตัดเวลารอส่วนนี้ออกได้ (ผลลัพธ์จริงยังขึ้นกับความหน่วง DB ของ
    // getOperator/getDashboardCounts ที่ router.refresh() หลังล็อกอินสำเร็จจะบังคับดึงข้อมูลสดอีกที)
    router.prefetch("/dashboard");
  }, [router]);

  /** เข้าสู่ระบบ — ตรวจเพดานความพยายาม/รหัสผ่าน/นับ failure ทำฝั่ง server ทั้งหมดใน signIn()
   *  (ดูเหตุผลด้านความปลอดภัยที่หัวไฟล์ src/lib/actions/login-guard.ts) */
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    // ฟอร์มใส่ noValidate ไว้ (คุม submit เองทั้งหมด) — เดิมไม่มี pre-check เลย ปล่อยให้ signIn("", "")
    // ยิงจริงแล้วคืน "อีเมลหรือรหัสผ่านไม่ถูกต้อง" ข้อความเดียวกับกรอกรหัสผ่านผิดจริง ผู้ใช้ที่กด
    // submit เปล่าๆ หรือพิมพ์อีเมลผิดรูปแบบจึงถูกบอกว่า "รหัสผ่านผิด" ทั้งที่ยังไม่ได้กรอกอะไรเลย
    // (พบจาก /impeccable critique 2569-09-17) แยกข้อความให้ตรงปัญหาจริงก่อนยิง network เสมอ
    if (!em || !password) {
      setError("กรุณากรอกอีเมลและรหัสผ่าน");
      emailRef.current?.focus();
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(em)) {
      setError("รูปแบบอีเมลไม่ถูกต้อง");
      emailRef.current?.focus();
      return;
    }
    setLoading(true);
    setError("");
    const res = await signIn(em, password);
    if (!res.ok) {
      setError(res.error ?? "เข้าสู่ระบบไม่สำเร็จ");
      setLoading(false);
      emailRef.current?.focus();
      return;
    }
    try { sessionStorage.setItem("show_welcome", "1"); } catch { /* ignore */ }
    router.push("/dashboard");
    router.refresh();
  };

  /** ส่งลิงก์รีเซ็ตรหัสทางอีเมล — ไม่เปิดเผยว่าอีเมลมีอยู่จริงหรือไม่ (กัน account enumeration) */
  const handleForgot = async () => {
    setError("");
    setOwnNotice("");
    const em = email.trim();
    if (!em) {
      setError("กรอกอีเมลก่อน แล้วกด “ลืมรหัสผ่าน?”");
      emailRef.current?.focus();
      return;
    }
    const supabase = createClient();
    try {
      await supabase.auth.resetPasswordForEmail(em, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
    } catch { /* swallow */ }
    setOwnNotice("ถ้าอีเมลนี้มีอยู่ในระบบ จะได้รับลิงก์รีเซ็ตรหัส — เช็คอีเมล (รวมสแปม)");
  };

  return (
    <div className="lgc">
      <div className="lgc-spot" aria-hidden="true" />
      <CircuitScene />
      <div className="lgc-vignette" aria-hidden="true" />

      {/* โลโก้ — ลอยปักหมุดมุมจอ เฉพาะจอกว้าง (≥641px) บนมือถือซ่อนไว้ ใช้ .lgc-mob-logo
          ในเนื้อหาแผงฟอร์มแทน (เลื่อนไปกับฟอร์มได้ ไม่ลอยค้างทับเนื้อหา — ดู login-circuit.css) */}
      <div className="lgc-logo">
        <LogoMark />
      </div>

      {/* คำโปรยฝั่งซ้าย (ซ่อนบนมือถือ) — เดิมมี .lgc-eyebrow (แท็กไลน์) ซ้ำกับโลโก้มุมจอ (.lgc-logo)
          ที่ก็มีชื่อ+แท็กไลน์เดียวกันอยู่แล้ว เคยตัดออกไปรอบหนึ่ง (พบจาก /impeccable critique
          2569-09-17) — ตอนนี้ผู้ใช้ขอกลับด้าน: ให้โลโก้มุมจอ (เฉพาะเดสก์ท็อป) เหลือแค่ชื่อ ย้าย
          แท็กไลน์มาไว้ตรงนี้แทนเป็นสีเขียวเหมือนดีไซน์ต้นฉบับ (2569-09-17 ต่อ) — ยังไม่ซ้ำกันเพราะ
          ฝั่งโลโก้มุมจอไม่โชว์แท็กไลน์แล้ว (ดู .lgc-logo .lgc-sub ใน login-circuit.css) มือถือไม่กระทบ
          เพราะ .lgc-hero ทั้งก้อนซ่อนอยู่แล้ว ยังเห็นแท็กไลน์ที่โลโก้มุมจอแบบเดิมตามปกติ */}
      <div className="lgc-hero">
        <div className="lgc-eyebrow">Unified Infrastructure &amp; Asset Intelligence Platform</div>
        <p className="lgc-hero-h">
          SEMed Nexus<span className="lgc-version">{APP_VERSION}</span>
        </p>
        <div className="lgc-chips">
          <ChipIcons />
        </div>
      </div>

      {/* แผงฟอร์มกระจก */}
      <div className="lgc-panel">
        <div className="lgc-beam" aria-hidden="true" />

        {/* โลโก้เฉพาะมือถือ — อยู่ในเนื้อหาที่เลื่อนได้ของแผงฟอร์ม แทนโลโก้ลอยปักหมุด (.lgc-logo)
            ที่ใช้เฉพาะจอกว้าง กันปัญหาโลโก้ลอยทับเนื้อหาเวลาฟอร์มยาวเกินจอ */}
        <div className="lgc-mob-logo">
          <LogoMark />
        </div>

        <div className="lgc-toprow">
          <Link href="/" className="lgc-back">
            ‹ หน้าหลัก
          </Link>
          {/* สถานะ "เลือกอยู่" ที่ตาเห็น ขับด้วย CSS จากคลาสบน <html> (ดู login-circuit.css)
              ส่วน aria-pressed ต้องมาจาก resolvedTheme ซึ่งฝั่งเซิร์ฟเวอร์ยังไม่รู้ค่า
              → suppressHydrationWarning เพราะแอตทริบิวต์นี้ต่างกันได้ระหว่าง SSR กับ hydrate ตามธรรมชาติ */}
          <div className="lgc-tgl" role="group" aria-label="สลับธีมสว่าง/มืด">
            <button
              type="button"
              data-mode="dark"
              title="โหมดมืด"
              aria-label="โหมดมืด"
              aria-pressed={resolvedTheme === "dark"}
              suppressHydrationWarning
              onClick={() => setTheme("dark")}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20 14.5A8 8 0 019.5 4 7 7 0 1020 14.5z" />
              </svg>
            </button>
            <button
              type="button"
              data-mode="light"
              title="โหมดสว่าง"
              aria-label="โหมดสว่าง"
              aria-pressed={resolvedTheme === "light"}
              suppressHydrationWarning
              onClick={() => setTheme("light")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </svg>
            </button>
          </div>
        </div>

        {/* บล็อกโปรยเฉพาะมือถือ — ตัดแท็กไลน์ที่ซ้ำกับโลโก้เฉพาะมือถือด้านบน (.lgc-mob-logo) ออก
            เหมือนฝั่งเดสก์ท็อป (ดูเหตุผลที่ .lgc-hero ด้านบน) เหลือแค่ chips ความน่าเชื่อถือ
            ผลพลอยได้: ลดความสูงก่อนถึงช่องกรอกอีเมลบนจอมือถือลงด้วย */}
        <div className="lgc-mobhero">
          <div className="lgc-chips">
            <ChipIcons />
          </div>
        </div>

        <form className="lgc-form" onSubmit={handleLogin} noValidate>
          <h1 className="lgc-h1">เข้าสู่ระบบ</h1>
          <p className="lgc-lede">สำหรับเจ้าหน้าที่แผนกสารสนเทศเท่านั้น</p>

          <label className="lgc-fl" htmlFor="lgc-email">
            อีเมล
          </label>
          <div className="lgc-inp">
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="var(--mut)" strokeWidth="1.6" aria-hidden="true">
              <circle cx="10" cy="7" r="3.2" />
              <path d="M4 17c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
            </svg>
            <input
              ref={emailRef}
              id="lgc-email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@semed.co.th"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </div>

          <div className="lgc-pwrow">
            <label className="lgc-fl" htmlFor="lgc-password">
              รหัสผ่าน
            </label>
            <button type="button" className="lgc-forgot" onClick={handleForgot}>
              ลืมรหัสผ่าน?
            </button>
          </div>
          <div className="lgc-inp">
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="var(--mut)" strokeWidth="1.6" aria-hidden="true">
              <rect x="4" y="9" width="12" height="8" rx="2" />
              <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
            </svg>
            <input
              id="lgc-password"
              name="password"
              type={showPass ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="รหัสผ่าน"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              className="lgc-eye"
              data-showing={showPass}
              aria-label={showPass ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
              aria-pressed={showPass}
              onClick={() => setShowPass((v) => !v)}
            >
              <svg width="18" height="18" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <ellipse cx="11" cy="11" rx="9" ry="6" />
                <circle cx="11" cy="11" r="2.6" fill="currentColor" stroke="none" />
                <line className="slash" x1="3" y1="19" x2="19" y2="3" />
              </svg>
            </button>
          </div>

          {/* แจ้งเซสชันหมดเวลา / ตั้งรหัสใหม่แล้ว / ส่งลิงก์รีเซ็ตแล้ว */}
          {notice && !error && (
            <div className="lgc-alert" data-tone="warn" role="status" aria-live="polite">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3.5 2" />
              </svg>
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="lgc-alert" data-tone="error" role="alert" aria-live="assertive">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7.5v5M12 16.2v.3" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="lgc-btn lgc-shine" disabled={loading}>
            {loading ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
            ) : null}
            เข้าสู่ระบบ
            {!loading && (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            )}
          </button>

          <div className="lgc-divider">
            <span className="l" />
            หรือ
            <span className="r" />
          </div>

          <a className="lgc-ms" href="/auth/sso">
            <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
              <rect x="0" y="0" width="7" height="7" fill="#F25022" />
              <rect x="9" y="0" width="7" height="7" fill="#7FBA00" />
              <rect x="0" y="9" width="7" height="7" fill="#00A4EF" />
              <rect x="9" y="9" width="7" height="7" fill="#FFB900" />
            </svg>
            เข้าสู่ระบบด้วย Microsoft 365
          </a>
        </form>

        <div className="lgc-foot">{FOOTER_LABEL}</div>
      </div>
    </div>
  );
}
