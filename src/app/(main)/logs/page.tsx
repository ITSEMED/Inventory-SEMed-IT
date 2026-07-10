export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getOperator } from "@/lib/actions/_session";
import { LogsView, type LogRow } from "@/components/logs/logs-view";

export default async function LogsPage() {
  const op = await getOperator();
  if (op.role !== "admin") {
    return (
      <div className="flex flex-col">
        <TopBar title="บันทึกการใช้งาน (Log)" subtitle="ประวัติการกระทำทั้งหมดบนระบบ" />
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

  return (
    <div className="flex flex-col">
      <TopBar title="บันทึกการใช้งาน (Log)" subtitle={`ประวัติการกระทำทั้งหมดบนระบบ · ${rows.length} รายการล่าสุด`} />
      <div className="flex-1 p-6">
        <LogsView logs={rows} />
      </div>
    </div>
  );
}
