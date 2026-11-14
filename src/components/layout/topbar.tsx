import Link from "@/components/ui/link";
import { ScanLine } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { GlobalSearch } from "./global-search";
import { AlertBell } from "./alert-bell";

interface TopBarProps {
  title: string;
  subtitle?: string;
}

/**
 * หัวหน้าของทุกหน้าใน (main) — ธีม nx (styles/nx-shell.css · ADR 0025)
 * มือถือ: พื้นทึบ ไม่ใช้ backdrop-blur (blur บนแถบ sticky ต้องวาดใหม่ทุกเฟรมตอนเลื่อน) · เงาโผล่เมื่อเลื่อนด้วย CSS ล้วน
 */
export function TopBar({ title, subtitle }: TopBarProps) {
  return (
    <header className="nxs-top">
      {/* มือถือ: ชื่อหน้าตัดเหลือ "D…" เพราะปุ่มขวากินที่หมด — ให้ชื่อกินพื้นที่ที่เหลือ (flex-1) ซ่อนคำบรรยายรอง
          แล้วปล่อยให้ชื่อขึ้นได้ 2 บรรทัดแทนการตัดทิ้ง · pl 52px เว้นให้ปุ่มแฮมเบอร์เกอร์ลอยซ้ายบน (44px) */}
      <div className="nxs-ttl pl-[3.25rem] md:pl-0">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>

      {/* no-print: ปุ่มทั้งแถบนี้เป็น chrome ของแอปล้วน ไม่มีความหมายบนกระดาษ — ตั้งใจไม่ใส่ที่ <header> ทั้งก้อน
          เพราะชื่อหน้า (h1) ควรพิมพ์ติดไปด้วยสำหรับหน้าที่ไม่มีหัวรายงานของตัวเอง */}
      <div className="nxs-act no-print">
        <GlobalSearch />

        {/* มือถือซ่อน — แถบล่างมีเมนู "สแกน" อยู่แล้ว ปุ่มนี้กินที่จากชื่อหน้า (ผู้ใช้แจ้ง 2569-08-30) */}
        <Link href="/scan" className="nxs-btn nxs-scan" title="สแกนบาร์โค้ด" aria-label="สแกนบาร์โค้ด">
          <ScanLine aria-hidden="true" /> <span>สแกน</span>
        </Link>

        <ThemeToggle />
        <AlertBell />

        {/* ป้าย "IT" ตกแต่งล้วน (ไม่ใช่ปุ่ม) — มือถือซ่อนไว้ */}
        <span className="nxs-ico nxs-it" aria-hidden="true">IT</span>
      </div>
    </header>
  );
}
