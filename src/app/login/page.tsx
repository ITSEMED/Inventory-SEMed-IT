"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Cpu, Eye, EyeOff, Loader2, AlertCircle, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { AuroraBackground } from "@/components/ui/aurora-bg";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
      setLoading(false);
    } else {
      router.push("/dashboard");
      router.refresh();
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4">
      {/* Aurora premium background */}
      <AuroraBackground />

      {/* Theme toggle top-right */}
      <div className="absolute right-5 top-5 z-20">
        <ThemeToggle />
      </div>

      <div className="relative z-10 w-full max-w-sm">
        {/* Logo — fade-in ก่อน */}
        <div className="mb-10 flex flex-col items-center gap-4 animate-fade-in">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            {/* soft breathing glow (นุ่มกว่า ping) */}
            <div className="absolute inset-0 rounded-2xl bg-primary/25 blur-xl animate-breathe" />
            <div className="absolute inset-0 rounded-2xl bg-primary/10 animate-float-orb" />
            <Cpu className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">SEMed IT Inventory</h1>
            <p className="mt-1.5 text-xs tracking-wide text-muted-foreground">ระบบจัดการทรัพย์สิน IT</p>
          </div>
        </div>

        {/* Card — glass premium, ขอบมนใหญ่, fade-in ตามหลัง */}
        <div
          className="surface hairline-top relative overflow-hidden rounded-[28px] p-9 animate-fade-in"
          style={{ animationDelay: "120ms", animationFillMode: "backwards" }}
        >
          {/* corner glow นิ่งๆ ให้ depth (ไม่มี beam วิ่ง) */}
          <div className="pointer-events-none absolute -top-20 -right-16 h-44 w-44 rounded-full bg-primary/10 blur-3xl" />

          <h2 className="font-manrope text-lg font-semibold tracking-tight text-foreground">เข้าสู่ระบบ</h2>
          <p className="mb-7 mt-1 text-xs tracking-tight text-muted-foreground">สำหรับเจ้าหน้าที่ IT เท่านั้น</p>

          <form onSubmit={handleLogin} className="space-y-5">
            {/* Email */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium tracking-tight text-muted-foreground">อีเมล</label>
              <input
                type="email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@semed.co.th"
                required
                autoComplete="email"
                inputMode="email"
                spellCheck={false}
                autoCapitalize="none"
                autoFocus
                className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 transition-[border-color,box-shadow] duration-300 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:shadow-[0_0_0_4px_hsl(var(--primary)/0.06),0_4px_20px_-6px_hsl(var(--primary)/0.35)]"
              />
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium tracking-tight text-muted-foreground">รหัสผ่าน</label>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  name="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 pr-10 text-sm text-foreground placeholder:text-muted-foreground/60 transition-[border-color,box-shadow] duration-300 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:shadow-[0_0_0_4px_hsl(var(--primary)/0.06),0_4px_20px_-6px_hsl(var(--primary)/0.35)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label={showPass ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                  aria-pressed={showPass}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors [touch-action:manipulation] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Error */}
            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 animate-fade-in"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
                <p className="text-xs text-destructive">{error}</p>
              </div>
            )}

            {/* Submit — นุ่ม: glow + hover ยก + active ยุบ (ไม่มี shimmer) */}
            <button
              type="submit"
              disabled={loading}
              className="glow-primary flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold tracking-tight text-primary-foreground transition-[transform,filter] duration-200 [touch-action:manipulation] hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
            </button>
          </form>

          {/* Divider */}
          <div className="mt-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-[11px] tracking-wide text-muted-foreground">หรือ</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          {/* Microsoft SSO */}
          <div className="mt-4 space-y-2">
            <a
              href="/auth/sso"
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-sm font-medium text-foreground transition-[transform,border-color,background-color] duration-200 [touch-action:manipulation] hover:-translate-y-0.5 hover:border-primary/30 hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              {/* Microsoft logo — 4-square grid */}
              <svg width="18" height="18" viewBox="0 0 21 21" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
              </svg>
              เข้าสู่ระบบด้วย Microsoft 365
            </a>
            <p className="text-center text-[11px] text-muted-foreground">
              ต้องการ Microsoft Entra ID ที่ตั้งค่าใน Supabase ก่อน
            </p>
          </div>
        </div>

        {/* Footer — fade-in สุดท้าย */}
        <div
          className="mt-6 flex items-center justify-center gap-1.5 text-xs tracking-tight text-muted-foreground animate-fade-in"
          style={{ animationDelay: "240ms", animationFillMode: "backwards" }}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-primary/70" />
          บริษัท เซเมด จำกัด · IT Department
        </div>
      </div>
    </div>
  );
}
