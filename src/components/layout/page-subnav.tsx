"use client";

import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ScrollRow } from "@/components/ui/scroll-row";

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
      {/* แท็บเยอะ ๆ (เช่น 6 แท็บของงานซ่อม) เลื่อนแนวนอนได้ — ScrollRow ใส่ลูกศรที่ขอบเมื่อมีแท็บซ่อนอยู่
          และเลื่อนแท็บปัจจุบันเข้ามาในจอให้เอง (เดิมใช้ขอบจาง scroll-fade-x ซึ่งอ่านเป็น "ตัวหนังสือถูกตัด"
          ไม่ใช่ "ปัดดูต่อได้" — audit มือถือ 2569-09-26) */}
      {/* หน้าตาธีม nx (.nxs-tabs ใน styles/nx-shell.css) — แคปซูลเดียวกับปุ่มสลับ .nx-seg แท็บที่เลือกเป็นพื้นสว่างตัวอักษรเข้ม
          ใช้ทุกโมดูลเพราะแถบนี้เป็นส่วนของกรอบแอป (ซึ่งเป็นธีม nx ทุกหน้า) · แบบที่อนุมัติ: docs/mockups/repair-parts-subnav-nx.html
          edge="page": แถบวางบนพื้นหลังหน้าโดยตรง ลูกศรเลื่อนจึงเป็นปุ่มกลมทึบ ไม่ใช่ขอบจางสีการ์ด */}
      <ScrollRow as="nav" label={ariaLabel} edge="page" className="nxs-tabs max-w-full" innerClassName="nxs-tabs-in">
        {tabs.map((t) => {
          const active = t.href === activeHref;
          return (
            <Link key={t.href} href={query ? `${t.href}?${query}` : t.href} aria-current={active ? "page" : undefined} className="nxs-tab">
              {t.icon ? <t.icon aria-hidden /> : null}
              <span>{t.label}</span>
            </Link>
          );
        })}
      </ScrollRow>
      {children}
    </div>
  );
}
