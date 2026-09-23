"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, FileSpreadsheet, PackageCheck, Link2Off } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn, formatCurrency } from "@/lib/utils";
import type { ReorderRow, UnlinkedWaiting } from "@/lib/stock-reorder";
import { ReceiveStockDialog } from "./receive-stock-dialog";

const REASON: Record<ReorderRow["reason"], { label: string; cls: string }> = {
  waiting: { label: "มีคนรอ", cls: "border-violet/30 bg-violet/10 text-violet" },
  out: { label: "หมด", cls: "border-destructive/30 bg-destructive/10 text-destructive" },
  low: { label: "ใกล้หมด", cls: "border-warm/30 bg-warm/10 text-warm" },
};

/**
 * แท็บ "ต้องสั่ง" — สรุปยอดสำหรับเขียน PR ส่งฝ่ายจัดซื้อ (IT ไม่ได้เปิด PO เอง)
 * รวมของที่หมด/ต่ำกว่าจุดสั่งซื้อ + ของที่คำขอเบิกรออยู่ ("รอของเข้า") ในตารางเดียว
 * ตัวเลข "ควรสั่ง" มาจาก suggestedOrderQty ใน lib/stock-reorder.ts ที่เดียว — ติ๊กเลือกแล้วส่งออก Excel แนบ PR
 * ของเข้ามาแล้วกด "รับเข้า" ที่แถวเดียวกันได้เลย (ระบบจะเตือนต่อว่ามีคำขอไหนรอของชิ้นนั้น)
 */
export function ReorderTable({ rows, unlinked, vendorNames = [] }: { rows: ReorderRow[]; unlinked: UnlinkedWaiting[]; vendorNames?: string[] }) {
  const [receiving, setReceiving] = useState<ReorderRow | null>(null);

  async function exportPr(selected: ReorderRow[]) {
    const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
    downloadXlsxSingle("รายการสำหรับเขียน-PR", "ต้องสั่ง", selected.map((r, i) => ({
      "ลำดับ": i + 1,
      "รายการ": r.name,
      "รายละเอียด": r.detail ?? "",
      // 0 = คำนวณไม่ได้ (ไม่ได้ตั้งจุดสั่งซื้อและไม่มีคนรอ) — เว้นว่างให้กรอกเอง ไม่ใช่ 0 ที่ดูเหมือน "ไม่ต้องสั่ง"
      "จำนวนที่สั่ง": r.suggested > 0 ? r.suggested : "",
      "หน่วย": r.unit,
      "ราคา/หน่วย (ครั้งล่าสุด)": r.lastUnitPrice ?? "",
      "รวมโดยประมาณ": r.lastUnitPrice != null && r.suggested > 0 ? r.lastUnitPrice * r.suggested : "",
      "ร้านที่ซื้อล่าสุด": r.lastVendor ?? "",
      "เหตุผล": [
        r.waitingQty > 0 ? `คำขอรอ ${r.waitingQty} ${r.unit} (${r.waitingRequests.map((w) => w.requestNo).join(", ")})` : null,
        r.onHand <= 0 ? "ของหมด" : r.reorderLevel > 0 && r.onHand <= r.reorderLevel ? `คงเหลือ ${r.onHand} ต่ำกว่าจุดสั่งซื้อ ${r.reorderLevel}` : null,
      ].filter(Boolean).join(" · "),
    })));
  }

  const columns: Column<ReorderRow>[] = [
    {
      key: "name", label: "รายการ", sortable: true, sortValue: (r) => r.name, exportValue: (r) => r.name,
      render: (r) => (
        <div className="min-w-0">
          <Link href={`/stock/${r.stockItemId}`} className="font-medium text-foreground hover:text-primary hover:underline">{r.name}</Link>
          {r.detail && <p className="truncate text-2xs text-muted-foreground">{r.detail}</p>}
        </div>
      ),
    },
    {
      key: "reason", thClassName: "whitespace-nowrap", label: "เหตุผล", exportValue: (r) => REASON[r.reason].label,
      render: (r) => <span className={cn("inline-block whitespace-nowrap rounded-md border px-1.5 py-0.5 text-2xs font-semibold", REASON[r.reason].cls)}>{REASON[r.reason].label}</span>,
    },
    { key: "onHand", thClassName: "whitespace-nowrap", label: "คงเหลือ", sortable: true, sortValue: (r) => r.onHand, exportValue: (r) => r.onHand, className: "whitespace-nowrap tabular-nums", render: (r) => `${r.onHand} ${r.unit}` },
    { key: "reorderLevel", thClassName: "whitespace-nowrap", label: "จุดสั่งซื้อ", sortable: true, sortValue: (r) => r.reorderLevel, exportValue: (r) => r.reorderLevel, className: "whitespace-nowrap tabular-nums", render: (r) => (r.reorderLevel > 0 ? r.reorderLevel : "—") },
    {
      key: "waiting", thClassName: "whitespace-nowrap", label: "คำขอรอ", sortable: true, sortValue: (r) => r.waitingQty, exportValue: (r) => r.waitingQty,
      render: (r) => r.waitingQty === 0 ? <span className="text-muted-foreground">—</span> : (
        <div className="space-y-0.5 text-xs">
          <span className="font-semibold tabular-nums text-violet">{r.waitingQty} {r.unit}</span>
          <div className="flex flex-wrap gap-1">
            {r.waitingRequests.map((w) => (
              <Link key={w.requestNo} href={`/procurement/${w.requestNo}`} className="whitespace-nowrap font-mono text-2xs text-primary hover:underline" title={`${w.reporterName} · ${w.qty} ${r.unit}`}>
                {w.requestNo}
              </Link>
            ))}
          </div>
        </div>
      ),
    },
    {
      key: "suggested", thClassName: "whitespace-nowrap", label: "ควรสั่ง", sortable: true, sortValue: (r) => r.suggested, exportValue: (r) => r.suggested,
      render: (r) => r.suggested > 0
        ? <span className="whitespace-nowrap font-manrope text-base font-bold tabular-nums text-primary">{r.suggested} <span className="text-xs font-normal text-muted-foreground">{r.unit}</span></span>
        : <span className="text-xs text-muted-foreground" title="ยังไม่ได้ตั้งจุดสั่งซื้อ และไม่มีคำขอรอ — ระบุจำนวนเองตอนเขียน PR">ระบุเอง</span>,
    },
    {
      key: "lastVendor", thClassName: "whitespace-nowrap", label: "ซื้อล่าสุด", exportValue: (r) => r.lastVendor ?? "",
      render: (r) => r.lastVendor || r.lastUnitPrice != null ? (
        <div className="min-w-0 text-xs">
          {r.lastVendor && <p className="truncate text-foreground">{r.lastVendor}</p>}
          {r.lastUnitPrice != null && <p className="tabular-nums text-muted-foreground">{formatCurrency(r.lastUnitPrice)}/{r.unit}</p>}
        </div>
      ) : <span className="text-muted-foreground">—</span>,
    },
    {
      key: "actions", label: "", fixed: true,
      render: (r) => (
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={(e) => { e.stopPropagation(); setReceiving(r); }}
          aria-label={`รับ ${r.name} เข้าคลัง`}>
          <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" /> รับเข้า
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        ของที่หมด/ต่ำกว่าจุดสั่งซื้อ และของที่คำขอเบิกรออยู่ · <span className="text-foreground">ควรสั่ง</span> = เติมให้ถึง 2 เท่าของจุดสั่งซื้อ + ยอดที่คำขอรอ
        · ติ๊กเลือกแล้วกด &ldquo;ส่งออกสำหรับเขียน PR&rdquo;
      </p>
      <DataTable
        data={rows}
        columns={columns}
        getRowKey={(r) => r.stockItemId}
        tableId="stock-reorder"
        searchText={(r) => [r.name, r.detail, r.lastVendor, ...r.waitingRequests.map((w) => w.requestNo)].filter(Boolean).join(" ")}
        searchPlaceholder="ค้นหารายการ/ร้าน/เลขคำขอ…"
        statusOf={(r) => r.reason}
        statusFilters={[
          { key: "waiting", label: "มีคนรอ", count: rows.filter((r) => r.reason === "waiting").length },
          { key: "out", label: "หมด", count: rows.filter((r) => r.reason === "out").length },
          { key: "low", label: "ใกล้หมด", count: rows.filter((r) => r.reason === "low").length },
        ]}
        selectable
        bulkActions={(selected) => (
          <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={() => exportPr(selected)}>
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /> ส่งออกสำหรับเขียน PR ({selected.length})
          </Button>
        )}
        exportName="ต้องสั่ง"
        emptyIcon={<PackageCheck className="h-9 w-9 text-primary/60" aria-hidden="true" />}
        emptyText="ไม่มีของที่ต้องสั่ง — คลังพอและไม่มีคำขอรอของ"
      />

      {unlinked.length > 0 && (
        <Card className="space-y-2 border-violet/25 bg-violet/[0.03] p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Link2Off className="h-4 w-4 text-violet" aria-hidden="true" /> ของที่ยังไม่มีในทะเบียนคลัง ({unlinked.length})
          </p>
          <p className="text-xs text-muted-foreground">
            คำขอพิมพ์เป็นข้อความ ไม่ได้เลือกจากคลัง — คำนวณยอดรวมกับรายการด้านบนไม่ได้ กดเลขคำขอแล้วใช้ปุ่มแก้รายการเพื่อผูกกับของในคลัง
          </p>
          <ul className="divide-y divide-border/60">
            {unlinked.map((u, i) => (
              <li key={`${u.requestNo}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs">
                <span className="min-w-0 text-foreground">{u.itemDescription} <span className="tabular-nums text-muted-foreground">×{u.qty}</span></span>
                <span className="text-muted-foreground">
                  {u.reporterName} · <Link href={`/procurement/${u.requestNo}`} className="font-mono text-primary hover:underline">{u.requestNo}</Link>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {receiving && (
        <ReceiveStockDialog
          open={!!receiving}
          onOpenChange={(o) => !o && setReceiving(null)}
          stockItemId={receiving.stockItemId} unit={receiving.unit} onHand={receiving.onHand} vendorNames={vendorNames}
          onSuccess={() => setReceiving(null)}
        />
      )}
    </div>
  );
}
