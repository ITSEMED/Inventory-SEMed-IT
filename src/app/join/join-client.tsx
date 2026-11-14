"use client";

import { useState, useTransition } from "react";
import Link from "@/components/ui/link";
import "@/styles/nx-theme.css";
import "@/app/login/login-nx.css";
import { nxFontVars } from "@/styles/nx-fonts";
import { signupWithKey, type SignupField } from "@/lib/actions/signup-join";
import { SIGNUP_EMAIL_DOMAIN } from "@/lib/signup-key.pure";

/** ธีม nx: ชิ้นส่วนของหน้า /login (.nxlg-) + กล่องเดียวกลางจอ (.nxrp) แบบหน้าตั้งรหัสผ่านใหม่ · ตัวย่อเฉพาะหน้า nxjn- */
const ICON = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const ALERT_ICON = (
  <svg {...ICON} width="16" height="16" strokeWidth="1.6">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 8v4.6M12 15.8v.1" />
  </svg>
);
const PERSON = <svg {...ICON} width="18" height="18" strokeWidth="1.8"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>;
const LOCK = <svg {...ICON} width="18" height="18" strokeWidth="1.8"><rect x="4" y="10.5" width="16" height="10.5" rx="2" /><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" /></svg>;
const KEY = <svg {...ICON} width="18" height="18" strokeWidth="1.8"><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 8.2-8.2M17 6l3 3M14 9l2 2" /></svg>;
const MAIL = <svg {...ICON} width="18" height="18" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>;
const ARROW = <svg {...ICON} width="18" height="18" strokeWidth="2"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>;

type Form = { key: string; firstName: string; lastName: string; email: string; password: string; confirm: string };
const EMPTY: Form = { key: "", firstName: "", lastName: "", email: "", password: "", confirm: "" };

export default function JoinClient() {
  const [f, setF] = useState<Form>(EMPTY);
  const [show, setShow] = useState(false);
  const [fieldErr, setFieldErr] = useState<{ field: SignupField; msg: string } | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ fullName: string; email: string } | null>(null);
  const [pending, start] = useTransition();

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF((p) => ({ ...p, [k]: e.target.value }));
    if (fieldErr?.field === k) setFieldErr(null);
    if (error) setError("");
  };

  const submit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (pending) return;
    start(async () => {
      const r = await signupWithKey(f);
      if (r.ok) { setDone({ fullName: r.fullName, email: r.email }); setF(EMPTY); return; }
      if (r.field) {
        setFieldErr({ field: r.field, msg: r.error });
        document.getElementById(`jn-${r.field}`)?.focus();
      } else setError(r.error);
    });
  };

  const errOf = (k: SignupField) => (fieldErr?.field === k ? fieldErr.msg : "");
  const fieldProps = (k: SignupField) => ({
    id: `jn-${k}`,
    "aria-invalid": errOf(k) ? true : undefined,
    "aria-describedby": errOf(k) ? `jn-${k}-err` : undefined,
  });
  const errLine = (k: SignupField) => errOf(k) && (
    <p className="nxlg-err" id={`jn-${k}-err`} role="alert">{ALERT_ICON}<span>{errOf(k)}</span></p>
  );

  return (
    <div className={`dark ${nxFontVars}`}>
      <div className="nasx nxlg nxrp">
        <i className="nxlg-env" aria-hidden />
        <i className="nxlg-grain" aria-hidden />
        <div className="nxlg-side">
          <main className="nx-card nxlg-card">
            <i className="nxlg-edge" aria-hidden />
            {done ? (
              <>
                <div className="nxjn-done">
                  <span className="nxjn-ok" aria-hidden>
                    <svg {...ICON} width="26" height="26" strokeWidth="2"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                  </span>
                  <div>
                    <h1>สร้างบัญชีแล้ว</h1>
                    <p>เข้าสู่ระบบด้วยอีเมลและรหัสผ่านที่เพิ่งตั้งได้เลย</p>
                  </div>
                  <dl>
                    <dt>ชื่อ</dt><dd>{done.fullName}</dd>
                    <dt>อีเมล</dt><dd>{done.email}</dd>
                    <dt>สิทธิ์</dt><dd>เจ้าหน้าที่ IT</dd>
                  </dl>
                </div>
                <Link className="nxlg-go" href="/login">ไปหน้าเข้าสู่ระบบ{ARROW}</Link>
              </>
            ) : (
              <>
                <div>
                  <p className="nxlg-hi">ยินดีต้อนรับสู่ทีม IT</p>
                  <h1>สมัครเป็นผู้ใช้งาน</h1>
                  <p>ใช้ key ที่ผู้ดูแลระบบออกให้ · ใช้ได้ครั้งเดียว</p>
                </div>
                <form className="nxlg-form" onSubmit={submit} noValidate>
                  <div className="nxlg-fld">
                    <div><label htmlFor="jn-key">Key สมัคร</label></div>
                    <div className="nxlg-in">
                      {KEY}
                      <input {...fieldProps("key")} className="nxjn-key" value={f.key} onChange={set("key")} placeholder="XXXX-XXXX-XXXX"
                        autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} required />
                    </div>
                    {errLine("key")}
                  </div>
                  <div className="nxjn-2">
                    <div className="nxlg-fld">
                      <div><label htmlFor="jn-firstName">ชื่อจริง</label></div>
                      <div className="nxlg-in">{PERSON}<input {...fieldProps("firstName")} value={f.firstName} onChange={set("firstName")} placeholder="ชื่อจริง" autoComplete="given-name" maxLength={60} required /></div>
                      {errLine("firstName")}
                    </div>
                    <div className="nxlg-fld">
                      <div><label htmlFor="jn-lastName">นามสกุล</label></div>
                      <div className="nxlg-in">{PERSON}<input {...fieldProps("lastName")} value={f.lastName} onChange={set("lastName")} placeholder="นามสกุล" autoComplete="family-name" maxLength={60} required /></div>
                      {errLine("lastName")}
                    </div>
                  </div>
                  <div className="nxlg-fld">
                    <div><label htmlFor="jn-email">อีเมลบริษัท</label></div>
                    <div className="nxlg-in">{MAIL}<input {...fieldProps("email")} type="email" value={f.email} onChange={set("email")} placeholder={`name@${SIGNUP_EMAIL_DOMAIN}`}
                      autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={120} required /></div>
                    {errLine("email")}
                  </div>
                  <div className="nxlg-fld">
                    <div><label htmlFor="jn-password">ตั้งรหัสผ่าน</label></div>
                    <div className="nxlg-in">
                      {LOCK}
                      <input {...fieldProps("password")} type={show ? "text" : "password"} value={f.password} onChange={set("password")} placeholder="อย่างน้อย 8 ตัว" autoComplete="new-password" maxLength={72} required />
                      <button type="button" className="nxlg-eye" aria-label={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"} aria-pressed={show} onClick={() => setShow((v) => !v)}>
                        <svg {...ICON} width="18" height="18" strokeWidth="1.8">
                          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                          <circle cx="12" cy="12" r="3" />
                          {show && <path d="M4 20 20 4" />}
                        </svg>
                      </button>
                    </div>
                    {errLine("password")}
                  </div>
                  <div className="nxlg-fld">
                    <div><label htmlFor="jn-confirm">ยืนยันรหัสผ่าน</label></div>
                    <div className="nxlg-in">{LOCK}<input {...fieldProps("confirm")} type={show ? "text" : "password"} value={f.confirm} onChange={set("confirm")} placeholder="พิมพ์รหัสผ่านอีกครั้ง" autoComplete="new-password" maxLength={72} required /></div>
                    {errLine("confirm")}
                  </div>

                  <div className="nxjn-role">
                    <svg {...ICON} width="16" height="16" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.5" /></svg>
                    <span>บัญชีที่สมัครได้สิทธิ์ <b>เจ้าหน้าที่ IT</b> · ถ้าต้องการสิทธิ์ผู้ดูแลระบบ ให้หัวหน้าที่เป็นผู้ดูแลระบบปรับให้ภายหลัง</span>
                  </div>

                  {error && (
                    <div className="nxlg-alert" data-tone="error" role="alert" aria-live="assertive">{ALERT_ICON}<span>{error}</span></div>
                  )}

                  <button type="submit" className={`nxlg-go${pending ? " busy" : ""}`} aria-disabled={pending || undefined}>
                    {pending ? "กำลังสร้างบัญชี…" : "สร้างบัญชี"}{ARROW}
                  </button>
                  <Link href="/login" className="nxlg-cancel">มีบัญชีแล้ว · เข้าสู่ระบบ</Link>
                </form>
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
