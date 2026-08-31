"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal, Undo2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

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
  repairTicketNo: string | null;
  /** วันหมดประกันของล็อตที่รับเข้าครั้งนี้ (เฉพาะแถว txnType=receive) */
  warrantyEnd: string | Date | null;
  /** วันหมดประกันของอะไหล่ที่เบิกครั้งนี้ (เฉพาะแถว txnType=issue ที่ผูกใบซ่อม) */
  partWarrantyEnd: string | Date | null;
  documentNo: string | null;
  note: string | null;
  performedByEmail: string | null;
};

const TXN_META: Record<string, { label: string; icon: typeof ArrowDownToLine; color: string; sign: string }> = {
  receive: { label: "รับเข้า", icon: ArrowDownToLine, color: "text-violet", sign: "+" },
  issue:   { label: "เบิก",    icon: ArrowUpFromLine, color: "text-primary", sign: "−" },
  return:  { label: "คืน",     icon: Undo2, color: "text-violet", sign: "+" },
  adjust:  { label: "ปรับยอด", icon: SlidersHorizontal, color: "text-warm", sign: "±" },
};

/** ป้ายสถานะแบบพิลล์สีต่อ txnType — ให้คอลัมน์ "ประเภท" อ่านเร็วกว่าไอคอน+ตัวหนังสือมุ่งเดิม */
const TXN_PILL: Record<string, string> = {
  receive: "bg-violet/10 text-violet",
  issue: "bg-primary/10 text-primary",
  return: "bg-violet/10 text-violet",
  adjust: "bg-warm/10 text-warm",
};

type Filter = "all" | "issue" | "receive";

/** ผู้เบิก/ปลายทางของแถวเดียว — รวม 3 กรณีเดิม (ลูกค้า/asset ที่สร้าง/พนักงาน+แผนก) ให้เป็นคอลัมน์เดียว
 *  เพราะไม่มีแถวไหนมีมากกว่าหนึ่งกรณีพร้อมกันอยู่แล้ว การกางเป็นหลายคอลัมน์เดิมเลยว่างซ้ำซ้อนแทบทุกแถว */
function txnParty(t: LedgerTxn): { text: string; tone?: string; href?: string } {
  if (t.issueType === "customer") {
    return { text: `ให้ลูกค้า: ${t.recipientOrg ?? "-"}${t.dataCategory ? ` (${t.dataCategory})` : ""}`, tone: "text-warm" };
  }
  if (t.issueType === "internal" && t.createdAssetId) {
    return { text: `→ Asset ${t.createdAssetId}`, href: `/assets/item/${t.createdAssetId}` };
  }
  if (t.repairTicketNo) {
    return { text: `→ ใบซ่อม ${t.repairTicketNo}`, href: `/repairs/${t.repairTicketNo}` };
  }
  if (t.employeeName || t.departmentName) {
    return { text: [t.employeeName, t.departmentName].filter(Boolean).join(" · ") };
  }
  return { text: "-" };
}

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
          {/* ตาราง (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน
              เดิม 9 คอลัมน์แน่นเกินไป อ่านยาก — รวม "ผู้เบิก/แผนก" กับ "ปลายทาง" เป็นคอลัมน์เดียว (ไม่มีรายการไหน
              มีทั้งคู่พร้อมกันอยู่แล้ว) และย้ายร้าน/ราคาซื้อ + หมายเหตุ ไปเป็นบรรทัดรองใต้ "เอกสาร" แทนที่จะกางเป็น
              คอลัมน์แยก ให้เหลือ 7 คอลัมน์ตามที่ออกแบบไว้ */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2 text-left">วันที่</th>
                  <th className="px-4 py-2 text-left">ประเภท</th>
                  <th className="px-4 py-2 text-right">จำนวน</th>
                  <th className="px-4 py-2 text-right">คงเหลือ</th>
                  <th className="px-4 py-2 text-left">ผู้เบิก / ปลายทาง</th>
                  <th className="px-4 py-2 text-left">เอกสาร</th>
                  <th className="px-4 py-2 text-right">ผู้ทำรายการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((t) => {
                  const meta = TXN_META[t.txnType] ?? TXN_META.adjust;
                  const party = txnParty(t);
                  const docSub = [
                    t.txnType === "receive" ? [t.vendorName, t.unitPrice != null ? formatCurrency(t.unitPrice) : null].filter(Boolean).join(" · ") : null,
                    t.note,
                    (t.warrantyEnd || t.partWarrantyEnd) ? `รับประกันถึง ${formatDate(t.warrantyEnd ?? t.partWarrantyEnd)}` : null,
                  ].filter(Boolean).join(" · ");
                  return (
                    <tr key={t.id} className="hover:bg-foreground/[0.02]">
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-muted-foreground">{formatDateTime(t.createdAt)}</td>
                      <td className="px-4 py-2">
                        <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold", TXN_PILL[t.txnType] ?? TXN_PILL.adjust)}>
                          {meta.label}
                        </span>
                      </td>
                      <td className={`px-4 py-2 text-right font-mono text-xs font-semibold tabular-nums ${meta.color}`}>{meta.sign}{t.quantity}</td>
                      <td className="px-4 py-2 text-right font-mono text-xs tabular-nums text-foreground">{t.balanceAfter}</td>
                      <td className="max-w-[220px] px-4 py-2 text-xs">
                        {party.href ? (
                          <Link href={party.href} className="truncate text-primary hover:underline">{party.text}</Link>
                        ) : (
                          <span className={cn("truncate", party.tone ?? "text-muted-foreground")}>{party.text}</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-xs">
                        {t.documentNo && <Badge variant="secondary" className="mr-1 align-middle">{t.documentNo}</Badge>}
                        {docSub && <p className="mt-0.5 truncate text-2xs text-muted-foreground">{docSub}</p>}
                        {!t.documentNo && !docSub && <span className="text-muted-foreground">-</span>}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-2xs text-muted-foreground">{t.performedByEmail ?? "-"}</td>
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
              const party = txnParty(t);
              const docSub = [
                t.txnType === "receive" ? [t.vendorName, t.unitPrice != null ? formatCurrency(t.unitPrice) : null].filter(Boolean).join(" · ") : null,
                t.note,
                (t.warrantyEnd || t.partWarrantyEnd) ? `รับประกันถึง ${formatDate(t.warrantyEnd ?? t.partWarrantyEnd)}` : null,
              ].filter(Boolean).join(" · ");
              return (
                <div key={t.id} className="space-y-1.5 rounded-xl border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold", TXN_PILL[t.txnType] ?? TXN_PILL.adjust)}>{meta.label}</span>
                    <span className="shrink-0 font-mono text-2xs text-muted-foreground">{formatDateTime(t.createdAt)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-mono font-semibold tabular-nums ${meta.color}`}>{meta.sign}{t.quantity}</span>
                    <span className="text-muted-foreground">คงเหลือ <span className="font-mono tabular-nums text-foreground">{t.balanceAfter}</span></span>
                  </div>
                  {party.href ? (
                    <Link href={party.href} className="block text-2xs text-primary hover:underline">{party.text}</Link>
                  ) : (
                    <p className={cn("text-2xs", party.tone ?? "text-muted-foreground")}>{party.text}</p>
                  )}
                  {(t.documentNo || docSub) && (
                    <p className="text-2xs text-muted-foreground">
                      {t.documentNo && <Badge variant="secondary" className="mr-1">{t.documentNo}</Badge>}
                      {docSub}
                    </p>
                  )}
                  <p className="font-mono text-2xs text-muted-foreground">{t.performedByEmail ?? "-"}</p>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}
