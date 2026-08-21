"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ASSET_CATEGORY_ROUTES } from "@/lib/asset-category-routes";
import type { UserRole } from "@prisma/client";
import { ProfileMenu } from "@/components/layout/profile-menu";
import {
  LayoutDashboard, Monitor, Cpu, Wifi, Printer,
  Smartphone, Tablet, Tv2, ShieldCheck, Camera,
  Network, Zap, Keyboard, Package, Phone, Settings,
  Boxes, History, Wrench, HardHat, BarChart3, ClipboardCheck, BellRing, Menu, X, HeartPulse,
  KeyRound, Globe, Bot, TrendingDown, FileBarChart, FileCheck2, ShieldAlert, Users,
  Barcode, MapPin, Inbox, ChevronDown, Layers,
  Wallet, Receipt, GitCompareArrows, GanttChartSquare, ShoppingCart, PackagePlus,
  Coins, Store, ListChecks, Building2, BookOpen, CalendarRange, Server, DoorOpen,
  MonitorCog, Radar, PanelLeftClose, PanelLeftOpen, QrCode, Timer, ScanLine, ListTodo,
} from "lucide-react";

const RAIL_KEY = "sidebar-rail-collapsed";
const GROUPS_KEY = "sidebar-collapsed-groups";
const RAIL_W = "4.5rem";
const FULL_W = "16rem";

/** ปุ่มลัดล่างจอ (<md) — ทางลัดที่ใช้บ่อยที่สุดโดยไม่ต้องเปิด drawer 83 รายการทุกครั้ง */
const BOTTOM_NAV = [
  { href: "/dashboard", label: "หน้าหลัก", icon: LayoutDashboard },
  { href: "/scan",      label: "สแกน",     icon: ScanLine },
  { href: "/today",     label: "วันนี้",    icon: ListTodo },
  { href: "/repairs",   label: "ซ่อม",      icon: Wrench },
];

/** ปักไว้เหนือกลุ่มพับ-กางทั้งหมด — จุดเริ่มต้นที่กดถึงได้เสมอโดยไม่ต้องกางกลุ่มใด ๆ ก่อน */
const PINNED_TOP = { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard };

const navGroups = [
  {
    label: "ภาพรวม",
    items: [
      { href: "/today",     label: "งานประจำวัน", icon: ListChecks },
      { href: "/today/calendar", label: "ปฏิทินงานประจำวัน", icon: CalendarRange },
      { href: "/assistant", label: "ผู้ช่วย AI", icon: Bot },
      { href: "/alerts",    label: "การแจ้งเตือน", icon: BellRing },
      { href: "/health",    label: "สุขภาพข้อมูล", icon: HeartPulse },
      { href: "/performance", label: "IT Performance Board", icon: Radar },
      { href: "/service",   label: "SEMed IT Services (QR)", icon: QrCode },
    ],
  },
  {
    label: "Ticket Support",
    items: [
      { href: "/repairs/requests",        label: "คำร้องแจ้งปัญหา (ใหม่)", icon: Inbox },
      { href: "/repairs/dispatch",        label: "กระดานมอบหมายงาน",      icon: Users },
      { href: "/reports/repair-requests", label: "รายงานคำร้องแจ้งปัญหา",  icon: FileBarChart },
      { href: "/settings/ticket-form",    label: "ตั้งค่าฟอร์ม Ticket",     icon: Settings },
      { href: "/kb",                      label: "คลังความรู้ (KEDB)",     icon: BookOpen },
    ],
  },
  {
    label: "คลังเบิก-จ่าย",
    items: [
      { href: "/procurement",      label: "คำขอเบิกอุปกรณ์",       icon: ShoppingCart },
      { href: "/stock",            label: "คลังอุปกรณ์สิ้นเปลือง", icon: Boxes },
      { href: "/stock/report",     label: "รายงานคลังสิ้นเปลือง",  icon: FileBarChart },
      { href: "/stock/report/by-department", label: "เบิกรายแผนก / รายคน", icon: Building2 },
      { href: "/movements",        label: "ประวัติเบิก-จ่าย",       icon: History },
    ],
  },
  {
    label: "ยืม-คืนอุปกรณ์",
    items: [
      { href: "/loans",         label: "จัดการยืม-คืน",     icon: CalendarRange },
      { href: "/loans/history", label: "ประวัติการยืม",     icon: History },
      { href: "/loans/report",  label: "รายงานการยืม",      icon: FileBarChart },
    ],
  },
  {
    // เดิมกลุ่มเดียว 10 รายการ (ฝ่าเกณฑ์ ≤4/กลุ่ม หนักสุดในเมนูทั้งหมด — ดู critique 2569-08-19)
    // แยกฝั่ง "แจ้งซ่อมแล้ว" (reactive) ออกจากฝั่ง "ป้องกันล่วงหน้า + วิเคราะห์" (proactive)
    label: "งานซ่อม / เคลม",
    items: [
      { href: "/repairs",          label: "งานซ่อม / เคลม",        icon: Wrench },
      { href: "/repairs/history",  label: "ประวัติซ่อม / เคลม",     icon: History },
      { href: "/repairs/component-report", label: "รายงานอัพเกรด/เปลี่ยนชิ้นส่วน", icon: Cpu },
      { href: "/defects",          label: "อุปกรณ์ชำรุด / เสีย",    icon: TrendingDown },
    ],
  },
  {
    label: "PM / บำรุงรักษาเชิงป้องกัน",
    items: [
      { href: "/maintenance",      label: "ช่างเข้าซ่อมบำรุง (on-site)", icon: HardHat },
      { href: "/pm",                 label: "แผนงานบำรุงรักษา (PM)",  icon: ClipboardCheck },
      { href: "/pm/labels",          label: "พิมพ์สติ๊กเกอร์ QR (PM)", icon: QrCode },
      { href: "/reports/maintenance", label: "Predictive Maintenance", icon: TrendingDown },
      { href: "/reports/vendors",     label: "คะแนนร้านซ่อม (Vendor Scorecard)", icon: Store },
      { href: "/reports/mttr",        label: "เวลาซ่อมเฉลี่ย (MTTR)", icon: Timer },
    ],
  },
  {
    label: "สาขา / อุปกรณ์",
    items: [
      { href: "/sites/map",     label: "แผนที่ทรัพย์สิน",        icon: MapPin },
      { href: "/rooms",         label: "อุปกรณ์ตามห้อง",        icon: DoorOpen },
      { href: "/assets/labels", label: "พิมพ์ป้าย Barcode",     icon: Barcode },
      { href: "/stocktake",     label: "ตรวจนับทรัพย์สินประจำปี", icon: ListChecks },
    ],
  },
  {
    label: "ซอฟต์แวร์",
    items: [
      { href: "/software",            label: "Software Licenses (SAM)", icon: KeyRound },
      { href: "/software/compliance", label: "Compliance Report",       icon: ShieldAlert },
      { href: "/software/register",   label: "ทะเบียนซอฟต์แวร์ ISO",     icon: FileCheck2 },
    ],
  },
  {
    label: "อุปกรณ์หลัก",
    items: [
      { href: ASSET_CATEGORY_ROUTES["01"], label: "คอมพิวเตอร์",    icon: Cpu,      count: 219 },
      { href: ASSET_CATEGORY_ROUTES["02"], label: "จอมอนิเตอร์",    icon: Monitor,  count: 91  },
      { href: ASSET_CATEGORY_ROUTES["03"], label: "คีย์บอร์ด/เมาส์", icon: Keyboard, count: 69  },
      { href: ASSET_CATEGORY_ROUTES["04"], label: "อุปกรณ์เสริม",   icon: Package,  count: 246 },
      { href: ASSET_CATEGORY_ROUTES["05"], label: "เครื่องสำรองไฟ",   icon: Zap,        count: 62 },
      { href: ASSET_CATEGORY_ROUTES["14"], label: "เครื่องพิมพ์",     icon: Printer,    count: 68 },
    ],
  },
  {
    label: "อุปกรณ์สื่อสาร",
    items: [
      { href: ASSET_CATEGORY_ROUTES["06"], label: "โทรศัพท์ตั้งโต๊ะ", icon: Phone,      count: 28 },
      { href: ASSET_CATEGORY_ROUTES["09"], label: "โทรศัพท์มือถือ",   icon: Smartphone, count: 38 },
      { href: ASSET_CATEGORY_ROUTES["07"], label: "แท็บเล็ต",          icon: Tablet,     count: 33 },
    ],
  },
  {
    // เดิมกลุ่มเดียว 8 รายการ ผสม "อุปกรณ์ที่นับสต็อกได้" กับ "เครื่องมือผังเครือข่าย" ไว้ด้วยกัน
    // แยกตามแพตเทิร์นเดียวกับ "อุปกรณ์หลัก"/"อุปกรณ์สื่อสาร" ด้านบน (กลุ่มอุปกรณ์ vs กลุ่มเครื่องมือ)
    label: "โครงสร้างพื้นฐาน",
    items: [
      { href: ASSET_CATEGORY_ROUTES["13"], label: "อุปกรณ์เครือข่าย", icon: Network,    count: 20 },
      { href: ASSET_CATEGORY_ROUTES["11"], label: "Access Point",      icon: Wifi,       count: 35 },
      { href: ASSET_CATEGORY_ROUTES["08"], label: "โทรทัศน์",          icon: Tv2,        count: 21 },
      { href: ASSET_CATEGORY_ROUTES["12"], label: "กล้องวงจรปิด",     icon: Camera,     count: 12 },
      { href: ASSET_CATEGORY_ROUTES["10"], label: "ระบบเข้าออก",      icon: ShieldCheck, count: 20 },
    ],
  },
  {
    label: "ผังเครือข่าย",
    items: [
      { href: "/network/ipam",           label: "IPAM — แผนผัง IP",  icon: Globe },
      { href: "/network/racks",          label: "Rack & Port Mapping", icon: Server },
      { href: "/network/floorplan",      label: "แผนผัง 3D อาคาร",   icon: Layers },
      { href: "/network/phone-directory", label: "ทะเบียนเบอร์โทรภายใน", icon: Phone },
    ],
  },
  {
    label: "รายงาน",
    items: [
      { href: "/reports",             label: "รายงานผู้บริหาร",   icon: BarChart3 },
      { href: "/reports/pm",          label: "ผลตรวจ PM ประจำปี", icon: ClipboardCheck },
      { href: "/reports/acquisitions", label: "ครุภัณฑ์รับเข้า",   icon: PackagePlus },
      { href: "/reports/showback",    label: "IT Showback (ต้นทุนรายแผนก)", icon: Building2 },
      { href: "/reports/builder",     label: "Custom Report Builder", icon: FileBarChart },
      { href: "/reports/lifecycle",   label: "ค่าเสื่อม & เปลี่ยนเครื่อง", icon: Coins },
      { href: "/reports/compliance", label: "ตรวจสอบ & ISO", icon: ShieldCheck },
    ],
  },
  {
    label: "งบประมาณ IT",
    items: [
      { href: "/budget",          label: "แดชบอร์ดงบ",   icon: Wallet },
      { href: "/budget/planning", label: "วางแผนงบ",      icon: LayoutDashboard },
      { href: "/budget/expenses", label: "บันทึกเบิกจ่าย", icon: Receipt },
      { href: "/budget/compare",  label: "เปรียบเทียบงบ",  icon: GitCompareArrows },
      { href: "/budget/projects", label: "โครงการ (Gantt)", icon: GanttChartSquare },
      // ตกหล่นมาก่อน: หน้านี้มีในแถบย่อยของโมดูลงบ (budget-subnav) แต่ไม่มีในเมนูข้าง
      // ทำให้ตอนอยู่ /budget/reports เมนูไปไฮไลต์ "แดชบอร์ดงบ" ผิดตัว (match แบบ prefix)
      { href: "/budget/reports",  label: "รายงานงบ",       icon: FileBarChart },
      // เดิมชื่อ "สัญญาบริการ / SLA" ชี้ /contracts — แต่หน้านี้คือ "รายชื่อผู้จำหน่าย" มาตลอด (สัญญาเป็นแค่
      // ส่วนหนึ่งข้างใน) ชื่อเดิมทำให้หาไม่เจอเวลาอยากดูข้อมูลร้าน จึงเปลี่ยนทั้งชื่อและ path
      { href: "/vendors",         label: "ผู้จำหน่าย / สัญญา", icon: Store },
    ],
  },
  {
    label: "Agent Computers",
    items: [
      { href: "/agent-computers",          label: "ภาพรวม",                   icon: MonitorCog },
      { href: "/agent-computers/devices",  label: "รายการเครื่อง",            icon: Monitor },
      { href: "/agent-computers/changes",  label: "การเปลี่ยนแปลงล่าสุด",     icon: History },
      { href: "/agent-computers/settings", label: "Blacklist / EDR Settings", icon: Settings },
    ],
  },
];

/** เลือก item ที่ href ยาวที่สุดที่ match กับ pathname ปัจจุบัน (กัน parent route แอบ active ค้างตอนอยู่หน้าลูก) */
function findActiveHref(pathname: string): string | null {
  let best: string | null = null;
  const allItems = [PINNED_TOP, ...navGroups.flatMap((g) => g.items)];
  for (const item of allItems) {
    const matches = pathname === item.href || pathname.startsWith(item.href + "/");
    if (matches && (best === null || item.href.length > best.length)) {
      best = item.href;
    }
  }
  return best;
}

export function Sidebar({ role, email, name, jobTitle, photoUrl }: { role?: UserRole | null; email?: string | null; name?: string | null; jobTitle?: string | null; photoUrl?: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]); // close drawer on navigate

  const asideRef = useRef<HTMLElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  // element ที่โฟกัสอยู่ก่อนเปิด drawer — ต้องคืนโฟกัสให้ตอนปิด ไม่งั้นคนใช้คีย์บอร์ด/screen reader
  // หลุดโฟกัสไปอยู่ <body> เฉย ๆ หาต่อไม่ถูกว่าอยู่ตรงไหนของหน้า
  const openerRef = useRef<HTMLElement | null>(null);

  // Drawer มือถือ: เดิมไม่มี Escape, ไม่มี focus trap, ไม่มี focus restore, ไม่ล็อก body scroll
  // ทั้งที่เป็น overlay ที่ถูกใช้บ่อยที่สุดในแอป (83 รายการใน 12 กลุ่ม) — เปิด drawer แล้วเลื่อนนิ้ว
  // หน้าข้างหลังเลื่อนตามไปด้วย, กด Tab ไล่ออกไปโดนปุ่มที่ถูกซ่อนอยู่หลัง backdrop ได้
  useEffect(() => {
    if (!open) return;
    openerRef.current = (document.activeElement as HTMLElement) ?? hamburgerRef.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // โฟกัสเข้า drawer ทันทีที่เปิด (ปุ่มปิดอยู่บนสุดของ dom แต่ให้เริ่มที่ตัว aside แล้วปล่อยให้
    // ผู้ใช้ Tab ต่อเอง อ่านหัวเมนูก่อนเข้าใจบริบทดีกว่ากระโดดไปปุ่มปิดตรง ๆ)
    asideRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") { setOpen(false); return; }
      if (e.key !== "Tab" || !asideRef.current) return;
      const focusables = asideRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      openerRef.current?.focus();
    };
  }, [open]);

  // โหมดหุบเป็นแถบไอคอน (rail) — เฉพาะจอ md ขึ้นไป, จำค่าไว้ผ่าน localStorage
  const [rail, setRail] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem(RAIL_KEY);
    if (saved === "1") setRail(true);
  }, []);
  useEffect(() => {
    window.localStorage.setItem(RAIL_KEY, rail ? "1" : "0");
    document.documentElement.style.setProperty("--sidebar-w", rail ? RAIL_W : FULL_W);
  }, [rail]);

  const activeHref = findActiveHref(pathname);

  // เริ่มต้น (ก่อนอ่าน localStorage): พับทุกกลุ่มหมด — จุดเข้าเว็บเริ่มต้นมีแค่ปุ่ม Dashboard ที่ปักไว้
  // เหนือกลุ่มทั้งหมด (PINNED_TOP) ผู้ใช้กดกางกลุ่มที่ต้องการเอง
  // ค่านี้ใช้เฉพาะตอนเข้าเว็บครั้งแรกสุดที่ยังไม่เคยมีประวัติ ถ้าเคยเข้ามาก่อนแล้ว useEffect ด้านล่าง
  // จะ merge สถานะที่จำไว้ทับให้ทันทีตอน mount
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(navGroups.map((g) => [g.label, true]))
  );
  // จำสถานะกางกลุ่มไว้ผ่าน localStorage เหมือน rail — เดิมรีเซ็ตทุกครั้งที่เปลี่ยนหน้า/รีเฟรช
  // ต้องกางกลุ่มใหม่ตลอด ทั้งที่ rail (จอ md+) จำให้อยู่แล้ว
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(GROUPS_KEY);
      // ยังไม่เคยมีประวัติเลย (เข้าเว็บครั้งแรกสุด) — ปล่อย default ด้านบนไว้ (กางแค่กลุ่มแรก) ไม่ต้อง
      // auto-open กลุ่มของหน้าปัจจุบันในเคสนี้
      if (!raw) return;
      const saved = JSON.parse(raw) as Record<string, boolean>;
      // ยังคง auto-open กลุ่มที่มีหน้าปัจจุบันเสมอ ต่อให้เคยพับไว้ก่อนหน้า — ไม่งั้นเปิดมาแล้วมองไม่เห็นว่าอยู่หน้าไหน
      const activeGroup = navGroups.find((g) => g.items.some((i) => i.href === activeHref))?.label;
      setCollapsed((prev) => ({ ...prev, ...saved, ...(activeGroup ? { [activeGroup]: false } : {}) }));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    } catch {}
  }, []);
  function toggleGroup(label: string) {
    setCollapsed((prev) => {
      const next = { ...prev, [label]: !prev[label] };
      try { window.localStorage.setItem(GROUPS_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }

  return (
    <>
      {/* Mobile hamburger */}
      {/* พื้นที่กด 44px ตามขนาดขั้นต่ำสำหรับนิ้วบนมือถือ (เดิม 36px กดพลาดบ่อย) */}
      <button ref={hamburgerRef} onClick={() => setOpen(true)} className="fixed left-2 top-2.5 z-30 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-foreground md:hidden" aria-label="เปิดเมนู">
        <Menu className="h-4 w-4" />
      </button>
      {/* Backdrop */}
      {open && <div className="fixed inset-0 z-40 bg-background/70 md:hidden" onClick={() => setOpen(false)} />}

    <aside
      ref={asideRef}
      // role/aria-modal เฉพาะตอนทำหน้าที่เป็น drawer มือถือ (open=true) — บนจอ md+ นี่คือแถบเมนู
      // ถาวรที่อยู่ตลอด ไม่ใช่ modal จะประกาศ role="dialog" ทิ้งไว้ตลอดไม่ได้ (screen reader จะเข้าใจผิด
      // ว่าทั้งแอปอยู่ใน dialog ตลอดเวลา)
      role={open ? "dialog" : undefined}
      aria-modal={open ? true : undefined}
      aria-label={open ? "เมนูนำทาง" : undefined}
      tabIndex={-1}
      className={cn(
      "no-print fixed left-0 top-0 z-40 flex h-screen w-64 flex-col border-r border-border bg-card transition-transform duration-200 focus:outline-none md:translate-x-0 md:bg-card/70 md:backdrop-blur-xl",
      rail && "md:w-[4.5rem]",
      open ? "translate-x-0" : "-translate-x-full"
    )} style={{ transitionProperty: "transform, width" }}>
      {/* Top accent beam */}
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
      {/* Right edge subtle glow */}
      <div className="pointer-events-none absolute right-0 top-1/4 h-1/2 w-px bg-gradient-to-b from-transparent via-primary/20 to-transparent" />

      {/* Rail toggle — desktop only, floats on the right edge */}
      <button
        onClick={() => setRail((v) => !v)}
        aria-pressed={rail}
        aria-label={rail ? "ขยายเมนู" : "หุบเมนูเป็นแถบไอคอน"}
        title={rail ? "ขยายเมนู" : "หุบเมนู"}
        className="absolute -right-3 top-8 z-10 hidden h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-[0_2px_10px_-2px_rgba(0,0,0,0.5)] transition-colors hover:border-primary/40 hover:text-primary md:flex"
      >
        {rail ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
      </button>

      {/* Logo */}
      <div className={cn("flex h-16 items-center gap-3 border-b border-border px-5", rail && "md:justify-center md:px-0")}>
        <div className="relative shrink-0">
          {/* layered glow */}
          <div className="pointer-events-none absolute -inset-1.5 rounded-2xl bg-gradient-to-br from-primary/40 via-violet/25 to-transparent opacity-70 blur-md" aria-hidden />
          <div className="relative flex h-10 w-10 items-center justify-center rounded-2xl border border-primary/35 bg-gradient-to-br from-primary/30 via-primary/12 to-violet/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_6px_18px_-8px_hsl(var(--primary)/0.7)]">
            <Cpu className="relative z-10 h-[19px] w-[19px] text-primary drop-shadow-[0_0_6px_hsl(var(--primary)/0.6)]" />
          </div>
          {/* online status dot */}
          <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/70 motion-reduce:hidden" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full border-2 border-card bg-primary" />
          </span>
        </div>
        <div className={cn("min-w-0", rail && "md:hidden")}>
          <p className="text-gradient font-manrope text-base font-bold leading-tight tracking-tight">SEMed IT</p>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Inventory System</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {/* ปักไว้เหนือกลุ่มพับ-กางทั้งหมด — กดถึงได้เสมอโดยไม่ต้องกางกลุ่มใด ๆ ก่อน */}
        <div className="mb-5">
          <Link
            href={PINNED_TOP.href}
            aria-current={PINNED_TOP.href === activeHref ? "page" : undefined}
            title={rail ? PINNED_TOP.label : undefined}
            className={cn(
              "group relative mb-0.5 flex min-h-[44px] items-center gap-2.5 rounded-xl px-2 py-2 text-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:min-h-0",
              rail && "md:justify-center md:px-0",
              PINNED_TOP.href === activeHref
                ? "bg-gradient-to-r from-primary/25 via-violet/12 to-transparent text-primary shadow-[0_0_20px_-6px_hsl(var(--primary)/0.7)]"
                : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
            )}
          >
            {PINNED_TOP.href === activeHref && (
              <>
                <span className={cn("absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-gradient-to-b from-primary to-violet glow-primary-sm", rail && "md:hidden")} />
                <span className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-primary/20" />
              </>
            )}
            <span className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-all duration-200",
              PINNED_TOP.href === activeHref ? "border border-primary/30 bg-primary/15 text-primary" : "text-muted-foreground group-hover:text-foreground"
            )}>
              <PINNED_TOP.icon className="h-3.5 w-3.5" />
            </span>
            {/* rail: md:sr-only ไม่ใช่ md:hidden — hidden คือ display:none ที่ลบออกจาก accessibility
                tree ไปด้วย ทำให้โปรแกรมอ่านหน้าจอเจอแค่ไอคอนไม่มีชื่อ (title เป็น fallback ที่ไม่แน่นอน)
                sr-only ยังคงอยู่ใน DOM/a11y tree แค่ซ่อนจากสายตา ชื่อเมนูจึงยังประกาศได้ปกติ */}
            <span className={cn("flex-1 truncate font-medium tracking-tight", rail && "md:sr-only")}>{PINNED_TOP.label}</span>
          </Link>
        </div>
        {navGroups.map((group) => {
          const isCollapsed = !!collapsed[group.label];
          const groupHasActive = group.items.some((item) => item.href === activeHref);
          return (
            <div key={group.label} className="mb-5">
              <button
                onClick={() => toggleGroup(group.label)}
                aria-expanded={!isCollapsed}
                className={cn(
                  // มือถือใช้นิ้วกด ต้องสูง ≥44px ตามเกณฑ์ (DESIGN.md §6) — เดิมสูงแค่ 20px
                  // บนจอที่ใช้เมาส์ค่อยหดกลับให้แน่นเหมือนเดิม
                  "mb-1.5 flex min-h-[44px] w-full items-center justify-between rounded px-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:min-h-0",
                  rail && "md:hidden"
                )}
              >
                <span>{group.label}</span>
                <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform duration-200", isCollapsed && "-rotate-90")} />
              </button>
              {(rail || !isCollapsed) && group.items.map((item) => {
                const active = item.href === activeHref;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    title={rail ? item.label : undefined}
                    className={cn(
                      // 43px ขาดเกณฑ์ 44px อยู่ 1px พอดี — บังคับขั้นต่ำไว้บนมือถือ แล้วปล่อยตามเดิมที่ md
                      "group relative mb-0.5 flex min-h-[44px] items-center gap-2.5 rounded-xl px-2 py-2 text-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:min-h-0",
                      rail && "md:justify-center md:px-0",
                      active
                        ? "bg-gradient-to-r from-primary/25 via-violet/12 to-transparent text-primary shadow-[0_0_20px_-6px_hsl(var(--primary)/0.7)]"
                        : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
                    )}
                  >
                    {active && (
                      <>
                        <span className={cn("absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-gradient-to-b from-primary to-violet glow-primary-sm", rail && "md:hidden")} />
                        <span className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-primary/20" />
                      </>
                    )}
                    <span className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-all duration-200",
                      active ? "border border-primary/30 bg-primary/15 text-primary" : "text-muted-foreground group-hover:text-foreground"
                    )}>
                      <item.icon className="h-3.5 w-3.5" />
                    </span>
                    {/* md:sr-only ไม่ใช่ md:hidden — ดูเหตุผลที่ PINNED_TOP ด้านบน */}
                    <span className={cn("flex-1 truncate font-medium tracking-tight", rail && "md:sr-only")}>{item.label}</span>
                    {"count" in item && (
                      <span className={cn(
                        "rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums tracking-tight transition-colors",
                        rail && "md:hidden",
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
              {/* เดิม text-primary/70 → 3.29:1 บนพื้นการ์ด ตกเกณฑ์ AA (ต้อง 4.5:1 เพราะเป็น text-2xs) — ใช้เต็มความทึบ */}
              {!rail && isCollapsed && groupHasActive && (
                <p className="px-2 text-2xs text-primary">• มีหน้าที่กำลังดูอยู่ในกลุ่มนี้</p>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="space-y-0.5 border-t border-border p-3">
        {(role === "admin" || role == null) && (
          <Link
            href="/settings"
            title={rail ? "ตั้งค่า" : undefined}
            // เกณฑ์เดียวกับ nav item ด้านบน (DESIGN.md §6 มือถือ ≥44px) — ลิงก์นี้หลุด pattern เดิมไป
            className={cn("flex min-h-[44px] items-center gap-2.5 rounded-xl px-2 py-2 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-foreground/[0.04] hover:text-foreground md:min-h-0", rail && "md:justify-center md:px-0")}
          >
            <Settings className="h-3.5 w-3.5 shrink-0" />
            <span className={cn(rail && "md:hidden")}>ตั้งค่า</span>
          </Link>
        )}
        {rail ? (
          <button
            type="button"
            onClick={() => setRail(false)}
            title={name?.trim() || email || "โปรไฟล์"}
            className="hidden w-full items-center justify-center rounded-xl px-2 py-2 transition-all duration-200 hover:bg-foreground/[0.04] md:flex"
          >
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl} alt="" className="h-8 w-8 shrink-0 rounded-xl border border-primary/25 object-cover" />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-xs font-bold text-primary">
                {(name?.trim() || email || "?").charAt(0).toUpperCase()}
              </div>
            )}
          </button>
        ) : null}
        <div className={cn(rail && "md:hidden")}>
          <ProfileMenu email={email} name={name} role={role} jobTitle={jobTitle} photoUrl={photoUrl} />
        </div>
      </div>

      {/* Mobile close */}
      {/* h-8 w-8 (32px) ขาดเกณฑ์ 44px มือถือ — ปุ่มนี้อยู่ md:hidden อยู่แล้ว ไม่ต้อง responsive toggle แค่ขยายฐาน */}
      <button onClick={() => setOpen(false)} className="absolute right-3 top-4 flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground md:hidden" aria-label="ปิด">
        <X className="h-4 w-4" />
      </button>
    </aside>

    {/* Bottom nav — เฉพาะจอ <md เท่านั้น (desktop ใช้แถบข้างซึ่งเห็นตลอดอยู่แล้ว) เดิมทางลัดเดียว
        บนมือถือคือกดแฮมเบอร์เกอร์ → หากลุ่ม → กางกลุ่ม → หาลิงก์ ทุกครั้ง ทั้งที่ 4 ทางนี้ (หน้าหลัก/
        สแกน/วันนี้/ซ่อม) คือทางที่ใช้บ่อยที่สุดจริง — "เมนู" ปุ่มที่ 5 เปิด drawer เดิมสำหรับที่เหลือ */}
    <nav
      aria-label="เมนูลัด"
      className="no-print fixed inset-x-0 bottom-0 z-30 flex h-16 items-stretch border-t border-border bg-card/95 backdrop-blur-xl md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {BOTTOM_NAV.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-0.5 text-2xs font-medium transition-colors",
              active ? "text-primary" : "text-muted-foreground"
            )}
          >
            <item.icon className="h-5 w-5" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex flex-1 flex-col items-center justify-center gap-0.5 text-2xs font-medium text-muted-foreground transition-colors"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
        เมนู
      </button>
    </nav>
    </>
  );
}
