import Link from "next/link";
import { Target } from "lucide-react";
import { KpiStatusDonut } from "@/components/kpi/lazy-charts";
import { KpiStatusBadge } from "@/components/kpi/kpi-status";
import type { KpiMonthCard as KpiMonthCardData } from "@/lib/kpi/dashboard-summary";

/**
 * การ์ด "KPI เดือนนี้" บนหน้าแรก — โชว์เสมอไม่ว่าจะมีปัญหาหรือไม่ (ต่างจากของเดิมที่เป็นแค่แถวเดียวใน
 * ลิสต์ "ต้องดำเนินการ" ที่โผล่เฉพาะตอนมีปัญหา ทำให้ไม่เคยเห็นภาพตอนทุกอย่างผ่านครบ) แต่ละแถวปัญหา
 * กดแล้วพาไปหน้าตัวชี้วัดนั้นตรงๆ ไม่ใช่หน้ารวม `/kpi` เฉยๆ — ตกลงกับผู้ใช้ผ่าน `/grilling` 2569-09-05
 */
export function KpiMonthCard({ data, year }: { data: KpiMonthCardData; year: number }) {
  const { summary, problems } = data;
  return (
    <div className="surface relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-[12%] top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />

      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">KPI เดือนนี้</h2>
          <p className="text-xs tracking-tight text-muted-foreground">
            ผ่าน {summary.pass} · ไม่ผ่าน {summary.fail} · ยังไม่กรอก {summary.empty}
          </p>
        </div>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
          <Target className="h-3.5 w-3.5 text-primary" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
        <KpiStatusDonut pass={summary.pass} fail={summary.fail} empty={summary.empty} />

        <div className="space-y-2">
          {problems.length === 0 ? (
            <p className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5 text-xs font-medium tracking-tight text-primary">
              ทุกตัวชี้วัดเดือนนี้ผ่านเกณฑ์ครบ 🎉
            </p>
          ) : (
            problems.map((p) => (
              <Link
                key={p.metricKey}
                href={`/kpi/${p.metricKey}?year=${year}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/40 px-3 py-2 transition-colors duration-200 hover:border-primary/30 hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span className="min-w-0 truncate text-xs font-medium tracking-tight text-foreground">{p.metricName}</span>
                <KpiStatusBadge status={p.status} className="shrink-0" />
              </Link>
            ))
          )}
          <Link
            href="/kpi"
            className="block w-full rounded-lg pt-1 text-center text-xs font-medium tracking-tight text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            ดูภาพรวมทั้งหมด →
          </Link>
        </div>
      </div>
    </div>
  );
}
