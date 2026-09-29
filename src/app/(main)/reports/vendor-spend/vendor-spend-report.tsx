"use client";
import { pdfCellText } from "@/lib/export/pdf-cell";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Store, Package, Coins } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { PERIOD_LABEL } from "@/lib/report-range";
import { ORG } from "@/lib/export/pdf-theme";

export type OverviewRow = { vendorId: number; vendorName: string; itemCount: number; lineCount: number; total: number };
export type ItemRow = {
  kind: "asset" | "stock"; key: string; vendorId: number; vendorName: string;
  label: string; qty: number; unit: string; unitPrice: number | null; lineTotal: number;
  date: string; href: string; refLabel: string;
};

const KIND_LABEL: Record<ItemRow["kind"], string> = { asset: "ครุภัณฑ์", stock: "คลังสิ้นเปลือง" };
const KIND_TONE: Record<ItemRow["kind"], string> = { asset: "bg-primary/10 text-primary", stock: "bg-warm/10 text-warm" };

export function VendorSpendReport({
  vendors, selectedVendorId, selectedVendorName, overviewRows, itemRows, period, from, to, rangeLabel, preparedBy,
}: {
  vendors: { id: number; name: string }[];
  selectedVendorId: number | null;
  selectedVendorName: string | null;
  overviewRows: OverviewRow[];
  itemRows: ItemRow[];
  period: string; from?: string; to?: string; rangeLabel: string;
  preparedBy?: { name: string; jobTitle?: string | null };
}) {
  const router = useRouter();
  const basePath = "/reports/vendor-spend";
  const [exportRows, setExportRows] = useState<ItemRow[]>(itemRows);
  // ต้องอยู่ก่อน early return ของโหมดภาพรวมด้านล่าง — hook เรียกมีเงื่อนไขไม่ได้ (rules-of-hooks)
  const dateRange = useMemo(() => ({ key: "date", label: "วันที่", valueOf: (r: ItemRow) => r.date }), []);

  function goVendor(v: string) {
    const q = new URLSearchParams({ period });
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (v) q.set("vendor", v);
    router.push(`${basePath}?${q.toString()}`);
  }

  const totalAll = overviewRows.reduce((s, r) => s + r.total, 0);
  const totalSelected = itemRows.reduce((s, r) => s + r.lineTotal, 0);

  const vendorSelect = (
    <Select value={selectedVendorId != null ? String(selectedVendorId) : ""} onChange={(e) => goVendor(e.target.value)} className="w-56" aria-label="เลือกร้านค้า">
      <option value="">— ภาพรวมทุกร้าน —</option>
      {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
    </Select>
  );

  // ── โหมดภาพรวม: ยังไม่เลือกร้าน ──
  if (selectedVendorId == null) {
    const excelRows = overviewRows.map((r) => ({
      "ร้านค้า": r.vendorName, "จำนวนชิ้น": r.itemCount, "จำนวนรายการ": r.lineCount, "ยอดรวม": r.total,
    }));
    const pdfCols = ["ร้านค้า", "จำนวนชิ้น", "จำนวนรายการ", "ยอดรวม"];
    const pdfSpec = overviewRows.length ? {
      title: "รายงานค่าใช้จ่ายตามร้านค้า",
      org: ORG,
      docSlug: "vendor-spend",
      generatedAt: formatDateTime(new Date()),
      filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[period] ?? "กำหนดเอง"} · ${rangeLabel}`,
      kpis: [
        { label: "ร้านค้าทั้งหมด", value: `${overviewRows.length}` },
        { label: "ยอดซื้อรวมทุกร้าน", value: formatCurrency(totalAll) },
      ],
      logo: true,
      appendix: true,
      preparedBy,
      table: {
        heading: `ค่าใช้จ่ายแยกตามร้านค้า (${overviewRows.length})`,
        columns: pdfCols,
        rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
      },
    } : undefined;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {vendorSelect}
        </div>
        <ReportToolbar basePath={basePath} period={period} from={from} to={to} excelRows={excelRows} excelName="vendor-spend-overview" pdfSpec={pdfSpec} pdfName="vendor-spend-overview" />

        {overviewRows.length === 0 ? (
          <EmptyState icon={<Store className="h-6 w-6" />} title="ยังไม่มีข้อมูลการซื้อในช่วงที่เลือก" description="ลองเปลี่ยนช่วงเวลา หรือเลือกร้านค้าที่ต้องการดูโดยตรง" />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-2.5 text-sm">
              <span className="flex items-center gap-1.5 font-medium text-primary"><Coins className="h-4 w-4" /> ยอดซื้อรวมทุกร้าน</span>
              <span className="tabular-nums text-foreground">{formatCurrency(totalAll)}</span>
              <span className="tabular-nums text-muted-foreground">{overviewRows.length} ร้าน</span>
            </div>
            <Card className="overflow-hidden p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border-strong bg-muted/30 text-left text-xs text-muted-foreground">
                      <th className="px-4 py-2.5 font-medium">ร้านค้า</th>
                      <th className="px-4 py-2.5 text-right font-medium">จำนวนชิ้น</th>
                      <th className="px-4 py-2.5 text-right font-medium">จำนวนรายการ</th>
                      <th className="px-4 py-2.5 text-right font-medium">ยอดรวม</th>
                      <th className="px-4 py-2.5 text-right font-medium">% ของยอดรวม</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overviewRows.map((r) => {
                      const pct = totalAll > 0 ? (r.total / totalAll) * 100 : 0;
                      return (
                        <tr key={r.vendorId} onClick={() => goVendor(String(r.vendorId))}
                          className="cursor-pointer border-b border-border/50 transition-colors last:border-0 hover:bg-foreground/[0.03]">
                          <td className="px-4 py-2.5 font-medium text-foreground">{r.vendorName}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-foreground">{r.itemCount.toLocaleString("th-TH")}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{r.lineCount.toLocaleString("th-TH")}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-foreground">{formatCurrency(r.total)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{pct.toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
      </div>
    );
  }

  // ── โหมดรายร้าน: เลือกร้านแล้ว โชว์รายการซื้อทีละชิ้น ──
  const columns: Column<ItemRow>[] = [
    {
      key: "kind", label: "ประเภท", sortable: true, sortValue: (r) => r.kind, filterText: (r) => KIND_LABEL[r.kind],
      render: (r) => <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", KIND_TONE[r.kind])}>{KIND_LABEL[r.kind]}</span>,
    },
    {
      key: "label", label: "รายการ", sortable: true, sortValue: (r) => r.label, filterText: (r) => `${r.label} ${r.refLabel}`,
      render: (r) => (
        <a href={r.href} className="text-primary hover:underline">
          {r.label}
          <span className="ml-1.5 font-mono text-2xs text-muted-foreground" translate="no">{r.refLabel}</span>
        </a>
      ),
    },
    {
      key: "qty", label: "จำนวน", sortable: true, sortValue: (r) => r.qty, className: "text-right",
      render: (r) => <span className="tabular-nums text-foreground">{r.qty.toLocaleString("th-TH")} {r.unit}</span>,
    },
    {
      key: "unitPrice", label: "ราคา/หน่วย", sortable: true, sortValue: (r) => r.unitPrice ?? 0, className: "text-right",
      exportValue: (r) => r.unitPrice ?? "",
      render: (r) => <span className="tabular-nums text-muted-foreground">{r.unitPrice != null ? formatCurrency(r.unitPrice) : "-"}</span>,
    },
    {
      key: "lineTotal", label: "รวม", sortable: true, sortValue: (r) => r.lineTotal, className: "text-right",
      render: (r) => <span className="tabular-nums font-semibold text-foreground">{formatCurrency(r.lineTotal)}</span>,
    },
    {
      key: "date", label: "วันที่", sortable: true, sortValue: (r) => new Date(r.date).getTime(),
      render: (r) => <span className="text-xs text-muted-foreground">{formatDate(r.date)}</span>,
    },
  ];

  const searchText = (r: ItemRow) => `${r.label} ${r.refLabel}`;

  const excelRows = exportRows.map((r) => ({
    "ประเภท": KIND_LABEL[r.kind], "รายการ": r.label, "รหัสอ้างอิง": r.refLabel,
    "จำนวน": r.qty, "หน่วย": r.unit, "ราคา/หน่วย": r.unitPrice ?? "", "รวม": r.lineTotal, "วันที่": formatDate(r.date),
  }));
  const pdfCols = ["ประเภท", "รายการ", "จำนวน", "ราคา/หน่วย", "รวม", "วันที่"];
  const pdfSpec = exportRows.length ? {
    title: `รายงานค่าใช้จ่าย — ${selectedVendorName ?? ""}`,
    org: ORG,
    docSlug: "vendor-spend",
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ร้านค้า: ${selectedVendorName ?? "-"} · ช่วงเวลา: ${PERIOD_LABEL[period] ?? "กำหนดเอง"} · ${rangeLabel}`,
    kpis: [
      { label: "จำนวนรายการ", value: `${exportRows.length}` },
      { label: "ยอดรวม", value: formatCurrency(exportRows.reduce((s, r) => s + r.lineTotal, 0)) },
    ],
    logo: true,
    appendix: true,
    preparedBy,
    table: {
      heading: `รายการซื้อจาก ${selectedVendorName ?? ""} (${exportRows.length})`,
      columns: pdfCols,
      rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
    },
  } : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {vendorSelect}
      </div>
      <ReportToolbar basePath={basePath} period={period} from={from} to={to} keepParams={{ vendor: String(selectedVendorId) }} excelRows={excelRows} excelName={`vendor-spend-${selectedVendorName ?? selectedVendorId}`} pdfSpec={pdfSpec} pdfName={`vendor-spend-${selectedVendorName ?? selectedVendorId}`} />

      {itemRows.length === 0 ? (
        <EmptyState icon={<Package className="h-6 w-6" />} title={`ยังไม่มีรายการซื้อจาก ${selectedVendorName ?? "ร้านนี้"} ในช่วงที่เลือก`} description="ลองเปลี่ยนช่วงเวลาดู" />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-2.5 text-sm">
            <span className="flex items-center gap-1.5 font-medium text-primary"><Coins className="h-4 w-4" /> ยอดรวม</span>
            <span className="tabular-nums text-foreground">{formatCurrency(totalSelected)}</span>
            <span className="tabular-nums text-muted-foreground">{itemRows.length} รายการ</span>
          </div>
          <DataTable
            data={itemRows}
            columns={columns}
            getRowKey={(r) => r.key}
            searchText={searchText}
            searchPlaceholder="ค้นหารายการ…"
            tableId="reports-vendor-spend"
            perPage={25}
            urlState
            onFilteredChange={setExportRows}
            dateRange={dateRange}
            emptyText={`ยังไม่มีรายการซื้อจาก ${selectedVendorName ?? "ร้านนี้"} ในช่วงที่เลือก`}
          />
        </>
      )}
    </div>
  );
}
