import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RepairActions } from "@/components/repairs/repair-actions";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { RepairDetailDialog, type RepairTicketFull } from "@/components/repairs/repair-detail-dialog";
import { RepairsDashboard, type RepairStats, type RepairLists } from "@/components/repairs/repairs-dashboard";
import type { StatItem } from "@/components/dashboard/stat-detail-dialog";
import { getSignedUrls } from "@/lib/media";
import { formatDate, formatCurrency } from "@/lib/utils";
import { Wrench, FileBarChart, MonitorCheck } from "lucide-react";

export const dynamic = "force-dynamic";

/** ชื่อไทยของหมวดชิ้นส่วน — ใช้ทำป้ายกำกับใบซ่อมที่ผูกกับชิ้นส่วน */
const COMPONENT_TH: Record<string, string> = {
  cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
  psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
};

const STATUS_BADGE: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  open: { label: "รอส่ง", variant: "spare" },
  in_progress: { label: "กำลังซ่อม", variant: "repair" },
  returned: { label: "รับคืนแล้ว", variant: "active" },
  cancelled: { label: "ยกเลิก", variant: "retired" },
};

export default async function RepairsPage() {
  const tickets = await prisma.repairTicket.findMany({
    include: {
      asset: {
        select: {
          id: true, assetId: true, deviceName: true, brand: true, serialNo: true,
          category: { select: { code: true, nameTh: true } },
          assignedEmployee: { select: { fullName: true } },
          networkDetails: { select: { ipAddress: true } },
        },
      },
      attachments: true,
      // ใบที่ผูกกับชิ้นส่วน — เอาไปโชว์ป้ายกำกับให้รู้ว่าซ่อมเฉพาะชิ้น ไม่ใช่ทั้งเครื่อง
      assetComponent: { select: { componentType: true, brand: true, model: true, serialNo: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  const active = tickets.filter((t) => t.status === "open" || t.status === "in_progress");
  // งานยกเลิกไม่นับค่าใช้จ่าย และไม่โชว์ในประวัติ
  const notCancelled = tickets.filter((t) => t.status !== "cancelled");
  const totalCost = notCancelled.reduce((s, t) => s + (t.cost ? Number(t.cost) : 0), 0);
  const [categories, employees, vendors] = await Promise.all([
    prisma.assetCategory.findMany({ select: { code: true, nameTh: true }, orderBy: { code: "asc" } }),
    prisma.employee.findMany({
      where: { isActive: true, department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] } },
      select: { fullName: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  const vendorNames = vendors.map((v) => v.name);
  // รายชื่อสำหรับ dropdown "ผู้รับคืน" = พนักงาน + ชื่อที่เคยกรอกไว้
  const receiverNames = Array.from(
    new Set([
      ...employees.map((e) => e.fullName),
      ...tickets.map((t) => t.receivedBy).filter((v): v is string => !!v),
      ...tickets.map((t) => t.technicianName).filter((v): v is string => !!v),
    ])
  ).sort();

  // ── สรุปแดชบอร์ดงานซ่อม ──
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const durations = tickets
    .filter((t) => t.status === "returned" && t.sentDate && t.returnedDate)
    .map((t) => (new Date(t.returnedDate!).getTime() - new Date(t.sentDate!).getTime()) / 86400000)
    .filter((d) => d >= 0);
  const catMap = new Map<string, number>();
  for (const t of active) { const n = t.asset.category.nameTh; catMap.set(n, (catMap.get(n) ?? 0) + 1); }
  const repairStats: RepairStats = {
    active: active.length,
    claimsActive: active.filter((t) => t.type === "claim").length,
    returnedThisMonth: tickets.filter((t) => t.status === "returned" && t.returnedDate && new Date(t.returnedDate) >= monthStart).length,
    totalCost,
    overdue: active.filter((t) => t.expectedReturn && new Date(t.expectedReturn) < now).length,
    avgDays: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    byCategory: Array.from(catMap.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 6),
  };

  // รายการเบื้องหลังตัวเลขแต่ละ block (คลิกการ์ด → popup)
  const toItem = (t: (typeof tickets)[number]): StatItem => ({
    id: t.id,
    href: `/assets/item/${t.asset.assetId}`,
    primary: `${t.ticketNo} · ${t.asset.deviceName ?? t.asset.brand ?? t.asset.category.nameTh}`,
    secondary: [t.vendorName, t.symptom].filter(Boolean).join(" · ") || t.asset.assetId,
    badge: STATUS_BADGE[t.status]?.label,
    meta: t.sentDate ? formatDate(t.sentDate) : null,
  });
  const repairLists: RepairLists = {
    active: active.map(toItem),
    claims: active.filter((t) => t.type === "claim").map(toItem),
    overdue: active.filter((t) => t.expectedReturn && new Date(t.expectedReturn) < now).map(toItem),
    returned: tickets.filter((t) => t.status === "returned" && t.returnedDate && new Date(t.returnedDate) >= monthStart)
      .map((t) => ({ ...toItem(t), meta: t.returnedDate ? formatDate(t.returnedDate) : null })),
    costed: notCancelled.filter((t) => t.cost && Number(t.cost) > 0)
      .sort((a, b) => Number(b.cost) - Number(a.cost))
      .map((t) => ({ ...toItem(t), meta: formatCurrency(Number(t.cost)) })),
  };

  // sign attachment URLs in batch
  const signed = await getSignedUrls(tickets.flatMap((t) => t.attachments.map((a) => a.filePath)));
  const fullMap = new Map<number, RepairTicketFull>(tickets.map((t) => [t.id, {
    id: t.id, ticketNo: t.ticketNo, type: t.type, status: t.status,
    assetId: t.asset.assetId, assetName: t.asset.deviceName ?? t.asset.brand ?? t.asset.category.nameTh,
    assignedUser: t.asset.assignedEmployee?.fullName ?? null,
    serialNo: t.asset.serialNo, ipAddress: t.asset.networkDetails?.ipAddress ?? null,
    vendorName: t.vendorName, symptom: t.symptom, resolution: t.resolution,
    cost: t.cost ? Number(t.cost) : null, claimRef: t.claimRef,
    sentDate: t.sentDate?.toISOString() ?? null, expectedReturn: t.expectedReturn?.toISOString() ?? null, returnedDate: t.returnedDate?.toISOString() ?? null,
    technicianName: t.technicianName, createdByEmail: t.createdByEmail, createdAt: t.createdAt.toISOString(),
    attachments: t.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
    componentLabel: t.assetComponent
      ? [COMPONENT_TH[t.assetComponent.componentType] ?? t.assetComponent.componentType, t.assetComponent.brand, t.assetComponent.model].filter(Boolean).join(" ")
      : null,
  }]));

  const Table = ({ rows, showActions }: { rows: typeof tickets; showActions: boolean }) => (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-foreground/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2.5 text-left">เลขที่</th>
              <th className="px-4 py-2.5 text-left">อุปกรณ์</th>
              <th className="px-4 py-2.5 text-left">ประเภท</th>
              <th className="px-4 py-2.5 text-left">ร้าน/ศูนย์</th>
              <th className="px-4 py-2.5 text-left">อาการ</th>
              <th className="px-4 py-2.5 text-left">ส่งซ่อม</th>
              <th className="px-4 py-2.5 text-right">ค่าซ่อม</th>
              <th className="px-4 py-2.5 text-left">สถานะ</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((t) => (
              <tr key={t.id} className="hover:bg-foreground/[0.02]">
                <td className="px-4 py-2.5 font-mono text-xs text-primary">{t.ticketNo}</td>
                <td className="px-4 py-2.5">
                  <Link href={`/assets/item/${t.asset.assetId}`} className="text-xs text-foreground hover:text-primary hover:underline">
                    {t.asset.assetId}
                  </Link>
                  <p className="text-xs text-muted-foreground">{t.asset.deviceName ?? t.asset.brand ?? t.asset.category.nameTh}</p>
                  {/* ป้ายกำกับ: ใบนี้ซ่อมเฉพาะชิ้นส่วน ไม่ใช่ทั้งเครื่อง — สำคัญเพราะเครื่องอาจยังใช้งานอยู่ */}
                  {t.assetComponent && (
                    <span className="mt-0.5 inline-flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-2xs font-medium text-sky-600 dark:text-sky-400">
                      เฉพาะชิ้นส่วน · {[COMPONENT_TH[t.assetComponent.componentType] ?? t.assetComponent.componentType, t.assetComponent.brand, t.assetComponent.model].filter(Boolean).join(" ")}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5"><Badge variant={t.type === "claim" ? "spare" : "secondary"}>{t.type === "claim" ? "เคลม" : "ซ่อม"}</Badge></td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">{t.vendorName ?? "-"}</td>
                <td className="px-4 py-2.5 max-w-[200px] truncate text-xs text-muted-foreground">{t.symptom ?? "-"}</td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">{t.sentDate ? formatDate(t.sentDate) : "-"}</td>
                <td className="px-4 py-2.5 text-right text-xs tabular-nums">{t.cost ? formatCurrency(Number(t.cost)) : "-"}</td>
                <td className="px-4 py-2.5"><Badge variant={STATUS_BADGE[t.status].variant}>{STATUS_BADGE[t.status].label}</Badge></td>
                <td className="px-4 py-2.5 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <RepairDetailDialog ticket={fullMap.get(t.id)!} />
                    {showActions && <RepairActions id={t.id} cost={t.cost ? Number(t.cost) : null} receiverNames={receiverNames} isComponentTicket={t.assetComponentId != null} assetId={t.asset.assetId} assetDbId={t.asset.id} categoryCode={t.asset.category.code} />}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-xs text-muted-foreground">ไม่มีรายการ</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );

  return (
    <div className="flex flex-col">
      <TopBar title="งานซ่อม / เคลม" subtitle={`กำลังซ่อม ${active.length} รายการ · ค่าซ่อมสะสม ${formatCurrency(totalCost)}`} />
      <div className="flex-1 space-y-6 p-6">
        {/* Hero banner — เทคโนโลยี/ล้ำ */}
        <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.12] via-card to-card p-5">
          <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
          <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/15 blur-3xl animate-float-orb" />
          <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                <Wrench className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-manrope text-lg font-bold tracking-tight text-foreground">ศูนย์งานซ่อม / เคลม</h1>
                <p className="text-xs text-muted-foreground">ติดตามสถานะการซ่อม · เก็บใบเสร็จ/หลักฐานครบสำหรับ Audit</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/repairs/device-report" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
                <MonitorCheck className="h-3.5 w-3.5" /> รายงานรายเครื่อง
              </Link>
              <Link href="/repairs/report" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
                <FileBarChart className="h-3.5 w-3.5" /> รายงาน PDF
              </Link>
              <OpenRepairDialog categories={categories} vendorNames={vendorNames} />
            </div>
          </div>
        </div>
        <RepairsDashboard stats={repairStats} lists={repairLists} />
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><Wrench className="h-4 w-4 text-amber-500" /> กำลังซ่อม / รอส่ง ({active.length})</h2>
            <Link href="/repairs/history" className="text-xs text-primary hover:underline">ดูประวัติซ่อม/เคลมทั้งหมด →</Link>
          </div>
          <Table rows={active} showActions />
          <p className="mt-2 text-xs text-muted-foreground">ประวัติงานที่รับคืน/ยกเลิกแล้ว ดูได้ที่เมนู “ประวัติซ่อม / เคลม”</p>
        </div>
      </div>
    </div>
  );
}
