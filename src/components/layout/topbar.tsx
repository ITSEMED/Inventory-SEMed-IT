import Link from "next/link";
import { ScanLine } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { GlobalSearch } from "./global-search";
import { AlertBell } from "./alert-bell";

interface TopBarProps {
  title: string;
  subtitle?: string;
}

export function TopBar({ title, subtitle }: TopBarProps) {
  // มือถือ: พื้นทึบ + ไม่ใช้ backdrop-blur — blur บนแถบ sticky ทำให้ต้องวาดใหม่ทุกเฟรมตอนเลื่อนจอ
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-background px-4 md:bg-background/70 md:px-6 md:backdrop-blur-xl">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/25 to-transparent" />

      {/* มือถือ: ชื่อหน้าตัดเหลือ "D…" เพราะปุ่มขวากินที่หมด — ให้ชื่อกินพื้นที่ที่เหลือ (flex-1)
          แล้วซ่อนคำบรรยายรอง ปล่อยให้ชื่อขึ้นได้ 2 บรรทัดแทนการตัดทิ้ง */}
      <div className="min-w-0 flex-1 pl-14 md:pl-0">
        <h1 className="text-gradient line-clamp-2 font-manrope text-sm font-semibold leading-tight tracking-tight md:truncate md:text-base md:leading-normal">{title}</h1>
        {subtitle && <p className="hidden truncate text-xs tracking-tight text-muted-foreground md:block">{subtitle}</p>}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <GlobalSearch />

        {/* มือถือ: ปุ่มสี่เหลี่ยม 44px ตามเกณฑ์ touch target · จอใหญ่ค่อยมีข้อความกำกับ */}
        <Link href="/scan" className="flex h-11 w-11 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-gradient-to-r from-primary/20 to-violet-500/10 text-xs font-medium text-primary transition-all hover:from-primary/30 hover:shadow-[0_0_18px_-6px_hsl(var(--primary)/0.7)] sm:h-8 sm:w-auto sm:px-3" title="สแกนบาร์โค้ด" aria-label="สแกนบาร์โค้ด">
          <ScanLine className="h-3.5 w-3.5" /> <span className="hidden sm:inline">สแกน</span>
        </Link>

        <ThemeToggle />
        <AlertBell />

        {/* ป้าย "IT" เป็นของตกแต่งล้วน (ไม่ใช่ปุ่ม) — มือถือซ่อนไว้ เอาที่ไปให้ชื่อหน้า */}
        <div className="relative hidden h-8 w-8 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 sm:flex">
          <div className="absolute inset-0 rounded-xl bg-primary/15 blur-sm" />
          <span className="relative z-10 text-xs font-bold text-primary">IT</span>
        </div>
      </div>
    </header>
  );
}
