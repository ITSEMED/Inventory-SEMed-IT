import Link from "next/link";
import { ScanLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { GlobalSearch } from "./global-search";
import { AlertBell } from "./alert-bell";

interface TopBarProps {
  title: string;
  subtitle?: string;
  /** true = หน้านี้พิมพ์หัวรายงานของตัวเองแล้ว (มี .print-only block เอง) — ซ่อนแถบนี้ทั้งแถบตอนพิมพ์
   *  กันหัวรายงานซ้ำ 2 ชุด (บั๊กจริงที่ /kpi/[metricKey]/records เจอ 2569-09-07 — ค่าเริ่มต้น false
   *  เพราะหน้าที่ไม่มีหัวรายงานเอง (เช่น /repairs/[ticketNo]) ยังต้องพึ่ง h1/subtitle นี้เป็นหัวกระดาษ
   *  ตอนพิมพ์อยู่ — ดูคอมเมนต์เดิมข้างล่างว่าทำไมเดิมไม่ซ่อนทั้งก้อน) */
  printOwnHeader?: boolean;
}

export function TopBar({ title, subtitle, printOwnHeader }: TopBarProps) {
  // มือถือ: พื้นทึบ + ไม่ใช้ backdrop-blur — blur บนแถบ sticky ทำให้ต้องวาดใหม่ทุกเฟรมตอนเลื่อนจอ
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-background px-4 md:bg-background/70 md:px-6 md:backdrop-blur-xl",
        printOwnHeader && "no-print"
      )}
    >
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/25 to-transparent" />

      {/* มือถือ: ชื่อหน้าตัดเหลือ "D…" เพราะปุ่มขวากินที่หมด — ให้ชื่อกินพื้นที่ที่เหลือ (flex-1)
          แล้วซ่อนคำบรรยายรอง ปล่อยให้ชื่อขึ้นได้ 2 บรรทัดแทนการตัดทิ้ง */}
      {/* pl-[3.25rem] (52px) ไม่ใช่ pl-14 (56px) — ปุ่มแฮมเบอร์เกอร์ลอยอยู่ที่ left-2 กว้าง 44px
          กินจริงแค่ 46px ที่เหลือคือระยะเผื่อ ตัดมาให้ชื่อหน้าอีก 4px */}
      <div className="min-w-0 flex-1 pl-[3.25rem] md:pl-0">
        <h1 className="text-gradient line-clamp-2 font-manrope text-sm font-semibold leading-tight tracking-tight md:truncate md:text-base md:leading-normal">{title}</h1>
        {subtitle && <p className="hidden truncate text-xs tracking-tight text-muted-foreground md:block">{subtitle}</p>}
      </div>

      {/* no-print: ปุ่มทั้งแถบนี้เป็น chrome ของแอปล้วน (ค้นหา/สแกน/สลับธีม/กระดิ่ง/ป้าย IT) ไม่มี
          ความหมายบนกระดาษ — เดิมไม่ได้กันไว้ ทุกหน้าที่ใช้ PageShell จึงพิมพ์ติดปุ่มสลับธีมกับกระดิ่ง
          แจ้งเตือนไปด้วย (เจอตอนทดสอบพิมพ์หน้ารายงาน KPI 2569-09-06 · /defects ก็เป็นมาก่อนแล้ว)
          ตั้งใจไม่ใส่ที่ <header> ทั้งก้อน เพราะชื่อหน้า (h1) ควรพิมพ์ติดไปด้วยสำหรับหน้าที่ไม่มี
          หัวรายงานของตัวเอง */}
      <div className="no-print flex shrink-0 items-center gap-1.5 sm:gap-2">
        <GlobalSearch />

        {/* มือถือซ่อนปุ่มนี้ (hidden sm:flex) — แถบล่างมีเมนู "สแกน" อยู่แล้ว ปุ่มนี้จึงซ้ำซ้อน แต่กิน
            พื้นที่ 44+8px จากชื่อหน้าซึ่งเหลือแค่ ~124px จนหัวเรื่องยาว ๆ ถูกตัดเป็น 2 บรรทัดแล้วยัง
            ต่อท้ายด้วย … (ผู้ใช้แจ้ง 2569-08-30) · จอใหญ่ค่อยมีข้อความกำกับ */}
        <Link href="/scan" className="hidden h-11 w-11 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 text-xs font-medium text-primary transition-all hover:bg-primary/15 dark:bg-transparent dark:bg-gradient-to-r dark:from-primary/20 dark:to-violet/10 dark:hover:from-primary/30 dark:hover:shadow-[0_0_18px_-6px_hsl(var(--primary)/0.7)] sm:flex sm:h-8 sm:w-auto sm:px-3" title="สแกนบาร์โค้ด" aria-label="สแกนบาร์โค้ด">
          <ScanLine className="h-3.5 w-3.5" /> <span className="hidden sm:inline">สแกน</span>
        </Link>

        <ThemeToggle />
        <AlertBell />

        {/* ป้าย "IT" เป็นของตกแต่งล้วน (ไม่ใช่ปุ่ม) — มือถือซ่อนไว้ เอาที่ไปให้ชื่อหน้า
            เดิมมีชั้นเรืองแสง blur ทับอยู่ข้างใต้ตัวหนังสือ โหมดสว่างสีพื้นใต้ตัวอักษรเลยเข้มขึ้นจน
            text-primary เหลือคอนทราสต์แค่ 4.30:1 (ตก AA) — ตัดชั้นเรืองออก ป้าย 8×8px นี้ก็เด่นพออยู่แล้ว
            จากขอบ+พื้นทินต์ ไม่ต้องมีแสงเรืองเพิ่ม (6.13:1 บนพื้นการ์ดล้วน) */}
        <div className="relative hidden h-8 w-8 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 sm:flex">
          <span className="text-xs font-bold text-primary">IT</span>
        </div>
      </div>
    </header>
  );
}
