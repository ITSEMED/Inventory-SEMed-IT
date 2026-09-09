import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * แถบสลับแท็บของหน้านี้ — เจตนาใช้ <Link> ธรรมดาแทน <PageSubnav> เพราะ PageSubnav เทียบ active
 * จาก pathname (คนละ route) ในขณะที่ 2 แท็บนี้เป็น "?tab=" บน route เดียวกัน ต้องคงพารามิเตอร์อื่น
 * (period/from/to) ไว้ทุกครั้งที่สลับแท็บ ไม่งั้นสลับแท็บแล้วตัวกรองช่วงเวลาหาย
 */
export function OverviewTabs({ tab, query }: { tab: "overview" | "requests"; query: string }) {
  const tabs: { key: "overview" | "requests"; label: string }[] = [
    { key: "overview", label: "ภาพรวม" },
    { key: "requests", label: "คำร้องทั้งหมด" },
  ];
  return (
    <div className="flex items-center gap-1 rounded-xl border border-border bg-card/50 p-1" role="tablist" aria-label="มุมมองของหน้า">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={`/service-desk-overview?tab=${t.key}${query}`}
          role="tab"
          aria-selected={tab === t.key}
          className={cn(
            "flex min-h-11 items-center rounded-lg px-4 text-sm font-medium transition-colors sm:min-h-9",
            tab === t.key ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
