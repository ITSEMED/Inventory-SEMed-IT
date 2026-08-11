"use client";

import { cn } from "@/lib/utils";

export type LoanStatusTab = "requested" | "approved" | "picked_up";

const TAB_LABEL: Record<LoanStatusTab, string> = {
  requested: "รออนุมัติ", approved: "รอมารับ", picked_up: "กำลังยืม",
};

/** แท็บกรองตามสถานะ — client-side useState ล้วน ไม่ sync URL ตามแพตเทิร์นเดียวกับ RepairDetailTabs ที่ใช้ทั่วแอปแล้ว */
export function LoanStatusTabs({ active, counts, onChange }: {
  active: LoanStatusTab; counts: Record<LoanStatusTab, number>; onChange: (tab: LoanStatusTab) => void;
}) {
  const tabs: LoanStatusTab[] = ["requested", "approved", "picked_up"];
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => {
        // ตัวเลขนับต้องเด่นพอที่จะสังเกตเห็นแม้แท็บนั้นไม่ได้เปิดอยู่ — เดิมเป็นสีเทาจางเท่ากันหมด
        // ทำให้คำร้องใหม่ที่ตกอยู่ในแท็บอื่น (default เปิดที่ "รออนุมัติ") มองข้ามได้ง่าย
        const hasPending = counts[t] > 0;
        return (
          <button
            key={t}
            role="tab"
            aria-selected={active === t}
            onClick={() => onChange(t)}
            className={cn(
              "relative shrink-0 px-3.5 py-2.5 text-xs font-medium transition-colors",
              active === t ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {TAB_LABEL[t]}
            <span className={cn(
              "ml-1.5 rounded-full px-1.5 py-0.5 text-2xs font-semibold tabular-nums",
              hasPending ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
            )}>
              {counts[t]}
            </span>
            {active === t && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />}
          </button>
        );
      })}
    </div>
  );
}
