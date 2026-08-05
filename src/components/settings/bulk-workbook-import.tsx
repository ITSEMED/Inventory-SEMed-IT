"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { Download, UploadCloud, Loader2, CheckCircle2, AlertTriangle, FileSpreadsheet, Plus, Pencil, Trash2 } from "lucide-react";
import { getBulkExportData, type ExportScope } from "@/lib/actions/export-bulk";
import { downloadXlsx } from "@/lib/export/xlsx";
import { previewBulkImport, applyBulkImport, type ParsedAssetRow, type ParsedEmployeeRow, type BulkImportPreview, type ApplyResult, type FieldDiff } from "@/lib/actions/bulk-import";
import { CATEGORY_SHEET_NAMES, EMPLOYEE_SHEET_NAME, categoryCodeFromSheetName } from "@/lib/asset-category-sheets";
import { excelCellToDateStr as cellToDateStr } from "@/lib/excel-date";

const ASSET_HEADERS = {
  assetId: "รหัสอุปกรณ์", deviceName: "ชื่ออุปกรณ์", itemType: "ชนิด", brand: "ยี่ห้อ", series: "รุ่น",
  serialNo: "Serial", department: "แผนก", location: "สถานที่", assignedTo: "ผู้ใช้งาน", vendorName: "ผู้ขาย",
  dateAdded: "วันที่ได้มา", warrantyEnd: "วันหมดประกัน", purchasePrice: "ราคา", status: "สถานะ",
  updatedAtSnapshot: "แก้ล่าสุดเมื่อ (ห้ามแก้)",
} as const;

const EMPLOYEE_HEADERS = {
  id: "รหัสอ้างอิงระบบ (ห้ามแก้)", employeeCode: "รหัสพนักงาน", fullName: "ชื่อ-นามสกุล", nickname: "ชื่อเล่น",
  email: "อีเมล", phone: "เบอร์โทร", jobTitle: "ตำแหน่ง", department: "แผนก", deleteFlag: "ลบ (พิมพ์ Y)",
  updatedAtSnapshot: "แก้ล่าสุดเมื่อ (ห้ามแก้)",
} as const;

function cellToStr(v: unknown): string {
  return v == null ? "" : String(v).trim();
}
function cellToNum(v: unknown): number | null {
  if (v == null || String(v).trim() === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return isNaN(n) ? null : n;
}

function colIndex(headers: string[], want: string): number {
  return headers.findIndex((h) => h.trim() === want);
}

// คอลัมน์ที่หายไปทั้งชีต (ผู้ใช้ลบทิ้งก่อนอัปโหลดกลับ) ต้องแยกจาก "เซลล์ว่าง" ให้ชัด — ของเดิม colIndex()
// คืน -1 ทั้งสองกรณีเหมือนกัน (cellToStr(null) = "") แล้วชั้น bulk-import.ts เขียนค่าว่างทับข้อมูลเดิมทุกแถว
// ในไฟล์นั้น เท่ากับ "ลืมลบคอลัมน์" = "ล้างข้อมูลช่องนั้นทั้งชีต" โดยไม่ตั้งใจ — ที่นี่จึงต้องส่ง key ของคอลัมน์
// ที่หายไปกลับไปด้วย ให้ bulk-import.ts รู้ว่าช่องไหน "ไม่ได้แตะ" ต่างจากช่องที่ "ตั้งใจเว้นว่าง"
type MissingColumnInfo = { sheetName: string; labels: string[] };
type ParseResult = {
  assets: ParsedAssetRow[]; employees: ParsedEmployeeRow[]; unknownSheets: string[];
  missingColumns: MissingColumnInfo[];
};

async function parseWorkbook(file: File): Promise<ParseResult> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { cellDates: true });

  const assets: ParsedAssetRow[] = [];
  const employees: ParsedEmployeeRow[] = [];
  const unknownSheets: string[] = [];
  const missingColumns: MissingColumnInfo[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });
    if (aoa.length < 1) continue;
    const headers = (aoa[0] as unknown[]).map((h) => String(h ?? ""));

    if (sheetName === EMPLOYEE_SHEET_NAME) {
      const col = Object.fromEntries(
        Object.entries(EMPLOYEE_HEADERS).map(([k, label]) => [k, colIndex(headers, label)])
      ) as Record<keyof typeof EMPLOYEE_HEADERS, number>;
      // "รหัสอ้างอิงระบบ"/"ลบ" หายไปไม่นับ — คอลัมน์คุมระบบ ไม่ใช่ข้อมูลที่แก้ไขปกติ ไม่มีอะไรให้ "ไม่แตะ"
      const missingKeys = (Object.keys(EMPLOYEE_HEADERS) as (keyof typeof EMPLOYEE_HEADERS)[])
        .filter((k) => k !== "id" && k !== "deleteFlag" && k !== "updatedAtSnapshot" && col[k] < 0);
      if (missingKeys.length > 0) {
        missingColumns.push({ sheetName, labels: missingKeys.map((k) => EMPLOYEE_HEADERS[k]) });
      }
      for (let i = 1; i < aoa.length; i++) {
        const r = aoa[i] as unknown[];
        const get = (k: keyof typeof EMPLOYEE_HEADERS) => (col[k] >= 0 ? r[col[k]] : null);
        const fullName = cellToStr(get("fullName"));
        if (!fullName && !cellToStr(get("id"))) continue; // แถวว่างสนิท
        // ข้อความปนในคอลัมน์ "ห้ามแก้" (เช่น พิมพ์ผิดใส่ตัวอักษร) เดิม Number("abc") = NaN แล้วหลุดไปตีความ
        // เป็น "แถวใหม่" (เพราะ NaN ไม่ตรงกับ id เดิมใน DB ตัวไหนเลย) — ปลอดภัยกว่าถ้าถือว่าไม่ระบุแทน
        const idRaw = cellToStr(get("id"));
        const idNum = idRaw ? Number(idRaw) : NaN;
        employees.push({
          id: Number.isFinite(idNum) ? idNum : null,
          employeeCode: cellToStr(get("employeeCode")),
          fullName,
          nickname: cellToStr(get("nickname")),
          email: cellToStr(get("email")),
          phone: cellToStr(get("phone")),
          jobTitle: cellToStr(get("jobTitle")),
          department: cellToStr(get("department")),
          deleteFlag: cellToStr(get("deleteFlag")),
          updatedAtSnapshot: cellToStr(get("updatedAtSnapshot")),
          columnsMissing: missingKeys,
        });
      }
      continue;
    }

    const categoryCode = categoryCodeFromSheetName(sheetName);
    if (!categoryCode) { if (aoa.length > 1) unknownSheets.push(sheetName); continue; }
    const col = Object.fromEntries(
      Object.entries(ASSET_HEADERS).map(([k, label]) => [k, colIndex(headers, label)])
    ) as Record<keyof typeof ASSET_HEADERS, number>;
    // "รหัสอุปกรณ์"/"แก้ล่าสุดเมื่อ" หายไปไม่นับ — เช่นเดียวกับข้างบน
    const missingKeys = (Object.keys(ASSET_HEADERS) as (keyof typeof ASSET_HEADERS)[])
      .filter((k) => k !== "assetId" && k !== "updatedAtSnapshot" && col[k] < 0);
    if (missingKeys.length > 0) {
      missingColumns.push({ sheetName, labels: missingKeys.map((k) => ASSET_HEADERS[k]) });
    }
    for (let i = 1; i < aoa.length; i++) {
      const r = aoa[i] as unknown[];
      const get = (k: keyof typeof ASSET_HEADERS) => (col[k] >= 0 ? r[col[k]] : null);
      const assetId = cellToStr(get("assetId"));
      const deviceName = cellToStr(get("deviceName"));
      if (!assetId && !deviceName && !cellToStr(get("brand")) && !cellToStr(get("serialNo"))) continue; // แถวว่างสนิท
      assets.push({
        categoryCode, sheetName, assetId, deviceName,
        itemType: cellToStr(get("itemType")),
        brand: cellToStr(get("brand")),
        series: cellToStr(get("series")),
        serialNo: cellToStr(get("serialNo")),
        department: cellToStr(get("department")),
        location: cellToStr(get("location")),
        assignedTo: cellToStr(get("assignedTo")),
        vendorName: cellToStr(get("vendorName")),
        dateAdded: cellToDateStr(get("dateAdded")),
        warrantyEnd: cellToDateStr(get("warrantyEnd")),
        purchasePrice: cellToNum(get("purchasePrice")),
        status: cellToStr(get("status")),
        updatedAtSnapshot: cellToStr(get("updatedAtSnapshot")),
        columnsMissing: missingKeys,
      });
    }
  }

  return { assets, employees, unknownSheets, missingColumns };
}

function DiffTable({ diffs }: { diffs: FieldDiff[] }) {
  if (!diffs.length) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
      {diffs.map((d, i) => (
        <li key={i}>
          <span className="font-medium text-foreground">{d.label}</span>: {d.before} → <span className="text-primary">{d.after}</span>
        </li>
      ))}
    </ul>
  );
}

export function BulkWorkbookImport() {
  const router = useRouter();
  const [exporting, setExporting] = useState<ExportScope | null>(null);
  const [pending, start] = useTransition();
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [preview, setPreview] = useState<BulkImportPreview | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const { confirm, dialog } = useConfirm();

  async function doExport(scope: ExportScope) {
    setExporting(scope);
    try {
      const data = await getBulkExportData(scope);
      const sheets = [...data.assetSheets, ...(data.employeeSheet ? [data.employeeSheet] : [])];
      const suffix = scope === "assets" ? "assets" : scope === "employees" ? "employees" : "all";
      await downloadXlsx(`bulk-export-${suffix}-${new Date().toISOString().slice(0, 10)}.xlsx`, sheets);
    } catch (e) {
      toast.error("ส่งออกไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setExporting(null);
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null);
    setPreview(null);
    setFileName(file.name);
    try {
      const parsedFile = await parseWorkbook(file);
      if (parsedFile.assets.length === 0 && parsedFile.employees.length === 0) {
        toast.error("ไม่พบข้อมูลในไฟล์ — ตรวจว่าเหลือชีตที่มีข้อมูลอยู่หรือยัง");
        setParsed(null);
        return;
      }
      setParsed(parsedFile);
      start(async () => {
        const p = await previewBulkImport(parsedFile);
        setPreview(p);
      });
    } catch (err) {
      toast.error("อ่านไฟล์ไม่สำเร็จ: " + (err as Error).message);
    } finally {
      e.target.value = "";
    }
  }

  async function doApply() {
    if (!parsed || !preview) return;
    const totalAssets = preview.assets.creates.length + preview.assets.updates.length;
    const totalEmpChanges = preview.employees.creates.length + preview.employees.updates.length + preview.employees.deletes.length;
    const returnedCount = preview.employees.deletes.length; // จำนวนคนที่จะถูกลบ (คืนอุปกรณ์อัตโนมัติถ้ามี)
    const ok = await confirm({
      title: "ยืนยันนำเข้าข้อมูล",
      description: `จะเพิ่มอุปกรณ์ ${preview.assets.creates.length} รายการ แก้ไข ${preview.assets.updates.length} รายการ · เพิ่มพนักงาน ${preview.employees.creates.length} คน แก้ไข ${preview.employees.updates.length} คน ลบ ${returnedCount} คน (คืนอุปกรณ์ที่ถืออยู่เข้าคลังอัตโนมัติ) — รวม ${totalAssets + totalEmpChanges} การเปลี่ยนแปลง ยืนยันเขียนเข้าระบบจริงหรือไม่?`,
      confirmLabel: "ยืนยันนำเข้า",
      tone: totalEmpChanges > 0 ? "destructive" : "default",
    });
    if (!ok) return;
    start(async () => {
      const r = await applyBulkImport(parsed);
      if (r.ok) {
        setResult(r);
        toast.success("นำเข้าเรียบร้อย");
        router.refresh();
      } else toast.error(r.error ?? "นำเข้าไม่สำเร็จ");
    });
  }

  function reset() {
    setFileName(""); setParsed(null); setPreview(null); setResult(null);
  }

  const hasBlockingErrors = (preview?.assets.errors.length ?? 0) > 0 || (preview?.employees.errors.length ?? 0) > 0;
  const changeCount = preview
    ? preview.assets.creates.length + preview.assets.updates.length +
      preview.employees.creates.length + preview.employees.updates.length + preview.employees.deletes.length
    : 0;

  return (
    <div className="space-y-5">
      <Card className="space-y-3 p-5">
        <h2 className="font-manrope text-sm font-semibold">1. ส่งออกเพื่อแก้ไข</h2>
        <p className="text-xs text-muted-foreground">
          เลือกส่งออกเฉพาะส่วนที่จะแก้ — ไฟล์ที่ไม่มีชีตพนักงานจะแก้พนักงานไม่ได้เลย ปลอดภัยกว่าสำหรับงานประจำวัน ·
          ลบชีต/แถวที่ไม่ต้องการแก้ทิ้งได้ก่อนอัปโหลดกลับ (ไม่ถูกแตะ ไม่ใช่ถูกลบ)
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" disabled={exporting != null} onClick={() => doExport("assets")}>
            {exporting === "assets" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            เฉพาะอุปกรณ์ ({Object.keys(CATEGORY_SHEET_NAMES).length} ชีต)
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={exporting != null} onClick={() => doExport("employees")}>
            {exporting === "employees" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            เฉพาะพนักงาน (1 ชีต)
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={exporting != null} onClick={() => doExport("all")}>
            {exporting === "all" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            ทั้งหมด ({Object.keys(CATEGORY_SHEET_NAMES).length + 1} ชีต)
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          ใช้ “ทั้งหมด” เมื่อต้องเพิ่มพนักงานใหม่พร้อมเบิกอุปกรณ์ให้เขาในครั้งเดียว — อุปกรณ์อ้างชื่อพนักงานที่เพิ่งเพิ่มในไฟล์เดียวกันได้
        </p>
      </Card>

      {!result && (
        <Card className="space-y-3 p-5">
          <h2 className="font-manrope text-sm font-semibold">2. อัปโหลดไฟล์ที่แก้แล้ว</h2>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15">
              <UploadCloud className="h-4 w-4" /> เลือกไฟล์ Excel
              <input type="file" accept=".xlsx,.xls" className="hidden" onChange={onFile} />
            </label>
            {fileName && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><FileSpreadsheet className="h-3.5 w-3.5" /> {fileName}</span>}
          </div>
          {pending && !preview && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังตรวจสอบ...</p>}
        </Card>
      )}

      {preview && !result && (
        <>
          {preview.unknownSheets.length > 0 && (
            <Card className="flex items-start gap-2 border-amber-500/25 bg-amber-500/[0.04] p-4 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>พบชีตที่ไม่รู้จัก ({preview.unknownSheets.join(", ")}) — ข้ามไป ไม่นำเข้า</span>
            </Card>
          )}

          {/* คอลัมน์ที่ถูกลบออกจากไฟล์ก่อนอัปโหลดกลับ — บอกให้ชัดว่าช่องเหล่านี้จะไม่ถูกแตะเลย
              ไม่ใช่ถูกล้างเป็นค่าว่างเหมือนที่เคยเกิด (ลบคอลัมน์ทิ้งแล้วข้อมูลทุกแถวหายเงียบ) */}
          {parsed && parsed.missingColumns.length > 0 && (
            <Card className="flex items-start gap-2 border-primary/25 bg-primary/[0.04] p-4 text-xs text-foreground">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <div className="space-y-1">
                <p className="font-semibold">ไฟล์นี้ไม่มีบางคอลัมน์ — จะไม่แตะข้อมูลช่องเหล่านั้นเลย</p>
                <ul className="space-y-0.5 text-muted-foreground">
                  {parsed.missingColumns.map((m, i) => <li key={i}>{m.sheetName}: {m.labels.join(", ")}</li>)}
                </ul>
              </div>
            </Card>
          )}

          <Card className="space-y-3 p-5">
            <h2 className="font-manrope text-sm font-semibold">3. ตรวจสอบก่อนยืนยัน</h2>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">อุปกรณ์เพิ่มใหม่</p><p className="text-lg font-semibold text-primary">{preview.assets.creates.length}</p></div>
              <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">อุปกรณ์แก้ไข</p><p className="text-lg font-semibold">{preview.assets.updates.length}</p></div>
              <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">พนักงานเพิ่ม/แก้</p><p className="text-lg font-semibold">{preview.employees.creates.length + preview.employees.updates.length}</p></div>
              <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">พนักงานจะถูกลบ</p><p className="text-lg font-semibold text-red-500">{preview.employees.deletes.length}</p></div>
            </div>

            {(preview.assets.errors.length > 0 || preview.employees.errors.length > 0) && (
              <div className="rounded-xl border border-red-500/25 bg-red-500/[0.04] p-3">
                <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-red-500"><AlertTriangle className="h-3.5 w-3.5" /> แถวที่มีปัญหา ({preview.assets.errors.length + preview.employees.errors.length}) — ต้องแก้ก่อนนำเข้าได้</p>
                <ul className="max-h-40 space-y-0.5 overflow-auto text-xs text-muted-foreground">
                  {[...preview.assets.errors, ...preview.employees.errors].map((er, i) => <li key={i}>• {er.ref}: {er.message}</li>)}
                </ul>
              </div>
            )}
            {preview.employees.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-3">
                <p className="mb-1 text-xs font-semibold text-amber-600 dark:text-amber-400">คำเตือน ({preview.employees.warnings.length})</p>
                <ul className="max-h-32 space-y-0.5 overflow-auto text-xs text-muted-foreground">
                  {preview.employees.warnings.map((w, i) => <li key={i}>• {w.ref}: {w.message}</li>)}
                </ul>
              </div>
            )}

            {preview.assets.creates.length > 0 && (
              <details open className="rounded-xl border border-border p-3">
                <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold"><Plus className="h-3.5 w-3.5 text-primary" /> อุปกรณ์เพิ่มใหม่ ({preview.assets.creates.length})</summary>
                <ul className="mt-2 space-y-1 text-xs">
                  {preview.assets.creates.map((r, i) => <li key={i} className="text-muted-foreground">{r.sheetName} · {r.label}</li>)}
                </ul>
              </details>
            )}
            {preview.assets.updates.length > 0 && (
              <details open className="rounded-xl border border-border p-3">
                <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold"><Pencil className="h-3.5 w-3.5" /> อุปกรณ์แก้ไข ({preview.assets.updates.length})</summary>
                <ul className="mt-2 space-y-2 text-xs">
                  {preview.assets.updates.map((r, i) => (
                    <li key={i} className={r.concurrencyWarning ? "rounded-lg bg-amber-500/[0.06] p-2" : ""}>
                      <p className="font-medium">{r.assetId} · {r.label}</p>
                      {r.concurrencyWarning && <p className="mt-0.5 flex items-center gap-1 text-amber-600 dark:text-amber-400"><AlertTriangle className="h-3 w-3" /> {r.concurrencyWarning}</p>}
                      <DiffTable diffs={r.diffs} />
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {preview.employees.creates.length > 0 && (
              <details className="rounded-xl border border-border p-3">
                <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold"><Plus className="h-3.5 w-3.5 text-primary" /> พนักงานเพิ่มใหม่ ({preview.employees.creates.length})</summary>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">{preview.employees.creates.map((r, i) => <li key={i}>{r.label}</li>)}</ul>
              </details>
            )}
            {preview.employees.updates.length > 0 && (
              <details className="rounded-xl border border-border p-3">
                <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold"><Pencil className="h-3.5 w-3.5" /> พนักงานแก้ไข ({preview.employees.updates.length})</summary>
                <ul className="mt-2 space-y-2 text-xs">
                  {preview.employees.updates.map((r, i) => (
                    <li key={i} className={r.concurrencyWarning ? "rounded-lg bg-amber-500/[0.06] p-2" : ""}>
                      <p className="font-medium">{r.label}</p>
                      {r.concurrencyWarning && <p className="mt-0.5 flex items-center gap-1 text-amber-600 dark:text-amber-400"><AlertTriangle className="h-3 w-3" /> {r.concurrencyWarning}</p>}
                      <DiffTable diffs={r.diffs} />
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {preview.employees.deletes.length > 0 && (
              <details open className="rounded-xl border border-red-500/25 bg-red-500/[0.03] p-3">
                <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-red-500"><Trash2 className="h-3.5 w-3.5" /> พนักงานจะถูกลบ ({preview.employees.deletes.length})</summary>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">{preview.employees.deletes.map((r, i) => <li key={i}>{r.label}</li>)}</ul>
              </details>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {changeCount === 0 && !hasBlockingErrors && (
                <p className="mr-auto text-xs text-muted-foreground">ไฟล์นี้ไม่มีอะไรต่างจากข้อมูลในระบบ — ไม่มีอะไรให้นำเข้า</p>
              )}
              <Button variant="ghost" size="sm" onClick={reset}>ยกเลิก</Button>
              <Button variant="primary" size="sm" disabled={pending || hasBlockingErrors || changeCount === 0} onClick={doApply}>
                {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-1.5 h-4 w-4" />} ยืนยันนำเข้า
              </Button>
            </div>
          </Card>
        </>
      )}

      {result && (
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><CheckCircle2 className="h-4 w-4 text-primary" /> นำเข้าเสร็จสิ้น</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>อุปกรณ์: เพิ่ม {result.assetsCreated ?? 0} · แก้ไข {result.assetsUpdated ?? 0}</span>
            <span>พนักงาน: เพิ่ม {result.employeesCreated ?? 0} · แก้ไข {result.employeesUpdated ?? 0} · ลบ {result.employeesDeleted ?? 0}</span>
          </div>
          <Button variant="outline" size="sm" onClick={reset}>นำเข้าไฟล์อื่น</Button>
        </Card>
      )}
      {dialog}
    </div>
  );
}
