"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ASSET_CATEGORY_ROUTES } from "@/lib/asset-category-routes";
import { ProfileMenu } from "@/components/layout/profile-menu";
import { useAlertPulse } from "@/components/layout/alert-pulse-provider";
import {
  LayoutDashboard, Cpu, Phone, Settings,
  Boxes, History, Wrench, HardHat, BarChart3, ClipboardCheck, BellRing, Menu, X,
  KeyRound, Globe, Bot, TrendingDown, Users,
  Inbox, ChevronDown, Layers,
  Wallet, ShoppingCart,
  Store, ListChecks, BookOpen, CalendarRange, Server, DoorOpen,
  MonitorCog, PanelLeftClose, PanelLeftOpen, ScanLine, ListTodo, QrCode,
  Target, Radio, Palette, Stethoscope, Contact, Lightbulb, SearchCheck, Scale,
  HardDrive, DatabaseBackup,
} from "lucide-react";

const RAIL_KEY = "sidebar-rail-collapsed";
const GROUPS_KEY = "sidebar-collapsed-groups";
const RAIL_W = "4.5rem";
const FULL_W = "16rem";

/**
 * ปุ่มลัดล่างจอ (<md) — ทางลัดที่ใช้บ่อยที่สุดโดยไม่ต้องเปิด drawer ทั้งหมดทุกครั้ง
 *
 * เดิมช่องแรกคือ "หน้าหลัก" /dashboard ซึ่งเนื้อหาซ้ำกับ "วันนี้" /today เกือบทั้งหมด (ทั้งคู่ดึงจาก
 * getCachedAlerts() เหมือนกัน) ส่วนคิวจริงที่ช่างมือถือถูกเรียกไปรับงาน (คำร้องแจ้งปัญหา /repairs/requests)
 * กลับไม่มีทางลัดในแถบล่างเลย ต้องกดแฮมเบอร์เกอร์ → กลุ่ม → ลิงก์ทุกครั้ง (รีวิวมือถือ 2569-08-30)
 * เปลี่ยนช่องนี้เป็น "คำร้อง" /repairs/requests แทน — /dashboard ยังเข้าได้ปกติผ่าน PINNED_TOP ด้านล่าง
 * (หัวสุดของ drawer กดถึงได้เสมอโดยไม่ต้องกางกลุ่มไหนก่อน) ไม่ได้ตัดทางเข้าออก แค่ย้ายช่องที่ใช้บ่อยกว่า
 */
const BOTTOM_NAV = [
  { href: "/repairs/requests", label: "คำร้อง",  icon: Inbox },
  { href: "/scan",             label: "สแกน",    icon: ScanLine },
  { href: "/today",            label: "วันนี้",   icon: ListTodo },
  { href: "/repairs",          label: "ซ่อม",     icon: Wrench },
];

/** ปักไว้เหนือกลุ่มพับ-กางทั้งหมด — จุดเริ่มต้นที่กดถึงได้เสมอโดยไม่ต้องกางกลุ่มใด ๆ ก่อน */
const PINNED_TOP = { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard };

/**
 * เมนูข้าง — 9 กลุ่ม / 29 ลิงก์ (เดิม 15 กลุ่ม / 71 ลิงก์)
 *
 * หลักการยุบ: **ย้ายทางเข้า ไม่ย้ายหน้า** — ไม่มี route ไหนถูกลบเลย ทุก URL/bookmark เดิมยังใช้ได้
 * หน้าลูกที่หายจากเมนูนี้ไปอยู่ที่:
 *   - แท็บของหน้าแม่ → `module-subnavs.tsx` (ยืม-คืน · งานซ่อม · คลัง · ซอฟต์แวร์ · Agent ·
 *     ห้อง/แผนที่ · งานประจำวัน)
 *   - ชิปหมวดบนหน้าทะเบียนอุปกรณ์ → `assets/asset-category-nav.tsx` (14 หมวด เดิมกิน 3 กลุ่ม)
 *   - ศูนย์รายงาน `/reports` → `lib/report-hub.ts` (15 รายงาน เดิมกระจายอยู่ 5 กลุ่ม)
 *   - หน้าตั้งค่า `/settings` → `SYSTEM_LINKS` ใน `settings/settings-client.tsx`
 *
 * `nav-coverage.test.ts` ตรวจให้ทั้งสองทาง: ไม่มีลิงก์ตาย และไม่มีหน้าไหนเข้าถึงไม่ได้จากเมนูใด ๆ
 */
const navGroups = [
  {
    label: "ภาพรวม",
    items: [
      { href: "/today",     label: "งานประจำวัน", icon: ListChecks },
      { href: "/calendar",  label: "ปฏิทินงาน", icon: CalendarRange },
      { href: "/alerts",    label: "การแจ้งเตือน", icon: BellRing },
      { href: "/assistant", label: "ผู้ช่วย AI", icon: Bot },
    ],
  },
  {
    label: "Service Desk",
    items: [
      { href: "/service-desk-overview", label: "ภาพรวมงานบริการ", icon: LayoutDashboard },
      { href: "/repairs/requests", label: "คำร้องแจ้งปัญหา", icon: Inbox },
      // HIS/CRM แยกหน้าเต็มรูปแบบจาก /repairs/requests (2569-09-05) — เจ้าของคนละคนคนละระบบ
      // ไม่ใช่แค่ตัวกรองในบอร์ดเดียวกันอีกต่อไป (ดู CLAUDE.md "แยกหน้า HIS/CRM")
      { href: "/his",               label: "คำร้องระบบ HIS", icon: Stethoscope },
      { href: "/crm",               label: "คำร้องระบบ CRM", icon: Contact },
      { href: "/repairs/dispatch", label: "กระดานมอบหมายงาน", icon: Users },
      { href: "/design",           label: "งานสั่งทำกราฟิก", icon: Palette },
      { href: "/access-requests",  label: "ขอ/ยกเลิกสิทธิ์ใช้งานระบบ", icon: KeyRound },
      { href: "/kb",               label: "คลังความรู้ (KEDB)", icon: BookOpen },
    ],
  },
  {
    label: "ซ่อมบำรุง",
    items: [
      // ประวัติ/ปฏิทิน/รายงานซ่อม/รายงานรายเครื่อง/อัพเกรดชิ้นส่วน → แท็บในหน้า /repairs
      { href: "/repairs",     label: "งานซ่อม / เคลม",           icon: Wrench },
      { href: "/defects",     label: "อุปกรณ์ชำรุด / เสีย",       icon: TrendingDown },
      { href: "/incidents",   label: "เหตุขัดข้องของระบบ",        icon: Radio },
      { href: "/rca",         label: "วิเคราะห์สาเหตุราก (RCA/CAPA)", icon: SearchCheck },
      { href: "/maintenance", label: "ช่างเข้าซ่อมบำรุง (on-site)", icon: HardHat },
      // พิมพ์สติ๊กเกอร์ QR (/pm/labels) → ปุ่มในหน้า /pm
      { href: "/pm",          label: "แผนงานบำรุงรักษา (PM)",     icon: ClipboardCheck },
    ],
  },
  {
    label: "ทะเบียนอุปกรณ์",
    items: [
      // 14 หมวด (คอมพิวเตอร์/จอ/UPS/เครือข่าย/CCTV/…) → ชิปหมวดบนหน้า ไม่ใช่ 14 ลิงก์ในเมนูนี้
      { href: ASSET_CATEGORY_ROUTES["01"], label: "ทะเบียนอุปกรณ์", icon: Cpu },
      { href: "/software",  label: "Software Licenses (SAM)", icon: KeyRound },
      { href: "/rooms",     label: "อุปกรณ์ตามห้อง / แผนที่",  icon: DoorOpen },
      { href: "/stocktake", label: "ตรวจนับทรัพย์สินประจำปี",  icon: ListChecks },
      { href: "/agent-computers", label: "Agent เก็บข้อมูลเครื่อง", icon: MonitorCog },
    ],
  },
  {
    label: "คลัง & เบิก-ยืม",
    items: [
      { href: "/procurement", label: "คำขอเบิกอุปกรณ์",       icon: ShoppingCart },
      { href: "/stock",       label: "คลังอุปกรณ์สิ้นเปลือง", icon: Boxes },
      { href: "/movements",   label: "ประวัติเบิก-จ่าย",       icon: History },
      { href: "/loans",       label: "ยืม-คืนอุปกรณ์",        icon: CalendarRange },
    ],
  },
  {
    label: "เครือข่าย & ผัง",
    items: [
      { href: "/network/ipam",            label: "IPAM — แผนผัง IP",     icon: Globe },
      { href: "/network/racks",           label: "Rack & Port Mapping",   icon: Server },
      { href: "/network/nas",             label: "NAS — สถานะที่เก็บข้อมูล", icon: HardDrive },
      { href: "/network/floorplan",       label: "แผนผัง 3D อาคาร",       icon: Layers },
      { href: "/network/phone-directory", label: "ทะเบียนเบอร์โทรภายใน", icon: Phone },
    ],
  },
  {
    label: "งบประมาณ & จัดซื้อ",
    items: [
      // โมดูลงบมีแถบย่อย 9 แท็บของตัวเองอยู่แล้ว (budget-subnav) — เมนูนี้เหลือทางเข้าเดียวพอ
      { href: "/budget",  label: "งบประมาณ IT",       icon: Wallet },
      { href: "/vendors", label: "ผู้ให้บริการ / สัญญา", icon: Store },
      // ตั้งใจไม่ใส่ในกลุ่ม "Service Desk" — คลังไอเดียไม่มี SLA/นาฬิกา (ตรงข้ามกับทุกอย่างในกลุ่มนั้น)
      // อยู่กลุ่มนี้แทนเพราะไอเดียที่ผ่านจะยกเป็นโครงการใน /budget/projects โดยตรง (T-F)
      { href: "/ideas",   label: "ไอเดียปรับปรุงพัฒนาระบบ", icon: Lightbulb },
    ],
  },
  {
    label: "เครื่องมือ IT",
    items: [
      // เครื่องมือเดี่ยวที่ IT หยิบใช้ ไม่ผูกกับโมดูลอื่น (ADR 0022) — เปรียบเทียบราคา/ใบเสนอราคาก่อนซื้อ
      // เครื่องมืออื่นในอนาคตมาต่อกลุ่มนี้ (เช่น แปลงรูปเป็น PDF) ไม่ต้องเปิดกลุ่มใหม่
      { href: "/tools/price-compare", label: "เปรียบเทียบราคา", icon: Scale },
      // เครื่องคำนวณล้วน ไม่แตะข้อมูลในระบบ — เปิดให้ทุกคนที่ล็อกอิน ไม่มีสิทธิ์โมดูลของตัวเอง
      { href: "/tools/raid-calculator", label: "คำนวณ RAID", icon: HardDrive },
      { href: "/tools/backup-calculator", label: "คำนวณพื้นที่ Backup", icon: DatabaseBackup },
    ],
  },
  {
    label: "รายงาน",
    items: [
      // ใบ KPI รายตัว (/kpi/[metricKey]) → กดจากตารางในหน้านี้ ไม่ใช่ลิงก์แยกในเมนู
      { href: "/kpi", label: "ตัวชี้วัด KPI", icon: Target },
      { href: "/reports", label: "ศูนย์รายงาน", icon: BarChart3 },
    ],
  },
];

/** เลือก item ที่ href ยาวที่สุดที่ match กับ pathname ปัจจุบัน (กัน parent route แอบ active ค้างตอนอยู่หน้าลูก) */
/** หน้าในโมดูลเดียวกันที่อยู่คนละ URL prefix แต่ใช้เมนูเดียว — ไม่งั้นเปิดหน้านั้นแล้วเมนูไม่ไฮไลต์เลย
 *  (เช่น /contracts แยกจาก /vendors เมื่อ 2569-09-23 แต่เข้าผ่านแถบย่อยของเมนู "ผู้ให้บริการ / สัญญา") */
const ACTIVE_ALIASES: Record<string, string[]> = { "/vendors": ["/contracts"] };

function hrefMatches(pathname: string, href: string): boolean {
  return [href, ...(ACTIVE_ALIASES[href] ?? [])].some((h) => pathname === h || pathname.startsWith(h + "/"));
}

function findActiveHref(pathname: string): string | null {
  let best: string | null = null;
  const allItems = [PINNED_TOP, ...navGroups.flatMap((g) => g.items)];
  for (const item of allItems) {
    const matches = hrefMatches(pathname, item.href);
    if (matches && (best === null || item.href.length > best.length)) {
      best = item.href;
    }
  }
  return best;
}

/**
 * จุดแดง "มีงานใหม่ค้างอยู่" ต่อเมนู
 *
 * ความหมาย = จำนวนรายการที่ยังไม่มีใครรับ/ตัดสิน (สถานะ "ใหม่"/"รออนุมัติ") ในหมวดนั้น — ค่าเดียวกับ
 * ที่กระดิ่งใช้ (`useAlertPulse().menuDots`, มาจาก `getAlertPulse()`) จึงหายเองเมื่อมีคนกดรับ/อนุมัติ
 * ครบทุกใบ ไม่ใช่ "หายเมื่อเปิดดู" — ตั้งใจให้เป็นตัวบอกว่ายังมีของค้างในคิว
 *
 * เดิมมีแค่ href เดียว (`/repairs/requests`) เป็นค่าคงที่ตายตัว (ผู้ใช้ขอ 2569-09-02) ตอนนี้ขยายเป็น
 * แผนที่ href→จำนวนแล้ว (ผู้ใช้ขอ 2569-09-18) — ครอบคลุมทุกเมนูที่เป็น "กล่องจดหมายรับงานใหม่":
 * คำร้อง IT/HIS/CRM, งานกราฟิก, ขอ/ยกเลิกสิทธิ์, คำขอเบิกของ, คำขอยืมของ — เพิ่มเมนูใหม่ที่ต้องการ
 * จุดแดงต่อไปแค่เพิ่ม key ให้ `menuDots` ใน `getAlertPulse()` (src/lib/actions/alerts.ts)
 *
 * a11y: ตัวจุดเป็น aria-hidden เพราะสีอย่างเดียวสื่อความหมายกับคนที่แยกสีไม่ออกไม่ได้ (WCAG 1.4.1)
 * — ข้อความจริงอยู่ใน <span className="sr-only"> ที่บอกจำนวนเป็นคำพูด และตัวลิงก์มี title กำกับด้วย
 */
function AlertDot({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "h-2 w-2 shrink-0 rounded-full bg-destructive dark:shadow-[0_0_8px_-1px_hsl(var(--destructive))]",
          "motion-safe:animate-pulse",
          className
        )}
      />
      <span className="sr-only">{"มีงานใหม่รอดำเนินการ " + count + " รายการ"}</span>
    </>
  );
}

export function Sidebar({ isAdmin, isActive = true, roleNames = [], email, name, jobTitle, photoUrl, deniedPrefixes = [] }: { deniedPrefixes?: string[]; isAdmin?: boolean; isActive?: boolean; roleNames?: string[]; email?: string | null; name?: string | null; jobTitle?: string | null; photoUrl?: string | null }) {
  // ซ่อนเมนูของโมดูลที่ผู้ใช้ไม่มีสิทธิ์ "ดู" (ADR 0021 เฟส 2b) — ด่านจริงอยู่ที่ layout ของโมดูล (RequireView) เมนูแค่ไม่ชวนให้กดเข้าไปเจอหน้าห้าม
  const isDenied = (href: string) => deniedPrefixes.some((p) => href === p || href.startsWith(p + "/"));
  const visibleGroups = navGroups.map((g) => ({ ...g, items: g.items.filter((i) => !isDenied(i.href)) })).filter((g) => g.items.length > 0);
  const visibleBottomNav = BOTTOM_NAV.filter((i) => !isDenied(i.href));
  const pathname = usePathname();
  const { menuDots } = useAlertPulse();
  const dotFor = (href: string) => menuDots[href] ?? 0;
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]); // close drawer on navigate

  const asideRef = useRef<HTMLElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  // element ที่โฟกัสอยู่ก่อนเปิด drawer — ต้องคืนโฟกัสให้ตอนปิด ไม่งั้นคนใช้คีย์บอร์ด/screen reader
  // หลุดโฟกัสไปอยู่ <body> เฉย ๆ หาต่อไม่ถูกว่าอยู่ตรงไหนของหน้า
  const openerRef = useRef<HTMLElement | null>(null);

  // Drawer มือถือ: เดิมไม่มี Escape, ไม่มี focus trap, ไม่มี focus restore, ไม่ล็อก body scroll
  // ทั้งที่เป็น overlay ที่ถูกใช้บ่อยที่สุดในแอป — เปิด drawer แล้วเลื่อนนิ้ว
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
    // ยังไม่เคยตั้งค่าเอง (เข้าครั้งแรก) แล้วจออยู่ในช่วงแท็บเล็ต (768–1023px) — เดิม default ขยายเต็ม
    // 16rem เสมอไม่ว่าจอกว้างแค่ไหน ทำให้แท็บเล็ตเหลือพื้นที่เนื้อหาแคบมาก เริ่มที่ rail ให้แทน
    // ผู้ใช้ยังกดขยายเองได้ตามปกติ ค่านี้แค่เปลี่ยน default ครั้งแรกเท่านั้น
    else if (saved === null && window.matchMedia("(min-width: 768px) and (max-width: 1023px)").matches) {
      setRail(true);
    }
  }, []);
  useEffect(() => {
    window.localStorage.setItem(RAIL_KEY, rail ? "1" : "0");
    document.documentElement.style.setProperty("--sidebar-w", rail ? RAIL_W : FULL_W);
  }, [rail]);

  const activeHref = findActiveHref(pathname);

  // พับทุกกลุ่มหมดทุกครั้งที่โหลดเว็บ (2569-09-21) — **ตั้งใจไม่จำสถานะข้ามการโหลด** ต่างจาก rail
  // ด้านบนที่ยังจำอยู่ ล็อกอินเข้ามาต้องเจอเมนูสะอาดเสมอ จุดเข้าเริ่มต้นคือ Dashboard ซึ่งถูกปักไว้
  // เหนือกลุ่มทั้งหมด (PINNED_TOP) ไม่ได้อยู่ในกลุ่มไหน — เมนูจึงพับหมดจริงตอนเข้าเว็บ
  //
  // ข้อยกเว้นเดียว: กลุ่มที่มีหน้าปัจจุบันอยู่กางให้ตั้งแต่เรนเดอร์แรก — เปิดลิงก์ตรงมาหน้าลึก ๆ
  // (หรือกด F5 ระหว่างทำงาน) แล้วเมนูพับหมดจะไม่มีอะไรบอกเลยว่าหน้านี้อยู่หมวดไหน
  // สถานะที่กดเองระหว่างใช้งานยังอยู่ตลอด session (sidebar อยู่ใน layout ไม่ re-mount ตอนเปลี่ยนหน้า)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    const activeGroup = navGroups.find((g) => g.items.some((i) => i.href === activeHref))?.label;
    return Object.fromEntries(navGroups.map((g) => [g.label, g.label !== activeGroup]));
  });
  // ล้างค่าที่เคยจำไว้ของเวอร์ชันก่อนหน้าทิ้งครั้งเดียว — ไม่มีใครอ่านคีย์นี้แล้ว ปล่อยไว้จะค้างใน
  // เบราว์เซอร์ผู้ใช้ตลอดไปและทำให้คนอ่านโค้ดทีหลังสับสนว่ายังมีกลไกจำสถานะอยู่หรือเปล่า
  useEffect(() => {
    try { window.localStorage.removeItem(GROUPS_KEY); } catch {}
  }, []);
  function toggleGroup(label: string) {
    setCollapsed((prev) => ({ ...prev, [label]: !prev[label] }));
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
      // h-screen + h-dvh คู่กันเหมือน (main)/layout.tsx — 100vh บน Chrome/Android นับรวมพื้นที่ใต้แถบ URL
      // ที่มองไม่เห็นด้วย ลิ้นชักจึงสูงเกินจอจริงจนบล็อกท้าย (ตั้งค่า / SEMed IT Services / ProfileMenu ซึ่ง
      // เป็นทางออกจากระบบทางเดียว) ถูกดันตกขอบล่าง และ <aside> เองไม่ได้เลื่อน (มีแต่ <nav> ข้างในที่
      // overflow-y-auto) จึงเลื่อนลงไปกดไม่ได้เลย · เบราว์เซอร์เก่าที่ไม่รู้จัก dvh เมิน h-dvh ทิ้ง เหลือ
      // h-screen ทำงานต่อ · ต่อ "h-dvh" ไว้นอก cn() เพราะ twMerge ถือว่า h-screen/h-dvh เป็นกลุ่มเดียวกัน
      // แล้วตัดตัวแรกทิ้ง (fallback หาย) — นอก cn() ทั้งสองคลาสอยู่ครบ ให้ CSS ตัดสินกันเองตามลำดับ
      className={
        cn(
          "no-print fixed left-0 top-0 z-40 flex h-screen w-64 flex-col border-r border-border bg-card transition-transform duration-200 focus:outline-none md:translate-x-0 md:bg-card/70 md:backdrop-blur-xl",
          rail && "md:w-[4.5rem]",
          open ? "translate-x-0" : "-translate-x-full"
        ) + " h-dvh"
      } style={{ transitionProperty: "transform, width" }}>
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
          {/* layered glow — 2569-09-03 minimal modern pass (ฝั่งสว่างเท่านั้น): ก้อนเรืองแสงเบลอ +
              เงาสีอินเซ็ตเข้ากับพื้นดำสนิทของโหมดมืด บนพื้นสว่างโลโก้เล็ก 40px ที่เรืองรอบตัวขนาดนี้ดูจัด
              เกินไป โหมดสว่างจึงเหลือแค่กล่องพื้นทึบเรียบง่าย — dark: คงของเดิมทุกจุด */}
          <div className="pointer-events-none absolute -inset-1.5 hidden rounded-2xl bg-gradient-to-br from-primary/40 via-violet/25 to-transparent opacity-70 blur-md dark:block" aria-hidden />
          <div className="relative flex h-10 w-10 items-center justify-center rounded-2xl border border-primary/35 bg-primary/10 dark:bg-transparent dark:bg-gradient-to-br dark:from-primary/30 dark:via-primary/12 dark:to-violet/12 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_6px_18px_-8px_hsl(var(--primary)/0.7)]">
            <Cpu className="relative z-10 h-[19px] w-[19px] text-primary dark:drop-shadow-[0_0_6px_hsl(var(--primary)/0.6)]" />
          </div>
          {/* online status dot */}
          <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/70 motion-reduce:hidden" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full border-2 border-card bg-primary" />
          </span>
        </div>
        <div className={cn("min-w-0", rail && "md:hidden")}>
          {/* เดิมมีบรรทัดรอง "Asset Intelligence Platform" ต่อท้าย — ยาวเกินไปจนอึดอัดใน sidebar
              (ผู้ใช้แจ้ง 2569-09-03) เหลือแค่ชื่อระบบบรรทัดเดียว */}
          <p className="text-gradient font-manrope text-base font-bold leading-tight tracking-tight">SEMed Nexus</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {/* ปักไว้เหนือกลุ่มพับ-กางทั้งหมด — กดถึงได้เสมอโดยไม่ต้องกางกลุ่มใด ๆ ก่อน */}
        <div className="mb-5">
          <Link
            href={PINNED_TOP.href}
            // ปิด prefetch อัตโนมัติ — เหตุผลเดียวกับลิงก์กลุ่มด้านล่าง (ดูคอมเมนต์ยาวที่นั่น)
            prefetch={false}
            aria-current={PINNED_TOP.href === activeHref ? "page" : undefined}
            title={rail ? PINNED_TOP.label : undefined}
            className={cn(
              "group relative mb-0.5 flex min-h-[44px] items-center gap-2.5 rounded-xl px-2 py-2 text-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:min-h-0",
              rail && "md:justify-center md:px-0",
              PINNED_TOP.href === activeHref
                ? "bg-primary/10 text-primary shadow-none dark:bg-transparent dark:bg-gradient-to-r dark:from-primary/25 dark:via-violet/12 dark:to-transparent dark:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.7)]"
                : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
            )}
          >
            {PINNED_TOP.href === activeHref && (
              <>
                <span className={cn("absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-primary dark:bg-gradient-to-b dark:from-primary dark:to-violet glow-primary-sm", rail && "md:hidden")} />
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
        {visibleGroups.map((group) => {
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
                <span className="flex items-center gap-1.5">
                  {/* โชว์เฉพาะตอนกลุ่มถูกพับ — ถ้ากางอยู่ จุดที่ตัวเมนูลูกก็เห็นแล้ว มี 2 จุดพร้อมกันรก
                      รวมยอดทุกเมนูลูกในกลุ่มนี้ที่มีจุดแดง (กลุ่มไหนไม่มีเมนูติดตามเลยจะได้ 0 = ไม่ขึ้น) */}
                  {isCollapsed && (
                    <AlertDot count={group.items.reduce((s, it) => s + dotFor(it.href), 0)} />
                  )}
                <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform duration-200", isCollapsed && "-rotate-90")} />
                </span>
              </button>
              {(rail || !isCollapsed) && group.items.map((item) => {
                const active = item.href === activeHref;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    // 2569-09-03 — บั๊กจริง (ผู้ใช้แจ้ง: login/สลับหน้าช้า): เมนูข้างมีลิงก์เป็นสิบๆ อัน
                    // และแทบทุกหน้าเป็น force-dynamic ที่มี loading.tsx (ตั้งใจใส่ไว้เพื่อ UX ที่ดี) —
                    // ผลข้างเคียงที่ไม่มีใครรู้ตัว: ค่าเริ่มต้นของ <Link> คือ prefetch ทุกลิงก์ที่โผล่ใน
                    // viewport ทันที "หน้าเดียวโหลดมา ยิง prefetch ไปพร้อมกัน 8+ หน้า" (วัดจริงด้วย
                    // Playwright trace ตอน login — เห็น RSC fetch ของ /settings /scan /alerts /kpi
                    // /repairs/requests /health /repairs /stock ยิงพร้อมกันหมดทันทีที่ dashboard render)
                    // แต่ละอันคือ server invocation จริงที่แย่ง queue เดียวกับหน้าปัจจุบันเอง (รวมถึง
                    // popup ต้อนรับที่ผู้ใช้ทักว่าขึ้นช้า) ปิด prefetch อัตโนมัติที่นี่ — คลิกจริงยังทำงาน
                    // ปกติ แค่รอ server ตอนคลิกแทนที่จะรอ prefetch ล่วงหน้าที่ไม่มีใครใช้ประโยชน์จริง
                    // (ลิงก์ส่วนใหญ่ในเมนูไม่เคยถูกกดในเซสชันเดียวกันอยู่แล้ว)
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    title={rail ? item.label : undefined}
                    className={cn(
                      // 43px ขาดเกณฑ์ 44px อยู่ 1px พอดี — บังคับขั้นต่ำไว้บนมือถือ แล้วปล่อยตามเดิมที่ md
                      "group relative mb-0.5 flex min-h-[44px] items-center gap-2.5 rounded-xl px-2 py-2 text-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:min-h-0",
                      rail && "md:justify-center md:px-0",
                      active
                        ? "bg-primary/10 text-primary shadow-none dark:bg-transparent dark:bg-gradient-to-r dark:from-primary/25 dark:via-violet/12 dark:to-transparent dark:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.7)]"
                        : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
                    )}
                  >
                    {active && (
                      <>
                        <span className={cn("absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-primary dark:bg-gradient-to-b dark:from-primary dark:to-violet glow-primary-sm", rail && "md:hidden")} />
                        <span className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-primary/20" />
                      </>
                    )}
                    <span className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-all duration-200",
                      active ? "border border-primary/30 bg-primary/15 text-primary" : "text-muted-foreground group-hover:text-foreground"
                    )}>
                      <item.icon className="h-3.5 w-3.5" />
                    </span>
                    {/* rail ซ่อนชื่อเมนู จุดแดงท้ายแถวจึงมองไม่เห็น — ย้ายไปเกาะมุมขวาบนของไอคอนแทน
                        (absolute อยู่ใน .group ที่ relative อยู่แล้ว) */}
                    {rail && (
                      <AlertDot count={dotFor(item.href)} className="absolute right-3 top-1.5 hidden md:block" />
                    )}
                    {/* md:sr-only ไม่ใช่ md:hidden — ดูเหตุผลที่ PINNED_TOP ด้านบน */}
                    {/* เดิมมีป้ายตัวเลขจำนวนอุปกรณ์ต่อหมวดตรงนี้ — เป็นเลข hard-code จาก CLAUDE.md ไม่ใช่
                        ยอดจริงจาก DB เอาออกพร้อมกับการยุบ 14 หมวดลงไปเป็นชิปบนหน้า (จำนวนจริงนับสด
                        อยู่ในหัวเรื่องของแต่ละหน้าอยู่แล้ว) */}
                    <span className={cn("flex-1 truncate font-medium tracking-tight", rail && "md:sr-only")}>{item.label}</span>
                    <AlertDot count={dotFor(item.href)} className={cn("mr-1", rail && "md:hidden")} />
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
        {(isAdmin || !isActive) && (
          <Link
            href="/settings"
            prefetch={false}
            title={rail ? "ตั้งค่า" : undefined}
            // เกณฑ์เดียวกับ nav item ด้านบน (DESIGN.md §6 มือถือ ≥44px) — ลิงก์นี้หลุด pattern เดิมไป
            className={cn("flex min-h-[44px] items-center gap-2.5 rounded-xl px-2 py-2 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-foreground/[0.04] hover:text-foreground md:min-h-0", rail && "md:justify-center md:px-0")}
          >
            <Settings className="h-3.5 w-3.5 shrink-0" />
            <span className={cn(rail && "md:hidden")}>ตั้งค่า</span>
          </Link>
        )}
        {/* ทางลัด "SEMed IT Services" (หน้ารวมบริการ IT สำหรับติด QR — /service) — เดิมเข้าได้แค่ผ่านการ์ด
            ใน ตั้งค่า > ระบบ เท่านั้น หาเจอยาก ทั้งที่พนักงานทุกคน (ไม่ใช่แค่ admin) อาจอยากเปิดดูเอง —
            เพิ่มเป็นทางลัดแยกในเมนูข้าง เปิดแท็บใหม่เพราะเป็นหน้าสาธารณะคนละบริบทกับแดชบอร์ดที่ล็อกอินอยู่
            (ผู้ใช้ขอ 2569-08-28) ไม่ผูกเงื่อนไข role เหมือนลิงก์ "ตั้งค่า" ด้านบน — ให้ทุกคนเห็น */}
        <a
          href="/service"
          target="_blank"
          rel="noopener noreferrer"
          title={rail ? "SEMed IT Services" : undefined}
          className={cn("flex min-h-[44px] items-center gap-2.5 rounded-xl px-2 py-2 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-foreground/[0.04] hover:text-foreground md:min-h-0", rail && "md:justify-center md:px-0")}
        >
          <QrCode className="h-3.5 w-3.5 shrink-0" />
          <span className={cn(rail && "md:hidden")}>SEMed IT Services</span>
        </a>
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
          <ProfileMenu email={email} name={name} roleNames={roleNames} isAdmin={isAdmin} jobTitle={jobTitle} photoUrl={photoUrl} />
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
      {visibleBottomNav.map((item) => {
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
            <span className="relative">
              <item.icon className="h-5 w-5" aria-hidden="true" />
              <AlertDot count={dotFor(item.href)} className="absolute -right-1.5 -top-0.5" />
            </span>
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
