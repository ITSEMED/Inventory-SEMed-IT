export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { Card } from "@/components/ui/card";
import { getOperator } from "@/lib/actions/_session";
import { LogsView, type LogRow } from "@/components/logs/logs-view";
import { Activity, Plus, Pencil, Trash2, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AuditAction } from "@prisma/client";

const WINDOW_CHOICES = [1, 3, 6, 12, 24] as const;
const ACTION_KEYS = ["create", "update", "delete", "view"];
const ROW_CAP = 2000; // ดึงแถวล่าสุดสูงสุดเท่านี้ (กัน payload 50k); การนับใช้ groupBy จริง

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ months?: string; action?: string; entity?: string }> }) {
  const sp = await searchParams;
  const monthsBack = WINDOW_CHOICES.includes(Number(sp.months) as (typeof WINDOW_CHOICES)[number]) ? Number(sp.months) : 3;
  const action = ACTION_KEYS.includes(sp.action ?? "") ? sp.action! : "all";
  // ตัวกรอง "ประเภท" มาจาก deep-link ได้ (เช่น /logs?entity=budget_project จากโมดูลงบประมาณ) — ไม่ validate
  // กับรายชื่อ entity ที่รู้จักตายตัว เพราะ LogsView คำนวณ entityOptions สดจากข้อมูลจริงอยู่แล้ว
  // ค่าที่พิมพ์ผิด/ไม่มีอยู่จริงแค่กรองไม่เจอ ไม่ throw
  const entity = sp.entity ?? "all";
  const op = await getOperator();
  if (!op.isSystemAdmin) {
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

  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - monthsBack);
  // ตัวกรอง "ประเภท" กรองที่ฐานข้อมูลด้วย (ลงท้าย * = ขึ้นต้นด้วย) — เดิมกรองฝั่งเบราว์เซอร์จาก 2,000 แถวล่าสุด
  // ลิงก์อย่าง /logs?entity=budget_project จึงตกแถวเก่าในช่วงที่มีบันทึกเยอะ
  const entityWhere = entity === "all" ? {} : entity.endsWith("*") ? { entity: { startsWith: entity.slice(0, -1) } } : { entity };
  // นับจริงต่อ action ด้วย groupBy (ทั้งหน้าต่างเวลา ตามประเภทที่กรองอยู่) + ดึงเฉพาะแถวล่าสุดที่ cap ไว้
  const [countRows, entityRows, logs] = await Promise.all([
    prisma.auditLog.groupBy({ by: ["action"], where: { createdAt: { gte: cutoff }, ...entityWhere }, _count: { _all: true } }),
    // ตัวเลือกของช่อง "ประเภท" — ทุกประเภทที่มีในช่วงเวลา ไม่ใช่เฉพาะที่ติดมากับแถวที่ดึงมาแสดง
    prisma.auditLog.groupBy({ by: ["entity"], where: { createdAt: { gte: cutoff } } }),
    prisma.auditLog.findMany({
      where: { createdAt: { gte: cutoff }, ...entityWhere, ...(action !== "all" ? { action: action as AuditAction } : {}) },
      orderBy: { createdAt: "desc" },
      take: ROW_CAP,
    }),
  ]);
  const rows: LogRow[] = logs.map((l) => ({
    id: l.id, entity: l.entity, entityId: l.entityId, entityRef: l.entityRef,
    action: l.action, summary: l.summary, byEmail: l.byEmail, createdAt: l.createdAt.toISOString(),
  }));

  const countByAction = new Map(countRows.map((c) => [c.action as string, c._count._all]));
  const totalCount = countRows.reduce((s, c) => s + c._count._all, 0);
  const shownTotal = action === "all" ? totalCount : (countByAction.get(action) ?? 0);
  const truncated = rows.length >= ROW_CAP;
  const cnt = (a: string) => countByAction.get(a) ?? 0;
  const stats = [
    { act: "all", label: "ทั้งหมด", value: totalCount, icon: Activity, cls: "text-primary bg-primary/10 border-primary/25" },
    { act: "create", label: "เพิ่ม", value: cnt("create"), icon: Plus, cls: "text-primary bg-primary/10 border-primary/25" },
    { act: "update", label: "แก้ไข", value: cnt("update"), icon: Pencil, cls: "text-warm bg-warm/10 border-warm/25" },
    { act: "delete", label: "ลบ", value: cnt("delete"), icon: Trash2, cls: "text-destructive bg-destructive/10 border-destructive/25" },
    { act: "view", label: "เปิดดูความลับ", value: cnt("view"), icon: Eye, cls: "text-violet bg-violet/10 border-violet/25" },
  ];
  // การ์ดสรุปคงตัวกรองประเภทไว้ (เดิมกดการ์ดแล้วประเภทที่เลือกหาย)
  const cardHref = (act: string) => `/logs?months=${monthsBack}${act === "all" ? "" : `&action=${act}`}${entity === "all" ? "" : `&entity=${encodeURIComponent(entity)}`}`;

  return (
    <div className="flex flex-col">
      <TopBar title="บันทึกการใช้งาน (Log)" subtitle={`ย้อนหลัง ${monthsBack} เดือน · ${shownTotal.toLocaleString("th-TH")} รายการ`} />
      <div className="px-6 pt-4"><BackButton fallback="/settings" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 space-y-5 p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {stats.map((s) => {
            const active = action === s.act;
            return (
              <Link key={s.act} href={cardHref(active && s.act !== "all" ? "all" : s.act)} scroll={false} aria-current={active ? "true" : undefined}
                className={cn("surface-interactive flex items-center gap-3 rounded-2xl border p-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  active ? "border-primary/50 bg-primary/[0.06]" : "border-border")}>
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${s.cls}`}>
                  <s.icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">{s.label}</p>
                  <p className="font-manrope text-xl font-bold tracking-tight text-foreground tabular-nums">{s.value.toLocaleString("th-TH")}</p>
                </div>
              </Link>
            );
          })}
        </div>
        {truncated && (
          <p className="text-2xs text-muted-foreground">แสดง {ROW_CAP.toLocaleString("th-TH")} รายการล่าสุด จากทั้งหมด {shownTotal.toLocaleString("th-TH")} — เลือกช่วงเวลาให้แคบลง หรือกดการ์ดเพื่อกรองประเภท เพื่อดูให้ครบ</p>
        )}
        <LogsView logs={rows} nowMs={Date.now()} monthsBack={monthsBack} action={action} entity={entity} entityOptions={entityRows.map((e) => e.entity)} />
      </div>
    </div>
  );
}
