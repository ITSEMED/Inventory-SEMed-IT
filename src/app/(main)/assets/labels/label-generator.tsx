"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useSearchParams } from "next/navigation";
import JsBarcode from "jsbarcode";
import {
  Barcode,
  Printer,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  AlertTriangle,
  CheckSquare,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, formatDate, todayISOInThailand } from "@/lib/utils";
// สูตรเดียวกับที่ PDF ใช้จัดหน้า — แยกไว้คนละไฟล์กับ label-pdf.tsx เพื่อไม่ให้ @react-pdf ติดเข้า bundle แรก
import { labelLayout } from "@/lib/export/label-layout";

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
function LogoMark({ size }: { size: number }) {
  const [errored, setErrored] = useState(false);
  if (!errored) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/semed-logo.png"
        alt="SEMed"
        className="label-logo-img"
        onError={() => setErrored(true)}
        style={{ height: size, width: "auto", objectFit: "contain" }}
      />
    );
  }
  return (
    <div className="flex flex-col items-center justify-center leading-none" style={{ height: size }}>
      <div className="flex items-center gap-0.5">
        <span
          className="flex items-center justify-center rounded-sm bg-green-600 font-bold text-white"
          style={{ height: size * 0.5, width: size * 0.5, fontSize: size * 0.35 }}
        >
          +
        </span>
        <span className="font-extrabold tracking-tight text-green-700" style={{ fontSize: size * 0.42 }}>
          SEMed
        </span>
      </div>
      <span className="text-green-700/80" style={{ fontSize: size * 0.15 }}>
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
  const [fontSize, setFontSize] = useState(11);
  const [logoSize, setLogoSize] = useState(38);
  const [spacing, setSpacing] = useState(4);
  const [columns, setColumns] = useState<2 | 3>(2);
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
    return { maxLines: layout.maxLines, worst, cut: Math.max(0, worst - layout.maxLines) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields, fontSize, logoSize, barHeight, includeLogo, selectedRows]);

  return (
    <div className="flex-1 space-y-6 p-6">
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

      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-muted-foreground">
          เลือกแล้ว{" "}
          <span className="font-semibold text-foreground tabular-nums">
            {selectedRows.length}
          </span>{" "}
          รายการ · ทั้งหมด{" "}
          <span className="font-semibold text-foreground tabular-nums">
            {rows.length}
          </span>{" "}
          รายการ
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={exportCSV}
            disabled={selectedRows.length === 0}
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={exportExcel}
            disabled={selectedRows.length === 0}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel (สำหรับ
            P-touch)
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => runLabelPdf("print")}
            disabled={selectedRows.length === 0 || pdfLoading}
          >
            {pdfLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
            {pdfLoading ? "กำลังสร้าง…" : "พิมพ์เทป Brother"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => runLabelPdf("download")}
            disabled={selectedRows.length === 0 || pdfLoading}
          >
            <FileText className="h-3.5 w-3.5" /> ดาวน์โหลด PDF (40×18mm)
          </Button>
        </div>
      </div>
      <p className="-mt-3 text-xs text-muted-foreground print:hidden">
        แนะนำ: กดปุ่ม <span className="font-medium text-foreground">PDF เทป Brother</span> แล้วสั่งพิมพ์ที่{" "}
        <span className="font-medium text-foreground">100% / Actual size</span> ลงเครื่องพิมพ์ Brother
        (หนึ่งป้าย = หนึ่งหน้าขนาด 40×18mm ขอบ 2mm — ตรงกับเทปพอดี) · Export Excel ไว้สำหรับ P-touch Editor (mail merge) ·
        หากต้องการโลโก้จริงในป้าย ให้วางไฟล์{" "}
        <span className="font-mono text-foreground">semed-logo.png</span> ไว้ในโฟลเดอร์{" "}
        <span className="font-mono text-foreground">public/</span> (ถ้าไม่มีจะแสดงข้อความ SEMed แทน)
      </p>

      {/* minmax(0, ...) กัน bare fr ดันล้นแนวนอน (DESIGN.md §5) */}
      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] print:hidden">
        {/* ── Left panel: Asset selection ── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">
              เลือกอุปกรณ์ ({selectedRows.length} รายการ)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            <Select
              className="h-9 w-full rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">ทุกประเภท</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>

            <input
              type="text"
              placeholder="ค้นหา รหัส / ชื่อ / S/N..."
              className="h-9 w-full rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {/* min-w-0 — ปุ่ม flex-1 มี min-width:auto โดยดีฟอลต์ (เท่ากับ content ตัวเอง) ไม่ยอมหด
                แคบกว่าข้อความ "เลือกทั้งหมด"/"ยกเลิกทั้งหมด" รวมไอคอน ดันทั้งการ์ดกว้างเกินจอมือถือ
                320-412px จนล้นขอบขวา (ผู้ใช้แจ้ง 2569-08-28 — สแกนหน้านี้) */}
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="min-w-0 flex-1"
                onClick={selectAllFiltered}
              >
                <CheckSquare className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">เลือกทั้งหมด</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="min-w-0 flex-1"
                onClick={clearAll}
              >
                <Square className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">ยกเลิกทั้งหมด</span>
              </Button>
            </div>

            <div className="max-h-[420px] space-y-0.5 overflow-y-auto rounded-lg border border-border">
              {filteredRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  ไม่พบอุปกรณ์
                </p>
              ) : (
                filteredRows.map((r) => {
                  const checked = selected.has(r.assetId);
                  return (
                    <label
                      key={r.assetId}
                      className={cn(
                        // ทั้งแถว label เป็นพื้นที่แตะ — บังคับสูง 44px บนมือถือตาม DESIGN.md §6
                        // (sm: ขึ้นไปคืนความหนาแน่นเดิม เดสก์ท็อปไม่เปลี่ยน)
                        "flex min-h-11 cursor-pointer touch-manipulation items-center gap-2.5 border-b border-border/50 px-2.5 py-2 text-xs last:border-b-0 hover:bg-muted/50 sm:min-h-0",
                        checked && "bg-primary/10"
                      )}
                    >
                      <input
                        type="checkbox"
                        className="h-5 w-5 shrink-0 accent-primary sm:h-3.5 sm:w-3.5"
                        checked={checked}
                        onChange={() => toggleRow(r.assetId)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-foreground">
                          {r.assetId}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {r.deviceName || "-"}
                        </span>
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>

        {/* ── Right panel: Label settings ── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">ตั้งค่าป้าย</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 pt-0">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>ความสูงบาร์โค้ด</span>
                  <span className="tabular-nums text-foreground">{barHeight}px</span>
                </label>
                <input
                  type="range"
                  aria-label="ความสูงบาร์โค้ด"
                  min={30}
                  max={60}
                  step={2}
                  value={barHeight}
                  onChange={(e) => setBarHeight(Number(e.target.value))}
                  className="w-full accent-primary"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>ความกว้างเส้น</span>
                  <span className="tabular-nums text-foreground">{barWidth}x</span>
                </label>
                <input
                  type="range"
                  aria-label="ความกว้างเส้น"
                  min={1}
                  max={3}
                  step={0.5}
                  value={barWidth}
                  onChange={(e) => setBarWidth(Number(e.target.value))}
                  className="w-full accent-primary"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>ขนาดตัวอักษร</span>
                  <span className="tabular-nums text-foreground">{fontSize}px</span>
                </label>
                <input
                  type="range"
                  aria-label="ขนาดตัวอักษร"
                  min={7}
                  max={16}
                  step={1}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="w-full accent-primary"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>ขนาดโลโก้</span>
                  <span className="tabular-nums text-foreground">{logoSize}px</span>
                </label>
                <input
                  type="range"
                  aria-label="ขนาดโลโก้"
                  min={24}
                  max={60}
                  step={2}
                  value={logoSize}
                  onChange={(e) => setLogoSize(Number(e.target.value))}
                  className="w-full accent-primary"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span>ระยะห่าง บาร์โค้ด - ข้อความ</span>
                  <span className="tabular-nums text-foreground">{spacing}px</span>
                </label>
                <input
                  type="range"
                  aria-label="ระยะห่าง บาร์โค้ด - ข้อความ"
                  min={0}
                  max={20}
                  step={1}
                  value={spacing}
                  onChange={(e) => setSpacing(Number(e.target.value))}
                  className="w-full accent-primary"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-muted-foreground">
                  จำนวนคอลัมน์ต่อแถว
                </label>
                <div className="flex gap-2">
                  {([2, 3] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setColumns(n)}
                      className={cn(
                        "h-9 flex-1 rounded-lg border text-xs font-medium transition-colors",
                        columns === n
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-muted/50 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {n} คอลัมน์
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {labelFit.cut > 0 && (
              <div role="status" className="flex items-start gap-2.5 rounded-xl border border-warm/30 bg-warm/[0.08] px-3.5 py-2.5 text-xs leading-relaxed text-warm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  <b>เนื้อหาเกินขนาดป้าย — จะถูกตัด {labelFit.cut} บรรทัด</b>
                  <br />
                  ป้าย 40×18mm ใส่ได้ {labelFit.maxLines} บรรทัด แต่ตอนนี้เลือกไว้ {labelFit.worst} บรรทัด ·
                  แก้ได้โดย <b>เอาข้อมูลบางช่องออก</b> · <b>ลดขนาดตัวอักษร</b> · หรือ <b>ลดความสูงบาร์โค้ด</b>
                  <br />
                  <span className="opacity-80">(ลดขนาดโลโก้ไม่ช่วย เพราะโลโก้ยุบเองอัตโนมัติอยู่แล้วและไม่ได้แย่งพื้นที่แนวตั้งจากข้อความ)</span>
                </span>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs text-muted-foreground">
                ข้อมูลที่แสดงบนป้าย
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {FIELD_DEFS.map((f) => {
                  const checked = fields.includes(f.key);
                  return (
                    <label
                      key={f.key}
                      // ทั้ง label เป็นพื้นที่แตะ 44px บนมือถือตาม DESIGN.md §6 (sm: ขึ้นไปเท่าเดิม)
                      className="flex min-h-11 cursor-pointer touch-manipulation items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-muted/50 sm:min-h-0"
                    >
                      <input
                        type="checkbox"
                        className="h-5 w-5 shrink-0 accent-primary sm:h-3.5 sm:w-3.5"
                        checked={checked}
                        onChange={() => toggleField(f.key)}
                      />
                      {f.label}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* พื้นที่แตะ 44px บนมือถือตาม DESIGN.md §6 — sm: ขึ้นไปคืนขนาดเดิม */}
            <label className="flex min-h-11 cursor-pointer touch-manipulation items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-muted/50 sm:min-h-0">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-primary sm:h-3.5 sm:w-3.5"
                checked={includeLogo}
                onChange={(e) => setIncludeLogo(e.target.checked)}
              />
              แสดงโลโก้ + ชื่อบริษัท (SEMed)
            </label>
          </CardContent>
        </Card>
      </div>

      {/* ── Preview / print grid ── */}
      <Card className="print:border-0 print:bg-transparent print:shadow-none">
        <CardHeader className="pb-3 print:hidden">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Barcode className="h-4 w-4 text-primary" /> ตัวอย่างป้าย (
            {selectedRows.length} ป้าย)
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 print:p-0">
          {selectedRows.length === 0 ? (
            <p className="py-16 text-center text-xs text-muted-foreground print:hidden">
              เลือกอุปกรณ์อย่างน้อยหนึ่งรายการเพื่อดูตัวอย่างป้าย
            </p>
          ) : (
            <div
              className="label-grid print-area grid gap-3"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            >
              {selectedRows.map((r) => (
                <div
                  key={r.assetId}
                  className="label-item flex aspect-[1.57/0.70] w-full flex-col justify-between overflow-hidden rounded-lg border border-border bg-white p-2 text-black break-inside-avoid print:border-black/30"
                >
                  {/* ── Top: logo (left) + fields (right) ── */}
                  <div className="flex min-h-0 flex-1 items-start gap-2">
                    {includeLogo && (
                      <div className="label-logo flex shrink-0 items-center" style={{ minWidth: logoSize }}>
                        <LogoMark size={logoSize} />
                      </div>
                    )}
                    <div className="label-fields min-w-0 flex-1 leading-tight" style={{ fontSize }}>
                      {activeFieldDefs.map((f) => {
                        const val = fieldValue(r, f.key);
                        if (!val) return null;
                        return (
                          <div key={f.key} className="truncate">
                            <span className="font-semibold">{f.tagLabel} :</span> {val}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* ── Bottom: barcode centered ── */}
                  <div className="label-barcode flex justify-center" style={{ paddingTop: spacing }}>
                    {barcodeDataUrls[r.assetId] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={barcodeDataUrls[r.assetId]}
                        alt={r.assetId}
                        className="label-barcode-img"
                        style={{ maxHeight: barHeight, maxWidth: "88%", width: "auto", height: "auto" }}
                      />
                    ) : (
                      <div
                        className="w-3/4 animate-pulse bg-gray-200"
                        style={{ height: barHeight }}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
