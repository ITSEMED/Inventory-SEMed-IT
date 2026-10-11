"use client";

import { todayISOInThailand } from "@/lib/utils";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/use-confirm";
import { Check, ChevronLeft, ChevronRight, Download, Loader2, UploadCloud } from "lucide-react";
import { getBulkExportData, type ExportScope } from "@/lib/actions/export-bulk";
import { downloadXlsx } from "@/lib/export/xlsx";
import { previewBulkImport, applyBulkImport, type ParsedAssetRow, type ParsedEmployeeRow, type BulkImportPreview, type ApplyResult, type FieldDiff } from "@/lib/actions/bulk-import";
import { CATEGORY_SHEET_NAMES, EMPLOYEE_SHEET_NAME, categoryCodeFromSheetName } from "@/lib/asset-category-sheets";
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

type Change = { kind: "new" | "upd" | "del" | "err" | "warn"; who: "อุปกรณ์" | "พนักงาน"; title: string; sub?: string; diffs?: FieldDiff[]; note?: string };
const KIND_TEXT: Record<Change["kind"], string> = { new: "เพิ่ม", upd: "แก้ไข", del: "ลบ", err: "มีปัญหา", warn: "คำเตือน" };
const KIND_TONE: Record<Change["kind"], "ok" | "info" | "bad" | "warn"> = { new: "ok", upd: "info", del: "bad", err: "bad", warn: "warn" };
const PER_PAGE = 30;
const SCOPES: { key: ExportScope; title: string; note: string }[] = [
  { key: "assets", title: `เฉพาะอุปกรณ์ · ${Object.keys(CATEGORY_SHEET_NAMES).length} ชีต`, note: "ใช้ประจำ · ไฟล์ที่ไม่มีชีตพนักงานแก้พนักงานไม่ได้เลย" },
  { key: "employees", title: "เฉพาะพนักงาน · 1 ชีต", note: "แก้ชื่อ ตำแหน่ง แผนก หรือทำเครื่องหมายลบ" },
  { key: "all", title: `ทั้งหมด · ${Object.keys(CATEGORY_SHEET_NAMES).length + 1} ชีต`, note: "เมื่อเพิ่มพนักงานใหม่พร้อมจ่ายอุปกรณ์ให้ในไฟล์เดียว — อุปกรณ์อ้างชื่อพนักงานที่เพิ่งเพิ่มในไฟล์เดียวกันได้" },
];

/** รวมผลตรวจทุกชนิดเป็นรายการเดียว (แถวมีปัญหาขึ้นก่อน แล้วลบ เพิ่ม แก้ไข คำเตือน) */
function toChanges(p: BulkImportPreview): Change[] {
  const out: Change[] = [];
  for (const e of p.assets.errors) out.push({ kind: "err", who: "อุปกรณ์", title: e.ref, sub: e.message });
  for (const e of p.employees.errors) out.push({ kind: "err", who: "พนักงาน", title: e.ref, sub: e.message });
  for (const r of p.employees.deletes) out.push({ kind: "del", who: "พนักงาน", title: r.label });
  for (const r of p.assets.creates) out.push({ kind: "new", who: "อุปกรณ์", title: r.label, sub: r.sheetName });
  for (const r of p.employees.creates) out.push({ kind: "new", who: "พนักงาน", title: r.label });
  for (const r of p.assets.updates) out.push({ kind: "upd", who: "อุปกรณ์", title: `${r.assetId} · ${r.label}`, diffs: r.diffs, note: r.concurrencyWarning });
  for (const r of p.employees.updates) out.push({ kind: "upd", who: "พนักงาน", title: r.label, diffs: r.diffs, note: r.concurrencyWarning });
  for (const w of p.employees.warnings) out.push({ kind: "warn", who: "พนักงาน", title: w.ref, sub: w.message });
  return out;
}

/**
 * นำเข้า/ส่งออก (แบบ B): แยกเป็น 2 งาน — ส่งออก | นำเข้า
 * นำเข้า: วางไฟล์ → ระบบตรวจ → รายการเปลี่ยนแปลงทั้งหมดในรายการเดียว กรองตามชนิด → ยืนยันจากแถบเกาะขอบล่าง
 * ยังไม่มีอะไรถูกเขียนจนกว่าจะกดยืนยัน (previewBulkImport อ่านอย่างเดียว)
 */
export function BulkWorkbookImport() {
  const router = useRouter();
  const [tab, setTab] = useState<"exp" | "imp">("exp");
  const [scope, setScope] = useState<ExportScope>("assets");
  const [exporting, setExporting] = useState(false);
  const [pending, start] = useTransition();
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [preview, setPreview] = useState<BulkImportPreview | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [fileError, setFileError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [filter, setFilter] = useState<Change["kind"] | "all">("all");
  const [page, setPage] = useState(1);
  const { confirm, dialog } = useConfirm();

  async function doExport() {
    setExporting(true);
    try {
      const data = await getBulkExportData(scope);
      const sheets = [...data.assetSheets, ...(data.employeeSheet ? [data.employeeSheet] : [])];
      await downloadXlsx(`bulk-export-${scope}-${todayISOInThailand()}.xlsx`, sheets);
    } catch (e) {
      toast.error("ส่งออกไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    setResult(null); setPreview(null); setParsed(null); setFileError(""); setFilter("all"); setPage(1);
    if (!/\.xlsx?$/i.test(file.name)) { setFileName(""); setFileError(`“${file.name}” ไม่ใช่ไฟล์ Excel — เลือกไฟล์ .xlsx ที่ส่งออกจากหน้านี้`); return; }
    setFileName(file.name);
    try {
      const parsedFile = await parseWorkbook(file);
      if (parsedFile.assets.length === 0 && parsedFile.employees.length === 0) {
        setFileError("ไม่พบข้อมูลในไฟล์ — ตรวจว่ายังเหลือชีตที่มีข้อมูลอยู่");
        return;
      }
      setParsed(parsedFile);
      start(async () => {
        // ตรวจไม่ผ่าน (สิทธิ์/เครือข่าย) ต้องขึ้นข้อความ ไม่ค้างที่ "กำลังตรวจ"
        try { setPreview(await previewBulkImport(parsedFile)); }
        catch (err) { setFileError("ตรวจไฟล์ไม่สำเร็จ: " + (err as Error).message); }
      });
    } catch (err) {
      setFileError("อ่านไฟล์ไม่สำเร็จ: " + (err as Error).message);
    }
  }

  function reset() {
    setFileName(""); setParsed(null); setPreview(null); setResult(null); setFileError(""); setFilter("all"); setPage(1);
  }

  const changes = preview ? toChanges(preview) : [];
  const count = (k: Change["kind"]) => changes.filter((c) => c.kind === k).length;
  const errCount = count("err");
  const changeCount = count("new") + count("upd") + count("del");
  const shown = filter === "all" ? changes : changes.filter((c) => c.kind === filter);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const curPage = Math.min(page, pages);
  const rows = shown.slice((curPage - 1) * PER_PAGE, curPage * PER_PAGE);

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

  const chips: [Change["kind"] | "all", string, number][] = [
    ["all", "ทั้งหมด", changes.length], ["new", "เพิ่ม", count("new")], ["upd", "แก้ไข", count("upd")], ["del", "ลบ", count("del")],
    ["err", "มีปัญหา", errCount], ["warn", "คำเตือน", count("warn")],
  ];

  return (
    <DataPage title="นำเข้า / ส่งออก อุปกรณ์และพนักงาน" sub="ส่งออกเป็น Excel แก้นอกระบบ แล้วนำเข้ากลับเป็นการแก้ของเดิม">
      <div className="nx-seg" role="group" aria-label="งาน" style={{ justifySelf: "start" }}>
        <button type="button" aria-pressed={tab === "exp"} onClick={() => setTab("exp")}>ส่งออก</button>
        <button type="button" aria-pressed={tab === "imp"} onClick={() => setTab("imp")}>นำเข้า</button>
      </div>

      {tab === "exp" && (
        <>
          <section className="nx-card nx-still nxdm-hero">
            <div className="nxdm-radio" role="radiogroup" aria-label="ส่วนที่จะส่งออก">
              {SCOPES.map((s) => (
                <button key={s.key} type="button" className="nxdm-opt" role="radio" aria-checked={scope === s.key} onClick={() => setScope(s.key)}>
                  <i /><b>{s.title}</b><small>{s.note}</small>
                </button>
              ))}
            </div>
            <div className="nxdm-acts" style={{ justifyContent: "flex-start" }}>
              <button type="button" className="nxr-btn pri" disabled={exporting} onClick={doExport}>
                {exporting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}{exporting ? "กำลังส่งออก…" : "ส่งออกเป็น Excel"}
              </button>
              <button type="button" className="nxr-btn" onClick={() => setTab("imp")}>แก้เสร็จแล้ว ไปนำเข้า<ChevronRight aria-hidden="true" /></button>
            </div>
          </section>
          <p className="nxdm-note">
            ลบชีตหรือแถวที่ไม่แก้ทิ้งได้ก่อนอัปโหลดกลับ ของที่ไม่อยู่ในไฟล์จะไม่ถูกแตะ (ไม่ใช่ถูกลบ) · คอลัมน์ที่มีคำว่า (ห้ามแก้) ใช้จับคู่กับของเดิม
          </p>
        </>
      )}

      {tab === "imp" && result && (
        <section className="nx-card nx-still nxdm-hero">
          <h2>
            นำเข้าเสร็จแล้ว
            <small>
              อุปกรณ์: เพิ่ม {result.assetsCreated ?? 0} · แก้ไข {result.assetsUpdated ?? 0} · พนักงาน: เพิ่ม {result.employeesCreated ?? 0} · แก้ไข {result.employeesUpdated ?? 0} · ลบ {result.employeesDeleted ?? 0}
            </small>
          </h2>
          <div className="nxdm-acts" style={{ justifyContent: "flex-start" }}>
            <button type="button" className="nxr-btn" onClick={reset}><UploadCloud aria-hidden="true" />นำเข้าไฟล์อื่น</button>
          </div>
        </section>
      )}

      {tab === "imp" && !result && !preview && (
        <section className="nx-card nx-still nxdm-hero">
          <div className="nxdm-drop" style={dragOver ? { borderColor: "var(--nx-info)" } : undefined}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); void readFile(e.dataTransfer.files?.[0]); }}>
            {pending || (fileName && !fileError) ? (
              <span role="status"><Loader2 className="inline h-4 w-4 animate-spin" aria-hidden="true" /> กำลังตรวจ {fileName}…</span>
            ) : (
              <>
                <span>ลากไฟล์ Excel ที่แก้แล้วมาวางตรงนี้ หรือ</span>
                <label className="nxr-btn pri" style={{ cursor: "pointer" }}>
                  <UploadCloud aria-hidden="true" />เลือกไฟล์ .xlsx
                  <input type="file" accept=".xlsx,.xls" className="sr-only" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                <span>ระบบตรวจไฟล์ก่อนเสมอ ยังไม่มีอะไรถูกเขียนจนกว่าจะกดยืนยัน</span>
              </>
            )}
            {fileError && <p className="nxdm-err" role="alert">{fileError}</p>}
          </div>
        </section>
      )}

      {tab === "imp" && !result && preview && (
        <>
          <section className="nx-card nx-still nxdm-hero">
            <h2>
              {errCount > 0 ? `ไฟล์นี้ยังนำเข้าไม่ได้ มี ${errCount} แถวต้องแก้` : changeCount === 0 ? "ไฟล์นี้ไม่มีอะไรต่างจากข้อมูลในระบบ" : `ไฟล์นี้จะเปลี่ยน ${changeCount} รายการ`}
              <small>
                <code>{fileName}</code> · อุปกรณ์ {parsed?.assets.length ?? 0} แถว · พนักงาน {parsed?.employees.length ?? 0} แถว
                {preview.unknownSheets.length > 0 && ` · ข้ามชีตที่ไม่รู้จัก: ${preview.unknownSheets.join(", ")}`}
              </small>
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
                  <button key={k} type="button" className="nxdm-chip" aria-pressed={filter === k} onClick={() => { setFilter(k); setPage(1); }}>
                    <b style={k === "del" || k === "err" ? { color: "var(--nx-crit)" } : undefined}>{n.toLocaleString("th-TH")}</b>{label}
                  </button>
                ))}
              </div>
            )}
          </section>

          {changes.length > 0 && (
            <section className="nx-card nx-still nxdm-card">
              {rows.map((c, i) => (
                <div key={`${curPage}-${i}`} className="nxdm-chg">
                  <Tag tone={KIND_TONE[c.kind]}>{KIND_TEXT[c.kind]} · {c.who}</Tag>
                  <div className="nxdm-main">
                    <b>{c.title}</b>
                    {c.sub && <small>{c.sub}</small>}
                    {c.note && <small style={{ color: "var(--nx-warn)" }}>{c.note}</small>}
                    {c.diffs && c.diffs.length > 0 && (
                      <ul className="nxdm-diff">
                        {c.diffs.map((d, j) => <li key={j}><b>{d.label}</b> {d.before} → <em>{d.after}</em></li>)}
                      </ul>
                    )}
                  </div>
                </div>
              ))}
              {shown.length > PER_PAGE && (
                <div className="nxdm-pager">
                  <span>{(curPage - 1) * PER_PAGE + 1}–{Math.min(curPage * PER_PAGE, shown.length)} จาก {shown.length.toLocaleString("th-TH")} รายการ</span>
                  <div>
                    <button type="button" className="nxr-btn" disabled={curPage === 1} onClick={() => setPage(curPage - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
                    <button type="button" className="nxr-btn" disabled={curPage === pages} onClick={() => setPage(curPage + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
                  </div>
                </div>
              )}
            </section>
          )}

          <div className="nxdm-foot">
            <p role="status">
              {errCount > 0 ? `แก้ ${errCount} แถวที่มีปัญหาในไฟล์ แล้วอัปโหลดใหม่`
                : changeCount === 0 ? "ไม่มีอะไรให้นำเข้า"
                : `เพิ่ม ${count("new")} · แก้ไข ${count("upd")}${count("del") ? ` · ลบพนักงาน ${count("del")} คน` : ""}`}
            </p>
            <div>
              <button type="button" className="nxr-btn" disabled={pending} onClick={reset}>เลือกไฟล์อื่น</button>
              <button type="button" className="nxr-btn pri" disabled={pending || errCount > 0 || changeCount === 0} onClick={doApply}>
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}{pending ? "กำลังนำเข้า…" : "ยืนยันนำเข้า"}
              </button>
            </div>
          </div>
        </>
      )}
      {dialog}
    </DataPage>
  );
}
