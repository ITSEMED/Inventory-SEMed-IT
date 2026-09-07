import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TopBar } from "./topbar";

/**
 * เปลือกมาตรฐานของหน้าใน (main) — TopBar + กรอบเนื้อหา
 *
 * โครงนี้เดิมถูกเขียนซ้ำเองในเกือบทุกหน้า (~29 กลุ่ม route) และค่า padding/ระยะห่าง
 * เพี้ยนกันไปทีละหน้า (บางหน้า p-6 บางหน้า space-y-4 p-6 บางหน้าไม่มีเลย)
 * ดู DESIGN.md ข้อ 4 สำหรับระยะมาตรฐาน
 */
export function PageShell({ title, subtitle, subnav, children, className, printOwnHeader }: {
  title: string;
  subtitle?: string;
  /**
   * แถบแท็บย่อยของโมดูล (<PageSubnav>) — วางไว้เหนือเนื้อหาเสมอเพื่อให้ตำแหน่ง/ระยะห่างตรงกันทุกหน้า
   * ห้ามให้แต่ละหน้าวางเองแบบอิสระ ไม่งั้นระยะห่างเพี้ยนกันไปทีละหน้าเหมือนที่เคยเกิดกับ padding
   */
  subnav?: ReactNode;
  children: ReactNode;
  /** เผื่อหน้าที่ต้องคุมพื้นที่เนื้อหาเอง (เช่น แผนผังที่ต้องเต็มจอ) */
  className?: string;
  /** ส่งต่อให้ <TopBar> — ตั้ง true เฉพาะหน้าที่วาดหัวรายงาน .print-only ของตัวเองแล้ว (ดู topbar.tsx) */
  printOwnHeader?: boolean;
}) {
  return (
    <div className="flex flex-col">
      <TopBar title={title} subtitle={subtitle} printOwnHeader={printOwnHeader} />
      {/* p-4 บนมือถือ (24px ที่ root 17px กินพื้นที่จอ 375px ไปเกือบ 13% ทั้งสองข้างรวมกัน) md: กลับไป p-6 เดิม */}
      <div className={cn("flex-1 space-y-4 p-4 md:p-6", className)}>
        {subnav}
        {children}
      </div>
    </div>
  );
}
