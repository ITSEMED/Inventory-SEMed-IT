"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard, Monitor, Cpu, Wifi, Printer,
  Smartphone, Tablet, Tv2, ShieldCheck, Camera,
  Network, Zap, Keyboard, Package, Phone, Settings, LogOut,
  Boxes, History,
} from "lucide-react";

const navGroups = [
  {
    label: "ภาพรวม",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "คลังเบิก-จ่าย",
    items: [
      { href: "/stock",     label: "คลังอุปกรณ์สิ้นเปลือง", icon: Boxes },
      { href: "/movements", label: "ประวัติเบิก-จ่าย",       icon: History },
    ],
  },
  {
    label: "อุปกรณ์หลัก",
    items: [
      { href: "/assets/computers",   label: "คอมพิวเตอร์",    icon: Cpu,      count: 219 },
      { href: "/assets/monitors",    label: "จอมอนิเตอร์",    icon: Monitor,  count: 91  },
      { href: "/assets/peripherals", label: "คีย์บอร์ด/เมาส์", icon: Keyboard, count: 69  },
      { href: "/assets/accessories", label: "อุปกรณ์เสริม",   icon: Package,  count: 246 },
    ],
  },
  {
    label: "อุปกรณ์สื่อสาร",
    items: [
      { href: "/assets/phones",  label: "โทรศัพท์ตั้งโต๊ะ", icon: Phone,      count: 28 },
      { href: "/assets/mobiles", label: "โทรศัพท์มือถือ",   icon: Smartphone, count: 38 },
      { href: "/assets/tablets", label: "แท็บเล็ต",          icon: Tablet,     count: 33 },
    ],
  },
  {
    label: "โครงสร้างพื้นฐาน",
    items: [
      { href: "/assets/network",         label: "อุปกรณ์เครือข่าย", icon: Network,    count: 20 },
      { href: "/assets/ap",              label: "Access Point",      icon: Wifi,       count: 35 },
      { href: "/assets/ups",             label: "เครื่องสำรองไฟ",   icon: Zap,        count: 62 },
      { href: "/assets/printers",        label: "เครื่องพิมพ์",     icon: Printer,    count: 68 },
      { href: "/assets/tv",              label: "โทรทัศน์",          icon: Tv2,        count: 21 },
      { href: "/assets/cctv",            label: "กล้องวงจรปิด",     icon: Camera,     count: 12 },
      { href: "/assets/access-control",  label: "ระบบเข้าออก",      icon: ShieldCheck, count: 20 },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-64 flex-col border-r border-border bg-card/70 backdrop-blur-xl">
      {/* Top accent beam */}
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
      {/* Right edge subtle glow */}
      <div className="pointer-events-none absolute right-0 top-1/4 h-1/2 w-px bg-gradient-to-b from-transparent via-primary/20 to-transparent" />

      {/* Logo */}
      <div className="flex h-16 items-center gap-3 border-b border-border px-5">
        <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-xl bg-primary/20 blur-md" />
          <Cpu className="relative z-10 h-[18px] w-[18px] text-primary" />
        </div>
        <div>
          <p className="font-manrope text-sm font-bold tracking-tight text-foreground">SEMed IT</p>
          <p className="text-[10px] tracking-wide text-muted-foreground">Inventory System</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {navGroups.map((group) => (
          <div key={group.label} className="mb-5">
            <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">
              {group.label}
            </p>
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "group relative mb-0.5 flex items-center gap-2.5 rounded-xl px-2 py-2 text-[13px] transition-all duration-200",
                    active
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
                  )}
                >
                  {active && (
                    <>
                      <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-primary glow-primary-sm" />
                      <span className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-primary/15" />
                    </>
                  )}
                  <span className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-all duration-200",
                    active ? "text-primary" : "text-muted-foreground/80 group-hover:text-foreground"
                  )}>
                    <item.icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="flex-1 truncate font-medium tracking-tight">{item.label}</span>
                  {"count" in item && (
                    <span className={cn(
                      "rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums tracking-tight transition-colors",
                      active
                        ? "bg-primary/15 text-primary"
                        : "bg-muted text-muted-foreground group-hover:bg-foreground/[0.06]"
                    )}>
                      {item.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="space-y-0.5 border-t border-border p-3">
        <Link
          href="/settings"
          className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-[13px] font-medium text-muted-foreground transition-all duration-200 hover:bg-foreground/[0.04] hover:text-foreground"
        >
          <Settings className="h-3.5 w-3.5" />
          ตั้งค่า
        </Link>
        <form action="/auth/signout" method="POST">
          <button
            type="submit"
            className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-[13px] font-medium text-muted-foreground transition-all duration-200 hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="h-3.5 w-3.5" />
            ออกจากระบบ
          </button>
        </form>
      </div>
    </aside>
  );
}
