"use client";

import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Download, FileText, PackagePlus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/ui/data-table";
import { cn, formatCurrency, formatDate, TH_TIME_ZONE } from "@/lib/utils";
import { buildAcquisitionsSpec } from "@/lib/export/report-specs";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";
import { FontSizePicker } from "@/components/reports/font-size-picker";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";

type Row = {
  assetId: string; name: string; categoryLabel: string;
  dateAdded: string; price: number | null; source: string | null;
  vendorName: string | null; departmentName: string | null;
};

const SOURCE_TH: Record<string, string> = {
  purchase: "ซื้อ (จัดซื้อ)", from_stock: "แปลงจากคลัง", donation: "รับบริจาค", transfer: "โอนย้าย",
};
const SOURCE_ORDER = ["purchase", "from_stock", "donation", "transfer", "unknown"];
const SOURCE_TONE: Record<string, string> = {
  purchase: "bg-violet/10 text-violet",
  from_stock: "bg-warm/10 text-warm",
  donation: "bg-primary/10 text-primary",
  transfer: "bg-violet/10 text-violet",
  unknown: "bg-muted text-muted-foreground",
};
const SOURCE_DOT: Record<string, string> = {
  purchase: "bg-violet", from_stock: "bg-warm", donation: "bg-primary",
  transfer: "bg-violet", unknown: "bg-muted-foreground/50",
};
const be = (iso: string) => new Date(iso).getFullYear() + 543;
const monthOf = (iso: string) => new Date(iso).getMonth() + 1;
const TH_MONTHS = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export function AcquisitionsReport({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const years = useMemo(() => Array.from(new Set(rows.map((r) => be(r.dateAdded)))).sort((a, b) => b - a), [rows]);
  const [year, setYear] = useState<number | "all">(years[0] ?? "all");
  const [month, setMonth] = useState<number | "all">("all");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();
  // ── prop ทุกตัวที่อยู่ใน deps ของ `filtered` useMemo ใน data-table.tsx ต้องมี reference นิ่ง ──
  // ไม่งั้น filtered เปลี่ยน reference ทุก render → effect ยิง onFilteredChange → setExportRows
  // → parent re-render → สร้าง literal ใหม่ → วนไม่จบ → React throw "Maximum update depth exceeded"
  // (บั๊กจริงที่หน้านี้เจอสองรอบ รอบแรก columns/dateRange รอบสอง searchText/statusOf ที่แก้ตกไป)
  // มี guard test คุมอยู่ใน ui-conventions.test.ts แล้ว
  const dateRange = useMemo(() => ({ key: "dateAdded", label: "วันที่รับเข้า", valueOf: (r: Row) => r.dateAdded }), []);
  const searchText = useCallback(
    (r: Row) => [r.assetId, r.name, r.categoryLabel, r.vendorName, r.departmentName].filter(Boolean).join(" "),
    [],
  );
  const statusOf = useCallback((r: Row) => r.source ?? "unknown", []);

  const filtered = useMemo(() => rows.filter((r) =>
    (year === "all" || be(r.dateAdded) === year) && (month === "all" || monthOf(r.dateAdded) === month)
  ), [rows, year, month]);

  // สรุปต่อวิธีได้มา — คิดจาก filtered (ปี/เดือน) เท่านั้น ไม่ใช่ผลกรองของตาราง
  // ไม่งั้นพิมพ์ค้นหาในตารางแล้วตัวเลขสรุป/แถบรวมจะกระโดดตาม
  const summary = useMemo(() => {
    const m = new Map<string, { count: number; value: number }>();
    for (const r of filtered) {
      const k = r.source ?? "unknown";
      const cur = m.get(k) ?? { count: 0, value: 0 };
      cur.count++; cur.value += r.price ?? 0;
      m.set(k, cur);
    }
    return SOURCE_ORDER.filter((k) => m.has(k)).map((k) => ({ key: k, ...m.get(k)! }));
  }, [filtered]);
  const totalCount = filtered.length;
  const totalValue = filtered.reduce((s, r) => s + (r.price ?? 0), 0);

  const statusFilters = useMemo(
    () => SOURCE_ORDER.filter((k) => filtered.some((r) => (r.source ?? "unknown") === k)).map((k) => ({
      key: k, label: k === "unknown" ? "ไม่ระบุ" : SOURCE_TH[k], count: filtered.filter((r) => (r.source ?? "unknown") === k).length,
    })),
    [filtered],
  );

  // ชุดที่ตารางกรอง/ค้นหาแล้ว (หลังทับซ้อนกับตัวกรองปี/เดือนของหน้า) — Export ต้องใช้ชุดนี้
  // ไม่ใช่ filtered เฉย ๆ ไม่งั้นผู้ใช้ค้นหาในตารางแล้วกด Export จะได้ของไม่ตรงที่เห็น
  const [exportRows, setExportRows] = useState<Row[]>(filtered);

  async function exportXlsx() {
    const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
    const objRows = exportRows.map((r) => ({
      "Asset ID": r.assetId, "ชื่อ/รุ่น": r.name, "หมวด": r.categoryLabel,
      "วิธีได้มา": r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ",
      "วันที่รับเข้า": formatDate(r.dateAdded), "ราคา": r.price ?? "",
      "ผู้ขาย": r.vendorName ?? "", "แผนก": r.departmentName ?? "",
    }));
    const label = year === "all" ? "ทั้งหมด" : `${month === "all" ? "" : TH_MONTHS[month]}${year}`;
    downloadXlsxSingle(`acquisitions-${label}`, "ครุภัณฑ์รับเข้า", objRows);
  }

  async function exportPdf() {
    setPdfLoading(true);
    try {
      const label = year === "all" ? "ทั้งหมด" : `${month === "all" ? "" : TH_MONTHS[month] + " "}${year}`;
      const spec = buildAcquisitionsSpec({
        rows: exportRows.map((r) => ({
          assetId: r.assetId, name: r.name, categoryLabel: r.categoryLabel,
          sourceLabel: r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ",
          dateDisplay: formatDate(r.dateAdded), dateIso: r.dateAdded, price: r.price,
        })),
        totalCount: exportRows.length,
        totalValue: exportRows.reduce((s, r) => s + (r.price ?? 0), 0),
        filterLabel: `ครุภัณฑ์รับเข้า · ${label}`,
        generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
      });
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf({ ...spec, inkSaver, page: { ...spec.page, fontPt } }, `acquisitions-${label}.pdf`);
    } catch (e) {
      console.error("acquisitions pdf failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setPdfLoading(false);
    }
  }

  // ห่อ useMemo เพราะ DataTable เอา columns/dateRange เข้า dependency array ของ useMemo ภายใน
  // (คำนวณ filtered แล้วยิง onFilteredChange ใน useEffect) — ถ้าเป็น literal ใหม่ทุก render
  // useMemo นั้นไม่มีวันนิ่ง วนเรียก onFilteredChange -> setExportRows -> re-render ไม่รู้จบ
  // (React throws "Maximum update depth exceeded" — บั๊กจริงที่เจอใน prod)
  const columns: Column<Row>[] = useMemo(() => [
    {
      key: "assetId", label: "Asset ID", fixed: true, sortable: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId,
      render: (r) => <a href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</a>,
    },
    {
      key: "name", label: "ชื่อ / รุ่น", sortable: true, sortValue: (r) => r.name, filterText: (r) => r.name,
      render: (r) => <span className="text-foreground">{r.name || "-"}</span>,
    },
    {
      key: "categoryLabel", label: "หมวด", sortable: true, sortValue: (r) => r.categoryLabel, filterText: (r) => r.categoryLabel,
      render: (r) => <span className="text-2xs text-muted-foreground">{r.categoryLabel}</span>,
    },
    {
      key: "source", label: "วิธีได้มา", sortable: true, sortValue: (r) => r.source ?? "unknown",
      filterText: (r) => r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ",
      render: (r) => (
        <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", SOURCE_TONE[r.source ?? "unknown"])}>
          {r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ"}
        </span>
      ),
    },
    {
      key: "dateAdded", label: "วันที่รับเข้า", sortable: true, sortValue: (r) => new Date(r.dateAdded).getTime(),
      render: (r) => <span className="text-xs text-muted-foreground">{formatDate(r.dateAdded)}</span>,
    },
    {
      key: "price", label: "ราคา", sortable: true, sortValue: (r) => r.price ?? 0, className: "text-right",
      exportValue: (r) => r.price ?? "",
      render: (r) => <span className="tabular-nums text-foreground">{r.price != null ? formatCurrency(r.price) : "-"}</span>,
    },
    {
      key: "vendorName", label: "ผู้ขาย", defaultHidden: true, sortable: true, sortValue: (r) => r.vendorName ?? "", filterText: (r) => r.vendorName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.vendorName ?? "-"}</span>,
    },
    {
      key: "departmentName", label: "แผนก", defaultHidden: true, sortable: true, sortValue: (r) => r.departmentName ?? "", filterText: (r) => r.departmentName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.departmentName ?? "-"}</span>,
    },
  ], []);

  return (
    <div className="space-y-4">
      {/* ตัวกรอง */}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={String(year)} onChange={(e) => setYear(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-40" aria-label="ปี">
          <option value="all">ทุกปี</option>
          {years.map((y) => <option key={y} value={y}>ปี {y}</option>)}
        </Select>
        <Select value={String(month)} onChange={(e) => setMonth(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-36" aria-label="เดือน">
          <option value="all">ทั้งปี</option>
          {TH_MONTHS.slice(1).map((mo, i) => <option key={i + 1} value={i + 1}>{mo}</option>)}
        </Select>
        <div className="ml-auto flex items-center gap-2">
          <FontSizePicker value={fontPt} onChange={setFontPt} />
          <InkSaverToggle value={inkSaver} onChange={setInkSaver} />
          <button onClick={exportXlsx} disabled={exportRows.length === 0}
            className="neb-toolbar-btn flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors disabled:opacity-50">
            <Download className="h-3.5 w-3.5" /> Export Excel
          </button>
          <button onClick={exportPdf} disabled={pdfLoading || exportRows.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            <FileText className="h-3.5 w-3.5" aria-hidden /> {pdfLoading ? "กำลังสร้าง…" : "PDF"}
          </button>
        </div>
      </div>

      {/* สรุปต่อวิธีได้มา */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {summary.map((s) => {
          const pct = totalValue > 0 ? (s.value / totalValue) * 100 : 0;
          return (
            <Card key={s.key} className="relative overflow-hidden p-4">
              <span className={cn("absolute left-0 top-0 h-full w-1", SOURCE_DOT[s.key])} />
              <div className="flex items-center gap-1.5">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", SOURCE_DOT[s.key])} />
                <span className="text-xs font-medium text-foreground">{s.key === "unknown" ? "ไม่ระบุ" : SOURCE_TH[s.key]}</span>
              </div>
              <p className="mt-2 font-manrope text-2xl font-bold leading-none tabular-nums text-foreground">
                {s.count.toLocaleString("th-TH")}<span className="ml-1 text-xs font-normal text-muted-foreground">ตัว</span>
              </p>
              <p className="mt-1.5 text-sm font-semibold tabular-nums text-foreground/80">{formatCurrency(s.value)}</p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", SOURCE_DOT[s.key])} style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1 text-2xs tabular-nums text-muted-foreground">{pct.toFixed(0)}% ของมูลค่ารวม</p>
            </Card>
          );
        })}
        {summary.length === 0 && <p className="col-span-full py-8 text-center text-sm text-muted-foreground">ไม่มีครุภัณฑ์รับเข้าในช่วงที่เลือก</p>}
      </div>

      {/* รวม */}
      {totalCount > 0 && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-2.5 text-sm">
          <span className="flex items-center gap-1.5 font-medium text-primary"><PackagePlus className="h-4 w-4" /> รวมรับเข้า</span>
          <span className="tabular-nums text-foreground">{totalCount} ตัว</span>
          <span className="tabular-nums text-foreground">มูลค่า {formatCurrency(totalValue)}</span>
        </div>
      )}

      {/* ตาราง — มีค้นหา/กรองคอลัมน์/ช่วงวันที่/แบ่งหน้าในตัว (DataTable) */}
      <DataTable
        data={filtered}
        columns={columns}
        getRowKey={(r) => r.assetId}
        searchText={searchText}
        searchPlaceholder="ค้นหา Asset ID / ชื่อ / ผู้ขาย…"
        statusOf={statusOf}
        statusFilters={statusFilters}
        onRowClick={(r) => router.push(`/assets/item/${r.assetId}`)}
        tableId="reports-acquisitions"
        perPage={25}
        urlState
        onFilteredChange={setExportRows}
        dateRange={dateRange}
        emptyText="ไม่มีครุภัณฑ์รับเข้าในช่วงที่เลือก"
      />
    </div>
  );
}
