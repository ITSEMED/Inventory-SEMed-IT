import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { ChevronLeft } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-settings-data.css";

/**
 * ชิ้นส่วนกลางของหน้าจัดการข้อมูล 5 หน้า (ถังขยะ · API Key · นำเข้า/ส่งออก · พื้นที่จัดเก็บ · สำรองข้อมูล) — ธีม nx, ตัวย่อ nxdm-
 * แบบที่อนุมัติ 2569-10-11: docs/mockups/settings-data-nx-minimal.html (A) และ -b.html (B) ผสมรายหน้า
 */

/** โครงหน้า: หัวเรื่อง + ปุ่มของหน้า + ปุ่มกลับ — ต้องอยู่ใต้ .nasx ของ page.tsx */
export function DataPage({ title, sub, actions, children, className, back }: {
  title: string; sub: string; actions?: ReactNode; children: ReactNode;
  /** คลาสเพิ่มของกลุ่มหน้า เช่น nxac */ className?: string;
  /** ปลายทางของปุ่มกลับ สำหรับหน้าย่อยที่ไม่ได้กลับไปหน้าตั้งค่าตรง ๆ (เช่น หน้าของสาขา → รายการสาขา) · null = ไม่มีปุ่มกลับ (หน้าที่มีแถบแท็บของหมวดอยู่แล้ว) */
  back?: { href: string; label: string } | null;
}) {
  return (
    <div className={`nxr nxrp nxdm${className ? ` ${className}` : ""}`}>
      <div className="nxr-wrap">
        <div className="nxrp-title">
          <div>
            <h1>{title}</h1>
            <p>{sub}</p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {actions}
            {back !== null && <Link className="nxr-btn" href={back?.href ?? "/settings?tab=system"}><ChevronLeft aria-hidden="true" />{back?.label ?? "ตั้งค่า"}</Link>}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

/** ป้ายสถานะ: จุดสี + ข้อความเสมอ (สีอย่างเดียวไม่พอ) */
export function Tag({ tone, children }: { tone?: "ok" | "warn" | "bad" | "info"; children: ReactNode }) {
  return <span className={`nxdm-tag${tone ? ` ${tone}` : ""}`}><i />{children}</span>;
}

/** ขนาดไฟล์อ่านง่าย — ใช้ร่วมกันทั้งหน้าพื้นที่จัดเก็บและสำรองข้อมูล */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "-";
  if (bytes <= 0) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : i === 1 ? 0 : 1)} ${u[i]}`;
}
