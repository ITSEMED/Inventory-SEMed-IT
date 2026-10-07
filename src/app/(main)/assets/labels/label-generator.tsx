"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useSearchParams } from "next/navigation";
import JsBarcode from "jsbarcode";
import { Loader2 } from "lucide-react";
import { formatDate, todayISOInThailand } from "@/lib/utils";
// สูตรเดียวกับที่ PDF ใช้จัดหน้า — แยกไว้คนละไฟล์กับ label-pdf.tsx เพื่อไม่ให้ @react-pdf ติดเข้า bundle แรก
import { labelLayout, MM } from "@/lib/export/label-layout";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/assets/nx-asset-item.css";
import "@/components/assets/nx-asset-labels.css";

export interface LabelAssetRow {
  assetId: string;
  deviceName: string;
  brand: string;
  series: string;
  serialNo: string;
  location: string;
  status: string;
  warrantyEnd: string;
  purchasePrice: number | null;
  category: string;
  department: string;
  assignedTo: string;
  site: string;
}

type FieldKey =
  | "assetId"
  | "deviceName"
  | "brand"
  | "series"
  | "serialNo"
  | "location"
  | "department"
  | "assignedTo"
  | "warrantyEnd";

const FIELD_DEFS: {
  key: FieldKey;
  label: string;    // Thai label — used for the settings checkboxes + CSV/Excel export headers
  tagLabel: string; // English label printed on the physical tag (e.g. "Name : ...")
  default: boolean;
}[] = [
  { key: "deviceName", label: "ชื่ออุปกรณ์", tagLabel: "Name", default: true },
  { key: "department", label: "แผนก", tagLabel: "Department", default: true },
  { key: "assetId", label: "รหัส (Code)", tagLabel: "Asset Num", default: true },
  { key: "warrantyEnd", label: "วันหมดประกัน", tagLabel: "Warranty End", default: true },
  { key: "brand", label: "ยี่ห้อ", tagLabel: "Brand", default: false },
  { key: "series", label: "รุ่น", tagLabel: "Model", default: false },
  { key: "serialNo", label: "S/N", tagLabel: "S/N", default: false },
  { key: "location", label: "สถานที่ตั้ง", tagLabel: "Location", default: false },
  { key: "assignedTo", label: "ผู้ใช้งาน", tagLabel: "User", default: false },
];

const DEFAULT_FIELDS: FieldKey[] = FIELD_DEFS.filter((f) => f.default).map(
  (f) => f.key
);

function fieldValue(row: LabelAssetRow, key: FieldKey): string {
  if (key === "warrantyEnd") return row.warrantyEnd ? formatDate(row.warrantyEnd) : "";
  return row[key] ?? "";
}

/**
 * Hospital logo on the tag. Loads /semed-logo.png from the public folder if the
 * user has added it; otherwise falls back to a styled "SEMed" text mark so the
 * label still looks clean without a logo file present.
 */
function LogoMark({ size }: { size: string }) {
  const [errored, setErrored] = useState(false);
  if (!errored) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/semed-logo.png"
        alt="SEMed"
        className="label-logo-img"
        onError={() => setErrored(true)}
        // กรอบสี่เหลี่ยมจัตุรัส + contain เหมือน st.logo ใน label-pdf.tsx — โลโก้แนวนอนจะย่อให้พอดีกรอบ ไม่กินที่ข้อความ
        style={{ height: size, width: size, objectFit: "contain" }}
      />
    );
  }
  return (
    <div className="flex flex-col items-center justify-center leading-none" style={{ height: size, width: size }}>
      <div className="flex items-center gap-0.5">
        <span
          className="flex items-center justify-center rounded-sm bg-green-600 font-bold text-white"
          style={{ height: `calc(${size} * 0.5)`, width: `calc(${size} * 0.5)`, fontSize: `calc(${size} * 0.35)` }}
        >
          +
        </span>
        <span className="font-extrabold tracking-tight text-green-700" style={{ fontSize: `calc(${size} * 0.42)` }}>
          SEMed
        </span>
      </div>
      <span className="text-green-700/80" style={{ fontSize: `calc(${size} * 0.15)` }}>
        Living Care Hospital
      </span>
    </div>
  );
}

interface Props {
  rows: LabelAssetRow[];
  categories: string[];
}

export function LabelGenerator({ rows, categories }: Props) {
  const searchParams = useSearchParams();
  const preselectId = searchParams.get("preselect");

  const [category, setCategory] = useState<string>("");
  /** รายการยาว (ทั้งทะเบียน ~900 ชิ้น) แสดงทีละ 50 */
  const [limit, setLimit] = useState(50);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Pre-select asset(s) (e.g. right after creating them) via ?preselect=<assetId>[,<assetId>...]
  // รองรับหลายรหัสคั่นด้วยจุลภาค — ใช้ตอนเพิ่มหลายชิ้นต่อเนื่องด้วย "บันทึกแล้วเพิ่มอีก" แล้วอยากพิมพ์ป้ายรวมทีเดียว
  useEffect(() => {
    if (preselectId) setSelected(new Set(preselectId.split(",").map((s) => s.trim()).filter(Boolean)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [barHeight, setBarHeight] = useState(40);
  const [barWidth, setBarWidth] = useState(1.5);
  // 9 → ตัวอักษร 5pt บนป้ายจริง = ใส่ครบ 4 บรรทัดของค่าตั้งต้น (ชื่อ แผนก รหัส วันหมดประกัน)
  // เดิม 11 (7pt) ใส่ได้ 3 บรรทัด "Warranty End" ถูกตัดตั้งแต่เปิดหน้า (ผู้ใช้สั่งลด 2569-10-07)
  const [fontSize, setFontSize] = useState(9);
  const [logoSize, setLogoSize] = useState(38);
  const [fields, setFields] = useState<FieldKey[]>(DEFAULT_FIELDS);
  const [includeLogo, setIncludeLogo] = useState(true);

  const [barcodeDataUrls, setBarcodeDataUrls] = useState<Record<string, string>>({});
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);

  // โหลดโลโก้ + วาดลงพื้นหลังขาวทึบ → data URL ไว้ฝังใน PDF
  // (PNG โปร่งใสอาจทำให้ตัวถอดรหัสรูปของ react-pdf ค้าง; ถ้าไม่มีไฟล์ → ใช้ข้อความ SEMed แทน)
  useEffect(() => {
    let active = true;
    const img = new window.Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth || 200;
        c.height = img.naturalHeight || 200;
        const ctx = c.getContext("2d");
        if (!ctx) throw new Error("no ctx");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0);
        if (active) setLogoDataUrl(c.toDataURL("image/png"));
      } catch {
        if (active) setLogoDataUrl(null);
      }
    };
    img.onerror = () => { if (active) setLogoDataUrl(null); };
    img.src = "/semed-logo.png";
    return () => { active = false; };
  }, []);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (category && r.category !== category) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !r.assetId.toLowerCase().includes(q) &&
          !r.deviceName.toLowerCase().includes(q) &&
          !r.serialNo.toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });
  }, [rows, category, search]);

  const selectedRows = useMemo(
    () => rows.filter((r) => selected.has(r.assetId)),
    [rows, selected]
  );

  function toggleRow(assetId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(assetId)) next.delete(assetId);
      else next.add(assetId);
      return next;
    });
  }

  function selectAllFiltered() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of filteredRows) next.add(r.assetId);
      return next;
    });
  }

  function clearAll() {
    setSelected(new Set());
  }

  function toggleField(key: FieldKey) {
    setFields((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  // ── Generate Code39 barcode data URLs whenever selection or size changes ──
  useEffect(() => {
    const canvas = document.createElement("canvas");
    const entries = selectedRows.map((r) => {
      try {
        // Code39 only supports 0-9 A-Z - . space $ / + %
        const sanitized = r.assetId.toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, "");
        JsBarcode(canvas, sanitized || r.assetId, {
          format: "CODE39",
          width: barWidth,
          height: barHeight,
          displayValue: false,
          margin: 0,
        });
        return [r.assetId, canvas.toDataURL("image/png")] as const;
      } catch {
        return [r.assetId, ""] as const;
      }
    });
    setBarcodeDataUrls(Object.fromEntries(entries));
  }, [selectedRows, barHeight, barWidth]);

  function fileStamp() {
    return todayISOInThailand();
  }

  function exportRows(): Record<string, string>[] {
    const activeFields = FIELD_DEFS.filter((f) => fields.includes(f.key));
    return selectedRows.map((row) => {
      const obj: Record<string, string> = {};
      for (const f of activeFields) {
        obj[f.label] = fieldValue(row, f.key);
      }
      return obj;
    });
  }

  function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function exportExcel() {
    if (selectedRows.length === 0) return;
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(exportRows());
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Labels");
    XLSX.writeFile(wb, `labels-${fileStamp()}.xlsx`);
  }

  function exportCSV() {
    if (selectedRows.length === 0) return;
    const activeFields = FIELD_DEFS.filter((f) => fields.includes(f.key));
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [activeFields.map((f) => esc(f.label)).join(",")];
    for (const row of selectedRows) {
      lines.push(activeFields.map((f) => esc(fieldValue(row, f.key))).join(","));
    }
    const bom = "﻿";
    const blob = new Blob([bom + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    triggerDownload(blob, `labels-${fileStamp()}.csv`);
  }

  // บาร์โค้ดความละเอียดสูงสำหรับ PDF (สแกนติดชัดตอนพิมพ์จริง — คนละตัวกับพรีวิวบนจอ)
  // ใส่พื้นหลังขาวทึบ (background) — PNG โปร่งใสจาก canvas ทำให้ตัวถอดรหัสรูปของ react-pdf ค้างได้
  function hiResBarcode(assetId: string): string {
    try {
      const canvas = document.createElement("canvas");
      const sanitized = assetId.toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, "");
      JsBarcode(canvas, sanitized || assetId, { format: "CODE39", width: 2.5, height: 150, displayValue: false, margin: 6, background: "#ffffff", lineColor: "#000000" });
      return canvas.toDataURL("image/png");
    } catch {
      return "";
    }
  }

  /** แปลงค่าสไลเดอร์ → หน่วยของ PDF — แยกออกมาให้แถบเตือนใช้สูตรเดียวกับตอนสร้างไฟล์จริง */
  function labelOpts() {
    return {
      logoDataUrl: includeLogo ? (logoDataUrl ?? undefined) : undefined,
      widthMm: 40, heightMm: 18, marginMm: 2,
      fontPt: Math.min(8, Math.max(5, Math.round(fontSize * 0.6))),
      logoMm: Math.min(12, Math.max(7, (logoSize / 38) * 10)),
      barcodeMm: Math.min(6, Math.max(3, (barHeight / 40) * 4.5)),
    };
  }

  function buildLabelPayload() {
    const active = FIELD_DEFS.filter((f) => fields.includes(f.key));
    const items = selectedRows.map((r) => ({
      lines: active.map((f) => ({ label: f.tagLabel, value: fieldValue(r, f.key) })).filter((l) => l.value),
      barcodeDataUrl: hiResBarcode(r.assetId) || undefined,
    }));
    return { items, opts: labelOpts() };
  }

  async function runLabelPdf(action: "print" | "download") {
    if (selectedRows.length === 0) return;
    setPdfLoading(true);
    try {
      const { items, opts } = buildLabelPayload();
      const m = await import("@/lib/export/label-pdf");
      if (action === "print") await m.printLabelPdf(items, opts);
      else await m.downloadLabelPdf(items, opts, `labels-brother-${fileStamp()}`);
    } catch (e) {
      console.error("label pdf failed", e);
      toast.error("พิมพ์/สร้างป้าย PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setPdfLoading(false);
    }
  }

  const activeFieldDefs = FIELD_DEFS.filter((f) => fields.includes(f.key));

  // เตือนก่อนพิมพ์ว่าเนื้อหาจะถูกตัด — ป้ายที่ข้อมูลหายเงียบ ๆ แย่กว่าป้ายที่พิมพ์ไม่ออก
  // เพราะอย่างหลังยังรู้ว่าพัง ส่วนอย่างแรกจะไปรู้ตอนติดเครื่องแล้ว
  const labelFit = useMemo(() => {
    const layout = labelLayout(labelOpts());
    // นับบรรทัดจากแถวจริงที่เลือก (บางแถวค่าว่างจะถูก filter ทิ้ง จำนวนบรรทัดจึงไม่เท่ากันทุกใบ)
    const worst = selectedRows.length
      ? Math.max(...selectedRows.map((r) => activeFieldDefs.filter((f) => fieldValue(r, f.key)).length))
      : activeFieldDefs.length;
    return { maxLines: layout.maxLines, worst, cut: Math.max(0, worst - layout.maxLines), fontMm: layout.fontPt / MM, logoMm: layout.logo / MM, barMm: layout.barcodeH / MM };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields, fontSize, logoSize, barHeight, includeLogo, selectedRows]);

  // จำนวนต่อหมวด (ชิปตัวกรอง) — นับจากทั้งทะเบียน ไม่ขึ้นกับคำค้น
  const categoryCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.category, (m.get(r.category) ?? 0) + 1);
    return m;
  }, [rows]);
  const visibleRows = filteredRows.slice(0, limit);
  // ป้ายละ 40 มม. — บอกความยาวเทปที่จะใช้ จะได้รู้ว่าตลับเทปพอไหมก่อนสั่งพิมพ์
  const tapeCm = selectedRows.length * 4;
  const tapeLength = tapeCm >= 100 ? `${(tapeCm / 100).toFixed(2)} ม.` : `${tapeCm} ซม.`;
  // ตัวอย่างบนจอใช้ขนาดจริงจากสูตรเดียวกับ PDF (มม.) คูณมาตราส่วนของเทป (--mm) — ตัวอักษร โลโก้ และบาร์โค้ดจึงได้สัดส่วนเท่าป้ายที่พิมพ์
  const mm = (v: number) => `calc(var(--mm) * ${v.toFixed(3)})`;

  return (
    <div className="nxr nxai">
      <style>{`
        @media print {
          /* เทป Brother แนวนอน กว้าง 18mm ยาว 40mm ขอบ 2mm */
          @page { size: 40mm 18mm; margin: 2mm; }
          html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }

          /* ซ่อนทุกอย่าง แล้วโชว์เฉพาะพื้นที่ป้าย */
          body * { visibility: hidden !important; }
          .print-area, .print-area * { visibility: visible !important; }
          .print-area { position: absolute; left: 0; top: 0; width: 36mm; }

          /* กริดกลายเป็น block — แต่ละป้ายอยู่หน้าตัวเอง (36×14mm = พื้นที่หลังหักขอบ 2mm) */
          .label-grid { display: block !important; gap: 0 !important; }
          .label-item {
            width: 36mm !important;
            height: 14mm !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: hidden !important;
            gap: 0 !important;
            page-break-after: always;
            break-after: page;
          }
          .label-item:last-child { page-break-after: auto; break-after: auto; }

          /* ขนาดเนื้อหาเป็นหน่วยจริง เพื่อให้พอดี 14mm เสมอ (ไม่อิงสไลเดอร์ px) */
          .label-fields { font-size: 6.5pt !important; line-height: 1.15 !important; }
          .label-logo-img { height: 9mm !important; width: auto !important; }
          .label-barcode { padding-top: 0.5mm !important; }
          .label-barcode-img { width: 92% !important; height: auto !important; }
        }
      `}</style>
      <div className="nxr-wrap nx-enter">
        <header className="nxlb-head print:hidden">
          <div>
            <h2 className="nxlb-title">พิมพ์ป้ายอุปกรณ์</h2>
            <p>Barcode Code 39 ลงเทป Brother 40×18 มม. · หนึ่งป้ายต่อหนึ่งหน้า สั่งพิมพ์ที่ 100% (Actual size)</p>
          </div>
          <div className="nxai-row">
            <button type="button" className="nxai-btn" onClick={() => runLabelPdf("download")} disabled={selectedRows.length === 0 || pdfLoading}>ดาวน์โหลด PDF</button>
            <button type="button" className="nxai-btn" onClick={exportExcel} disabled={selectedRows.length === 0}>Excel สำหรับ P-touch</button>
            <button type="button" className="nxai-btn" onClick={exportCSV} disabled={selectedRows.length === 0}>CSV</button>
            <button type="button" className="nxai-btn pri" onClick={() => runLabelPdf("print")} disabled={selectedRows.length === 0 || pdfLoading}>
              {pdfLoading && <Loader2 className="animate-spin" aria-hidden="true" />}
              {pdfLoading ? "กำลังสร้าง…" : selectedRows.length > 0 ? `พิมพ์เทป Brother ${selectedRows.length} ป้าย` : "พิมพ์เทป Brother"}
            </button>
          </div>
        </header>

        {/* เทป: ป้ายเรียงตามลำดับที่จะพิมพ์ วาดตามสัดส่วนจริง — .print-area/.label-* คือชื่อที่กฎ @media print ด้านบนใช้ */}
        <section className="nx-card nxlb-tapec" aria-label="ตัวอย่างเทปที่จะพิมพ์">
          <div className="nxlb-tapeh print:hidden">
            <b>{selectedRows.length}<small>ป้าย</small></b>
            <span>{selectedRows.length > 0 ? `ใช้เทปยาว ${tapeLength} · ป้ายละ 4 ซม. · พิมพ์ตามลำดับจากซ้ายไปขวา` : "ติ๊กเลือกอุปกรณ์ด้านล่าง ป้ายจะขึ้นบนเทปนี้"}</span>
          </div>
          <div className="nxlb-run" tabIndex={0} role="group" aria-label="เทป เลื่อนดูได้">
            <span className="nxlb-mouth" aria-hidden="true" />
            <div className="nxlb-tape label-grid print-area">
              {selectedRows.length === 0 ? (
                <div className="nxlb-tag blank print:hidden">ยังไม่ได้เลือกอุปกรณ์</div>
              ) : selectedRows.map((r) => (
                <div key={r.assetId} className="nxlb-tag label-item">
                  <div className="nxlb-tagtop">
                    {includeLogo && <div className="label-logo"><LogoMark size={mm(labelFit.logoMm)} /></div>}
                    {/* ตัดบรรทัดที่เกินตามสูตรเดียวกับ PDF — ตัวอย่างต้องไม่โชว์บรรทัดที่กระดาษจริงไม่มี */}
                    <div className="nxlb-lines label-fields" style={{ fontSize: mm(labelFit.fontMm), lineHeight: 1.21 }}>
                      {activeFieldDefs.map((f) => ({ f, val: fieldValue(r, f.key) })).filter((x) => x.val).slice(0, labelFit.maxLines).map(({ f, val }) => (
                        <div key={f.key}><b>{f.tagLabel} :</b> {val}</div>
                      ))}
                    </div>
                  </div>
                  <div className="nxlb-bar label-barcode">
                    {barcodeDataUrls[r.assetId]
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={barcodeDataUrls[r.assetId]} alt={r.assetId} className="label-barcode-img" style={{ height: mm(labelFit.barMm), width: "100%", maxWidth: "100%", objectFit: "contain" }} />
                      : <i style={{ height: mm(labelFit.barMm) }} />}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="nxlb-tapef print:hidden">
            <small className={labelFit.cut > 0 ? "nxai-crit" : undefined}>
              {labelFit.cut > 0
                ? `ป้ายใส่ได้ ${labelFit.maxLines} บรรทัด เลือกไว้ ${labelFit.worst} จะถูกตัด ${labelFit.cut} บรรทัด`
                : `ป้ายใส่ได้ ${labelFit.maxLines} บรรทัด ตอนนี้ใช้ ${labelFit.worst} บรรทัด`}
            </small>
            <button type="button" className="nxai-btn sm" onClick={clearAll} disabled={selectedRows.length === 0}>ล้างที่เลือกทั้งหมด</button>
          </div>
        </section>

        <div className="nxlb-cols print:hidden">
          <section className="nx-card nxai-sec" aria-label="เลือกอุปกรณ์">
            <div className="nxai-sech">
              <h2>เลือกอุปกรณ์</h2>
              <small>แสดง {visibleRows.length} จาก {filteredRows.length} ชิ้น{category || search ? ` · ทั้งทะเบียน ${rows.length} ชิ้น` : ""}</small>
            </div>
            <div className="nxlb-tools">
              <input className="nxlb-search" type="search" placeholder="ค้นรหัส ชื่อเครื่อง หรือ S/N" aria-label="ค้นหาอุปกรณ์"
                value={search} onChange={(e) => { setSearch(e.target.value); setLimit(50); }} />
              <button type="button" className="nxai-btn sm" onClick={selectAllFiltered} disabled={filteredRows.length === 0}>
                เลือกทั้งหมด {filteredRows.length} ชิ้น
              </button>
            </div>
            <div className="nxlb-chips" role="group" aria-label="หมวดอุปกรณ์">
              <button type="button" className="nxlb-chip" aria-pressed={category === ""} onClick={() => { setCategory(""); setLimit(50); }}>ทุกหมวด<i>{rows.length}</i></button>
              {categories.filter((c) => (categoryCounts.get(c) ?? 0) > 0).map((c) => (
                <button key={c} type="button" className="nxlb-chip" aria-pressed={category === c} onClick={() => { setCategory(c); setLimit(50); }}>
                  {c}<i>{categoryCounts.get(c)}</i>
                </button>
              ))}
            </div>
            {filteredRows.length === 0 ? (
              <p className="nxai-empty">ไม่พบอุปกรณ์ที่ตรงกับคำค้นหรือหมวดที่เลือก</p>
            ) : (
              <ul className="nxlb-list">
                {visibleRows.map((r) => (
                  <li key={r.assetId}>
                    <button type="button" className="nxlb-row" aria-pressed={selected.has(r.assetId)} onClick={() => toggleRow(r.assetId)}>
                      <span className="box" aria-hidden="true" />
                      <span className="id">{r.assetId}</span>
                      <span className="nm">{r.deviceName || [r.brand, r.series].filter(Boolean).join(" ") || "ไม่มีชื่อ"}{r.deviceName && (r.brand || r.series) ? <small>{[r.brand, r.series].filter(Boolean).join(" ")}</small> : null}</span>
                      <span className="dp">{r.department || r.category}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {filteredRows.length > limit && (
              <div className="nxai-row">
                <button type="button" className="nxai-btn sm" onClick={() => setLimit((n) => n + 50)}>แสดงอีก {Math.min(50, filteredRows.length - limit)} ชิ้น</button>
              </div>
            )}
          </section>

          <section className="nx-card nxai-sec" aria-label="ตั้งค่าป้าย">
            <div className="nxai-sech"><h2>บนป้ายมีอะไร</h2><small>เลขคือลำดับที่ขึ้นบนป้าย</small></div>
            <div className="nxlb-fields" role="group" aria-label="ช่องที่ขึ้นบนป้าย">
              {FIELD_DEFS.map((f) => {
                const order = activeFieldDefs.findIndex((x) => x.key === f.key);
                return (
                  <button key={f.key} type="button" className="nxlb-f" aria-pressed={order >= 0} onClick={() => toggleField(f.key)}>
                    {order >= 0 && <i>{order + 1}</i>}{f.label}
                  </button>
                );
              })}
            </div>
            {/* เตือนก่อนพิมพ์ว่าเนื้อหาจะถูกตัด — ป้ายที่ข้อมูลหายเงียบ ๆ แย่กว่าป้ายที่พิมพ์ไม่ออก */}
            {labelFit.cut > 0 && (
              <div className="nxlb-warn" role="status">
                <b>เนื้อหาเกินขนาดป้าย จะถูกตัด {labelFit.cut} บรรทัด</b>
                <span>ป้าย 40×18 มม. ใส่ได้ {labelFit.maxLines} บรรทัดที่ขนาดตัวอักษรนี้ เอาช่องออก หรือลดขนาดตัวอักษร</span>
              </div>
            )}
            <div className="nxai-sw">
              <span>โลโก้โรงพยาบาล<small>อยู่ด้านซ้ายของป้าย</small></span>
              <button type="button" aria-pressed={includeLogo} aria-label="โลโก้โรงพยาบาล" onClick={() => setIncludeLogo((v) => !v)} />
            </div>
            <label className="nxlb-sl"><span>ขนาดตัวอักษร</span><output>{fontSize}</output>
              <input type="range" min={7} max={16} step={1} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} /></label>
            <label className="nxlb-sl"><span>ความสูงบาร์โค้ด</span><output>{barHeight}</output>
              <input type="range" min={30} max={60} step={1} value={barHeight} onChange={(e) => setBarHeight(Number(e.target.value))} /></label>
            <label className="nxlb-sl"><span>ความหนาเส้นบาร์โค้ด</span><output>{barWidth}</output>
              <input type="range" min={1} max={3} step={0.5} value={barWidth} onChange={(e) => setBarWidth(Number(e.target.value))} /></label>
            <label className="nxlb-sl"><span>ขนาดโลโก้</span><output>{logoSize}</output>
              <input type="range" min={24} max={60} step={1} value={logoSize} onChange={(e) => setLogoSize(Number(e.target.value))} /></label>
          </section>
        </div>
      </div>
    </div>
  );
}
