"use client";

import { Download, ExternalLink } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { LifecycleRow } from "@/lib/lifecycle/report";

const num = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);
const age = (a: number | null) => (a == null ? "-" : a.toFixed(1));

export function LifecycleTable({ rows }: { rows: LifecycleRow[] }) {
  function exportCsv() {
    downloadCsv(
      "lifecycle-report",
      ["asset_id", "หมวด", "อายุ(ปี)", "อายุใช้งาน(ปี)", "ราคาซื้อ", "มูลค่าคงเหลือ", "ค่าซ่อมสะสม", "TCO", "ปีที่ควรเปลี่ยน"],
      rows.map((r) => [r.assetId, r.categoryNameTh, age(r.ageYears), r.usefulLifeYears, r.purchasePrice, Math.round(r.bookValue), r.repairCostTotal, Math.round(r.tco), r.replacementFiscalYearBE ?? "-"])
    );
  }

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">ไม่มีข้อมูล</p>;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button onClick={exportCsv} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <Download className="h-3.5 w-3.5" aria-hidden /> Export CSV
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">อุปกรณ์</th>
              <th className="py-2 pr-3 font-medium">อายุ</th>
              <th className="py-2 pr-3 text-right font-medium">มูลค่าคงเหลือ</th>
              <th className="py-2 pr-3 text-right font-medium">ค่าซ่อมสะสม</th>
              <th className="py-2 pr-3 text-right font-medium">TCO</th>
              <th className="py-2 pr-3 font-medium">เปลี่ยนปีงบ</th>
              <th className="py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.assetId} className="border-b border-border/50">
                <td className="py-2 pr-3 font-medium text-foreground">{r.label}</td>
                <td className="py-2 pr-3 tabular-nums text-muted-foreground">{r.ageYears == null ? "-" : `${age(r.ageYears)}/${r.usefulLifeYears}`}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-foreground">{num(r.bookValue)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{num(r.repairCostTotal)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-foreground">{num(r.tco)}</td>
                <td className="py-2 pr-3 tabular-nums text-muted-foreground">{r.replacementFiscalYearBE ?? "-"}</td>
                <td className="py-2">
                  <a href={r.href} className="inline-flex items-center gap-1 text-primary hover:underline">เปิด <ExternalLink className="h-3 w-3" aria-hidden /></a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
