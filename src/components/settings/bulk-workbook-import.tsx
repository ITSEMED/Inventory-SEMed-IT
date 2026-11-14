"use client";

import { todayISOInThailand } from "@/lib/utils";
import { Fragment, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/use-confirm";
import { Check, ChevronRight, CircleCheck, CircleX, Download, FileSpreadsheet, Info, Loader2, UploadCloud } from "lucide-react";
import { getBulkExportData } from "@/lib/actions/export-bulk";
import { downloadXlsx } from "@/lib/export/xlsx";
import { previewBulkImport, applyBulkImport, type ParsedAssetRow, type ParsedEmployeeRow, type BulkImportPreview, type ApplyResult, type FieldDiff } from "@/lib/actions/bulk-import";
import { EMPLOYEE_SHEET_NAME, categoryCodeFromSheetName } from "@/lib/asset-category-sheets";
import { excelCellToDateStr as cellToDateStr } from "@/lib/excel-date";
import { DataPage, Tag } from "./nx-data-parts";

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
          rowNo: i + 1, // aoa[0] = แถวหัวตาราง = แถว 1 ใน Excel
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
        rowNo: i + 1,
        columnsMissing: missingKeys,
      });
    }
  }

  return { assets, employees, unknownSheets, missingColumns };
}

type Kind = "new" | "upd" | "del" | "err" | "warn";
type Change = { kind: Kind; sheet: string; rowNo?: number; title: string; sub?: string; diffs?: FieldDiff[]; note?: string };
const KIND_TEXT: Record<Kind, string> = { new: "เพิ่ม", upd: "แก้ไข", del: "ลบ", err: "ต้องแก้", warn: "คำเตือน" };
const KIND_TONE: Record<Kind, "ok" | "info" | "bad" | "warn"> = { new: "ok", upd: "info", del: "bad", err: "bad", warn: "warn" };
const KIND_ORDER: Record<Kind, number> = { err: 0, del: 1, new: 2, upd: 3, warn: 4 };
/** แสดงต่อชีตทีละเท่านี้ แล้วกด "แสดงเพิ่ม" — ไฟล์ทั้งหมวดคอมพิวเตอร์เปลี่ยนได้หลายร้อยแถว */
const PER_SHEET = 30;

export type BulkCategoryOption = { code: string; sheet: string; name: string; count: number };
export type BulkImportHistoryItem = { when: string; by: string; parts: string[] };

const ASSET_EDITABLE = Object.entries(ASSET_HEADERS).filter(([k]) => k !== "assetId" && k !== "updatedAtSnapshot").map(([, v]) => v);
const EMPLOYEE_EDITABLE = Object.entries(EMPLOYEE_HEADERS).filter(([k]) => k !== "id" && k !== "updatedAtSnapshot").map(([, v]) => v);

/** รวมผลตรวจทุกชนิดเป็นรายการเดียว พร้อมชีตและเลขแถวใน Excel — จัดกลุ่มตามชีตตอนแสดง */
function toChanges(p: BulkImportPreview): Change[] {
  const E = EMPLOYEE_SHEET_NAME;
  const out: Change[] = [];
  for (const e of p.assets.errors) out.push({ kind: "err", sheet: e.sheetName ?? "อุปกรณ์", rowNo: e.rowNo, title: e.ref.replace(/^.*? · /, ""), sub: e.message });
  for (const e of p.employees.errors) out.push({ kind: "err", sheet: E, rowNo: e.rowNo, title: e.ref, sub: e.message });
  for (const r of p.employees.deletes) out.push({ kind: "del", sheet: E, rowNo: r.rowNo, title: r.label });
  for (const r of p.assets.creates) out.push({ kind: "new", sheet: r.sheetName, rowNo: r.rowNo, title: `(แถวใหม่) · ${r.label}`, sub: "จะได้รหัสถัดไปของหมวดตอนยืนยัน" });
  for (const r of p.employees.creates) out.push({ kind: "new", sheet: E, rowNo: r.rowNo, title: r.label });
  for (const r of p.assets.updates) out.push({ kind: "upd", sheet: r.sheetName, rowNo: r.rowNo, title: `${r.assetId} · ${r.label}`, diffs: r.diffs, note: r.concurrencyWarning });
  for (const r of p.employees.updates) out.push({ kind: "upd", sheet: E, rowNo: r.rowNo, title: r.label, diffs: r.diffs, note: r.concurrencyWarning });
  for (const w of p.employees.warnings) out.push({ kind: "warn", sheet: E, rowNo: w.rowNo, title: w.ref, sub: w.message });
  return out;
}

/** ลำดับชีตตามไฟล์: หมวด 01–15 แล้วชีตพนักงาน */
function sheetOrder(name: string): number {
  const code = categoryCodeFromSheetName(name);
  return code ? Number(code) : 99;
}

/**
 * นำเข้า/ส่งออก (แบบ A "ใบงานไป-กลับ 3 ขั้น", docs/mockups/settings-bulk-import-nx-a.src.html, เลือก 2569-11-06)
 * ① เลือกหมวดที่จะส่งออก → ② กติกาการแก้ในไฟล์ → ③ วางไฟล์กลับ + ประวัตินำเข้า ทั้งหมดในหน้าเดียว
 * วางไฟล์แล้ว: ผลตรวจจัดกลุ่มตามชีต พร้อมเลขแถวใน Excel → ยืนยันจากแถบเกาะขอบล่าง
 * ยังไม่มีอะไรถูกเขียนจนกว่าจะกดยืนยัน (previewBulkImport อ่านอย่างเดียว)
 */
export function BulkWorkbookImport({ categories, employeeCount, history, canSeeLogs }: {
  categories: BulkCategoryOption[]; employeeCount: number; history: BulkImportHistoryItem[]; canSeeLogs: boolean;
}) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(() => new Set(categories.some((c) => c.code === "01" && c.count > 0) ? ["01"] : []));
  const [withEmployees, setWithEmployees] = useState(false);
  const [showCols, setShowCols] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pending, start] = useTransition();
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [preview, setPreview] = useState<BulkImportPreview | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [fileError, setFileError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [filter, setFilter] = useState<Kind | "all">("all");
  const [openSheets, setOpenSheets] = useState<Set<string>>(new Set());
  const [shownPerSheet, setShownPerSheet] = useState<Record<string, number>>({});
  const { confirm, dialog } = useConfirm();

  const withRows = categories.filter((c) => c.count > 0);
  const allPicked = withRows.length > 0 && withRows.every((c) => sel.has(c.code));
  const sheetCount = sel.size + (withEmployees ? 1 : 0);
  const rowCount = categories.filter((c) => sel.has(c.code)).reduce((n, c) => n + c.count, 0) + (withEmployees ? employeeCount : 0);
  const exportName = `bulk-export-${todayISOInThailand()}.xlsx`;

  function toggleCat(code: string) {
    setSel((s) => { const n = new Set(s); if (n.has(code)) n.delete(code); else n.add(code); return n; });
  }

  async function doExport() {
    if (sheetCount === 0) return;
    setExporting(true);
    try {
      const data = await getBulkExportData({ categoryCodes: [...sel], employees: withEmployees });
      const sheets = [...data.assetSheets, ...(data.employeeSheet ? [data.employeeSheet] : [])];
      await downloadXlsx(exportName, sheets);
    } catch (e) {
      toast.error("ส่งออกไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    setResult(null); setPreview(null); setParsed(null); setFileError(""); setFilter("all"); setShownPerSheet({});
    if (!/\.xlsx?$/i.test(file.name)) { setFileName(""); setFileError(`“${file.name}” ไม่ใช่ไฟล์ Excel — เลือกไฟล์ .xlsx ที่ส่งออกจากหน้านี้`); return; }
    setFileName(file.name);
    try {
      const parsedFile = await parseWorkbook(file);
      if (parsedFile.assets.length === 0 && parsedFile.employees.length === 0) {
        setFileError("ไม่พบข้อมูลในไฟล์ — ตรวจว่ายังเหลือชีตที่มีข้อมูลอยู่ และชื่อชีตยังเหมือนตอนส่งออก");
        return;
      }
      setParsed(parsedFile);
      start(async () => {
        // ตรวจไม่ผ่าน (สิทธิ์/เครือข่าย) ต้องขึ้นข้อความ ไม่ค้างที่ "กำลังตรวจ"
        try {
          const p = await previewBulkImport(parsedFile);
          // เปิดชีตที่มีแถวต้องแก้ไว้ก่อน — ไม่มีเลยเปิดชีตแรก
          const ch = toChanges(p);
          const errSheets = new Set(ch.filter((c) => c.kind === "err").map((c) => c.sheet));
          const first = [...new Set(ch.map((c) => c.sheet))].sort((a, b) => sheetOrder(a) - sheetOrder(b))[0];
          setOpenSheets(errSheets.size > 0 ? errSheets : new Set(first ? [first] : []));
          setPreview(p);
        } catch (err) { setFileError("ตรวจไฟล์ไม่สำเร็จ: " + (err as Error).message); }
      });
    } catch (err) {
      setFileError("อ่านไฟล์ไม่สำเร็จ: " + (err as Error).message);
    }
  }

  function reset() {
    setFileName(""); setParsed(null); setPreview(null); setResult(null); setFileError(""); setFilter("all"); setShownPerSheet({});
  }

  const changes = preview ? toChanges(preview) : [];
  const count = (k: Kind) => changes.filter((c) => c.kind === k).length;
  const errCount = count("err");
  const changeCount = count("new") + count("upd") + count("del");
  const shown = filter === "all" ? changes : changes.filter((c) => c.kind === filter);
  const bySheet = new Map<string, Change[]>();
  for (const c of shown) bySheet.set(c.sheet, [...(bySheet.get(c.sheet) ?? []), c]);
  const sheetNames = [...bySheet.keys()].sort((a, b) => sheetOrder(a) - sheetOrder(b));

  async function doApply() {
    if (!parsed || !preview) return;
    const p = preview;
    const dels = p.employees.deletes.length;
    const ok = await confirm({
      title: `ยืนยันนำเข้า ${changeCount} รายการ?`,
      description: `เพิ่มอุปกรณ์ ${p.assets.creates.length} แก้ไข ${p.assets.updates.length} · เพิ่มพนักงาน ${p.employees.creates.length} แก้ไข ${p.employees.updates.length}${dels ? ` · ลบพนักงาน ${dels} คน (อุปกรณ์ที่ถืออยู่ถูกคืนเข้าคลังอัตโนมัติ)` : ""} — ข้อมูลจะถูกเขียนเข้าระบบจริง`,
      confirmLabel: "ยืนยันนำเข้า",
      tone: dels > 0 ? "destructive" : "default",
    });
    if (!ok) return;
    start(async () => {
      const r = await applyBulkImport(parsed);
      if (r.ok) { setResult(r); toast.success("นำเข้าเรียบร้อย"); router.refresh(); }
      else toast.error(r.error ?? "นำเข้าไม่สำเร็จ");
    });
  }

  const chips: [Kind | "all", string, number][] = [
    ["all", "ทั้งหมด", changes.length], ["err", "ต้องแก้", errCount], ["del", "ลบ", count("del")], ["new", "เพิ่ม", count("new")],
    ["upd", "แก้ไข", count("upd")], ["warn", "คำเตือน", count("warn")],
  ];
  const logsHref = "/logs?q=bulk%20import&range=1y";

  // ── หลังนำเข้าเสร็จ ──
  if (result) {
    const parts: [string, number][] = [
      ["เพิ่มอุปกรณ์", result.assetsCreated ?? 0], ["แก้ไขอุปกรณ์", result.assetsUpdated ?? 0],
      ["เพิ่มพนักงาน", result.employeesCreated ?? 0], ["แก้ไขพนักงาน", result.employeesUpdated ?? 0], ["ลบพนักงาน", result.employeesDeleted ?? 0],
    ];
    return (
      <DataPage title="นำเข้า / ส่งออก อุปกรณ์และพนักงาน" sub="แก้ข้อมูลทีละมาก ๆ ใน Excel แล้วนำกลับเป็นการแก้ของเดิม">
        <div className="nxbi">
          <section className="nx-card nx-still nxbi-res" aria-live="polite">
            <h2>นำเข้าเสร็จแล้ว</h2>
            <div className="nxdm-sum">
              {parts.filter(([, n]) => n > 0).map(([t, n]) => <span key={t} className="nxdm-chip"><b>{n.toLocaleString("th-TH")}</b>{t}</span>)}
            </div>
            <p className="nxbi-msg">
              บันทึกการเคลื่อนไหวของอุปกรณ์ที่เปลี่ยนผู้ใช้งานหรือสถานะแล้ว · จะแก้ต่อให้ส่งออกไฟล์ใหม่ — ไฟล์เดิมจะขึ้นคำเตือน &quot;มีคนแก้ไปแล้ว&quot; ทุกแถวที่เพิ่งนำเข้า
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button type="button" className="nxr-btn pri" onClick={reset}><Download aria-hidden="true" />เริ่มรอบใหม่</button>
              {canSeeLogs && <Link className="nxr-btn" href={logsHref}>ดูในบันทึกการใช้งาน</Link>}
            </div>
          </section>
        </div>
        {dialog}
      </DataPage>
    );
  }

  // ── ตรวจไฟล์แล้ว ──
  if (preview) {
    return (
      <DataPage title="นำเข้า / ส่งออก อุปกรณ์และพนักงาน" sub="แก้ข้อมูลทีละมาก ๆ ใน Excel แล้วนำกลับเป็นการแก้ของเดิม">
        <div className="nxbi nxbi-stack">
          <section className="nx-card nx-still nxbi-file">
            <div>
              <b>{fileName}</b>
              <small>
                อุปกรณ์ {(parsed?.assets.length ?? 0).toLocaleString("th-TH")} แถว · พนักงาน {(parsed?.employees.length ?? 0).toLocaleString("th-TH")} แถว
                {preview.unknownSheets.length > 0 && ` · ข้ามชีตที่ไม่รู้จัก: ${preview.unknownSheets.join(", ")}`}
              </small>
            </div>
            <button type="button" className="nxr-btn" disabled={pending} onClick={reset}><UploadCloud aria-hidden="true" />เลือกไฟล์อื่น</button>
          </section>

          <section className="nx-card nx-still nxbi-res">
            <h2 className={errCount > 0 ? "bad" : undefined}>
              {errCount > 0 ? `ไฟล์นี้ยังนำเข้าไม่ได้ — แก้ ${errCount} แถวในไฟล์ แล้วอัปโหลดใหม่` : changeCount === 0 ? "ไฟล์นี้ไม่มีอะไรต่างจากข้อมูลในระบบ" : `ไฟล์นี้จะเปลี่ยน ${changeCount.toLocaleString("th-TH")} รายการ`}
            </h2>
            {/* คอลัมน์ที่ถูกลบออกจากไฟล์ — บอกให้ชัดว่าช่องเหล่านี้จะไม่ถูกแตะ ไม่ใช่ถูกล้างเป็นค่าว่าง */}
            {parsed && parsed.missingColumns.length > 0 && (
              <div className="nxdm-box warn">
                <b>ไฟล์นี้ไม่มีบางคอลัมน์ ข้อมูลช่องเหล่านั้นจะไม่ถูกแตะ</b>
                <ul>{parsed.missingColumns.map((m) => <li key={m.sheetName}>{m.sheetName}: {m.labels.join(", ")}</li>)}</ul>
              </div>
            )}
            {changes.length > 0 && (
              <div className="nxdm-sum" role="group" aria-label="กรองตามชนิดการเปลี่ยนแปลง">
                {chips.filter(([k, , n]) => k === "all" || n > 0).map(([k, label, n]) => (
                  <button key={k} type="button" className="nxdm-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                    <b style={k === "del" || k === "err" ? { color: "var(--nx-crit)" } : undefined}>{n.toLocaleString("th-TH")}</b>{label}
                  </button>
                ))}
              </div>
            )}
            {sheetNames.map((sh) => {
              const list = [...(bySheet.get(sh) ?? [])].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.rowNo ?? 0) - (b.rowNo ?? 0));
              const open = openSheets.has(sh);
              const e = list.filter((c) => c.kind === "err").length;
              const limit = shownPerSheet[sh] ?? PER_SHEET;
              return (
                <div key={sh} className="nxbi-sheet">
                  <button type="button" className="nxbi-sheethd" aria-expanded={open}
                    onClick={() => setOpenSheets((s) => { const n = new Set(s); if (n.has(sh)) n.delete(sh); else n.add(sh); return n; })}>
                    <span>
                      <b>{sh}</b>
                      {e > 0 && <Tag tone="bad">{e} แถวต้องแก้</Tag>}
                      {list.length - e > 0 && <Tag tone="info">{(list.length - e).toLocaleString("th-TH")} รายการ</Tag>}
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                  {open && list.slice(0, limit).map((c, i) => (
                    <div key={`${c.kind}-${c.rowNo ?? i}-${i}`} className="nxbi-row">
                      <span className="nxbi-ln">{c.rowNo ? `แถว ${c.rowNo}` : ""}</span>
                      <div className="nxbi-rm">
                        <div className="nxbi-rt"><Tag tone={KIND_TONE[c.kind]}>{KIND_TEXT[c.kind]}</Tag><b>{c.title}</b></div>
                        {c.sub && <p className={`nxbi-msg${c.kind === "err" ? " bad" : c.kind === "warn" ? " warn" : ""}`}>{c.sub}</p>}
                        {c.note && <p className="nxbi-msg warn">{c.note}</p>}
                        {c.diffs && c.diffs.length > 0 && (
                          <div className="nxbi-dt">
                            <span className="h f">ช่อง</span><span className="h">ค่าเดิม</span><span className="h">ค่าใหม่</span>
                            {c.diffs.map((d, j) => (
                              <Fragment key={j}>
                                <span className="f">{d.label}</span>
                                <span className={d.before === "—" ? "e" : "o"}>{d.before === "—" ? "ว่าง" : d.before}</span>
                                <span className={d.after === "—" ? "e" : "n"}>{d.after === "—" ? "ว่าง" : d.after}</span>
                              </Fragment>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {open && list.length > limit && (
                    <button type="button" className="nxbi-more" onClick={() => setShownPerSheet((m) => ({ ...m, [sh]: limit + PER_SHEET }))}>
                      <ChevronRight aria-hidden="true" />แสดงอีก {Math.min(PER_SHEET, list.length - limit)} จากที่เหลือ {(list.length - limit).toLocaleString("th-TH")} รายการ
                    </button>
                  )}
                </div>
              );
            })}
          </section>

          <div className="nxdm-foot">
            <p role="status">
              {errCount > 0 ? "เลขแถวด้านบนตรงกับแถวในไฟล์ Excel — แก้แล้วอัปโหลดใหม่"
                : changeCount === 0 ? "ไม่มีอะไรให้นำเข้า"
                : `เพิ่ม ${count("new")} · แก้ไข ${count("upd")}${count("del") ? ` · ลบพนักงาน ${count("del")} คน` : ""} — ยังไม่มีอะไรถูกเขียน`}
            </p>
            <div>
              <button type="button" className="nxr-btn" disabled={pending} onClick={reset}>เลือกไฟล์อื่น</button>
              <button type="button" className="nxr-btn pri" disabled={pending || errCount > 0 || changeCount === 0} onClick={doApply}>
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}{pending ? "กำลังนำเข้า…" : `ยืนยันนำเข้า ${changeCount.toLocaleString("th-TH")} รายการ`}
              </button>
            </div>
          </div>
        </div>
        {dialog}
      </DataPage>
    );
  }

  // ── ก่อนเลือกไฟล์: 3 ขั้นในหน้าเดียว ──
  return (
    <DataPage title="นำเข้า / ส่งออก อุปกรณ์และพนักงาน" sub="แก้ข้อมูลทีละมาก ๆ ใน Excel แล้วนำกลับเป็นการแก้ของเดิม">
      <div className="nxbi"><div className="nxbi-flow">
        <div className="nxbi-stack">
          <section className="nx-card nx-still nxbi-step" aria-labelledby="nxbi-s1">
            <div className="nxbi-sh">
              <span className="nxbi-num" aria-hidden="true">1</span>
              <div>
                <h2 id="nxbi-s1">เลือกสิ่งที่จะแก้ แล้วส่งออกเป็น Excel</h2>
                <p>ส่งออกเฉพาะหมวดที่จะแก้ ไฟล์เล็ก เปิดเร็ว แก้พลาดน้อย — หมวดที่ไม่อยู่ในไฟล์จะไม่ถูกแตะตอนนำเข้า</p>
              </div>
            </div>
            <div className="nxbi-grp">
              <div className="nxbi-grphd">
                <b>อุปกรณ์</b>
                <span>
                  {sel.size} จาก {withRows.length} หมวด
                  <button type="button" className="nxbi-link" onClick={() => setSel(new Set(allPicked ? [] : withRows.map((c) => c.code)))}>
                    {allPicked ? "ไม่เลือกทั้งหมด" : "เลือกทุกหมวด"}
                  </button>
                </span>
              </div>
              <div className="nxbi-cats" role="group" aria-label="หมวดอุปกรณ์ที่จะส่งออก">
                {categories.map((c) => (
                  <button key={c.code} type="button" className="nxbi-cat" role="checkbox" aria-checked={sel.has(c.code)} disabled={c.count === 0}
                    aria-label={`${c.name} ${c.count} แถว`} onClick={() => toggleCat(c.code)}>
                    <span className="nxbi-box">{sel.has(c.code) && <Check aria-hidden="true" />}</span>
                    <span>{c.name}<small>{c.sheet}</small></span>
                    <b>{c.count > 0 ? c.count.toLocaleString("th-TH") : "ว่าง"}</b>
                  </button>
                ))}
              </div>
            </div>
            <div className="nxbi-grp">
              <div className="nxbi-grphd"><b>พนักงาน</b></div>
              <button type="button" className="nxbi-cat nxbi-emp" role="checkbox" aria-checked={withEmployees} onClick={() => setWithEmployees((v) => !v)}>
                <span className="nxbi-box">{withEmployees && <Check aria-hidden="true" />}</span>
                <span>ชีตพนักงาน<small>{EMPLOYEE_SHEET_NAME}</small></span>
                <b>{employeeCount.toLocaleString("th-TH")}</b>
              </button>
              {withEmployees
                ? <p className="nxbi-warn">ชีตนี้มีคอลัมน์ &quot;ลบ (พิมพ์ Y)&quot; — พิมพ์ Y แล้วนำเข้า = ลบพนักงานคนนั้น และอุปกรณ์ที่ถืออยู่ถูกคืนเข้าคลังอัตโนมัติ</p>
                : <p className="nxbi-msg" style={{ color: "var(--nx-muted)" }}>เลือกเมื่อจะแก้ชื่อ ตำแหน่ง แผนก หรือเพิ่มพนักงานใหม่พร้อมจ่ายอุปกรณ์ให้ในไฟล์เดียวกัน</p>}
            </div>
            <div className="nxbi-go">
              <button type="button" className="nxr-btn pri" disabled={exporting || sheetCount === 0} onClick={doExport}>
                {exporting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
                {exporting ? "กำลังส่งออก…" : `ส่งออก ${sheetCount} ชีต`}
              </button>
              <span>{sheetCount > 0 ? <><b>{rowCount.toLocaleString("th-TH")}</b> แถว · {exportName}</> : "เลือกอย่างน้อย 1 หมวด"}</span>
            </div>
          </section>
        </div>

        <div className="nxbi-stack">
          <section className="nx-card nx-still nxbi-step" aria-labelledby="nxbi-s2">
            <div className="nxbi-sh">
              <span className="nxbi-num" aria-hidden="true">2</span>
              <div>
                <h2 id="nxbi-s2">แก้ในไฟล์ตามกติกานี้</h2>
                <p>ระบบตรวจทุกแถวก่อนเขียนเสมอ แต่รู้กติกาไว้ก่อนจะได้ไม่ต้องอัปโหลดซ้ำ</p>
              </div>
            </div>
            <ul className="nxbi-rules">
              <li><span className="nxbi-ok"><CircleCheck aria-hidden="true" /></span><span><b>แก้ค่าในช่องได้ตรง ๆ</b> แถวที่ไม่ได้แก้ปล่อยไว้ได้ ระบบนำเข้าเฉพาะแถวที่ค่าต่างจากในระบบ</span></li>
              <li><span className="nxbi-ok"><CircleCheck aria-hidden="true" /></span><span><b>เพิ่มอุปกรณ์ใหม่</b> = เพิ่มแถวท้ายชีตแล้ว<b>เว้นช่องรหัสอุปกรณ์ว่าง</b> ระบบออกรหัสถัดไปของหมวดให้</span></li>
              <li><span className="nxbi-i"><Info aria-hidden="true" /></span><span><b>ลบแถวหรือชีตทิ้งได้</b> ของที่ไม่อยู่ในไฟล์จะไม่ถูกแตะ (ไม่ใช่ถูกลบ) · ลบคอลัมน์ทิ้ง = ช่องนั้นไม่ถูกแตะทั้งชีต</span></li>
              <li><span className="nxbi-i"><Info aria-hidden="true" /></span><span><b>ชื่อแผนกและผู้ใช้งาน</b>ต้องสะกดตรงกับในระบบ · สถานะใช้ <code>active</code> <code>spare</code> <code>repair</code> <code>retired</code> <code>lost</code> · <code>active</code> ต้องมีผู้ใช้งาน</span></li>
              <li><span className="nxbi-no"><CircleX aria-hidden="true" /></span><span><b>ห้ามแก้คอลัมน์ที่มีคำว่า (ห้ามแก้)</b> และ<b>รหัสอุปกรณ์ของแถวเดิม</b> — ใช้จับคู่กับข้อมูลเดิม ถ้าแก้ ระบบจะหาของเดิมไม่เจอ</span></li>
            </ul>
            <button type="button" className="nxbi-more" aria-expanded={showCols} onClick={() => setShowCols((v) => !v)}><ChevronRight aria-hidden="true" />คอลัมน์ในไฟล์</button>
            {showCols && (
              <div className="nxbi-cols">
                <div>ชีตอุปกรณ์ แก้ได้: {ASSET_EDITABLE.map((c) => <code key={c}>{c}</code>)}</div>
                <div>ห้ามแก้: <code className="lock">{ASSET_HEADERS.assetId} (แถวเดิม)</code><code className="lock">{ASSET_HEADERS.updatedAtSnapshot}</code></div>
                <div>ชีตพนักงาน แก้ได้: {EMPLOYEE_EDITABLE.map((c) => <code key={c}>{c}</code>)}</div>
                <div>ห้ามแก้: <code className="lock">{EMPLOYEE_HEADERS.id}</code><code className="lock">{EMPLOYEE_HEADERS.updatedAtSnapshot}</code></div>
              </div>
            )}
          </section>

          <section className="nx-card nx-still nxbi-step" aria-labelledby="nxbi-s3">
            <div className="nxbi-sh">
              <span className="nxbi-num" aria-hidden="true">3</span>
              <div>
                <h2 id="nxbi-s3">นำไฟล์ที่แก้แล้วกลับเข้าระบบ</h2>
                <p>ระบบตรวจไฟล์และแสดงสิ่งที่จะเปลี่ยนให้ดูก่อน ยังไม่มีอะไรถูกเขียนจนกว่าจะกดยืนยัน</p>
              </div>
            </div>
            <div className="nxbi-drop" style={dragOver ? { borderColor: "var(--nx-info)" } : undefined}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); void readFile(e.dataTransfer.files?.[0]); }}>
              {pending || (fileName && !fileError) ? (
                <span role="status"><Loader2 className="inline h-4 w-4 animate-spin" aria-hidden="true" /> กำลังตรวจ {fileName}…</span>
              ) : (
                <>
                  <UploadCloud className="big" aria-hidden="true" />
                  <span>ลากไฟล์ Excel มาวางตรงนี้</span>
                  <label className="nxr-btn pri" style={{ cursor: "pointer" }}>
                    <FileSpreadsheet aria-hidden="true" />เลือกไฟล์ .xlsx
                    <input type="file" accept=".xlsx,.xls" className="sr-only" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  <small>ใช้ไฟล์ที่ส่งออกจากหน้านี้ ชื่อชีตต้องคงเดิม</small>
                </>
              )}
              {fileError && <p className="nxdm-err" role="alert">{fileError}</p>}
            </div>
            <div className="nxbi-hist">
              <h3>นำเข้าล่าสุด</h3>
              {history.length === 0 && <p className="nxbi-msg" style={{ color: "var(--nx-muted)" }}>ยังไม่เคยนำเข้า</p>}
              {history.map((h, i) => (
                <div key={i} className="nxbi-hrow"><span>{h.parts.join(" · ")}</span><time>{h.when}</time><small>{h.by}</small></div>
              ))}
              {canSeeLogs && history.length > 0 && <Link className="nxbi-link" href={logsHref} style={{ display: "inline-flex", alignItems: "center", justifySelf: "start" }}>ดูทั้งหมดในบันทึกการใช้งาน</Link>}
            </div>
          </section>
        </div>
      </div></div>
      {dialog}
    </DataPage>
  );
}
