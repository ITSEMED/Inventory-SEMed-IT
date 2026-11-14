"use client";

import { Select } from "@/components/ui/select";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { Download, FileSpreadsheet } from "lucide-react";
import { NxFinanceTable, type FinCol } from "@/components/reports/nx-finance-table";
import { formatCurrency, formatDate, TH_TIME_ZONE } from "@/lib/utils";
import { buildAcquisitionsSpec } from "@/lib/export/report-specs";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { REPORT_FONT_PT_CHOICES } from "@/lib/export/report-font";
import "@/components/reports/nx-report-finance.css";

type Row = {
  assetId: string; name: string; categoryLabel: string;
  dateAdded: string; price: number | null; source: string | null;
  vendorName: string | null; departmentName: string | null;
};

const SOURCE_TH: Record<string, string> = {
  purchase: "ซื้อ (จัดซื้อ)", from_stock: "แปลงจากคลัง", donation: "รับบริจาค", transfer: "โอนย้าย",
};
const SOURCE_ORDER = ["purchase", "from_stock", "donation", "transfer", "unknown"];
/** สีของจุดนำหน้า (ชื่อวิธีได้มาเป็นข้อความกำกับเสมอ) */
const SOURCE_TONE: Record<string, string> = {
  purchase: "c-info", from_stock: "c-warn", donation: "c-ok", transfer: "c-soft", unknown: "c-muted",
};
const sourceLabel = (source: string | null) => (source ? SOURCE_TH[source] ?? source : "ไม่ระบุ");
const be = (iso: string) => new Date(iso).getFullYear() + 543;
const monthOf = (iso: string) => new Date(iso).getMonth() + 1;
const TH_MONTHS = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

// ค่าคงที่ระดับโมดูล = reference นิ่ง (ตารางเอาเข้า deps ของชุดหลังกรอง แล้วแจ้งกลับผ่าน onFilteredChange —
// ถ้าเป็น literal ใหม่ทุก render จะวน setExportRows ไม่จบ บั๊กจริงที่หน้านี้เคยเจอสองรอบกับ DataTable)
const COLUMNS: FinCol<Row>[] = [
  {
    key: "assetId", label: "Asset ID", fixed: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId,
    render: (r) => <Link href={`/assets/item/${r.assetId}`} className="nxfn-lnk nxrt-mono" translate="no">{r.assetId}</Link>,
  },
  { key: "name", label: "ชื่อ / รุ่น", sortValue: (r) => r.name, filterText: (r) => r.name, render: (r) => r.name || "-" },
  {
    key: "categoryLabel", label: "หมวด", sortValue: (r) => r.categoryLabel, filterText: (r) => r.categoryLabel, isNil: (r) => !r.categoryLabel,
    render: (r) => <span className="nxrt-muted">{r.categoryLabel}</span>,
  },
  {
    key: "source", label: "วิธีได้มา", sortValue: (r) => r.source ?? "unknown", filterText: (r) => sourceLabel(r.source),
    render: (r) => <span className={`nxfn-tag ${SOURCE_TONE[r.source ?? "unknown"] ?? "c-muted"}`}>{sourceLabel(r.source)}</span>,
  },
  {
    key: "dateAdded", label: "วันที่รับเข้า", cls: "nw", sortValue: (r) => new Date(r.dateAdded).getTime(),
    render: (r) => <span className="nxrt-muted">{formatDate(r.dateAdded)}</span>,
  },
  {
    key: "price", label: "ราคา", cls: "r", sortValue: (r) => r.price ?? 0, isNil: (r) => r.price == null,
    render: (r) => (r.price != null ? formatCurrency(r.price) : "-"),
  },
  {
    key: "vendorName", label: "ผู้ขาย", defaultHidden: true, sortValue: (r) => r.vendorName ?? "", filterText: (r) => r.vendorName ?? "", isNil: (r) => !r.vendorName,
    render: (r) => <span className="nxrt-muted">{r.vendorName ?? "-"}</span>,
  },
  {
    key: "departmentName", label: "แผนก", defaultHidden: true, sortValue: (r) => r.departmentName ?? "", filterText: (r) => r.departmentName ?? "", isNil: (r) => !r.departmentName,
    render: (r) => <span className="nxrt-muted">{r.departmentName ?? "-"}</span>,
  },
];
const DATE_RANGE = { key: "dateAdded", label: "วันที่รับเข้า", valueOf: (r: Row) => r.dateAdded };
const rowKey = (r: Row) => r.assetId;
const searchText = (r: Row) => [r.assetId, r.name, r.categoryLabel, r.vendorName, r.departmentName].filter(Boolean).join(" ");
const sourceOf = (r: Row) => r.source ?? "unknown";
const rowLabel = (r: Row) => `เปิดอุปกรณ์ ${r.assetId} ${r.name}`;

export function AcquisitionsReport({ rows, preparedBy }: { rows: Row[]; preparedBy?: { name: string; jobTitle?: string | null } }) {
  const router = useRouter();
  const years = useMemo(() => Array.from(new Set(rows.map((r) => be(r.dateAdded)))).sort((a, b) => b - a), [rows]);
  const [year, setYear] = useState<number | "all">(years[0] ?? "all");
  const [month, setMonth] = useState<number | "all">("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [xlsxLoading, setXlsxLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();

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

  // ชุดที่ตารางกรอง/ค้นหาแล้ว (หลังทับซ้อนกับตัวกรองปี/เดือนของหน้า) — Export ต้องใช้ชุดนี้
  // ไม่ใช่ filtered เฉย ๆ ไม่งั้นผู้ใช้ค้นหาในตารางแล้วกด Export จะได้ของไม่ตรงที่เห็น
  const [exportRows, setExportRows] = useState<Row[]>(filtered);
  const openAsset = useCallback((r: Row) => router.push(`/assets/item/${r.assetId}`), [router]);

  async function exportXlsx() {
    setXlsxLoading(true);
    try {
      const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
      const objRows = exportRows.map((r) => ({
        "Asset ID": r.assetId, "ชื่อ/รุ่น": r.name, "หมวด": r.categoryLabel,
        "วิธีได้มา": sourceLabel(r.source),
        "วันที่รับเข้า": formatDate(r.dateAdded), "ราคา": r.price ?? "",
        "ผู้ขาย": r.vendorName ?? "", "แผนก": r.departmentName ?? "",
      }));
      const label = year === "all" ? "ทั้งหมด" : `${month === "all" ? "" : TH_MONTHS[month]}${year}`;
      await downloadXlsxSingle(`acquisitions-${label}`, "ครุภัณฑ์รับเข้า", objRows);
    } catch (e) {
      toast.error(`Excel: ${(e as Error).message}`);
    } finally {
      setXlsxLoading(false);
    }
  }

  async function exportPdf() {
    setPdfLoading(true);
    try {
      const label = year === "all" ? "ทั้งหมด" : `${month === "all" ? "" : TH_MONTHS[month] + " "}${year}`;
      const spec = buildAcquisitionsSpec({
        rows: exportRows.map((r) => ({
          assetId: r.assetId, name: r.name, categoryLabel: r.categoryLabel,
          sourceLabel: sourceLabel(r.source),
          dateDisplay: formatDate(r.dateAdded), dateIso: r.dateAdded, price: r.price,
        })),
        totalCount: exportRows.length,
        totalValue: exportRows.reduce((s, r) => s + (r.price ?? 0), 0),
        preparedBy,
        // งวดก่อน: เลือกเดือน = เดือนก่อน (ม.ค. → ธ.ค. ปีก่อน) · เลือกทั้งปี = ปีก่อน · "ทั้งหมด" = ไม่เทียบ
        prev: (() => {
          if (year === "all") return undefined;
          const [py, pm] = month === "all" ? [year - 1, "all" as const] : month === 1 ? [year - 1, 12] : [year, month - 1];
          const list = rows.filter((r) => be(r.dateAdded) === py && (pm === "all" || monthOf(r.dateAdded) === pm));
          return { word: month === "all" ? "ปีก่อน" : "เดือนก่อน", count: list.length, value: list.reduce((s, r) => s + (r.price ?? 0), 0) };
        })(),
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

  return (
    <>
      {/* ตัวกรองของหน้า + ตัวเลือก PDF / ส่งออก */}
      <div className="nxfn-pick">
        <div>
          <label className="nxfn-fld">
            ปี
            <Select className="nxdm-in" value={String(year)} onChange={(e) => setYear(e.target.value === "all" ? "all" : Number(e.target.value))} aria-label="ปี">
              <option value="all">ทุกปี</option>
              {years.map((y) => <option key={y} value={y}>ปี {y}</option>)}
            </Select>
          </label>
          <label className="nxfn-fld">
            เดือน
            <Select className="nxdm-in" value={String(month)} onChange={(e) => setMonth(e.target.value === "all" ? "all" : Number(e.target.value))} aria-label="เดือน">
              <option value="all">ทั้งปี</option>
              {TH_MONTHS.slice(1).map((mo, i) => <option key={i + 1} value={i + 1}>{mo}</option>)}
            </Select>
          </label>
        </div>
        <div className="nxrp-out">
          <Select className="nxrp-sel" value={String(fontPt)} onChange={(e) => setFontPt(Number(e.target.value))} aria-label="ขนาดตัวอักษรใน PDF" title="ขนาดตัวอักษรในตารางของ PDF">
            {REPORT_FONT_PT_CHOICES.map((c) => <option key={c.pt} value={String(c.pt)}>{`ตัวอักษร${c.label} ${c.pt}pt`}</option>)}
          </Select>
          <div className="nx-seg" role="group" aria-label="โหมดสีของ PDF">
            <button type="button" aria-pressed={!inkSaver} onClick={() => setInkSaver(false)}>สี</button>
            <button type="button" aria-pressed={inkSaver} onClick={() => setInkSaver(true)}>ประหยัดหมึก</button>
          </div>
          <button type="button" className="nxr-btn" onClick={exportXlsx} disabled={xlsxLoading || exportRows.length === 0}>
            <FileSpreadsheet aria-hidden="true" />{xlsxLoading ? "กำลังส่งออก…" : "Export Excel"}
          </button>
          <button type="button" className="nxr-btn pri" onClick={exportPdf} disabled={pdfLoading || exportRows.length === 0}>
            <Download aria-hidden="true" />{pdfLoading ? "กำลังสร้าง…" : "PDF"}
          </button>
        </div>
      </div>

      {/* สรุปต่อวิธีได้มา — กดเพื่อกรองตารางด้านล่าง */}
      {totalCount === 0 ? (
        <section className="nx-card nx-still">
          <div className="nxdm-empty">ไม่มีครุภัณฑ์รับเข้าในช่วงที่เลือก</div>
        </section>
      ) : (
        <div className="nxfn-kpis" role="group" aria-label="กรองตามวิธีได้มา">
          <button type="button" className="nx-card nx-still nxdm-tile nxfn-src" aria-pressed={sourceFilter === "all"} onClick={() => setSourceFilter("all")}>
            <h3>รวมรับเข้า</h3>
            <strong>{totalCount.toLocaleString("th-TH")}<span>ตัว</span></strong>
            <span className="nxfn-val">มูลค่า {formatCurrency(totalValue)}</span>
            <small>ทุกวิธีได้มา</small>
          </button>
          {summary.map((s) => {
            const pct = totalValue > 0 ? (s.value / totalValue) * 100 : 0;
            return (
              <button key={s.key} type="button" className={`nx-card nx-still nxdm-tile nxfn-src ${SOURCE_TONE[s.key]}`} aria-pressed={sourceFilter === s.key}
                onClick={() => setSourceFilter(sourceFilter === s.key ? "all" : s.key)}>
                <h3><i aria-hidden="true" />{s.key === "unknown" ? "ไม่ระบุ" : SOURCE_TH[s.key]}</h3>
                <strong>{s.count.toLocaleString("th-TH")}<span>ตัว</span></strong>
                <span className="nxfn-val">{formatCurrency(s.value)}</span>
                <span className="nxdm-bar" aria-hidden="true"><i style={{ ["--p" as string]: `${pct}%` }} /></span>
                <small>{pct.toFixed(0)}% ของมูลค่ารวม</small>
              </button>
            );
          })}
        </div>
      )}

      {/* ตาราง — ค้นหา / กรองคอลัมน์ / ช่วงวันที่ / ซ่อนคอลัมน์ / แบ่งหน้า */}
      <NxFinanceTable
        data={filtered}
        columns={COLUMNS}
        getRowKey={rowKey}
        searchText={searchText}
        searchPlaceholder="ค้นหา Asset ID / ชื่อ / ผู้ขาย…"
        searchLabel="ค้นหาครุภัณฑ์รับเข้า"
        statusOf={sourceOf}
        statusValue={sourceFilter}
        onStatusChange={setSourceFilter}
        onRowClick={openAsset}
        rowLabel={rowLabel}
        tableId="reports-acquisitions"
        perPage={25}
        urlState
        onFilteredChange={setExportRows}
        dateRange={DATE_RANGE}
        emptyText="ไม่มีครุภัณฑ์รับเข้าในช่วงที่เลือก"
      />
    </>
  );
}
