import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * สถานะ "ไม่มีข้อมูล / ค้นไม่เจอ" — เดิมเขียนมือกระจัดกระจาย
 * (บางที่ <p className="p-10 text-center text-sm text-muted-foreground"> บางที่กล่องเส้นประ)
 *
 * ต้องบอกด้วยว่า "ทำอะไรต่อได้" ไม่ใช่แค่บอกว่าว่าง — ดู DESIGN.md ข้อ 6 (ห้ามมีทางตัน)
 */
export function EmptyState({ icon, title, description, action, className }: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    // nx-empty: ใต้ .nasx หน้าตาเปลี่ยนเป็นธีม nx (กฎใน styles/nx-theme.css)
    <div className={cn("nx-empty flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center", className)}>
      {icon && <div className="text-muted-foreground" aria-hidden>{icon}</div>}
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}
