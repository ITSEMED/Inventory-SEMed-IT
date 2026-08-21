"use client";

import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Table2, Receipt, GitCompareArrows, GanttChartSquare, CalendarRange, FilePenLine, Upload, FileBarChart2 } from "lucide-react";
import { PageSubnav, type SubnavTab } from "@/components/layout/page-subnav";
import { Select } from "@/components/ui/select";

const TABS: readonly SubnavTab[] = [
  { href: "/budget", label: "แดชบอร์ด", icon: LayoutDashboard, exact: true },
  { href: "/budget/planning", label: "วางแผนงบ", icon: Table2 },
  { href: "/budget/expenses", label: "เบิกจ่าย", icon: Receipt },
  { href: "/budget/compare", label: "เปรียบเทียบ", icon: GitCompareArrows },
  { href: "/budget/projects", label: "โครงการ", icon: GanttChartSquare },
  { href: "/budget/projects/gantt", label: "Gantt รวม", icon: CalendarRange },
  { href: "/budget/projects/change-requests", label: "คำขอแก้ไข", icon: FilePenLine },
  { href: "/budget/projects/import", label: "นำเข้า Excel", icon: Upload },
  { href: "/budget/reports", label: "รายงาน", icon: FileBarChart2 },
];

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
    <PageSubnav tabs={TABS} ariaLabel="เมนูงบประมาณ" query={`y=${year}`}>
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
    </PageSubnav>
  );
}
