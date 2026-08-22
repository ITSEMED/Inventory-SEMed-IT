"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Cpu, Monitor, Keyboard, Package, Zap, Printer,
  Phone, Smartphone, Tablet,
  Network, Wifi, Tv2, Camera, ShieldCheck, Barcode,
} from "lucide-react";
import { ASSET_CATEGORY_ROUTES } from "@/lib/asset-category-routes";
import { cn } from "@/lib/utils";

/**
 * ทะเบียนอุปกรณ์ 14 หมวด — เดิมกินที่ 3 กลุ่ม (14 ลิงก์) ในเมนูข้าง ทั้งที่ทุกหน้าเป็น
 * <AssetListTable> ตัวเดียวกันแค่เปลี่ยน categoryCode ย้ายมาเป็นแถวชิปบนหน้าแทน
 * เมนูข้างเหลือรายการเดียว ("ทะเบียนอุปกรณ์") แต่ route ทั้ง 14 ยังอยู่ครบเหมือนเดิม
 *
 * href มาจาก ASSET_CATEGORY_ROUTES เสมอ (แหล่งเดียว ใช้ร่วมกับ breadcrumb) — ห้ามเขียน path ซ้ำที่นี่
 *
 * ไม่มีตัวเลขจำนวนกำกับชิปโดยตั้งใจ: เมนูเดิมโชว์เลข hard-code จาก CLAUDE.md (219, 91, …) ซึ่งไม่ใช่
 * ยอดจริงในฐานข้อมูล — จำนวนจริงอยู่ในหัวเรื่องของแต่ละหน้า (`ทั้งหมด N เครื่อง`) ซึ่งนับสดจาก DB
 */
const CATEGORIES = [
  { code: "01", label: "คอมพิวเตอร์", icon: Cpu, group: "อุปกรณ์หลัก" },
  { code: "02", label: "จอมอนิเตอร์", icon: Monitor, group: "อุปกรณ์หลัก" },
  { code: "03", label: "คีย์บอร์ด/เมาส์", icon: Keyboard, group: "อุปกรณ์หลัก" },
  { code: "04", label: "อุปกรณ์เสริม", icon: Package, group: "อุปกรณ์หลัก" },
  { code: "05", label: "เครื่องสำรองไฟ", icon: Zap, group: "อุปกรณ์หลัก" },
  { code: "14", label: "เครื่องพิมพ์", icon: Printer, group: "อุปกรณ์หลัก" },
  { code: "06", label: "โทรศัพท์ตั้งโต๊ะ", icon: Phone, group: "สื่อสาร" },
  { code: "09", label: "โทรศัพท์มือถือ", icon: Smartphone, group: "สื่อสาร" },
  { code: "07", label: "แท็บเล็ต", icon: Tablet, group: "สื่อสาร" },
  { code: "13", label: "อุปกรณ์เครือข่าย", icon: Network, group: "โครงสร้างพื้นฐาน" },
  { code: "11", label: "Access Point", icon: Wifi, group: "โครงสร้างพื้นฐาน" },
  { code: "08", label: "โทรทัศน์", icon: Tv2, group: "โครงสร้างพื้นฐาน" },
  { code: "12", label: "กล้องวงจรปิด", icon: Camera, group: "โครงสร้างพื้นฐาน" },
  { code: "10", label: "ระบบเข้าออก", icon: ShieldCheck, group: "โครงสร้างพื้นฐาน" },
] as const;

const GROUPS = ["อุปกรณ์หลัก", "สื่อสาร", "โครงสร้างพื้นฐาน"] as const;

/** ทุก href ของแถบนี้ — ให้ nav-coverage.test.ts รวบไปตรวจว่าไม่มีลิงก์ตาย */
export const ASSET_CATEGORY_NAV_HREFS = [...CATEGORIES.map((c) => ASSET_CATEGORY_ROUTES[c.code]), "/assets/labels"];

export function AssetCategoryNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="หมวดอุปกรณ์"
      className="flex flex-col gap-2 rounded-xl border border-border bg-card/60 p-2 md:flex-row md:flex-wrap md:items-center md:gap-x-4"
    >
      {GROUPS.map((group) => (
        // min-w-0 คู่กับแถวที่เลื่อนได้ — ไม่งั้น flex item ดัน container จนล้นแนวนอนบนจอ 375px
        <div key={group} className="flex min-w-0 items-center gap-2">
          {/* กล่องมีเส้นขอบ+พื้นหลัง ต่างจากชิปลิงก์ (ไม่มีเส้นขอบ) โดยตั้งใจ — กันสับสนว่าเป็นแค่
              ข้อความ/ปุ่มอีกอันในแถวเดียวกัน (critique 2569-08-22: แยกหัวข้อกลุ่มกับชิปไม่ออก) */}
          <span className="shrink-0 rounded-md border border-border/70 bg-muted/40 px-1.5 py-0.5 text-2xs font-semibold uppercase tracking-[0.08em] text-foreground/80">
            {group}
          </span>
          {/* tabIndex เพราะแถวนี้เลื่อนแนวนอนได้เอง (overflow-x-auto) — axe "scrollable-region-focusable"
              ต้องกดคีย์บอร์ดเลื่อนได้ ไม่ใช่ต้องใช้เมาส์/นิ้วเท่านั้น scroll-fade-x คือขอบจางบอกว่า
              เลื่อนได้ (audit 2569-08-22 พบว่าแถวนี้ตัดโค้งจนดูเหมือนชิปสุดท้ายหายไปเฉยๆ ไม่มีคำใบ้เลย) */}
          <div
            className="flex min-w-0 items-center gap-1 overflow-x-auto scroll-fade-x"
            tabIndex={0}
            aria-label={`หมวด${group} — เลื่อนดูเพิ่มได้`}
          >
            {CATEGORIES.filter((c) => c.group === group).map((c) => {
              const href = ASSET_CATEGORY_ROUTES[c.code];
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={c.code}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <c.icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="whitespace-nowrap">{c.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
      {/* พิมพ์ป้าย Barcode เดิมเป็นลิงก์ระดับบนในเมนูข้าง — เป็นเครื่องมือของทะเบียนอุปกรณ์
          ย้ายมาอยู่ท้ายแถบนี้ ใกล้กับตารางที่เลือกเครื่องมาพิมพ์จริง ๆ */}
      <Link
        href="/assets/labels"
        className="ml-auto flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <Barcode className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="whitespace-nowrap">พิมพ์ป้าย Barcode</span>
      </Link>
    </nav>
  );
}
