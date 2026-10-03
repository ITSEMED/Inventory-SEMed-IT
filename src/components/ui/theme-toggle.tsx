"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * สลับธีมสว่าง/มืด — ธีม nx (styles/nx-shell.css): จอใหญ่เป็นแคปซูลสองปุ่ม (ดวงอาทิตย์ | ดวงจันทร์) ปุ่มที่เลือกอยู่เป็นสีกลับ
 * มือถือเป็นปุ่มไอคอนเดียว 44px (ฟังก์ชันเดียวกัน) · ใช้ที่ TopBar ของทุกหน้า
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";
  const toggle = () => setTheme(isDark ? "light" : "dark");

  return (
    <>
      <button
        type="button"
        aria-label="สลับธีมสว่าง/มืด"
        aria-pressed={isDark}
        onClick={toggle}
        className={cn("nxs-ico nxs-themebtn", className)}
      >
        {mounted && (isDark ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />)}
      </button>

      <div className={cn("nxs-theme", className)} role="group" aria-label="โหมดสี">
        <button type="button" aria-label="โหมดสว่าง" aria-pressed={mounted && !isDark} onClick={() => setTheme("light")}>
          <Sun aria-hidden="true" />
        </button>
        <button type="button" aria-label="โหมดมืด" aria-pressed={isDark} onClick={() => setTheme("dark")}>
          <Moon aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
