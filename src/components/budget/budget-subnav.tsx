"use client";

import Link from "@/components/ui/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Table2, RefreshCcw, Receipt, ClipboardCheck, CalendarDays, GitCompareArrows, GanttChartSquare, CalendarRange, FilePenLine, Upload, FileBarChart2, History } from "lucide-react";
import { PageSubnav, type SubnavTab } from "@/components/layout/page-subnav";
import { Select } from "@/components/ui/select";

const TABS: readonly SubnavTab[] = [
  { href: "/budget", label: "แดชบอร์ด", icon: LayoutDashboard, exact: true },
  { href: "/budget/planning", label: "วางแผนงบ", icon: Table2 },
  { href: "/budget/replacement", label: "วางแผนเปลี่ยนเครื่อง", icon: RefreshCcw },
  { href: "/budget/expenses", label: "เบิกจ่าย", icon: Receipt },
  { href: "/budget/purchase-reqs", label: "ทะเบียน PR", icon: ClipboardCheck },
  { href: "/budget/general-spend", label: "ใช้จ่ายรายเดือน", icon: CalendarDays },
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
      <div className="flex items-center gap-3">
        {/* ลิงก์ตรงไป /logs กรองแบบ prefix "budget_project*" (ท้ายด้วย * = LogsView จับคู่แบบ startsWith)
            ครอบทั้งตัวโครงการเอง + กิจกรรม/ผลงานรายสัปดาห์/ปัญหา/คำขอแก้ไข (คนละ entity string กัน
            แต่ทุกตัวขึ้นต้นด้วย "budget_project" — ต่างจาก budget_line/budget_plan ที่ไม่ตรง prefix นี้)
            ไม่ได้อยู่ใน TABS เพราะ query={`y=${year}`} ของแท็บอื่นทั้งหมดจะไปทับพารามิเตอร์ entity ถ้าใส่ในนั้น
            (เฉพาะแอดมินเท่านั้นที่เห็นข้อมูลจริง — คนอื่นกดแล้วเจอข้อความ "เฉพาะผู้ดูแลระบบ" ตามหน้า /logs) */}
        <Link
          href="/logs?entity=budget_project*&months=12"
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0"
        >
          <History className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="whitespace-nowrap">Audit Log</span>
        </Link>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          ปีงบ
          <Select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="เลือกปีงบประมาณ"
            className="h-11 rounded-lg border border-border bg-card px-2 text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:h-8 [&>option]:bg-card [&>option]:text-foreground"
          >
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </label>
      </div>
    </PageSubnav>
  );
}
