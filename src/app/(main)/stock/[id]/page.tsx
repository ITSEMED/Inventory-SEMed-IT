import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal, Undo2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StockRowActions } from "@/components/stock/stock-row-actions";
import { formatDateTime, formatCurrency } from "@/lib/utils";

const TXN_META: Record<string, { label: string; icon: typeof ArrowDownToLine; color: string; sign: string }> = {
  receive: { label: "รับเข้า", icon: ArrowDownToLine, color: "text-sky-500", sign: "+" },
  issue:   { label: "เบิก",    icon: ArrowUpFromLine, color: "text-emerald-500", sign: "−" },
  return:  { label: "คืน",     icon: Undo2, color: "text-sky-500", sign: "+" },
  adjust:  { label: "ปรับยอด", icon: SlidersHorizontal, color: "text-amber-500", sign: "±" },
};

function Stat({ label, value, accent }: { label: string; value: React.ReactNode; accent?: string }) {
  return (
    <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`text-lg font-semibold tabular-nums ${accent ?? "text-foreground"}`}>{value}</p>
    </div>
  );
}

export default async function StockItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const itemId = Number(id);
  if (Number.isNaN(itemId)) notFound();

  const [item, departments, employees, sites] = await Promise.all([
    prisma.stockItem.findUnique({
      where: { id: itemId },
      include: {
        category: { select: { nameTh: true } },
        transactions: {
          include: {
            employee: { select: { fullName: true } },
            department: { select: { name: true } },
            approver: { select: { fullName: true } },
            createdAsset: { select: { assetId: true } },
          },
          orderBy: [{ txnDate: "desc" }, { id: "desc" }],
          take: 200,
        },
      },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.employee.findMany({ where: { isActive: true }, select: { id: true, fullName: true, department: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
  ]);

  if (!item) notFound();
  const low = item.reorderLevel > 0 && item.onHand <= item.reorderLevel;

  return (
    <div className="flex flex-col">
      <TopBar title={item.name} subtitle={item.sku ?? item.category?.nameTh ?? undefined} />
      <div className="flex-1 space-y-5 p-6">
        <div className="flex items-center justify-between">
          <Link href="/stock" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> กลับคลัง
          </Link>
          <StockRowActions
            stockItemId={item.id}
            unit={item.unit}
            onHand={item.onHand}
            departments={departments}
            canConvertToAsset={item.canConvertToAsset}
            employees={employees.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }))}
            sites={sites}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="คงเหลือ" value={`${item.onHand} ${item.unit}`} accent={item.onHand <= 0 ? "text-red-500" : low ? "text-amber-500" : "text-foreground"} />
          <Stat label="จุดสั่งซื้อ" value={item.reorderLevel || "-"} />
          <Stat label="ราคา/หน่วย" value={item.unitPrice ? formatCurrency(Number(item.unitPrice)) : "-"} />
          <Stat label="ที่จัดเก็บ" value={<span className="text-sm">{item.location ?? "-"}</span>} />
        </div>

        {low && (
          <Card className="border-amber-500/30 bg-amber-500/[0.06] p-3">
            <p className="text-xs text-amber-600 dark:text-amber-400">⚠️ ยอดคงเหลือถึงจุดสั่งซื้อแล้ว ควรเติมสต๊อก</p>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <h2 className="font-manrope text-sm font-semibold">ประวัติการเคลื่อนไหว (Ledger)</h2>
          </div>
          {item.transactions.length === 0 ? (
            <p className="px-4 py-6 text-xs text-muted-foreground">ยังไม่มีรายการ</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03] text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2 text-left">วันที่</th>
                  <th className="px-4 py-2 text-left">ประเภท</th>
                  <th className="px-4 py-2 text-right">จำนวน</th>
                  <th className="px-4 py-2 text-right">คงเหลือ</th>
                  <th className="px-4 py-2 text-left">ผู้เบิก / แผนก</th>
                  <th className="px-4 py-2 text-left">ปลายทาง</th>
                  <th className="px-4 py-2 text-left">เอกสาร / หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {item.transactions.map((t) => {
                  const meta = TXN_META[t.txnType] ?? TXN_META.adjust;
                  const Icon = meta.icon;
                  return (
                    <tr key={t.id} className="hover:bg-foreground/[0.02]">
                      <td className="whitespace-nowrap px-4 py-2 text-[11px] text-muted-foreground">{formatDateTime(t.createdAt)}</td>
                      <td className="px-4 py-2">
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <Icon className={`h-3.5 w-3.5 ${meta.color}`} /> {meta.label}
                        </span>
                      </td>
                      <td className={`px-4 py-2 text-right text-xs tabular-nums ${meta.color}`}>{meta.sign}{t.quantity}</td>
                      <td className="px-4 py-2 text-right text-xs tabular-nums text-foreground">{t.balanceAfter}</td>
                      <td className="px-4 py-2 text-[11px] text-muted-foreground">
                        {t.employee?.fullName ?? "-"}{t.department ? ` · ${t.department.name}` : ""}
                      </td>
                      <td className="px-4 py-2 text-[11px]">
                        {t.issueType === "customer" && (
                          <span className="text-amber-600 dark:text-amber-400">
                            ให้ลูกค้า: {t.recipientOrg ?? "-"}
                            {t.dataCategory ? ` (${t.dataCategory})` : ""}
                            {t.approver ? ` · อนุมัติโดย ${t.approver.fullName}` : ""}
                          </span>
                        )}
                        {t.issueType === "internal" && t.createdAsset && (
                          <Link href={`/assets/item/${t.createdAsset.assetId}`} className="text-primary hover:underline">
                            → Asset {t.createdAsset.assetId}
                          </Link>
                        )}
                        {!t.issueType && "-"}
                      </td>
                      <td className="px-4 py-2 text-[11px] text-muted-foreground">
                        {t.documentNo && <Badge variant="secondary" className="mr-1">{t.documentNo}</Badge>}
                        {t.note ?? ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
