export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { Card } from "@/components/ui/card";
import { getOperator } from "@/lib/actions/_session";
import { LogsView, type LogRow } from "@/components/logs/logs-view";
import { Activity, Plus, Pencil, Trash2, Eye } from "lucide-react";

export default async function LogsPage() {
  const op = await getOperator();
  if (op.role !== "admin") {
    return (
      <div className="flex flex-col">
        <TopBar title="บันทึกการใช้งาน (Log)" subtitle="ประวัติการกระทำทั้งหมดบนระบบ" />
        <div className="px-6 pt-4"><BackButton fallback="/settings" label="กลับหน้าตั้งค่า" /></div>
        <div className="flex-1 p-6">
          <p className="text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้นที่ดูบันทึกการใช้งานได้</p>
        </div>
      </div>
    );
  }

  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 1000 });
  const rows: LogRow[] = logs.map((l) => ({
    id: l.id, entity: l.entity, entityId: l.entityId, entityRef: l.entityRef,
    action: l.action, summary: l.summary, byEmail: l.byEmail, createdAt: l.createdAt.toISOString(),
  }));

  const count = (a: string) => rows.filter((r) => r.action === a).length;
  const stats = [
    { label: "ทั้งหมด", value: rows.length, icon: Activity, cls: "text-primary bg-primary/10 border-primary/25" },
    { label: "เพิ่ม", value: count("create"), icon: Plus, cls: "text-emerald-500 bg-emerald-500/10 border-emerald-500/25" },
    { label: "แก้ไข", value: count("update"), icon: Pencil, cls: "text-amber-500 bg-amber-500/10 border-amber-500/25" },
    { label: "ลบ", value: count("delete"), icon: Trash2, cls: "text-red-500 bg-red-500/10 border-red-500/25" },
    { label: "เปิดดูความลับ", value: count("view"), icon: Eye, cls: "text-violet-500 bg-violet-500/10 border-violet-500/25" },
  ];

  return (
    <div className="flex flex-col">
      <TopBar title="บันทึกการใช้งาน (Log)" subtitle={`ประวัติการกระทำทั้งหมดบนระบบ · ${rows.length} รายการล่าสุด`} />
      <div className="px-6 pt-4"><BackButton fallback="/settings" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <Card key={s.label} className="surface-interactive flex items-center gap-3 p-5">
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${s.cls}`}>
                <s.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{s.label}</p>
                <p className="font-manrope text-xl font-bold tracking-tight text-foreground tabular-nums">{s.value.toLocaleString("th-TH")}</p>
              </div>
            </Card>
          ))}
        </div>
        <LogsView logs={rows} nowMs={Date.now()} />
      </div>
    </div>
  );
}
