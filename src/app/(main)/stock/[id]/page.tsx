import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal, Undo2, Boxes, Wallet, TriangleAlert, Store, MapPin, type LucideIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BackLink } from "@/components/ui/back-link";
import { StockRowActions } from "@/components/stock/stock-row-actions";
import { EditStockItem } from "@/components/stock/edit-stock-item";
import { formatDateTime, formatCurrency } from "@/lib/utils";
import { getStockBrands, getStockUnits, getStockLocations } from "@/lib/lookups";

const UNIT_PRESETS = ["ชิ้น", "กล่อง", "ม้วน", "แพ็ค", "ชุด", "ขวด", "หัว", "เมตร", "คู่"];

const TXN_META: Record<string, { label: string; icon: typeof ArrowDownToLine; color: string; sign: string }> = {
  receive: { label: "รับเข้า", icon: ArrowDownToLine, color: "text-sky-500", sign: "+" },
  issue:   { label: "เบิก",    icon: ArrowUpFromLine, color: "text-emerald-500", sign: "−" },
  return:  { label: "คืน",     icon: Undo2, color: "text-sky-500", sign: "+" },
  adjust:  { label: "ปรับยอด", icon: SlidersHorizontal, color: "text-amber-500", sign: "±" },
};

function Stat({
  label, value, sub, icon: Icon, accent,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon: LucideIcon;
  accent?: string;
}) {
  return (
    <Card className="flex flex-col gap-1.5 rounded-[22px] p-4">
      <span className={`flex items-center gap-1.5 text-xs font-medium text-muted-foreground`}>
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {label}
      </span>
      <span className={`font-manrope text-2xl font-bold tabular-nums ${accent ?? "text-foreground"}`}>{value}</span>
      {sub}
    </Card>
  );
}

export default async function StockItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const itemId = Number(id);
  if (Number.isNaN(itemId)) notFound();

  const [item, departments, employees, sites, stockBrands, stockUnits, stockLocations] = await Promise.all([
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
            vendor: { select: { name: true, phone: true } },
          },
          orderBy: [{ txnDate: "desc" }, { id: "desc" }],
          take: 200,
        },
      },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.employee.findMany({ where: { isActive: true }, select: { id: true, fullName: true, department: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    getStockBrands(),
    getStockUnits(),
    getStockLocations(),
  ]);
  const unitOptions = Array.from(new Set([...UNIT_PRESETS, ...stockUnits])).sort();

  if (!item) notFound();
  const low = item.reorderLevel > 0 && item.onHand <= item.reorderLevel;

  // เทียบราคาต่อร้าน — จากประวัติรับเข้าที่มีทั้งร้านและราคา (ผูกกับครั้งที่ซื้อ ไม่ใช่ราคาคงที่ของสินค้า)
  const priceByVendor = new Map<string, { count: number; total: number; last: number; lastDate: Date; phone: string | null }>();
  for (const t of item.transactions) {
    if (t.txnType !== "receive" || !t.vendor || t.unitPrice == null) continue;
    const price = Number(t.unitPrice);
    const existing = priceByVendor.get(t.vendor.name);
    if (existing) {
      existing.count += 1;
      existing.total += price;
      if (t.txnDate > existing.lastDate) { existing.last = price; existing.lastDate = t.txnDate; }
    } else {
      priceByVendor.set(t.vendor.name, { count: 1, total: price, last: price, lastDate: t.txnDate, phone: t.vendor.phone });
    }
  }
  const vendorComparison = Array.from(priceByVendor.entries())
    .map(([name, v]) => ({ name, count: v.count, avg: v.total / v.count, last: v.last }))
    .sort((a, b) => a.avg - b.avg);
  // ผู้ขายหลัก = ร้านที่รับเข้าบ่อยที่สุด (นับครั้ง ไม่ใช่ถูกสุด) — ใช้ในการ์ดสถิติ
  const mainVendor = Array.from(priceByVendor.entries())
    .map(([name, v]) => ({ name, count: v.count, phone: v.phone }))
    .sort((a, b) => b.count - a.count)[0] ?? null;
  const inventoryValue = item.unitPrice != null ? item.onHand * Number(item.unitPrice) : null;

  return (
    <PageShell title={item.name} subtitle={item.sku ?? item.category?.nameTh ?? undefined}
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-5 p-4 md:p-6">
        <div className="flex items-center justify-between">
          <BackLink href="/stock" label="กลับคลัง" />
          <div className="flex items-center gap-2">
          <EditStockItem
            label="แก้ไขอุปกรณ์"
            item={{
              id: item.id, name: item.name, brand: item.brand, model: item.model, sku: item.sku,
              unit: item.unit, reorderLevel: item.reorderLevel, location: item.location,
              unitPrice: item.unitPrice != null ? Number(item.unitPrice) : null,
              canConvertToAsset: item.canConvertToAsset,
            }}
            brands={stockBrands}
            units={unitOptions}
            locations={stockLocations}
          />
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
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat
            label="คงเหลือปัจจุบัน" icon={Boxes}
            value={`${item.onHand} ${item.unit}`}
            accent={item.onHand <= 0 ? "text-red-500" : low ? "text-amber-500" : "text-foreground"}
            sub={low && (
              <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-2xs font-medium text-amber-600 dark:text-amber-400">
                <TriangleAlert className="h-3 w-3" aria-hidden="true" /> ต่ำกว่าจุดสั่งซื้อ
              </span>
            )}
          />
          <Stat label="มูลค่าคงคลัง" icon={Wallet} value={inventoryValue != null ? formatCurrency(inventoryValue) : "-"}
            sub={item.unitPrice != null && <span className="text-2xs text-muted-foreground">ราคา {formatCurrency(Number(item.unitPrice))}/หน่วย</span>} />
          <Stat label="จุดสั่งซื้อ" icon={TriangleAlert} value={item.reorderLevel || "-"} />
          <Stat label="ผู้ขายหลัก" icon={Store}
            value={mainVendor ? <span className="text-base font-semibold">{mainVendor.name}</span> : "-"}
            sub={mainVendor && <span className="text-2xs text-muted-foreground">{mainVendor.phone ?? `ซื้อแล้ว ${mainVendor.count} ครั้ง`}</span>} />
          <Stat label="ที่จัดเก็บ" icon={MapPin} value={<span className="text-base font-semibold">{item.location ?? "-"}</span>} />
        </div>

        {vendorComparison.length > 0 && (
          <Card className="p-4">
            <h2 className="mb-2 font-manrope text-sm font-semibold">เทียบราคาต่อร้าน</h2>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-foreground/[0.03] text-2xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-2 text-left">ร้าน</th>
                    <th className="px-3 py-2 text-right">ซื้อมาแล้ว</th>
                    <th className="px-3 py-2 text-right">ราคาเฉลี่ย</th>
                    <th className="px-3 py-2 text-right">ราคาล่าสุด</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {vendorComparison.map((v, i) => (
                    <tr key={v.name} className={i === 0 ? "bg-emerald-500/[0.04]" : undefined}>
                      <td className="px-3 py-2 text-foreground">{v.name}{i === 0 && vendorComparison.length > 1 && <span className="ml-1.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-2xs font-medium text-emerald-600 dark:text-emerald-400">ถูกสุด</span>}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{v.count} ครั้ง</td>
                      <td className="px-3 py-2 text-right tabular-nums text-foreground">{formatCurrency(v.avg)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(v.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <h2 className="font-manrope text-sm font-semibold">ประวัติการเคลื่อนไหว (Ledger)</h2>
          </div>
          {item.transactions.length === 0 ? (
            <p className="px-4 py-6 text-xs text-muted-foreground">ยังไม่มีรายการ</p>
          ) : (
            <>
            {/* ตาราง (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); เดิมไม่มี overflow-x-auto เลย
                (ตารางนี้ 9 คอลัมน์ ล้นจอมือถือแน่นอนถ้าไม่มี wrapper ของตัวเอง — overflow-hidden
                ของ Card ข้างนอกมีไว้ตัดมุมโค้งเท่านั้น ไม่ได้ตั้งใจกันสโครลแนวนอน) */}
            <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2 text-left">วันที่</th>
                  <th className="px-4 py-2 text-left">ประเภท</th>
                  <th className="px-4 py-2 text-right">จำนวน</th>
                  <th className="px-4 py-2 text-right">คงเหลือ</th>
                  <th className="px-4 py-2 text-left">ผู้เบิก / แผนก</th>
                  <th className="px-4 py-2 text-left">ร้าน / ราคาซื้อ</th>
                  <th className="px-4 py-2 text-left">ปลายทาง</th>
                  <th className="px-4 py-2 text-left">เอกสาร / หมายเหตุ</th>
                  <th className="px-4 py-2 text-left">ผู้ทำรายการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {item.transactions.map((t) => {
                  const meta = TXN_META[t.txnType] ?? TXN_META.adjust;
                  const Icon = meta.icon;
                  return (
                    <tr key={t.id} className="hover:bg-foreground/[0.02]">
                      <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">{formatDateTime(t.createdAt)}</td>
                      <td className="px-4 py-2">
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <Icon className={`h-3.5 w-3.5 ${meta.color}`} /> {meta.label}
                        </span>
                      </td>
                      <td className={`px-4 py-2 text-right text-xs tabular-nums ${meta.color}`}>{meta.sign}{t.quantity}</td>
                      <td className="px-4 py-2 text-right text-xs tabular-nums text-foreground">{t.balanceAfter}</td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {t.employee?.fullName ?? "-"}{t.department ? ` · ${t.department.name}` : ""}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {t.txnType === "receive" ? [t.vendor?.name, t.unitPrice != null ? formatCurrency(Number(t.unitPrice)) : null].filter(Boolean).join(" · ") || "-" : "-"}
                      </td>
                      <td className="px-4 py-2 text-xs">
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
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {t.documentNo && <Badge variant="secondary" className="mr-1">{t.documentNo}</Badge>}
                        {t.note ?? ""}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">{t.performedByEmail ?? "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>

            {/* การ์ด (<md) — ข้อมูลชุดเดียวกับตาราง */}
            <div className="space-y-2 p-3 md:hidden">
              {item.transactions.map((t) => {
                const meta = TXN_META[t.txnType] ?? TXN_META.adjust;
                const Icon = meta.icon;
                return (
                  <div key={t.id} className="space-y-1.5 rounded-xl border border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs">
                        <Icon className={`h-3.5 w-3.5 ${meta.color}`} /> {meta.label}
                      </span>
                      <span className="shrink-0 text-2xs text-muted-foreground">{formatDateTime(t.createdAt)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-semibold tabular-nums ${meta.color}`}>{meta.sign}{t.quantity}</span>
                      <span className="text-muted-foreground">คงเหลือ <span className="tabular-nums text-foreground">{t.balanceAfter}</span></span>
                    </div>
                    <p className="text-2xs text-muted-foreground">
                      {t.employee?.fullName ?? "-"}{t.department ? ` · ${t.department.name}` : ""}
                    </p>
                    {t.txnType === "receive" && (t.vendor || t.unitPrice != null) && (
                      <p className="text-2xs text-muted-foreground">{[t.vendor?.name, t.unitPrice != null ? formatCurrency(Number(t.unitPrice)) : null].filter(Boolean).join(" · ")}</p>
                    )}
                    {t.issueType === "customer" && (
                      <p className="text-2xs text-amber-600 dark:text-amber-400">
                        ให้ลูกค้า: {t.recipientOrg ?? "-"}{t.dataCategory ? ` (${t.dataCategory})` : ""}{t.approver ? ` · อนุมัติโดย ${t.approver.fullName}` : ""}
                      </p>
                    )}
                    {t.issueType === "internal" && t.createdAsset && (
                      <Link href={`/assets/item/${t.createdAsset.assetId}`} className="text-2xs text-primary hover:underline">→ Asset {t.createdAsset.assetId}</Link>
                    )}
                    {(t.documentNo || t.note) && (
                      <p className="text-2xs text-muted-foreground">
                        {t.documentNo && <Badge variant="secondary" className="mr-1">{t.documentNo}</Badge>}
                        {t.note ?? ""}
                      </p>
                    )}
                    <p className="text-2xs text-muted-foreground/70">{t.performedByEmail ?? "-"}</p>
                  </div>
                );
              })}
            </div>
            </>
          )}
        </Card>
    </PageShell>
  );
}
