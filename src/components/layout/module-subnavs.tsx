"use client";

import {
  CalendarRange, History, FileBarChart, Wrench, Cpu, MonitorCog, Monitor, Settings,
  Boxes, Building2, KeyRound, ShieldAlert, FileCheck2, DoorOpen, MapPin, HelpCircle,
  ListChecks, Link2, Store, FileSignature, Star,
} from "lucide-react";
import { PageSubnav, type SubnavTab } from "./page-subnav";

/**
 * แท็บย่อยของแต่ละโมดูล — แหล่งเดียวของ "หน้าลูกที่เข้าถึงได้จากหน้าแม่"
 *
 * ที่มา: เดิมหน้าลูกทุกหน้าถูกยกขึ้นไปเป็นลิงก์ระดับบนใน sidebar (15 กลุ่ม / 71 ลิงก์) ทั้งที่
 * มันเป็นแค่ "อีกมุมมองหนึ่ง" ของหน้าแม่ ย้ายลงมาเป็นแท็บแล้ว sidebar เหลือ 8 กลุ่ม / 28 ลิงก์
 * โดยไม่มี route ไหนหายไปเลย — และหน้าที่เดิมไม่มีในเมนูเลย (/repairs/calendar,
 * /repairs/report, /repairs/device-report, /loans/calendar, /rooms/unassigned) กลับหาเจอง่ายขึ้น
 *
 * `exact: true` บนแท็บรากเสมอ — ดูเหตุผลใน page-subnav.tsx
 * export ตัวแท็บออกไปด้วยเพื่อให้ nav-coverage.test.ts รวบ href ไปตรวจว่าไม่มีลิงก์ตาย/หน้าหาย
 */

export const LOAN_TABS: readonly SubnavTab[] = [
  { href: "/loans", label: "จัดการยืม-คืน", icon: CalendarRange, exact: true },
  { href: "/loans/calendar", label: "ปฏิทิน", icon: CalendarRange },
  { href: "/loans/history", label: "ประวัติการยืม", icon: History },
  { href: "/loans/report", label: "รายงานการยืม", icon: FileBarChart },
];

export const REPAIR_TABS: readonly SubnavTab[] = [
  { href: "/repairs", label: "งานซ่อม / เคลม", icon: Wrench, exact: true },
  { href: "/repairs/history", label: "ประวัติ", icon: History },
  { href: "/repairs/calendar", label: "ปฏิทินนัดหมาย", icon: CalendarRange },
  { href: "/repairs/report", label: "รายงานซ่อม", icon: FileBarChart },
  { href: "/repairs/device-report", label: "รายงานรายเครื่อง", icon: Monitor },
  { href: "/repairs/component-report", label: "อัพเกรด / เปลี่ยนชิ้นส่วน", icon: Cpu },
];

export const STOCK_TABS: readonly SubnavTab[] = [
  { href: "/stock", label: "คลังอุปกรณ์สิ้นเปลือง", icon: Boxes, exact: true },
  { href: "/stock/report", label: "รายงานคลัง", icon: FileBarChart },
  { href: "/stock/report/by-department", label: "เบิกรายแผนก / รายคน", icon: Building2 },
  { href: "/stock/count", label: "นับสต็อกเป็นรอบ", icon: ListChecks },
];

export const SOFTWARE_TABS: readonly SubnavTab[] = [
  { href: "/software", label: "Software Licenses (SAM)", icon: KeyRound, exact: true },
  { href: "/software/compliance", label: "Compliance Report", icon: ShieldAlert },
  { href: "/software/register", label: "ทะเบียนซอฟต์แวร์ ISO", icon: FileCheck2 },
];

export const AGENT_TABS: readonly SubnavTab[] = [
  { href: "/agent-computers", label: "ภาพรวม", icon: MonitorCog, exact: true },
  { href: "/agent-computers/devices", label: "รายการเครื่อง", icon: Monitor },
  { href: "/agent-computers/rollout", label: "ความคืบหน้าติดตั้ง", icon: ListChecks },
  { href: "/agent-computers/link", label: "ผูกเครื่อง", icon: Link2 },
  { href: "/agent-computers/changes", label: "การเปลี่ยนแปลงล่าสุด", icon: History },
  { href: "/agent-computers/settings", label: "Blacklist / EDR Settings", icon: Settings },
];

export const ROOM_TABS: readonly SubnavTab[] = [
  { href: "/rooms", label: "อุปกรณ์ตามห้อง", icon: DoorOpen, exact: true },
  { href: "/rooms/unassigned", label: "ยังไม่ระบุห้อง", icon: HelpCircle },
  { href: "/sites/map", label: "แผนที่ทรัพย์สิน", icon: MapPin },
];

export const TODAY_TABS: readonly SubnavTab[] = [
  { href: "/today", label: "งานประจำวัน", icon: ListChecks, exact: true },
  { href: "/today/calendar", label: "ปฏิทิน", icon: CalendarRange },
];

// ยกเครื่องโมดูล vendor/contract 2569-09-23 — /vendors (ผู้ให้บริการ) กับ /contracts (ทะเบียนสัญญา
// ทั้งองค์กร) แยกเป็นคนละหน้าแล้ว ใช้ subnav ร่วมกันนี้ตัวเดียว /reports/vendors (คะแนนร้านซ่อม) ก็อยู่
// ในกลุ่มเดียวกัน — หน้านั้นจงใจไม่ใช้ PageShell (ซ่อนหัวเรื่องตอนพิมพ์) จึงไม่ได้ใส่ VendorSubnav ให้
export const VENDOR_TABS: readonly SubnavTab[] = [
  { href: "/vendors", label: "ผู้ให้บริการ", icon: Store, exact: true },
  { href: "/contracts", label: "สัญญา", icon: FileSignature },
  { href: "/reports/vendors", label: "คะแนนร้านซ่อม", icon: Star },
];

export const ACCESS_TABS: readonly SubnavTab[] = [
  { href: "/access-requests", label: "รายการทั้งหมด", icon: KeyRound, exact: true },
  { href: "/access-requests/queue", label: "รอฉันอนุมัติ", icon: ShieldAlert },
  { href: "/access-requests/new", label: "สร้างคำขอ", icon: FileCheck2 },
  // เพิ่ม 2569-08-28 — เดิมไม่มีทางกระโดดจากคิวอนุมัติงานประจำวันไปหน้า audit เลย ต้องพิมพ์ URL เอง
  { href: "/reports/access-requests", label: "ตรวจสอบ (Audit)", icon: FileBarChart },
];

/** ทุกชุดแท็บ — ให้เทสต์ nav-coverage รวบ href ได้จากจุดเดียว */
export const ALL_MODULE_TABS = [
  LOAN_TABS, REPAIR_TABS, STOCK_TABS, SOFTWARE_TABS, AGENT_TABS, ROOM_TABS, TODAY_TABS, ACCESS_TABS,
  VENDOR_TABS,
] as const;

export const LoanSubnav = () => <PageSubnav tabs={LOAN_TABS} ariaLabel="เมนูยืม-คืนอุปกรณ์" />;
export const RepairSubnav = () => <PageSubnav tabs={REPAIR_TABS} ariaLabel="เมนูงานซ่อม" />;
export const StockSubnav = () => <PageSubnav tabs={STOCK_TABS} ariaLabel="เมนูคลังสิ้นเปลือง" />;
export const SoftwareSubnav = () => <PageSubnav tabs={SOFTWARE_TABS} ariaLabel="เมนูซอฟต์แวร์" />;
export const AgentSubnav = () => <PageSubnav tabs={AGENT_TABS} ariaLabel="เมนู Agent เก็บข้อมูลเครื่อง" />;
export const RoomSubnav = () => <PageSubnav tabs={ROOM_TABS} ariaLabel="เมนูอุปกรณ์ตามห้อง" />;
export const TodaySubnav = () => <PageSubnav tabs={TODAY_TABS} ariaLabel="เมนูงานประจำวัน" />;
export const AccessSubnav = () => <PageSubnav tabs={ACCESS_TABS} ariaLabel="เมนูคำขอสิทธิ์ใช้งานระบบ" />;
export const VendorSubnav = () => <PageSubnav tabs={VENDOR_TABS} ariaLabel="เมนูผู้ให้บริการและสัญญา" />;
