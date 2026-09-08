import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import {
  BarChart3, Building2, Coins, FileBarChart, ClipboardCheck, PackagePlus, ShieldCheck,
  Timer, TrendingDown, Store, HeartPulse, Radar, Boxes, CalendarRange, KeyRound, Target,
  GanttChartSquare, Wallet,
} from "lucide-react";
import { REPORT_SECTIONS } from "@/lib/report-hub";

export const dynamic = "force-static";

const ICONS = {
  BarChart3, Building2, Coins, FileBarChart, ClipboardCheck, PackagePlus, ShieldCheck,
  Timer, TrendingDown, Store, HeartPulse, Radar, Boxes, CalendarRange, KeyRound, Target,
  GanttChartSquare, Wallet,
} as const;

/**
 * ศูนย์รายงาน — ทางเข้าเดียวของรายงานทั้ง 15 ตัว
 *
 * เดิมรายงานกระจายอยู่ 5 กลุ่มในเมนูข้าง (กลุ่ม "รายงาน" 7 ตัว + PM 3 ตัว + Ticket 1 ตัว +
 * คลัง 2 ตัว + ภาพรวม 2 ตัว) หาไม่เจอว่าตัวไหนอยู่กลุ่มไหน — ยุบมาเป็นลิงก์เดียวในเมนูข้าง
 * แล้วแยกหมวดบนหน้านี้แทน (แพตเทิร์นเดียวกับ SYSTEM_LINKS ของหน้า /settings)
 *
 * หน้า "รายงานผู้บริหาร / ค่าเสื่อม" เดิมอยู่ที่ /reports ตรง ๆ — ย้ายไป /reports/executive
 * เพื่อให้ /reports ว่างสำหรับเป็นหน้ารวม
 */
export default function ReportsHubPage() {
  return (
    <PageShell title="ศูนย์รายงาน" subtitle="รายงานทั้งหมดของระบบ แยกตามกลุ่มผู้ใช้งาน">
      {REPORT_SECTIONS.map((section) => (
        <SectionCard key={section.title} title={section.title}>
          <p className="text-xs text-muted-foreground">{section.desc}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {section.links.map((l) => {
              const Icon = ICONS[l.icon];
              return (
                <Link key={l.href} href={l.href} className="surface surface-interactive group flex items-start gap-3 rounded-2xl p-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary dark:bg-transparent dark:bg-gradient-to-br dark:from-primary/25 dark:to-violet/5 dark:shadow-[0_0_16px_-4px_hsl(var(--primary)/0.5)]">
                    <Icon className="h-5 w-5" />
                  </div>
                  {/* min-w-0 คู่กับข้อความยาว ไม่งั้นการ์ดยืดจนกริดล้น */}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground group-hover:text-primary">{l.label}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{l.desc}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </SectionCard>
      ))}
    </PageShell>
  );
}
