"use client";
import { Select } from "@/components/ui/select";
import { pdfCellText } from "@/lib/export/pdf-cell";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { NxFinanceTable, type FinCol } from "@/components/reports/nx-finance-table";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { PERIOD_LABEL } from "@/lib/report-range";
import { ORG } from "@/lib/export/pdf-theme";
import "@/components/reports/nx-report-finance.css";
import { compareDelta } from "@/lib/report-compare";

export type OverviewRow = { vendorId: number; vendorName: string; itemCount: number; lineCount: number; total: number };
export type ItemRow = {
  kind: "asset" | "stock"; key: string; vendorId: number; vendorName: string;
  label: string; qty: number; unit: string; unitPrice: number | null; lineTotal: number;
  date: string; href: string; refLabel: string;
};

const BASE_PATH = "/reports/vendor-spend";
const KIND_LABEL: Record<ItemRow["kind"], string> = { asset: "ครุภัณฑ์", stock: "คลังสิ้นเปลือง" };
const KIND_TONE: Record<ItemRow["kind"], string> = { asset: "c-info", stock: "c-warn" };
const KIND_ORDER: readonly ItemRow["kind"][] = ["asset", "stock"];

type Shared = {
  vendors: { id: number; name: string }[];
  selectedVendorId: number | null;
  period: string; from?: string; to?: string; rangeLabel: string;
  preparedBy?: { name: string; jobTitle?: string | null };
  /** ยอดของงวดก่อน (ช่วงก่อนหน้าที่ยาวเท่ากัน ตัวกรองร้านเดียวกัน) — หน้าสรุป PDF เทียบงวดก่อน */
  prev?: { word: string; label: string; total: number; lines: number; vendors: number };
};

export function VendorSpendReport({ selectedVendorName, overviewRows, itemRows, ...shared }: Shared & {
  selectedVendorName: string | null;
  overviewRows: OverviewRow[];
  itemRows: ItemRow[];
}) {
  return shared.selectedVendorId == null
    ? <OverviewMode {...shared} overviewRows={overviewRows} />
    : <VendorMode {...shared} vendorId={shared.selectedVendorId} vendorName={selectedVendorName} itemRows={itemRows} />;
}

function VendorPicker({ vendors, selectedVendorId, period, from, to }: Shared) {
  const go = useGoVendor(period, from, to);
  return (
    <div className="nxfn-pick">
      <label className="nxfn-fld wide">
        ร้านค้า
        <Select className="nxdm-in" value={selectedVendorId != null ? String(selectedVendorId) : ""} onChange={(e) => go(e.target.value)} aria-label="เลือกร้านค้า">
          <option value="">— ภาพรวมทุกร้าน —</option>
          {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </Select>
      </label>
    </div>
  );
}

function useGoVendor(period: string, from?: string, to?: string) {
  const router = useRouter();
  return useCallback((v: string) => {
    const q = new URLSearchParams({ period });
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (v) q.set("vendor", v);
    router.push(`${BASE_PATH}?${q.toString()}`);
  }, [router, period, from, to]);
}

// ── โหมดภาพรวม: ยังไม่เลือกร้าน ──
type OverviewView = OverviewRow & { pct: number };
const OVERVIEW_COLUMNS: FinCol<OverviewView>[] = [
  { key: "vendorName", label: "ร้านค้า", fixed: true, sortValue: (r) => r.vendorName, render: (r) => r.vendorName },
  { key: "itemCount", label: "จำนวนชิ้น", cls: "r", sortValue: (r) => r.itemCount, render: (r) => r.itemCount.toLocaleString("th-TH") },
  { key: "lineCount", label: "จำนวนรายการ", cls: "r", sortValue: (r) => r.lineCount, render: (r) => <span className="nxrt-muted">{r.lineCount.toLocaleString("th-TH")}</span> },
  { key: "total", label: "ยอดรวม", cls: "r", sortValue: (r) => r.total, render: (r) => <b style={{ fontWeight: 500 }}>{formatCurrency(r.total)}</b> },
  {
    key: "pct", label: "% ของยอดรวม", cls: "r", sortValue: (r) => r.pct,
    render: (r) => <>{r.pct.toFixed(1)}%<span className="nxfn-share" style={{ ["--p" as string]: `${Math.min(100, r.pct)}%` }} aria-hidden="true" /></>,
  },
];
const overviewKey = (r: OverviewView) => r.vendorId;
const overviewSearch = (r: OverviewView) => r.vendorName;
const overviewRowLabel = (r: OverviewView) => `ดูรายการที่ซื้อจาก ${r.vendorName}`;

function OverviewMode({ overviewRows, ...shared }: Shared & { overviewRows: OverviewRow[] }) {
  const { period, from, to, rangeLabel, preparedBy, prev } = shared;
  const go = useGoVendor(period, from, to);
  const totalAll = overviewRows.reduce((s, r) => s + r.total, 0);
  const rows = useMemo<OverviewView[]>(
    () => overviewRows.map((r) => ({ ...r, pct: totalAll > 0 ? (r.total / totalAll) * 100 : 0 })),
    [overviewRows, totalAll],
  );
  // ชุดที่ตารางค้นหา/เรียงแล้ว — Excel/PDF ออกตามที่เห็น (ไม่ได้ค้นหา = ทุกร้านเหมือนเดิม)
  const [exportRows, setExportRows] = useState<OverviewView[]>(rows);
  const openVendor = useCallback((r: OverviewView) => go(String(r.vendorId)), [go]);

  const excelRows = exportRows.map((r) => ({
    "ร้านค้า": r.vendorName, "จำนวนชิ้น": r.itemCount, "จำนวนรายการ": r.lineCount, "ยอดรวม": r.total,
  }));
  const pdfCols = ["ร้านค้า", "จำนวนชิ้น", "จำนวนรายการ", "ยอดรวม"];
  const expTotal = exportRows.reduce((s, r) => s + r.total, 0);
  const expLines = exportRows.reduce((s, r) => s + r.lineCount, 0);
  const top5 = [...exportRows].sort((a, b) => b.total - a.total).slice(0, 5);
  const top5Pct = expTotal > 0 ? Math.round((top5.reduce((s, r) => s + r.total, 0) / expTotal) * 100) : 0;
  const leader = top5[0];
  const cmp = (cur: number, p: number | undefined, money = false) =>
    prev ? compareDelta(cur, prev.lines ? p : null, { word: prev.word, format: money ? (n) => formatCurrency(n) : undefined }) : {};
  const pdfSpec = exportRows.length ? {
    title: "รายงานค่าใช้จ่ายตามร้านค้า",
    org: ORG,
    docSlug: "vendor-spend",
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[period] ?? "กำหนดเอง"} · ${rangeLabel}${prev ? ` · เทียบกับ${prev.word} (${prev.label})` : ""}`,
    kpis: [
      { label: "ยอดซื้อรวมทุกร้าน", value: formatCurrency(expTotal), ...cmp(expTotal, prev?.total, true) },
      { label: "ร้านค้าทั้งหมด", value: `${exportRows.length}`, ...cmp(exportRows.length, prev?.vendors) },
      { label: "จำนวนรายการซื้อ", value: `${expLines}`, ...cmp(expLines, prev?.lines) },
      { label: "5 ร้านแรก", value: `${top5Pct}%`, delta: "ของยอดซื้อทั้งช่วง", ...(top5Pct >= 70 && exportRows.length > 5 ? { tone: "warn" as const } : {}) },
    ],
    // การกระจุกตัวของยอดซื้อ — ผู้บริหารมักถามว่า "พึ่งร้านไหนอยู่ร้านเดียวหรือเปล่า"
    callouts: leader && exportRows.length > 5 && top5Pct >= 60
      ? [{ tone: "warn" as const, text: `ยอดซื้อกระจุกที่ 5 ร้านแรก (${top5Pct}%) — รายใหญ่สุด ${leader.vendorName} ${expTotal > 0 ? Math.round((leader.total / expTotal) * 100) : 0}% ของยอดทั้งช่วง` }]
      : [],
    charts: [
      { type: "ranked" as const, heading: "ร้านค้า 10 อันดับแรก (บาท)", items: [...exportRows].sort((a, b) => b.total - a.total).slice(0, 10).map((r) => ({ name: r.vendorName, count: Math.round(r.total) })) },
      { type: "donut" as const, heading: "สัดส่วนยอดซื้อ", items: [...top5.map((r) => ({ name: r.vendorName, count: Math.round(r.total) })), ...(exportRows.length > 5 ? [{ name: "ร้านอื่น ๆ", count: Math.round(expTotal - top5.reduce((s, r) => s + r.total, 0)) }] : [])] },
    ],
    logo: true,
    appendix: true,
    appendixHeading: `ภาคผนวก — ค่าใช้จ่ายแยกตามร้านค้าทั้งหมด (${exportRows.length})`,
    preparedBy,
    table: {
      heading: `ค่าใช้จ่ายแยกตามร้านค้า (${exportRows.length})`,
      columns: pdfCols,
      colFlex: [3, 1, 1, 1.4],
      rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
    },
  } : undefined;

  return (
    <>
      <VendorPicker {...shared} />
      <NxReportToolbar basePath={BASE_PATH} period={period} from={from} to={to} excelRows={excelRows} excelName="vendor-spend-overview" pdfSpec={pdfSpec} pdfName="vendor-spend-overview" />

      {overviewRows.length === 0 ? (
        <section className="nx-card nx-still">
          <div className="nxdm-empty"><b>ยังไม่มีข้อมูลการซื้อในช่วงที่เลือก</b>ลองเปลี่ยนช่วงเวลา หรือเลือกร้านค้าที่ต้องการดูโดยตรง</div>
        </section>
      ) : (
        <>
          <div className="nxfn-kpis">
            <section className="nx-card nx-still nxdm-tile">
              <h3>ยอดซื้อรวมทุกร้าน</h3>
              <strong className="md">{formatCurrency(totalAll)}</strong>
            </section>
            <section className="nx-card nx-still nxdm-tile">
              <h3>ร้านค้า</h3>
              <strong className="md">{overviewRows.length.toLocaleString("th-TH")}<span>ร้าน</span></strong>
            </section>
          </div>
          <NxFinanceTable
            data={rows}
            columns={OVERVIEW_COLUMNS}
            getRowKey={overviewKey}
            searchText={overviewSearch}
            searchPlaceholder="ค้นหาร้านค้า…"
            searchLabel="ค้นหาร้านค้า"
            onRowClick={openVendor}
            rowLabel={overviewRowLabel}
            tableId="reports-vendor-spend-overview"
            perPage={25}
            onFilteredChange={setExportRows}
            emptyText="ไม่พบร้านค้าที่ตรงกับคำค้น"
          />
        </>
      )}
    </>
  );
}

// ── โหมดรายร้าน: เลือกร้านแล้ว โชว์รายการซื้อทีละชิ้น ──
const ITEM_COLUMNS: FinCol<ItemRow>[] = [
  {
    key: "kind", label: "ประเภท", sortValue: (r) => r.kind, filterText: (r) => KIND_LABEL[r.kind],
    render: (r) => <span className={`nxfn-tag ${KIND_TONE[r.kind]}`}>{KIND_LABEL[r.kind]}</span>,
  },
  {
    key: "label", label: "รายการ", sortValue: (r) => r.label, filterText: (r) => `${r.label} ${r.refLabel}`,
    render: (r) => <><Link href={r.href} className="nxfn-lnk">{r.label}</Link><small className="nxrt-mono" translate="no">{r.refLabel}</small></>,
  },
  { key: "qty", label: "จำนวน", cls: "r", sortValue: (r) => r.qty, render: (r) => `${r.qty.toLocaleString("th-TH")} ${r.unit}` },
  {
    key: "unitPrice", label: "ราคา/หน่วย", cls: "r", sortValue: (r) => r.unitPrice ?? 0, isNil: (r) => r.unitPrice == null,
    render: (r) => <span className="nxrt-muted">{r.unitPrice != null ? formatCurrency(r.unitPrice) : "-"}</span>,
  },
  { key: "lineTotal", label: "รวม", cls: "r", sortValue: (r) => r.lineTotal, render: (r) => <b style={{ fontWeight: 500 }}>{formatCurrency(r.lineTotal)}</b> },
  { key: "date", label: "วันที่", cls: "nw", sortValue: (r) => new Date(r.date).getTime(), render: (r) => <span className="nxrt-muted">{formatDate(r.date)}</span> },
];
const ITEM_DATE_RANGE = { key: "date", label: "วันที่", valueOf: (r: ItemRow) => r.date };
const itemKey = (r: ItemRow) => r.key;
const itemSearch = (r: ItemRow) => `${r.label} ${r.refLabel}`;
const itemKind = (r: ItemRow) => r.kind;

function VendorMode({ vendorId, vendorName, itemRows, ...shared }: Shared & { vendorId: number; vendorName: string | null; itemRows: ItemRow[] }) {
  const { period, from, to, rangeLabel, preparedBy, prev } = shared;
  const [exportRows, setExportRows] = useState<ItemRow[]>(itemRows);
  const [kindFilter, setKindFilter] = useState("all");
  const totalSelected = itemRows.reduce((s, r) => s + r.lineTotal, 0);
  const byKind = KIND_ORDER.map((k) => {
    const list = itemRows.filter((r) => r.kind === k);
    return { key: k, count: list.length, value: list.reduce((s, r) => s + r.lineTotal, 0) };
  }).filter((k) => k.count > 0);

  const excelRows = exportRows.map((r) => ({
    "ประเภท": KIND_LABEL[r.kind], "รายการ": r.label, "รหัสอ้างอิง": r.refLabel,
    "จำนวน": r.qty, "หน่วย": r.unit, "ราคา/หน่วย": r.unitPrice ?? "", "รวม": r.lineTotal, "วันที่": formatDate(r.date),
  }));
  const pdfCols = ["ประเภท", "รายการ", "จำนวน", "ราคา/หน่วย", "รวม", "วันที่"];
  const pdfSpec = exportRows.length ? {
    title: `รายงานค่าใช้จ่าย — ${vendorName ?? ""}`,
    org: ORG,
    docSlug: "vendor-spend",
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ร้านค้า: ${vendorName ?? "-"} · ช่วงเวลา: ${PERIOD_LABEL[period] ?? "กำหนดเอง"} · ${rangeLabel}${prev ? ` · เทียบกับ${prev.word} (${prev.label})` : ""}`,
    kpis: [
      { label: "จำนวนรายการ", value: `${exportRows.length}`, ...(prev ? compareDelta(exportRows.length, prev.lines || null, { word: prev.word }) : {}) },
      { label: "ยอดรวม", value: formatCurrency(exportRows.reduce((s, r) => s + r.lineTotal, 0)), ...(prev ? compareDelta(exportRows.reduce((s, r) => s + r.lineTotal, 0), prev.lines ? prev.total : null, { word: prev.word, format: (n) => formatCurrency(n) }) : {}) },
    ],
    logo: true,
    appendix: true,
    preparedBy,
    table: {
      heading: `รายการซื้อจาก ${vendorName ?? ""} (${exportRows.length})`,
      columns: pdfCols,
      rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
    },
  } : undefined;
  const fileName = `vendor-spend-${vendorName ?? vendorId}`;
  const emptyTitle = `ยังไม่มีรายการซื้อจาก ${vendorName ?? "ร้านนี้"} ในช่วงที่เลือก`;

  return (
    <>
      <VendorPicker {...shared} />
      <NxReportToolbar basePath={BASE_PATH} period={period} from={from} to={to} keepParams={{ vendor: String(vendorId) }} excelRows={excelRows} excelName={fileName} pdfSpec={pdfSpec} pdfName={fileName} />

      {itemRows.length === 0 ? (
        <section className="nx-card nx-still">
          <div className="nxdm-empty"><b>{emptyTitle}</b>ลองเปลี่ยนช่วงเวลาดู</div>
        </section>
      ) : (
        <>
          <div className="nxfn-kpis" role="group" aria-label="กรองตามประเภท">
            <button type="button" className="nx-card nx-still nxdm-tile nxfn-src" aria-pressed={kindFilter === "all"} onClick={() => setKindFilter("all")}>
              <h3>ยอดรวม</h3>
              <strong className="md">{formatCurrency(totalSelected)}</strong>
              <small>{itemRows.length.toLocaleString("th-TH")} รายการ</small>
            </button>
            {byKind.map((k) => (
              <button key={k.key} type="button" className={`nx-card nx-still nxdm-tile nxfn-src ${KIND_TONE[k.key]}`} aria-pressed={kindFilter === k.key}
                onClick={() => setKindFilter(kindFilter === k.key ? "all" : k.key)}>
                <h3><i aria-hidden="true" />{KIND_LABEL[k.key]}</h3>
                <strong className="md">{formatCurrency(k.value)}</strong>
                <small>{k.count.toLocaleString("th-TH")} รายการ</small>
              </button>
            ))}
          </div>
          <NxFinanceTable
            data={itemRows}
            columns={ITEM_COLUMNS}
            getRowKey={itemKey}
            searchText={itemSearch}
            searchPlaceholder="ค้นหารายการ…"
            searchLabel="ค้นหารายการ"
            statusOf={itemKind}
            statusValue={kindFilter}
            onStatusChange={setKindFilter}
            tableId="reports-vendor-spend"
            perPage={25}
            urlState
            onFilteredChange={setExportRows}
            dateRange={ITEM_DATE_RANGE}
            emptyText={emptyTitle}
          />
        </>
      )}
    </>
  );
}
