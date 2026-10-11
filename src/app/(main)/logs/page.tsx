export const dynamic = "force-dynamic";

import type { AuditAction, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getOperator } from "@/lib/actions/_session";
import { getNameMap } from "@/lib/user-names.server";
import { todayISOInThailand } from "@/lib/utils";
import { LogsView, type LogRow } from "@/components/logs/logs-view";
import { LOGIN_FAIL_ENTITY, type LogActionFilter } from "@/lib/logs-filter";

const WINDOW_CHOICES = [1, 3, 6, 12, 24];
const ACTION_KEYS: LogActionFilter[] = ["create", "update", "delete", "view", "login"];
const ROW_CAP = 2000; // ดึงแถวล่าสุดสูงสุดเท่านี้ (กัน payload 50k) · ยอดนับใช้ count จริงทั้งช่วง

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ months?: string; action?: string; entity?: string; by?: string }> }) {
  const sp = await searchParams;
  const monthsBack = WINDOW_CHOICES.includes(Number(sp.months)) ? Number(sp.months) : 3;
  const action: LogActionFilter = ACTION_KEYS.includes(sp.action as LogActionFilter) ? (sp.action as LogActionFilter) : "all";
  // ตัวกรอง "ประเภท" มาจาก deep-link ได้ (เช่น /logs?entity=budget_project* จากโมดูลงบประมาณ ท้ายด้วย * = ขึ้นต้นด้วย)
  const entity = sp.entity ?? "all";
  const by = sp.by ?? "all";
  const op = await getOperator();
  if (!op.isSystemAdmin) {
    return (
      <PageShell title="บันทึกการใช้งาน (Log)" subtitle="ประวัติการกระทำทั้งหมดบนระบบ">
        <p className="text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้นที่ดูบันทึกการใช้งานได้</p>
      </PageShell>
    );
  }

  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - monthsBack);
  const windowWhere: Prisma.AuditLogWhereInput = { createdAt: { gte: cutoff } };
  // ประเภทและผู้ใช้กรองที่ฐานข้อมูล — ยอดบนชิ้นสรุปจึงตรงกับสิ่งที่แสดง
  const scope: Prisma.AuditLogWhereInput[] = [windowWhere];
  if (entity !== "all") scope.push(entity.endsWith("*") ? { entity: { startsWith: entity.slice(0, -1) } } : { entity });
  if (by !== "all") scope.push({ byEmail: by });
  // "เข้าสู่ระบบไม่สำเร็จ" เก็บเป็น entity login_fail (action view) — แยกออกจาก "เปิดดูความลับ" ทั้งยอดนับและแถว
  const actionWhere: Prisma.AuditLogWhereInput =
    action === "all" ? {}
    : action === "login" ? { entity: LOGIN_FAIL_ENTITY }
    : action === "view" ? { action: "view", NOT: { entity: LOGIN_FAIL_ENTITY } }
    : { action: action as AuditAction };

  const [countRows, loginCount, entityRows, byRows, logs] = await Promise.all([
    prisma.auditLog.groupBy({ by: ["action"], where: { AND: scope }, _count: { _all: true } }),
    prisma.auditLog.count({ where: { AND: [...scope, { entity: LOGIN_FAIL_ENTITY, action: "view" }] } }),
    // ตัวเลือกของช่องกรอง — ทุกค่าที่มีในช่วงเวลา ไม่ใช่เฉพาะที่ติดมากับแถวที่แสดง
    prisma.auditLog.groupBy({ by: ["entity"], where: windowWhere }),
    prisma.auditLog.groupBy({ by: ["byEmail"], where: windowWhere }),
    prisma.auditLog.findMany({ where: { AND: [...scope, actionWhere] }, orderBy: { createdAt: "desc" }, take: ROW_CAP }),
  ]);
  const rows: LogRow[] = logs.map((l) => ({
    id: l.id, entity: l.entity, entityId: l.entityId, entityRef: l.entityRef,
    action: l.action, summary: l.summary, byEmail: l.byEmail, createdAt: l.createdAt.toISOString(),
  }));

  const n = (a: string) => countRows.find((c) => c.action === a)?._count._all ?? 0;
  const counts: Record<LogActionFilter, number> = {
    all: countRows.reduce((s, c) => s + c._count._all, 0),
    create: n("create"), update: n("update"), delete: n("delete"),
    view: Math.max(0, n("view") - loginCount), login: loginCount,
  };
  const emails = byRows.map((r) => r.byEmail).filter((e): e is string => !!e);
  const nameMap = await getNameMap(emails);
  const byOptions = emails.map((email) => ({ email, name: nameMap[email] ?? email })).sort((a, b) => a.name.localeCompare(b.name, "th"));

  return (
    <PageShell title="บันทึกการใช้งาน (Log)" subtitle={`ย้อนหลัง ${monthsBack} เดือน · ${counts[action].toLocaleString("th-TH")} รายการ`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LogsView logs={rows} todayIso={todayISOInThailand()} monthsBack={monthsBack} action={action} entity={entity} by={by}
            entityOptions={entityRows.map((e) => e.entity)} byOptions={byOptions} counts={counts} truncatedAt={rows.length >= ROW_CAP ? ROW_CAP : 0} />
        </div>
      </div>
    </PageShell>
  );
}
