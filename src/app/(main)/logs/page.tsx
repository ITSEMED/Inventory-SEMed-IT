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
import { headers } from "next/headers";
import { getClientIp } from "@/lib/client-ip";
import { assetScope, deviceFilterOptions, loadAssetBriefs, loadOfficeIps, visitorOf, visitorScope, visitorSummary } from "@/lib/logs-devices.server";
import { LOGIN_FAIL_ENTITY, parseLogRange, logRangeBounds, logRangeLabel, type LogActionFilter } from "@/lib/logs-filter";

const ACTION_KEYS: LogActionFilter[] = ["create", "update", "delete", "view", "login"];
const ROW_CAP = 2000; // ดึงแถวล่าสุดสูงสุดเท่านี้ (กัน payload 50k) · ยอดนับใช้ count จริงทั้งช่วง

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; months?: string; action?: string; entity?: string; by?: string; q?: string; cat?: string; site?: string; dev?: string }> }) {
  const sp = await searchParams;
  const todayIso = todayISOInThailand();
  // ช่วงเวลาชุดเดียว (แบบ A) — ?months= ของลิงก์เก่า (เช่น จากเมนูงบประมาณ) แปลงเป็นช่วงที่ใกล้ที่สุด
  const range = parseLogRange(sp);
  const { gte, lt } = logRangeBounds(range, todayIso, new Date());
  const action: LogActionFilter = ACTION_KEYS.includes(sp.action as LogActionFilter) ? (sp.action as LogActionFilter) : "all";
  // ตัวกรอง "ประเภท" มาจาก deep-link ได้ (เช่น /logs?entity=budget_project* จากโมดูลงบประมาณ ท้ายด้วย * = ขึ้นต้นด้วย)
  const entity = sp.entity ?? "all";
  const by = sp.by ?? "all";
  const q = (sp.q ?? "").trim().slice(0, 100);
  // ตัวกรองของแถวอุปกรณ์ (รหัสหมวด / รหัสสาขา) และอุปกรณ์ของผู้เข้าชมหน้าสาธารณะ
  const cat = sp.cat ?? "all";
  const site = sp.site ?? "all";
  const dev = sp.dev ?? "all";
  const op = await getOperator();
  if (!op.isSystemAdmin) {
    return (
      <PageShell title="บันทึกการใช้งาน (Log)" subtitle="ประวัติการกระทำทั้งหมดบนระบบ">
        <p className="text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้นที่ดูบันทึกการใช้งานได้</p>
      </PageShell>
    );
  }

  const windowWhere: Prisma.AuditLogWhereInput = { createdAt: { gte, ...(lt ? { lt } : {}) } };
  // ผู้ใช้ทุกคนที่มีบันทึกในช่วง — ใช้ทั้งเป็นตัวเลือก และหาอีเมลจากชื่อที่พิมพ์ค้น
  const byRows = await prisma.auditLog.groupBy({ by: ["byEmail"], where: windowWhere });
  const emails = byRows.map((r) => r.byEmail).filter((e): e is string => !!e);
  const nameMap = await getNameMap(emails);

  // ประเภท ผู้ใช้ และคำค้นกรองที่ฐานข้อมูล — ยอดบนชิ้นสรุปจึงตรงกับสิ่งที่แสดง และค้นได้ทั้งช่วง ไม่ใช่เฉพาะแถวที่โหลดมา
  const scope: Prisma.AuditLogWhereInput[] = [windowWhere];
  if (entity !== "all") scope.push(entity.endsWith("*") ? { entity: { startsWith: entity.slice(0, -1) } } : { entity });
  if (by !== "all") scope.push({ byEmail: by });
  if (q) {
    const ql = q.toLowerCase();
    const nameHits = emails.filter((e) => (nameMap[e] ?? "").toLowerCase().includes(ql));
    scope.push({ OR: [
      { summary: { contains: q, mode: "insensitive" } },
      { entityRef: { contains: q, mode: "insensitive" } },
      { byEmail: { contains: q, mode: "insensitive" } },
      ...(nameHits.length ? [{ byEmail: { in: nameHits } }] : []),
    ] });
  }
  const aScope = await assetScope(cat, site);
  if (aScope) scope.push(aScope);
  const vScope = visitorScope(dev);
  if (vScope) scope.push(vScope);
  // "เข้าสู่ระบบไม่สำเร็จ" เก็บเป็น entity login_fail (action view) — แยกออกจาก "เปิดดูความลับ" ทั้งยอดนับและแถว
  const actionWhere: Prisma.AuditLogWhereInput =
    action === "all" ? {}
    : action === "login" ? { entity: LOGIN_FAIL_ENTITY }
    // ค้นสถานะจากหน้าสาธารณะ (track_lookup) ก็เก็บเป็น view — ไม่ใช่การเปิดดูความลับ นับแค่ใน "ทั้งหมด"
    : action === "view" ? { action: "view", entity: { notIn: [LOGIN_FAIL_ENTITY, "track_lookup"] } }
    : { action: action as AuditAction };

  const [countRows, loginCount, lookupCount, entityRows, logs, visitors, office, devOpts] = await Promise.all([
    prisma.auditLog.groupBy({ by: ["action"], where: { AND: scope }, _count: { _all: true } }),
    prisma.auditLog.count({ where: { AND: [...scope, { entity: LOGIN_FAIL_ENTITY, action: "view" }] } }),
    prisma.auditLog.count({ where: { AND: [...scope, { entity: "track_lookup", action: "view" }] } }),
    // ตัวเลือกของช่องกรอง — ทุกค่าที่มีในช่วงเวลา ไม่ใช่เฉพาะที่ติดมากับแถวที่แสดง
    prisma.auditLog.groupBy({ by: ["entity"], where: windowWhere }),
    prisma.auditLog.findMany({ where: { AND: [...scope, actionWhere] }, orderBy: { createdAt: "desc" }, take: ROW_CAP }),
    // สัดส่วนอุปกรณ์ผู้เข้าชม — ตามช่วงเวลาเท่านั้น ไม่ตามตัวกรองอื่น (ชิปของมันเองเป็นตัวกรอง)
    visitorSummary(windowWhere),
    loadOfficeIps(),
    deviceFilterOptions(),
  ]);
  const briefs = await loadAssetBriefs(logs);
  const rows: LogRow[] = logs.map((l) => ({
    id: l.id, entity: l.entity, entityId: l.entityId, entityRef: l.entityRef,
    action: l.action, summary: l.summary, byEmail: l.byEmail, createdAt: l.createdAt.toISOString(),
    ...(briefs.has(l.id) ? { dev: briefs.get(l.id) ?? null } : {}),
    ...(visitorOf(l, office) ? { visitor: visitorOf(l, office) } : {}),
  }));
  const myIp = getClientIp(await headers());

  const n = (a: string) => countRows.find((c) => c.action === a)?._count._all ?? 0;
  const counts: Record<LogActionFilter, number> = {
    all: countRows.reduce((s, c) => s + c._count._all, 0),
    create: n("create"), update: n("update"), delete: n("delete"),
    view: Math.max(0, n("view") - loginCount - lookupCount), login: loginCount,
  };
  const byOptions = emails.map((email) => ({ email, name: nameMap[email] ?? email })).sort((a, b) => a.name.localeCompare(b.name, "th"));

  return (
    <PageShell title="บันทึกการใช้งาน (Log)" subtitle={`${logRangeLabel(range)} · ${counts[action].toLocaleString("th-TH")} รายการ`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LogsView logs={rows} todayIso={todayIso} range={range} action={action} entity={entity} by={by} q={q} cat={cat} site={site} dev={dev} devOpts={devOpts} visitors={visitors} office={office} myIp={myIp}
            entityOptions={entityRows.map((e) => e.entity)} byOptions={byOptions} counts={counts} truncatedAt={rows.length >= ROW_CAP ? ROW_CAP : 0} />
        </div>
      </div>
    </PageShell>
  );
}
