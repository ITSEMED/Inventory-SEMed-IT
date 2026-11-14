"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { createClient } from "@/lib/supabase/client";
import "@/styles/nx-theme.css";
import "@/app/login/login-nx.css";
import { nxFontVars } from "@/styles/nx-fonts";

/** ธีม nx (2569-10-20): ใช้ชิ้นส่วนของหน้า /login (login-nx.css .nxlg- + .nxrp- กล่องเดียวกลางจอ) มืดเสมอเหมือนหน้า login */
const ICON = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const ALERT_ICON = (
  <svg {...ICON} width="16" height="16" strokeWidth="1.6">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 8v4.6M12 15.8v.1" />
  </svg>
);
const LOCK_ICON = (
  <svg {...ICON} width="18" height="18" strokeWidth="1.8">
    <rect x="4" y="10.5" width="16" height="10.5" rx="2" />
    <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
  </svg>
);

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<"checking" | "ok" | "invalid">("checking");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // ลิงก์ recovery ผ่าน /auth/callback แลก code เป็น session แล้ว → ต้องมี session
    createClient().auth.getSession().then(({ data }) => {
      setReady(data.session ? "ok" : "invalid");
    });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    if (pw.length < 8) { setError("รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร"); return; }
    if (pw !== confirm) { setError("รหัสผ่านทั้งสองช่องไม่ตรงกัน"); return; }
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) { setError(error.message); setLoading(false); return; }
    // ออกจากเซสชัน recovery แล้วให้ล็อกอินใหม่ด้วยรหัสใหม่
    await supabase.auth.signOut();
    router.push("/login?reset=1");
  };

  const eye = (
    <button type="button" className="nxlg-eye" aria-label={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"} aria-pressed={show} onClick={() => setShow((v) => !v)}>
      <svg {...ICON} width="18" height="18" strokeWidth="1.8">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {show && <path d="M4 20 20 4" />}
      </svg>
    </button>
  );

  return (
    <div className={`dark ${nxFontVars}`}>
      <div className="nasx nxlg nxrp">
        <i className="nxlg-env" aria-hidden />
        <i className="nxlg-grain" aria-hidden />
        <div className="nxlg-side">
          <main className="nx-card nxlg-card">
            <i className="nxlg-edge" aria-hidden />
            <div>
              <p className="nxlg-hi"><span className="nx-wordmark" role="img" aria-label="Nexus" /></p>
              <h1>ตั้งรหัสผ่านใหม่</h1>
              <p>ใช้รหัสผ่านนี้เข้าสู่ระบบครั้งถัดไป</p>
            </div>

            {ready === "checking" && (
              <p className="nxlg-wait" role="status">
                <svg {...ICON} width="18" height="18" strokeWidth="2"><path d="M21 12a9 9 0 1 1-6.2-8.56" /></svg>
                กำลังตรวจสอบลิงก์ …
              </p>
            )}

            {ready === "invalid" && (
              <>
                <div className="nxlg-alert" data-tone="error" role="alert">
                  {ALERT_ICON}
                  <span>ลิงก์ไม่ถูกต้องหรือหมดอายุ — กรุณาขอลิงก์รีเซ็ตใหม่จากหน้าเข้าสู่ระบบ</span>
                </div>
                <Link className="nxlg-go" href="/login">กลับหน้าเข้าสู่ระบบ</Link>
              </>
            )}

            {ready === "ok" && (
              <form className="nxlg-form" onSubmit={submit} noValidate>
                <div className="nxlg-fld">
                  <div><label htmlFor="rp-new">รหัสผ่านใหม่</label></div>
                  <div className="nxlg-in">
                    {LOCK_ICON}
                    <input id="rp-new" type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)}
                      autoComplete="new-password" placeholder="อย่างน้อย 8 ตัวอักษร" required />
                    {eye}
                  </div>
                </div>
                <div className="nxlg-fld">
                  <div><label htmlFor="rp-confirm">ยืนยันรหัสผ่านใหม่</label></div>
                  <div className="nxlg-in">
                    {LOCK_ICON}
                    <input id="rp-confirm" type={show ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)}
                      autoComplete="new-password" placeholder="พิมพ์ซ้ำอีกครั้ง" required />
                  </div>
                </div>

                {error && (
                  <div className="nxlg-alert" data-tone="error" role="alert" aria-live="assertive">
                    {ALERT_ICON}
                    <span>{error}</span>
                  </div>
                )}

                <button type="submit" className={`nxlg-go${loading ? " busy" : ""}`} aria-disabled={loading || undefined}>
                  {loading ? "กำลังบันทึก…" : "บันทึกรหัสผ่านใหม่"}
                </button>
                <Link href="/login" className="nxlg-cancel">ยกเลิก · กลับหน้าเข้าสู่ระบบ</Link>
              </form>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
