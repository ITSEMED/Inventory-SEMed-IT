import Link from "next/link";
import { ChevronRight, Inbox, Clock, UserPlus } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { loadServiceDeskOverview } from "@/lib/service-desk-overview";

export const dynamic = "force-dynamic";

/**
 * มุมมองรวมสำหรับ IT/ผู้จัดการ — สรุปนับของทั้ง 3 stream (IT ทั่วไป/HIS/CRM) ไว้ที่เดียว
 * (ตกลงกับผู้ใช้ 2569-09-05 ตอนแยก /his, /crm ออกจาก /repairs/requests เต็มรูปแบบ — คิวใครคิวมัน
 * แต่ต้องมีจุดมองภาพรวมทั้งหมดพร้อมกันได้ด้วย) **หน้านี้อ่านอย่างเดียว ไม่ใช่กระดานปฏิบัติการ**
 * กดเข้าไปทำงานจริงต้องไปที่บอร์ดของ stream นั้นโดยตรง (ลิงก์ในแต่ละการ์ด)
 */
export default async function ServiceDeskOverviewPage() {
  const stats = await loadServiceDeskOverview();

  return (
    <PageShell title="ภาพรวมงานบริการ" subtitle="สรุปคำร้องที่ยังไม่จบทั้ง 3 ประเภท — กดเข้าไปทำงานจริงที่บอร์ดของแต่ละประเภท">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <Link key={s.code} href={s.href}
            className="surface surface-interactive group relative flex flex-col gap-4 p-5 transition-colors hover:border-primary/40">
            <div className="flex items-center justify-between">
              <h2 className="font-manrope text-base font-semibold text-foreground">{s.name}</h2>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Stat icon={Inbox} label="ยังไม่จบ" value={s.open} tone="text-foreground" />
              <Stat icon={Clock} label="เกินกำหนด" value={s.overdue} tone={s.overdue > 0 ? "text-destructive" : "text-foreground"} />
              <Stat icon={UserPlus} label="ยังไม่มอบหมาย" value={s.unassigned} tone={s.unassigned > 0 ? "text-warm" : "text-foreground"} />
            </div>
          </Link>
        ))}
        {stats.length === 0 && (
          <Card className="p-8 text-center text-sm text-muted-foreground sm:col-span-2 lg:col-span-3">
            ไม่มีประเภทคำร้องที่เปิดใช้งานอยู่
          </Card>
        )}
      </div>
    </PageShell>
  );
}

function Stat({ icon: Icon, label, value, tone }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number; tone: string }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl border border-border bg-background/40 py-3">
      <Icon className={`h-3.5 w-3.5 ${tone}`} />
      <span className={`font-manrope text-lg font-bold tabular-nums ${tone}`}>{value}</span>
      <span className="text-2xs text-muted-foreground">{label}</span>
    </div>
  );
}
