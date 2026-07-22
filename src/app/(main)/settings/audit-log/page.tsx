export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getOperator } from "@/lib/actions/_session";
import { MovementsView, type MovEntry } from "@/components/movements/movements-view";

const ACTION_TH: Record<string, string> = { create: "เพิ่ม", update: "แก้ไข", delete: "ลบ", view: "เปิดดู" };

export default async function AuditLogPage() {
  const op = await getOperator();
  if (op.role !== "admin") {
    return (
      <div className="flex flex-col">
        <TopBar title="บันทึกระบบ (Audit Log)" subtitle="ประวัติการเปลี่ยนแปลงทั้งระบบ" />
        <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
        <div className="flex-1 p-6"><p className="text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้น</p></div>
      </div>
    );
  }

  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 500 });

  const entries: MovEntry[] = logs.map((l): MovEntry => ({
    key: `l${l.id}`,
    ts: l.createdAt.toISOString(),
    group: "audit",
    type: `${ACTION_TH[l.action] ?? l.action} · ${l.entity}`,
    title: l.summary ?? l.entityRef ?? l.entity,
    href: "#",
    detail: l.entityRef ?? "",
    documentNo: null,
    who: l.byEmail,
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="บันทึกระบบ (Audit Log)" subtitle="ใครทำอะไรในระบบบ้าง (เพิ่ม/แก้ไข/ลบ) — แยกจากประวัติเบิก-จ่าย · 500 รายการล่าสุด" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <MovementsView entries={entries} hideTabs />
      </div>
    </div>
  );
}
