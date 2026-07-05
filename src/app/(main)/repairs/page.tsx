import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RepairActions } from "@/components/repairs/repair-actions";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { formatDate, formatCurrency } from "@/lib/utils";
import { Wrench } from "lucide-react";

export const dynamic = "force-dynamic";

const STATUS_BADGE: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  open: { label: "รอส่ง", variant: "spare" },
  in_progress: { label: "กำลังซ่อม", variant: "repair" },
  returned: { label: "รับคืนแล้ว", variant: "active" },
  cancelled: { label: "ยกเลิก", variant: "retired" },
};

export default async function RepairsPage() {
  const tickets = await prisma.repairTicket.findMany({
    include: { asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  const active = tickets.filter((t) => t.status === "open" || t.status === "in_progress");
  const done = tickets.filter((t) => t.status === "returned" || t.status === "cancelled");
  const totalCost = tickets.reduce((s, t) => s + (t.cost ? Number(t.cost) : 0), 0);
  const categories = await prisma.assetCategory.findMany({ select: { code: true, nameTh: true }, orderBy: { code: "asc" } });

  const Table = ({ rows, showActions }: { rows: typeof tickets; showActions: boolean }) => (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-foreground/[0.03] text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-2.5 text-left">เลขที่</th>
              <th className="px-4 py-2.5 text-left">อุปกรณ์</th>
              <th className="px-4 py-2.5 text-left">ประเภท</th>
              <th className="px-4 py-2.5 text-left">ร้าน/ศูนย์</th>
              <th className="px-4 py-2.5 text-left">อาการ</th>
              <th className="px-4 py-2.5 text-left">ส่งซ่อม</th>
              <th className="px-4 py-2.5 text-right">ค่าซ่อม</th>
              <th className="px-4 py-2.5 text-left">สถานะ</th>
              {showActions && <th className="px-4 py-2.5" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((t) => (
              <tr key={t.id} className="hover:bg-foreground/[0.02]">
                <td className="px-4 py-2.5 font-mono text-[11px] text-primary">{t.ticketNo}</td>
                <td className="px-4 py-2.5">
                  <Link href={`/assets/item/${t.asset.assetId}`} className="text-xs text-foreground hover:text-primary hover:underline">
                    {t.asset.assetId}
                  </Link>
                  <p className="text-[11px] text-muted-foreground">{t.asset.deviceName ?? t.asset.brand ?? t.asset.category.nameTh}</p>
                </td>
                <td className="px-4 py-2.5"><Badge variant={t.type === "claim" ? "spare" : "secondary"}>{t.type === "claim" ? "เคลม" : "ซ่อม"}</Badge></td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">{t.vendorName ?? "-"}</td>
                <td className="px-4 py-2.5 max-w-[200px] truncate text-xs text-muted-foreground">{t.symptom ?? "-"}</td>
                <td className="px-4 py-2.5 text-[11px] text-muted-foreground">{t.sentDate ? formatDate(t.sentDate) : "-"}</td>
                <td className="px-4 py-2.5 text-right text-xs tabular-nums">{t.cost ? formatCurrency(Number(t.cost)) : "-"}</td>
                <td className="px-4 py-2.5"><Badge variant={STATUS_BADGE[t.status].variant}>{STATUS_BADGE[t.status].label}</Badge></td>
                {showActions && (
                  <td className="px-4 py-2.5 text-right">
                    <RepairActions id={t.id} cost={t.cost ? Number(t.cost) : null} />
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={showActions ? 9 : 8} className="px-4 py-8 text-center text-xs text-muted-foreground">ไม่มีรายการ</td></tr>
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
        <div className="flex justify-end">
          <OpenRepairDialog categories={categories} />
        </div>
        <div>
          <h2 className="mb-2 flex items-center gap-2 font-manrope text-sm font-semibold"><Wrench className="h-4 w-4 text-amber-500" /> กำลังซ่อม / รอส่ง ({active.length})</h2>
          <Table rows={active} showActions />
        </div>
        <div>
          <h2 className="mb-2 font-manrope text-sm font-semibold text-muted-foreground">ประวัติ ({done.length})</h2>
          <Table rows={done} showActions={false} />
        </div>
      </div>
    </div>
  );
}
