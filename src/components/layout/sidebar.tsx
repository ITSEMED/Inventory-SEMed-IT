"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Monitor,
  Cpu,
  Wifi,
  Printer,
  Smartphone,
  Tablet,
  Tv2,
  ShieldCheck,
  Camera,
  Network,
  Zap,
  Keyboard,
  Package,
  Phone,
  Settings,
  LogOut,
  ChevronRight,
} from "lucide-react";

const navGroups = [
  {
    label: "ภาพรวม",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "อุปกรณ์หลัก",
    items: [
      { href: "/assets/computers",    label: "คอมพิวเตอร์",    icon: Cpu,       count: 219 },
      { href: "/assets/monitors",     label: "จอมอนิเตอร์",    icon: Monitor,   count: 91  },
      { href: "/assets/peripherals",  label: "คีย์บอร์ด/เมาส์", icon: Keyboard,  count: 69  },
      { href: "/assets/accessories",  label: "อุปกรณ์เสริม",   icon: Package,   count: 246 },
    ],
  },
  {
    label: "อุปกรณ์สื่อสาร",
    items: [
      { href: "/assets/phones",   label: "โทรศัพท์ตั้งโต๊ะ", icon: Phone,      count: 28  },
      { href: "/assets/mobiles",  label: "โทรศัพท์มือถือ",   icon: Smartphone, count: 38  },
      { href: "/assets/tablets",  label: "แท็บเล็ต",          icon: Tablet,     count: 33  },
    ],
  },
  {
    label: "โครงสร้างพื้นฐาน",
    items: [
      { href: "/assets/network",    label: "อุปกรณ์เครือข่าย", icon: Network,    count: 20  },
      { href: "/assets/ap",         label: "Access Point",      icon: Wifi,       count: 35  },
      { href: "/assets/ups",        label: "เครื่องสำรองไฟ",   icon: Zap,        count: 62  },
      { href: "/assets/printers",   label: "เครื่องพิมพ์",     icon: Printer,    count: 68  },
      { href: "/assets/tv",         label: "โทรทัศน์",          icon: Tv2,        count: 21  },
      { href: "/assets/cctv",       label: "กล้องวงจรปิด",     icon: Camera,     count: 12  },
      { href: "/assets/access-control", label: "ระบบเข้าออก",  icon: ShieldCheck, count: 20 },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-64 flex-col border-r border-border bg-card">
      {/* Logo */}
      <div className="flex h-16 items-center gap-3 border-b border-border px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 ring-1 ring-cyan-500/30">
          <Cpu className="h-4 w-4 text-cyan-400" />
        </div>
        <div>
          <p className="text-sm font-bold text-foreground">SEMed IT</p>
          <p className="text-[10px] text-muted-foreground">Inventory System</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-4">
        {navGroups.map((group) => (
          <div key={group.label} className="mb-4">
            <p className="mb-1 px-5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              {group.label}
            </p>
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "group flex items-center gap-3 px-5 py-2 text-sm transition-all",
                    active
                      ? "text-cyan-400"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-lg transition-all",
                      active
                        ? "bg-cyan-500/10 text-cyan-400 ring-1 ring-cyan-500/30"
                        : "text-muted-foreground group-hover:bg-accent group-hover:text-foreground"
                    )}
                  >
                    <item.icon className="h-4 w-4" />
                  </span>
                  <span className="flex-1">{item.label}</span>
                  {"count" in item && (
                    <span
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[10px] font-medium",
                        active
                          ? "bg-cyan-500/10 text-cyan-400"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {item.count}
                    </span>
                  )}
                  {active && <ChevronRight className="h-3 w-3 text-cyan-400" />}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-border p-3 space-y-1">
        <Link
          href="/settings"
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-all"
        >
          <Settings className="h-4 w-4" />
          ตั้งค่า
        </Link>
        <form action="/auth/signout" method="POST">
          <button type="submit" className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-all">
            <LogOut className="h-4 w-4" />
            ออกจากระบบ
          </button>
        </form>
      </div>
    </aside>
  );
}
