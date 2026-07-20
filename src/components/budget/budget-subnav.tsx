"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Table2, Receipt, GitCompareArrows, GanttChartSquare, FileBarChart2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";

const TABS = [
  { href: "/budget", label: "แดชบอร์ด", icon: LayoutDashboard },
  { href: "/budget/planning", label: "วางแผนงบ", icon: Table2 },
  { href: "/budget/expenses", label: "เบิกจ่าย", icon: Receipt },
  { href: "/budget/compare", label: "เปรียบเทียบ", icon: GitCompareArrows },
  { href: "/budget/projects", label: "โครงการ", icon: GanttChartSquare },
  { href: "/budget/reports", label: "รายงาน", icon: FileBarChart2 },
] as const;

/** แถบย่อยของโมดูลงบประมาณ + ตัวเลือกปีงบ (พ.ศ.) — คุมด้วย query param ?y= (deep-link ได้) */
export function BudgetSubnav({ year }: { year: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const years = [year + 1, year, year - 1, year - 2, year - 3];

  function setYear(y: number) {
    const params = new URLSearchParams();
    params.set("y", String(y));
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card/60 p-1" aria-label="เมนูงบประมาณ">
        {TABS.map((t) => {
          const active = t.href === "/budget" ? pathname === "/budget" : pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={`${t.href}?y=${year}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <t.icon className="h-3.5 w-3.5" aria-hidden /> {t.label}
            </Link>
          );
        })}
      </nav>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        ปีงบ
        <Select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          aria-label="เลือกปีงบประมาณ"
          className="h-8 rounded-lg border border-border bg-card px-2 text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 [&>option]:bg-card [&>option]:text-foreground"
        >
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
      </label>
    </div>
  );
}
