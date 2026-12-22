"use client";

import { useState, useEffect, useRef } from "react";
import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ASSET_CATEGORY_ROUTES } from "@/lib/asset-category-routes";
import { ProfileMenu } from "@/components/layout/profile-menu";
import { useAlertPulse } from "@/components/layout/alert-pulse-provider";
import {
  LayoutDashboard, Cpu, Phone, Settings, Wifi,
  Boxes, History, Wrench, HardHat, BarChart3, ClipboardCheck, BellRing, Menu, X,
  KeyRound, Globe, Bot, TrendingDown, Users,
  Inbox, ChevronDown, Layers,
  Wallet, ShoppingCart,
  Store, ListChecks, BookOpen, CalendarRange, Tablet, Server, DoorOpen,
  MonitorCog, PanelLeftClose, ScanLine, ListTodo, QrCode,
  Target, Radio, Palette, Stethoscope, Contact, Building2, Lightbulb, SearchCheck, Scale, Radar,
  HardDrive, DatabaseBackup, Cctv, FileStack, ShieldCheck, ShieldAlert, GitPullRequestArrow,
  Compass, Headset, Monitor, Package, Network, SlidersHorizontal, MonitorPlay, Activity,
} from "lucide-react";
import "@/styles/nx-theme.css";
import "@/styles/nx-shell.css";
import { useNavActiveOverride } from "./nav-active-override";

const RAIL_KEY = "sidebar-rail-collapsed";
const GROUPS_KEY = "sidebar-collapsed-groups";
const RAIL_W = "76px";
const FULL_W = "272px";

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
const PINNED_TOP = { href: "/dashboard", label: "แดชบอร์ด", icon: LayoutDashboard };

/**
 * เมนูข้าง — 10 กลุ่ม (เดิม 15 กลุ่ม / 71 ลิงก์) · จัดกลุ่มใหม่ + ป้ายไทยล้วน 2569-11-07 (docs/mockups/nav-menu-nx-a.html —
 * ส่วนปักหมุด/ใช้ล่าสุดใน mockup ผู้ใช้ไม่เอา)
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
    icon: Compass,
    items: [
      { href: "/today",     label: "งานประจำวัน", icon: ListChecks },
      { href: "/calendar",  label: "ปฏิทินงาน", icon: CalendarRange },
      { href: "/alerts",    label: "การแจ้งเตือน", icon: BellRing },
      { href: "/assistant", label: "ผู้ช่วย AI", icon: Bot },
    ],
  },
  {
    // ป้ายเมนูเป็นภาษาไทยทั้งหมด ชื่อย่อที่คนใช้จริงอยู่ในวงเล็บ (ผู้ใช้เลือก 2569-11-07 — docs/mockups/nav-menu-nx-a.html)
    label: "งานบริการ",
    icon: Headset,
    items: [
      { href: "/service-desk-overview", label: "ภาพรวมงานบริการ", icon: LayoutDashboard },
      { href: "/repairs/requests", label: "คำร้องแจ้งปัญหา", icon: Inbox },
      // HIS/CRM แยกหน้าเต็มรูปแบบจาก /repairs/requests (2569-09-05) — เจ้าของคนละคนคนละระบบ
      // ไม่ใช่แค่ตัวกรองในบอร์ดเดียวกันอีกต่อไป (ดู CLAUDE.md "แยกหน้า HIS/CRM")
      { href: "/his",               label: "คำร้องระบบ HIS", icon: Stethoscope },
      { href: "/crm",               label: "คำร้องระบบ CRM", icon: Contact },
      { href: "/facility",          label: "ระบบ รปภ/แม่บ้าน/ยานพาหนะ", icon: Building2 },
      { href: "/repairs/dispatch", label: "กระดานมอบหมายงาน", icon: Users },
      { href: "/design",           label: "งานสั่งทำกราฟิก", icon: Palette },
      { href: "/access-requests",  label: "ขอ/ยกเลิกสิทธิ์ใช้งานระบบ", icon: KeyRound },
      { href: "/kb",               label: "คลังความรู้ (KEDB)", icon: BookOpen },
      // จอประชาสัมพันธ์ (Digital Signage) — ทีวีตามสาขา สื่อ ตารางออกอากาศ โหมดแขก (สิทธิ์ signage:view)
      // ย้ายมาจาก "เครือข่าย & ผัง" 2569-11-07: เป็นงานที่ IT ดูแลจอให้ฝ่ายอื่น ไม่ใช่งานเครือข่าย
      { href: "/signage",          label: "จอประชาสัมพันธ์", icon: MonitorPlay },
    ],
  },
  {
    label: "ซ่อมบำรุง",
    icon: Wrench,
    items: [
      // ประวัติ/ปฏิทิน/รายงานซ่อม/รายงานรายเครื่อง/อัพเกรดชิ้นส่วน → แท็บในหน้า /repairs
      { href: "/repairs",     label: "งานซ่อม / เคลม",           icon: Wrench },
      { href: "/defects",     label: "อุปกรณ์ชำรุด / เสีย",       icon: TrendingDown },
      { href: "/incidents",   label: "เหตุขัดข้องของระบบ",        icon: Radio },
      { href: "/maintenance", label: "ช่างเข้าซ่อมบำรุงที่หน้างาน", icon: HardHat },
      // พิมพ์สติ๊กเกอร์ QR (/pm/labels) → ปุ่มในหน้า /pm
      { href: "/pm",          label: "แผนงานบำรุงรักษา (PM)",     icon: ClipboardCheck },
    ],
  },
  {
    // กลุ่มใหม่ 2569-11-07 (ผู้ใช้ตั้งชื่อ) — งานกำกับดูแลที่เดิมกระจายอยู่ใต้ "ซ่อมบำรุง" และ "รายงาน"
    label: "ควบคุมความเสี่ยง",
    icon: ShieldAlert,
    items: [
      { href: "/changes",     label: "การเปลี่ยนแปลงระบบ",        icon: GitPullRequestArrow },
      { href: "/rca",         label: "วิเคราะห์สาเหตุราก (RCA/CAPA)", icon: SearchCheck },
      { href: "/pdpa",        label: "ทะเบียน PDPA",              icon: ShieldCheck },
    ],
  },
  {
    label: "ทะเบียนอุปกรณ์",
    icon: Monitor,
    items: [
      // 14 หมวด (คอมพิวเตอร์/จอ/UPS/เครือข่าย/CCTV/…) → ชิปหมวดบนหน้า ไม่ใช่ 14 ลิงก์ในเมนูนี้
      { href: ASSET_CATEGORY_ROUTES["01"], label: "ทะเบียนอุปกรณ์", icon: Cpu },
      { href: "/software",  label: "ลิขสิทธิ์ซอฟต์แวร์", icon: KeyRound },
      { href: "/rooms",     label: "อุปกรณ์ตามห้อง / แผนที่",  icon: DoorOpen },
      { href: "/stocktake", label: "ตรวจนับทรัพย์สินประจำปี",  icon: ListChecks },
      { href: "/agent-computers", label: "ตัวเก็บข้อมูลเครื่อง (Agent)", icon: MonitorCog },
    ],
  },
  {
    label: "คลัง & เบิก-ยืม",
    icon: Package,
    items: [
      { href: "/procurement", label: "คำขอเบิกอุปกรณ์",       icon: ShoppingCart },
      { href: "/stock",       label: "คลังอุปกรณ์สิ้นเปลือง", icon: Boxes },
      { href: "/movements",   label: "ประวัติเบิก-จ่าย",       icon: History },
      { href: "/loans",       label: "ยืม-คืนอุปกรณ์",        icon: CalendarRange },
      { href: "/tablets",     label: "เบิก-คืนและควบคุม Tablet", icon: Tablet },
    ],
  },
  {
    label: "เครือข่าย & ผัง",
    icon: Network,
    items: [
      { href: "/network/ipam",            label: "แผนผัง IP (IPAM)",      icon: Globe },
      { href: "/network/racks",           label: "ตู้แร็กและพอร์ตสวิตช์", icon: Server },
      { href: "/network/nas",             label: "ที่เก็บข้อมูล NAS",     icon: HardDrive },
      // เฝ้าระวังบริการ (HIS/CRM/เว็บ ล่ม-ช้า) + วันหมดอายุโดเมน/SSL — ตรวจจากเครื่องสแกนของโรงพยาบาล
      { href: "/network/monitor",         label: "เฝ้าระวังบริการ",       icon: Activity },
      { href: "/network/floorplan",       label: "แผนผังอาคาร 3 มิติ",    icon: Layers },
      { href: "/network/phone-directory", label: "ทะเบียนเบอร์โทรภายใน", icon: Phone },
      // รหัส WiFi ของแต่ละสาขา + user/รหัสเข้าอุปกรณ์เครือข่าย (ดูรหัสต้องมี secret:reveal)
      { href: "/network/wifi",            label: "WiFi และรหัสอุปกรณ์",   icon: Wifi },
    ],
  },
  {
    label: "งบประมาณ & จัดซื้อ",
    icon: Wallet,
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
    icon: SlidersHorizontal,
    items: [
      // เครื่องมือเดี่ยวที่ IT หยิบใช้ ไม่ผูกกับโมดูลอื่น (ADR 0022) — เปรียบเทียบราคา/ใบเสนอราคาก่อนซื้อ
      // เครื่องมืออื่นในอนาคตมาต่อกลุ่มนี้ ไม่ต้องเปิดกลุ่มใหม่
      { href: "/tools/price-compare", label: "เปรียบเทียบราคา", icon: Scale },
      // เครื่องคำนวณล้วน ไม่แตะข้อมูลในระบบ — เปิดให้ทุกคนที่ล็อกอิน ไม่มีสิทธิ์โมดูลของตัวเอง
      { href: "/tools/raid-calculator", label: "คำนวณ RAID", icon: HardDrive },
      { href: "/tools/backup-calculator", label: "คำนวณพื้นที่ Backup", icon: DatabaseBackup },
      // ปุ่ม "ดึงจำนวนกล้องจากทะเบียน" ในหน้านี้ตรวจสิทธิ์ asset:view เอง — ตัวหน้าเปิดให้ทุกคนที่ล็อกอินแบบเดียวกับ RAID/Backup
      { href: "/tools/cctv-calculator", label: "คำนวณพื้นที่ CCTV", icon: Cctv },
      // หน้ารวมของเครื่องมือ PDF ทั้งชุด (/tools/pdf/*) — ทำในเบราว์เซอร์ล้วน ไฟล์ไม่ขึ้นเซิร์ฟเวอร์ เปิดให้ทุกคนที่ล็อกอิน
      { href: "/tools/pdf", label: "เครื่องมือ PDF", icon: FileStack },
      // สแกนเครือข่ายเทียบทะเบียน — ผลมาจาก Agent บนเครื่องสแกนในวง LAN (สิทธิ์ network:view เหมือนหมวดเครือข่าย)
      { href: "/tools/ip-scanner", label: "สแกน IP เครือข่าย", icon: Radar },
    ],
  },
  {
    label: "รายงาน",
    icon: BarChart3,
    items: [
      // ใบ KPI รายตัว (/kpi/[metricKey]) → กดจากตารางในหน้านี้ ไม่ใช่ลิงก์แยกในเมนู
      { href: "/kpi", label: "ตัวชี้วัด KPI", icon: Target },
      // เดิมเข้าได้แค่จากการ์ดในศูนย์รายงาน (/reports) ตั้งแต่ยุบเมนู 15→8 กลุ่ม — ผู้ใช้ขอคืนเป็นเมนูตรง 2569-10-29
      { href: "/performance", label: "กระดานผลงานทีม IT", icon: Radar },
      { href: "/reports", label: "ศูนย์รายงาน", icon: BarChart3 },
      // ทะเบียน PDPA ย้ายไปกลุ่ม "ควบคุมความเสี่ยง" 2569-11-07
    ],
  },
];

/** ทุกหน้าในเมนู (แหล่งเดียวกับ sidebar) — หน้าต่างค้นหารวม (global-search.tsx) ใช้ค้น "หน้าในระบบ" แล้วกรองด้วย deniedPrefixes ชุดเดียวกัน */
export const NAV_PAGES: { href: string; label: string; group: string; icon: typeof LayoutDashboard }[] = [
  { ...PINNED_TOP, group: "ภาพรวม" },
  ...navGroups.flatMap((g) => g.items.map((i) => ({ href: i.href, label: i.label, icon: i.icon, group: g.label }))),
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
      <span aria-hidden="true" className={cn("nxs-dot motion-safe:animate-pulse", className)} />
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

  // หน้าที่ URL ไม่บอกเมนูของตัวเอง (ใบ HIS/CRM ที่ /repairs/requests/[id]) แจ้งผ่าน NavActiveOverride
  const navOverride = useNavActiveOverride();
  const activeHref = navOverride ?? findActiveHref(pathname);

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

  const groupDots = (g: (typeof navGroups)[number]) => g.items.reduce((sum, it) => sum + dotFor(it.href), 0);

  return (
    <>
      {/* ปุ่มเปิดเมนูบนมือถือ — พื้นที่กด 44px */}
      <button ref={hamburgerRef} onClick={() => setOpen(true)} className="nxs-menu" aria-label="เปิดเมนู">
        <Menu />
      </button>
      {/* ฉากหลังตอนเปิด drawer มือถือ */}
      {open && <div className="nxs-scrim" onClick={() => setOpen(false)} />}

    <aside
      ref={asideRef}
      // role/aria-modal เฉพาะตอนทำหน้าที่เป็น drawer มือถือ (open=true) — บนจอ md+ นี่คือแถบเมนูถาวร ไม่ใช่ modal
      // จะประกาศ role="dialog" ทิ้งไว้ตลอดไม่ได้ (screen reader จะเข้าใจผิดว่าทั้งแอปอยู่ใน dialog ตลอดเวลา)
      role={open ? "dialog" : undefined}
      aria-modal={open ? true : undefined}
      aria-label={open ? "เมนูนำทาง" : undefined}
      tabIndex={-1}
      // ความสูง h-screen + h-dvh อยู่ในคลาส .nxs-side (CSS) — เหตุผลเดิม: 100vh บนมือถือรวมพื้นที่ใต้แถบ URL
      // จนท้ายเมนู (ตั้งค่า / โปรไฟล์ = ทางออกจากระบบทางเดียว) ตกขอบล่างกดไม่ได้ · ต้องมี dvh ต่อท้าย vh เสมอ
      className={cn("nxs-side no-print", open && "open", rail && "rail")}
    >
      {/* ปุ่มหุบเมนูเป็น rail (เฉพาะ md ขึ้นไป) */}
      <button
        onClick={() => setRail((v) => !v)}
        aria-pressed={rail}
        aria-label={rail ? "ขยายเมนู" : "หุบเมนูเป็นแถบไอคอน"}
        title={rail ? "ขยายเมนู" : "หุบเมนู"}
        className="nxs-collapse"
      >
        <PanelLeftClose />
      </button>

      <div className="nxs-brand">
        {/* แบบ C (2569-11-04): กางเมนู = โลโก้ตัวอักษรอย่างเดียว · หุบเป็น rail = กล่องสัญลักษณ์ X
            ทั้งคู่ใช้ display:none สลับกัน จึงมีชื่อ "Nexus" ใน accessibility tree ทีละอันเสมอ (ดู nx-shell.css) */}
        <span className="nxs-logo"><span className="nx-mark" role="img" aria-label="Nexus" /></span>
        <span className="nxs-name nx-wordmark" role="img" aria-label="Nexus" />
      </div>

      <nav className="nxs-nav" aria-label="เมนูหลัก">
        {/* ปักไว้เหนือกลุ่มพับ-กางทั้งหมด — กดถึงได้เสมอโดยไม่ต้องกางกลุ่มใด ๆ ก่อน */}
        <Link
          href={PINNED_TOP.href}
          // ปิด prefetch อัตโนมัติ — เมนูมีลิงก์เป็นสิบ ๆ อัน แทบทุกหน้า force-dynamic ถ้าปล่อย prefetch จะยิง
          // server invocation พร้อมกัน 8+ หน้าตอน login แย่ง queue กับหน้าปัจจุบัน (วัดจริง 2569-09-03)
          prefetch={false}
          aria-current={PINNED_TOP.href === activeHref ? "page" : undefined}
          data-tip={PINNED_TOP.label}
          className="nxs-item"
        >
          <PINNED_TOP.icon aria-hidden="true" />
          {/* rail: ซ่อนด้วย CSS แบบ sr-only ไม่ใช่ display:none — ชื่อเมนูต้องยังอยู่ใน accessibility tree */}
          <span>{PINNED_TOP.label}</span>
        </Link>

        {visibleGroups.map((group) => {
          const isCollapsed = !!collapsed[group.label];
          const groupHasActive = group.items.some((item) => item.href === activeHref);
          const gd = groupDots(group);
          return (
            <div key={group.label} className={cn("nxs-group", groupHasActive && "has-cur")}>
              <button
                onClick={() => toggleGroup(group.label)}
                aria-expanded={!isCollapsed}
                className="nxs-ghead"
              >
                <span className="nxs-gt">
                  {group.label}
                  {/* จุดแดงของกลุ่มโชว์เฉพาะตอนพับ — ถ้ากางอยู่ จุดที่ตัวเมนูลูกก็เห็นแล้ว มี 2 จุดพร้อมกันรก */}
                  {isCollapsed && <AlertDot count={gd} />}
                </span>
                <group.icon className="nxs-gi" aria-hidden="true" />
                {/* rail: ซ่อนชื่อกลุ่ม จุดแดงจึงย้ายไปเกาะมุมไอคอน */}
                <AlertDot count={gd} className="nxs-rdot" />
                <ChevronDown className="nxs-chev" aria-hidden="true" />
              </button>
              {/* พับ/กางด้วย CSS ตาม aria-expanded ของปุ่มด้านบน · rail: แผงลอยเมื่อชี้/โฟกัสกลุ่ม */}
              <div className="nxs-gbody">
                <span className="nxs-fly-t" aria-hidden="true">{group.label}</span>
                {group.items.map((item) => {
                  const active = item.href === activeHref;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={false}
                      aria-current={active ? "page" : undefined}
                      className="nxs-item"
                    >
                      <item.icon aria-hidden="true" />
                      <span>{item.label}</span>
                      <AlertDot count={dotFor(item.href)} />
                    </Link>
                  );
                })}
              </div>
              {/* เดิม text-primary/70 → 3.29:1 ตกเกณฑ์ AA — ใช้สีข้อความรองเต็มความทึบ */}
              {!rail && isCollapsed && groupHasActive && (
                <p className="px-3 text-[13px]" style={{ color: "var(--nx-muted)" }}>• มีหน้าที่กำลังดูอยู่ในกลุ่มนี้</p>
              )}
            </div>
          );
        })}
      </nav>

      <div className="nxs-foot">
        {(isAdmin || !isActive) && (
          <Link href="/settings" prefetch={false} data-tip="ตั้งค่า" className="nxs-item">
            <Settings aria-hidden="true" />
            <span>ตั้งค่า</span>
          </Link>
        )}
        {/* ทางลัด "IT Services" (หน้ารวมบริการ IT สำหรับติด QR — /service) เปิดแท็บใหม่เพราะเป็นหน้าสาธารณะ
            คนละบริบทกับแดชบอร์ดที่ล็อกอินอยู่ ไม่ผูกเงื่อนไข role (ผู้ใช้ขอ 2569-08-28) */}
        <a href="/service" target="_blank" rel="noopener noreferrer" data-tip="หน้าบริการ IT (สาธารณะ)" className="nxs-item">
          <QrCode aria-hidden="true" />
          <span>หน้าบริการ IT (สาธารณะ)</span>
        </a>
        {/* rail: เหลือแค่รูปโปรไฟล์ กดแล้วขยายเมนูกลับ (พฤติกรรมเดิม) */}
        <button
          type="button"
          onClick={() => setRail(false)}
          data-tip={name?.trim() || email || "โปรไฟล์"}
          aria-label={`ขยายเมนู — ${name?.trim() || email || "โปรไฟล์"}`}
          className="nxs-profrail"
        >
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt="" className="nxs-av" />
          ) : (
            <span className="nxs-av">{(name?.trim() || email || "?").charAt(0).toUpperCase()}</span>
          )}
        </button>
        <div className="nxs-profwrap">
          <ProfileMenu email={email} name={name} roleNames={roleNames} isAdmin={isAdmin} jobTitle={jobTitle} photoUrl={photoUrl} />
        </div>
      </div>

      {/* ปุ่มปิด drawer มือถือ (44px) */}
      <button onClick={() => setOpen(false)} className="nxs-close" aria-label="ปิด">
        <X size={18} aria-hidden="true" />
      </button>
    </aside>

    {/* แถบล่างมือถือ — เฉพาะจอ <md (desktop ใช้แถบข้างที่เห็นตลอดอยู่แล้ว) 4 ทางที่ใช้บ่อยที่สุด + "เมนู" เปิด drawer */}
    <nav aria-label="เมนูลัด" className="nxs-bottom no-print">
      {visibleBottomNav.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={active ? "on" : undefined}>
            <span className="relative">
              <item.icon aria-hidden="true" />
              <AlertDot count={dotFor(item.href)} />
            </span>
            {item.label}
          </Link>
        );
      })}
      <button type="button" onClick={() => setOpen(true)}>
        <Menu aria-hidden="true" />
        เมนู
      </button>
    </nav>
    </>
  );
}
