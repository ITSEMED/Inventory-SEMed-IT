"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

/** Rocker switch: ON (dark) เรืองเขียว · OFF (light) เรืองแดง — โทนสีเว็บ */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";

  const toggle = () => setTheme(isDark ? "light" : "dark");

  return (
    <>
      {/* มือถือ: สวิตช์โยกกว้าง 68px สูง 28px — กว้างเกินจนเบียดชื่อหน้า และเล็กกว่าเกณฑ์แตะ 44px
          จอเล็กเลยใช้ปุ่มไอคอนสี่เหลี่ยม 44px แทน (ฟังก์ชันเดียวกัน) ส่วนจอใหญ่คงสวิตช์เดิม */}
      <button
        type="button"
        aria-label="สลับธีมสว่าง/มืด"
        aria-pressed={isDark}
        onClick={toggle}
        className={cn(
          "inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card/60 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:hidden",
          className
        )}
      >
        {mounted && (isDark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />)}
      </button>

    <button
      type="button"
      aria-label="สลับธีมสว่าง/มืด"
      aria-pressed={isDark}
      onClick={toggle}
      className={cn(
        // เดิมฮาร์ดโค้ด bg-[#0b0f1a] + border-white/10 → รางสวิตช์ดำค้างแม้อยู่ในโหมดสว่าง
        // ใช้ token ให้รางเป็น "ร่องกดลง" ของธีมนั้น ๆ แทน (มืด = ร่องดำ, สว่าง = ร่องเทาอ่อน)
        "relative hidden h-7 w-[68px] items-center rounded-full border border-border-strong bg-muted px-1 transition-colors sm:inline-flex",
        className
      )}
      style={{ boxShadow: "inset 0 1px 3px hsl(var(--foreground) / 0.22)" }}
    >
      {/* ป้าย OFF (ซ้าย) / ON (ขวา) */}
      <span
        className="pointer-events-none absolute left-2 text-2xs font-bold tracking-wider transition-[color,opacity]"
        // เดิมหรี่เป็น /0.75 → 3.49:1 (สว่าง) / 4.33:1 (มืด) ตกเกณฑ์ AA ทั้งที่เป็น text-2xs
        // ป้ายนี้อยู่บนหัวแอปทุกหน้า ใช้เต็มความทึบแทน (6.10 / 6.99:1) — ยังอ่านเป็นสีจางอยู่ดี
        style={{ color: isDark ? "hsl(var(--muted-foreground))" : "hsl(var(--destructive))", textShadow: isDark ? "none" : "0 0 8px hsl(var(--destructive))" }}
      >
        OFF
      </span>
      <span
        className="pointer-events-none absolute right-2.5 text-2xs font-bold tracking-wider transition-[color,opacity]"
        style={{ color: isDark ? "hsl(var(--primary))" : "hsl(var(--muted-foreground))", textShadow: isDark ? "0 0 8px hsl(var(--primary))" : "none" }}
      >
        ON
      </span>

      {/* knob */}
      <span
        className={cn(
          "relative z-10 flex h-5 w-7 items-center justify-center rounded-full transition-transform duration-300 ease-out",
          isDark ? "translate-x-[32px]" : "translate-x-0"
        )}
        style={{
          // ไล่เฉดเข้มลงจากสีเดียวกัน (ไม่ใช่ hex ดิบตัวที่สอง) — ให้ปุ่มดูมีมิติโดยไม่ผูกกับเฉดตายตัว
          background: isDark
            ? "linear-gradient(180deg, hsl(var(--primary)/.95), hsl(var(--primary-soft)/.85))"
            : "linear-gradient(180deg, hsl(var(--destructive)/.95), hsl(var(--destructive)/.7))",
          boxShadow: `0 0 12px ${isDark ? "hsl(var(--primary)/.75)" : "hsl(var(--destructive)/.7)"}, inset 0 1px 1px rgba(255,255,255,.35)`,
          color: "#fff",
        }}
      >
        {mounted && (isDark ? <Moon className="h-3 w-3" /> : <Sun className="h-3 w-3" />)}
      </span>
    </button>
    </>
  );
}
