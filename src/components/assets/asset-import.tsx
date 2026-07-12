"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { UploadCloud, Loader2, CheckCircle2, AlertTriangle, FileSpreadsheet, Download } from "lucide-react";
import { importAssets, type ImportAssetRow } from "@/lib/actions/import-assets";

type Cat = { code: string; nameTh: string };

// แถวตัวอย่างสำหรับ template (หัวคอลัมน์ = คีย์ ตรงกับ FIELD_ALIASES)
async function downloadTemplate() {
  const XLSX = await import("xlsx");
  const example = {
    "รหัสอุปกรณ์": "13000001",
    "หมวด": "PC",
    "ชื่ออุปกรณ์": "คอมพิวเตอร์ตัวอย่าง",
    "ยี่ห้อ": "DELL",
    "รุ่น": "OptiPlex 5000",
    "Serial": "SN-EXAMPLE-001",
    "แผนก": "สารสนเทศ",
    "ที่ตั้ง": "อาคาร 111 ชั้น 1",
    "ผู้ขาย": "ร้านตัวอย่าง",
    "วันที่รับเข้า": "2025-01-15",
    "วันหมดประกัน": "2028-01-15",
    "ราคา": 25000,
    "สถานะ": "spare",
  };
  const ws = XLSX.utils.json_to_sheet([example]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "assets");
  XLSX.writeFile(wb, "asset-import-template.xlsx");
}

// alias หัวคอลัมน์ → field
const FIELD_ALIASES: Record<keyof ImportAssetRow, string[]> = {
  assetId: ["asset id", "assetid", "asset_id", "รหัส", "รหัสอุปกรณ์", "id"],
  categoryCode: ["category", "category code", "หมวด", "หมวดหมู่", "รหัสหมวด"],
  deviceName: ["device name", "ชื่อ", "ชื่ออุปกรณ์", "name", "device"],
  itemType: ["type", "ประเภท", "ชนิด", "item type"],
  brand: ["brand", "ยี่ห้อ"],
  series: ["series", "รุ่น", "model"],
  serialNo: ["serial", "serial no", "s/n", "sn", "ซีเรียล", "serialno"],
  department: ["department", "แผนก", "dept"],
  location: ["location", "ที่ตั้ง", "สถานที่"],
  vendorName: ["vendor", "ผู้ขาย", "ร้าน", "vendor name"],
  dateAdded: ["date added", "วันที่", "วันที่รับเข้า", "dateadded", "วันรับเข้า"],
  warrantyEnd: ["warranty", "warranty end", "ประกัน", "หมดประกัน", "วันหมดประกัน"],
  purchasePrice: ["price", "ราคา", "purchase price", "มูลค่า"],
  status: ["status", "สถานะ"],
};

function norm(s: unknown): string {
  return String(s ?? "").trim().toLowerCase();
}
function cellToDateStr(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

export function AssetImport({ categories }: { categories: Cat[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rows, setRows] = useState<ImportAssetRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [defaultCat, setDefaultCat] = useState("");
  const [result, setResult] = useState<{ created: number; skipped: number; errors: string[] } | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null);
    setFileName(file.name);
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });
      if (aoa.length < 2) { toast.error("ไฟล์ไม่มีข้อมูล"); return; }
      const headers = (aoa[0] as unknown[]).map(norm);
      // map field → column index
      const colOf: Partial<Record<keyof ImportAssetRow, number>> = {};
      (Object.keys(FIELD_ALIASES) as (keyof ImportAssetRow)[]).forEach((field) => {
        const idx = headers.findIndex((h) => FIELD_ALIASES[field].includes(h));
        if (idx >= 0) colOf[field] = idx;
      });
      if (colOf.assetId == null) { toast.error("ไม่พบคอลัมน์รหัสอุปกรณ์ (Asset ID)"); return; }
      const parsed: ImportAssetRow[] = [];
      for (let i = 1; i < aoa.length; i++) {
        const r = aoa[i] as unknown[];
        const get = (f: keyof ImportAssetRow) => (colOf[f] != null ? r[colOf[f]!] : null);
        const assetId = String(get("assetId") ?? "").trim();
        if (!assetId) continue;
        parsed.push({
          assetId,
          categoryCode: String(get("categoryCode") ?? "").trim(),
          deviceName: get("deviceName") ? String(get("deviceName")) : null,
          itemType: get("itemType") ? String(get("itemType")) : null,
          brand: get("brand") ? String(get("brand")) : null,
          series: get("series") ? String(get("series")) : null,
          serialNo: get("serialNo") ? String(get("serialNo")) : null,
          department: get("department") ? String(get("department")) : null,
          location: get("location") ? String(get("location")) : null,
          vendorName: get("vendorName") ? String(get("vendorName")) : null,
          dateAdded: cellToDateStr(get("dateAdded")),
          warrantyEnd: cellToDateStr(get("warrantyEnd")),
          purchasePrice: get("purchasePrice") != null && String(get("purchasePrice")).trim() !== "" ? Number(String(get("purchasePrice")).replace(/,/g, "")) : null,
          status: get("status") ? String(get("status")) : null,
        });
      }
      setRows(parsed);
      toast.success(`อ่านไฟล์ได้ ${parsed.length} แถว — ตรวจสอบก่อนนำเข้า`);
    } catch (err) {
      toast.error("อ่านไฟล์ไม่สำเร็จ: " + (err as Error).message);
    } finally {
      e.target.value = "";
    }
  }

  const withCat = rows.map((r) => ({ ...r, categoryCode: r.categoryCode || defaultCat }));
  const invalid = withCat.filter((r) => !r.categoryCode).length;

  function doImport() {
    start(async () => {
      const r = await importAssets(withCat);
      if (r.ok) {
        setResult({ created: r.created ?? 0, skipped: r.skipped ?? 0, errors: r.errors ?? [] });
        toast.success(`นำเข้า ${r.created} รายการ (ข้าม ${r.skipped})`);
        router.refresh();
      } else toast.error(r.error ?? "นำเข้าไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-5">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15">
            <UploadCloud className="h-4 w-4" /> เลือกไฟล์ Excel/CSV
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onFile} />
          </label>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => downloadTemplate().catch(() => toast.error("โหลด template ไม่สำเร็จ"))}>
            <Download className="h-3.5 w-3.5" /> ดาวน์โหลด template
          </Button>
          {fileName && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><FileSpreadsheet className="h-3.5 w-3.5" /> {fileName} · {rows.length} แถว</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>หมวดเริ่มต้น (ใช้เมื่อไฟล์ไม่มีคอลัมน์หมวด):</span>
          <Select value={defaultCat} onChange={(e) => setDefaultCat(e.target.value)} className="max-w-[240px]">
            <option value="">— ไม่กำหนด —</option>
            {categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.nameTh}</option>)}
          </Select>
        </div>
        <p className="text-[11px] text-muted-foreground">
          คอลัมน์ที่รองรับ: รหัสอุปกรณ์*, หมวด, ชื่อ, ยี่ห้อ, รุ่น, Serial, แผนก, ที่ตั้ง, ผู้ขาย, วันที่รับเข้า, วันหมดประกัน, ราคา, สถานะ · แถวที่รหัสซ้ำจะถูกข้าม
        </p>
      </Card>

      {rows.length > 0 && !result && (
        <Card className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-manrope text-sm font-semibold">ตัวอย่างข้อมูล (แสดง {Math.min(rows.length, 50)} จาก {rows.length})</h2>
            {invalid > 0 && <span className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400"><AlertTriangle className="h-3.5 w-3.5" /> {invalid} แถวไม่มีหมวด — เลือกหมวดเริ่มต้น</span>}
          </div>
          <div className="max-h-96 overflow-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] text-[11px]">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b border-border text-left text-muted-foreground">
                  {["รหัส", "หมวด", "ชื่อ", "ยี่ห้อ", "รุ่น", "Serial", "แผนก", "สถานะ"].map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {withCat.slice(0, 50).map((r, i) => (
                  <tr key={i} className={!r.categoryCode ? "bg-amber-500/[0.06]" : ""}>
                    <td className="px-2 py-1 font-mono text-primary">{r.assetId}</td>
                    <td className="px-2 py-1">{r.categoryCode || <span className="text-amber-600 dark:text-amber-400">—</span>}</td>
                    <td className="max-w-[160px] truncate px-2 py-1">{r.deviceName ?? "-"}</td>
                    <td className="px-2 py-1">{r.brand ?? "-"}</td>
                    <td className="px-2 py-1">{r.series ?? "-"}</td>
                    <td className="px-2 py-1">{r.serialNo ?? "-"}</td>
                    <td className="px-2 py-1">{r.department ?? "-"}</td>
                    <td className="px-2 py-1">{r.status ?? "spare"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" disabled={pending || rows.length === 0} onClick={doImport}>
              {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-1.5 h-4 w-4" />}
              นำเข้า {rows.length} รายการ
            </Button>
          </div>
        </Card>
      )}

      {result && (
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><CheckCircle2 className="h-4 w-4 text-primary" /> นำเข้าเสร็จสิ้น</h2>
          <div className="flex flex-wrap gap-4 text-sm">
            <span className="text-primary">เพิ่มใหม่ {result.created} รายการ</span>
            <span className="text-muted-foreground">ข้าม (ซ้ำ/ไม่ครบ) {result.skipped} รายการ</span>
          </div>
          {result.errors.length > 0 && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-3">
              <p className="mb-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">แถวที่มีปัญหา ({result.errors.length})</p>
              <ul className="max-h-40 space-y-0.5 overflow-auto text-[11px] text-muted-foreground">
                {result.errors.map((er, i) => <li key={i}>• {er}</li>)}
              </ul>
            </div>
          )}
          <div><Button variant="outline" size="sm" onClick={() => { setRows([]); setFileName(""); setResult(null); }}>นำเข้าไฟล์อื่น</Button></div>
        </Card>
      )}
    </div>
  );
}
