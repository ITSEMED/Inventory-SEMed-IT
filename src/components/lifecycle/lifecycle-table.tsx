"use client";

import { useMemo, useState } from "react";
import { Download, ExternalLink, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { LifecycleRow } from "@/lib/lifecycle/report";

const num = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);
const age = (a: number | null) => (a == null ? "-" : a.toFixed(1));
const PAGE_SIZE = 25;

export function LifecycleTable({ rows }: { rows: LifecycleRow[] }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? rows.filter((r) => r.label.toLowerCase().includes(s) || r.categoryNameTh.toLowerCase().includes(s)) : rows;
  }, [rows, q]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function exportCsv() {
    downloadCsv(
      "lifecycle-report",
      ["asset_id", "หมวด", "อายุ(ปี)", "อายุใช้งาน(ปี)", "ราคาซื้อ", "มูลค่าคงเหลือ", "ค่าซ่อม", "ค่าวัสดุ(หมึก/แบต)", "TCO", "ปีที่ควรเปลี่ยน"],
      rows.map((r) => [r.assetId, r.categoryNameTh, age(r.ageYears), r.usefulLifeYears, r.purchasePrice, Math.round(r.bookValue), Math.round(r.repairCost), Math.round(r.consumableCost), Math.round(r.tco), r.replacementFiscalYearBE ?? "-"])
    );
  }

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">ไม่มีข้อมูล</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }}
            placeholder="ค้นหาอุปกรณ์/หมวด…"
            className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        </div>
        <button onClick={exportCsv} className="surface surface-interactive ml-auto flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <Download className="h-3.5 w-3.5" aria-hidden /> Export CSV
        </button>
      </div>
      {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">อุปกรณ์</th>
              <th className="py-2 pr-3 font-medium">อายุ</th>
              <th className="py-2 pr-3 text-right font-medium">มูลค่าคงเหลือ</th>
              <th className="py-2 pr-3 text-right font-medium">ค่าซ่อม</th>
              <th className="py-2 pr-3 text-right font-medium">ค่าวัสดุ</th>
              <th className="py-2 pr-3 text-right font-medium">TCO</th>
              <th className="py-2 pr-3 font-medium">เปลี่ยนปีงบ</th>
              <th className="py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={r.assetId} className="border-b border-border/50">
                <td className="py-2 pr-3 font-medium text-foreground">{r.label}</td>
                <td className="py-2 pr-3 tabular-nums text-muted-foreground">{r.ageYears == null ? "-" : `${age(r.ageYears)}/${r.usefulLifeYears}`}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-foreground">{num(r.bookValue)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{num(r.repairCost)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{num(r.consumableCost)}</td>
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

      {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง */}
      <div className="space-y-2 sm:hidden">
        {pageRows.map((r) => (
          <div key={r.assetId} className="space-y-1.5 rounded-xl border border-border p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-medium text-foreground">{r.label}</p>
              <a href={r.href} className="tap-target inline-flex shrink-0 items-center gap-1 text-xs text-primary hover:underline">เปิด <ExternalLink className="h-3 w-3" aria-hidden /></a>
            </div>
            <p className="text-2xs text-muted-foreground">อายุ {r.ageYears == null ? "-" : `${age(r.ageYears)}/${r.usefulLifeYears} ปี`} · เปลี่ยนปีงบ {r.replacementFiscalYearBE ?? "-"}</p>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 border-t border-border/60 pt-1.5 text-2xs">
              <div><p className="text-muted-foreground">มูลค่าคงเหลือ</p><p className="tabular-nums text-foreground">{num(r.bookValue)}</p></div>
              <div><p className="text-muted-foreground">TCO</p><p className="tabular-nums text-foreground">{num(r.tco)}</p></div>
              <div><p className="text-muted-foreground">ค่าซ่อม</p><p className="tabular-nums text-foreground">{num(r.repairCost)}</p></div>
              <div><p className="text-muted-foreground">ค่าวัสดุ</p><p className="tabular-nums text-foreground">{num(r.consumableCost)}</p></div>
            </div>
          </div>
        ))}
        {pageRows.length === 0 && <p className="rounded-xl border border-border py-6 text-center text-xs text-muted-foreground">ไม่พบรายการ</p>}
      </div>

      {/* เลขหน้า */}
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {filtered.length === 0 ? "ไม่พบรายการ" : `แสดง ${start + 1}–${Math.min(start + PAGE_SIZE, filtered.length)} จาก ${filtered.length.toLocaleString("th-TH")}`}
        </span>
        {pageCount > 1 && (
          <div className="flex items-center gap-1">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={current <= 1}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-border transition-colors hover:bg-muted disabled:opacity-40" aria-label="หน้าก่อนหน้า">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-1 tabular-nums">{current}/{pageCount}</span>
            <button onClick={() => setPage((p) => Math.min(pageCount, p + 1))} disabled={current >= pageCount}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-border transition-colors hover:bg-muted disabled:opacity-40" aria-label="หน้าถัดไป">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
