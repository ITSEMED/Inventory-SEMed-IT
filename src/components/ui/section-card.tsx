import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "./card";

/**
 * การ์ดหัวข้อในหน้า — แทนสำนวน <Card className="space-y-3 p-5"><CardTitle className="text-sm">
 * ที่เขียนซ้ำอยู่ทั่วโปรเจกต์ (ในไฟล์ request-detail-panel.tsx ไฟล์เดียวมี 12 ครั้ง)
 *
 * actions = ปุ่ม/ลิงก์ชิดขวาในแถวหัวข้อ (เช่น "ดูทั้งหมด →")
 */
export function SectionCard({ title, icon, actions, children, className, contentClassName }: {
  title: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={cn("space-y-3 p-5", className)}>
      <div className="flex items-center justify-between gap-2">
        <CardTitle className="flex min-w-0 items-center gap-1.5 text-sm">
          {icon}
          <span className="truncate">{title}</span>
        </CardTitle>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      <div className={contentClassName}>{children}</div>
    </Card>
  );
}
