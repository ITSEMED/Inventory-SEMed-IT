"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal, Undo2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";

export type LedgerTxn = {
  id: number;
  txnType: string;
  quantity: number;
  balanceAfter: number;
  createdAt: string | Date;
  employeeName: string | null;
  departmentName: string | null;
  vendorName: string | null;
  unitPrice: number | null;
  issueType: "customer" | "internal" | null;
  recipientOrg: string | null;
  dataCategory: string | null;
  approverName: string | null;
  createdAssetId: string | null;
  documentNo: string | null;
  note: string | null;
  performedByEmail: string | null;
};

const TXN_META: Record<string, { label: string; icon: typeof ArrowDownToLine; color: string; sign: string }> = {
  receive: { label: "รับเข้า", icon: ArrowDownToLine, color: "text-sky-500", sign: "+" },
  issue:   { label: "เบิก",    icon: ArrowUpFromLine, color: "text-emerald-500", sign: "−" },
  return:  { label: "คืน",     icon: Undo2, color: "text-sky-500", sign: "+" },
  adjust:  { label: "ปรับยอด", icon: SlidersHorizontal, color: "text-amber-500", sign: "±" },
};

type Filter = "all" | "issue" | "receive";

/** ประวัติการเคลื่อนไหว — ตาราง (≥md) / การ์ด (<md) ข้อมูลชุดเดียวกัน
 *  ตัวกรองทำฝั่ง client ล้วน (ข้อมูล 200 แถวสุดท้ายโหลดมาแล้ว ไม่ต้องยิง query ใหม่ต่อการกดชิป) */
export function StockLedger({ transactions }: { transactions: LedgerTxn[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  // "รับเข้า" รวมรายการคืนของด้วย — ทั้งคู่คือของไหลกลับเข้าคลังเหมือนกันในสายตาผู้ใช้
  const shown = transactions.filter((t) =>
    filter === "all" ? true : filter === "issue" ? t.txnType === "issue" : t.txnType === "receive" || t.txnType === "return"
  );

  const chips: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "ทั้งหมด", count: transactions.length },
    { key: "issue", label: "เบิก", count: transactions.filter((t) => t.txnType === "issue").length },
    { key: "receive", label: "รับเข้า", count: transactions.filter((t) => t.txnType === "receive" || t.txnType === "return").length },
  ];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="font-manrope text-sm font-semibold">ประวัติการเคลื่อนไหว (Ledger)</h2>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button key={c.key} type="button" onClick={() => setFilter(c.key)}
              aria-pressed={filter === c.key}
              className={cn(
                "rounded-full border px-2.5 py-1 text-2xs font-medium tabular-nums transition-colors",
                filter === c.key
                  ? "border-primary/40 bg-primary/[0.12] text-primary"
                  : "border-border text-muted-foreground hover:text-foreground"
              )}>
              {c.label} {c.count}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="px-4 py-6 text-xs text-muted-foreground">ยังไม่มีรายการ</p>
      ) : (
        <>
          {/* ตาราง (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน */}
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
                {shown.map((t) => {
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
                        {t.employeeName ?? "-"}{t.departmentName ? ` · ${t.departmentName}` : ""}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {t.txnType === "receive" ? [t.vendorName, t.unitPrice != null ? formatCurrency(t.unitPrice) : null].filter(Boolean).join(" · ") || "-" : "-"}
                      </td>
                      <td className="px-4 py-2 text-xs">
                        {t.issueType === "customer" && (
                          <span className="text-amber-600 dark:text-amber-400">
                            ให้ลูกค้า: {t.recipientOrg ?? "-"}
                            {t.dataCategory ? ` (${t.dataCategory})` : ""}
                            {t.approverName ? ` · อนุมัติโดย ${t.approverName}` : ""}
                          </span>
                        )}
                        {t.issueType === "internal" && t.createdAssetId && (
                          <Link href={`/assets/item/${t.createdAssetId}`} className="text-primary hover:underline">
                            → Asset {t.createdAssetId}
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
            {shown.map((t) => {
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
                    {t.employeeName ?? "-"}{t.departmentName ? ` · ${t.departmentName}` : ""}
                  </p>
                  {t.txnType === "receive" && (t.vendorName || t.unitPrice != null) && (
                    <p className="text-2xs text-muted-foreground">{[t.vendorName, t.unitPrice != null ? formatCurrency(t.unitPrice) : null].filter(Boolean).join(" · ")}</p>
                  )}
                  {t.issueType === "customer" && (
                    <p className="text-2xs text-amber-600 dark:text-amber-400">
                      ให้ลูกค้า: {t.recipientOrg ?? "-"}{t.dataCategory ? ` (${t.dataCategory})` : ""}{t.approverName ? ` · อนุมัติโดย ${t.approverName}` : ""}
                    </p>
                  )}
                  {t.issueType === "internal" && t.createdAssetId && (
                    <Link href={`/assets/item/${t.createdAssetId}`} className="text-2xs text-primary hover:underline">→ Asset {t.createdAssetId}</Link>
                  )}
                  {(t.documentNo || t.note) && (
                    <p className="text-2xs text-muted-foreground">
                      {t.documentNo && <Badge variant="secondary" className="mr-1">{t.documentNo}</Badge>}
                      {t.note ?? ""}
                    </p>
                  )}
                  <p className="text-2xs text-muted-foreground">{t.performedByEmail ?? "-"}</p>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}
