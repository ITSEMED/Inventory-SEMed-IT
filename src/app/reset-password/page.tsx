"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Loader2, AlertCircle, KeyRound, CheckCircle2 } from "lucide-react";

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

  const card: React.CSSProperties = {
    width: "min(420px,92vw)", background: "#050a16", border: "1px solid rgba(60,120,255,.25)",
    borderRadius: 18, padding: 28, boxShadow: "0 30px 90px rgba(0,0,0,.6),0 0 60px rgba(60,120,255,.08)",
    fontFamily: "var(--font-noto-thai), system-ui, sans-serif", color: "#dcfce7",
  };
  const inp: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", height: 44, borderRadius: 11, padding: "0 12px",
    background: "rgba(8,14,30,.7)", border: "1px solid rgba(60,120,255,.25)", color: "#eafff2",
    fontFamily: "inherit", fontSize: 14, outline: "none",
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
      background: "radial-gradient(ellipse 90% 70% at 50% 34%, #081428 0%, #060d1c 48%, #050a16 100%)" }}>
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 38, height: 38, borderRadius: 11, background: "rgba(60,120,255,.12)", border: "1px solid rgba(60,120,255,.3)" }}>
            <KeyRound className="h-[18px] w-[18px]" style={{ color: "#8fb6ff" }} />
          </span>
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "#eafff2" }}>ตั้งรหัสผ่านใหม่</h1>
            <p style={{ margin: "2px 0 0", fontSize: 12, color: "rgba(165,195,255,.6)" }}>SEMed IT · Inventory</p>
          </div>
        </div>

        {ready === "checking" && (
          <p style={{ marginTop: 18, display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "rgba(165,195,255,.7)" }}>
            <Loader2 className="h-4 w-4 animate-spin" /> กำลังตรวจสอบลิงก์ …
          </p>
        )}

        {ready === "invalid" && (
          <div style={{ marginTop: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, borderRadius: 10, padding: "10px 12px", background: "rgba(251,113,133,.1)", border: "1px solid rgba(251,113,133,.35)", color: "#fda4af", fontSize: 13 }}>
              <AlertCircle className="h-4 w-4 shrink-0" /> ลิงก์ไม่ถูกต้องหรือหมดอายุ — กรุณาขอลิงก์รีเซ็ตใหม่
            </div>
            <Link href="/login" style={{ display: "inline-block", marginTop: 14, fontSize: 13, color: "#8fb6ff" }}>← กลับหน้าเข้าสู่ระบบ</Link>
          </div>
        )}

        {ready === "ok" && (
          <form onSubmit={submit} style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            <label style={{ fontSize: 12, color: "rgba(165,195,255,.7)" }}>รหัสผ่านใหม่
              <input type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)}
                aria-label="รหัสผ่านใหม่" autoComplete="new-password" placeholder="อย่างน้อย 8 ตัวอักษร" required style={{ ...inp, marginTop: 5 }} />
            </label>
            <label style={{ fontSize: 12, color: "rgba(165,195,255,.7)" }}>ยืนยันรหัสผ่านใหม่
              <input type={show ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)}
                aria-label="ยืนยันรหัสผ่านใหม่" autoComplete="new-password" placeholder="พิมพ์ซ้ำอีกครั้ง" required style={{ ...inp, marginTop: 5 }} />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "rgba(165,195,255,.7)", cursor: "pointer" }}>
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> แสดงรหัสผ่าน
            </label>

            {error && (
              <div role="alert" aria-live="polite" style={{ display: "flex", alignItems: "center", gap: 8, borderRadius: 10, padding: "9px 12px", background: "rgba(251,113,133,.1)", border: "1px solid rgba(251,113,133,.35)", color: "#fda4af", fontSize: 12.5 }}>
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <button type="submit" disabled={loading} style={{ height: 46, borderRadius: 12, border: 0, cursor: "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 700, color: "#04140a", background: "linear-gradient(180deg,#5b9dff,#3c78ff)", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: loading ? 0.7 : 1 }}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {loading ? "กำลังบันทึก…" : "บันทึกรหัสผ่านใหม่"}
            </button>
            <Link href="/login" style={{ textAlign: "center", fontSize: 12.5, color: "rgba(165,195,255,.6)" }}>ยกเลิก · กลับหน้าเข้าสู่ระบบ</Link>
          </form>
        )}
      </div>
    </div>
  );
}
