"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type SubnavTab = {
  href: string;
  label: string;
  icon?: LucideIcon;
  /**
   * จับคู่แบบตรงตัวเท่านั้น (ไม่เอา prefix) — ใช้กับ "แท็บราก" ของโมดูลเสมอ
   * เช่น /repairs ที่มี /repairs/requests (คนละโมดูล) เป็นหน้าลูกทาง URL
   * ถ้าไม่ใส่ /repairs จะติด active ค้างตอนอยู่หน้าที่ไม่ใช่แท็บของตัวเอง
   */
  exact?: boolean;
};

/**
 * เลือกแท็บที่ href "ยาวที่สุดที่ยังตรงกับ path" — ไม่งั้น /budget/projects/gantt จะทำให้ทั้ง
 * "โครงการ" และ "Gantt รวม" ติด active พร้อมกัน (แพตเทิร์นเดียวกับ findActiveHref ใน sidebar)
 */
export function findActiveTabHref(tabs: readonly SubnavTab[], pathname: string): string | undefined {
  return tabs
    .filter((t) => (t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/**
 * แถบแท็บย่อยของโมดูล — ทางเข้าหน้าลูกที่เดิมกินที่อยู่ในเมนูข้าง (sidebar 15 กลุ่ม/71 ลิงก์)
 * หน้าลูกทุกหน้ายังเป็น route จริงเหมือนเดิม เปลี่ยนแค่ "ทางเข้า" — deep link/bookmark เดิมยังใช้ได้
 *
 * `query` ใช้กับโมดูลที่ต้องพา state ข้ามแท็บ (เช่น ปีงบของโมดูลงบประมาณ ?y=2569)
 * `children` คือช่องขวาสำหรับตัวกรองระดับโมดูล (เช่น <Select> ปีงบ)
 */
export function PageSubnav({ tabs, ariaLabel, query, children }: {
  tabs: readonly SubnavTab[];
  ariaLabel: string;
  query?: string;
  children?: ReactNode;
}) {
  const pathname = usePathname();
  const activeHref = findActiveTabHref(tabs, pathname);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {/* overflow-x-auto กันแท็บเยอะ ๆ (เช่น 6 แท็บของงานซ่อม) ดันจอ 375px จนล้นแนวนอน
          tabIndex+scroll-fade-x: เลื่อนแนวนอนได้ต้องกดคีย์บอร์ดได้ (axe scrollable-region-focusable)
          และต้องมีคำใบ้ว่าเลื่อนได้ ไม่งั้นแท็บท้าย ๆ ดูเหมือนหายไปเฉย ๆ (audit มือถือ 2569-08-22) */}
      <nav
        className="-mx-1 flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card/60 p-1 scroll-fade-x"
        aria-label={ariaLabel}
        tabIndex={0}
      >
        {tabs.map((t) => {
          const active = t.href === activeHref;
          return (
            <Link
              key={t.href}
              href={query ? `${t.href}?${query}` : t.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                // เดิม py-1.5 สูงจริงแค่ ~35px ต่ำกว่าเป้ากด 44px มือถือ (DESIGN.md §6)
                "flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.icon ? <t.icon className="h-3.5 w-3.5 shrink-0" aria-hidden /> : null}
              <span className="whitespace-nowrap">{t.label}</span>
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
