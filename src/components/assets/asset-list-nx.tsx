"use client";

import { Select } from "@/components/ui/select";
import { Fragment, useMemo, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties, type RefObject } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDown, ArrowUp, Barcode, Camera, Tag, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Columns3, Cpu, Download,
  ExternalLink, Keyboard, Monitor, Network, Package, Phone, Printer, Search, ShieldCheck, SlidersHorizontal, Smartphone, Tablet, Tv2, Wifi, X, Zap,
  type LucideIcon,
} from "lucide-react";
import { cn, currentFiscalYearBE } from "@/lib/utils";
import { ASSET_CATEGORY_ROUTES } from "@/lib/asset-category-routes";
import { bulkChangeStatus, bulkInspect, deleteAsset } from "@/lib/actions/assets";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { AssetActions } from "./asset-actions";
import { BulkRecodeDialog } from "./bulk-recode-dialog";
import { AddAssetDialog } from "./add-asset-dialog";
import type { AssetRow } from "./asset-list-table";
import type { RowVariant } from "./asset-row-config";
import {
  buildMix, careItems, commonSiteOf, detailLines, detailWorthColumn, exportRow, extrasFor, filterOptions, filterRows, hasName, isBlankValue, isSortKey, matchMix, MIX_OTHER, MORE_KEYS, moreFiltersFor, NONE_LABEL, NONE_VALUE, mixAxisOf, modelOf, nameModeOf, nameOf, panelFacts, panelTitle,
  extraSortKey, SORT_LABEL, sortRows, STATUS_TONE, statusLabel, typeBadgeOf, warrantyInfo, whoWhere,
  type BaseSortKey, type CareItem, type ListFilter, type SortKey,
} from "./asset-list-nx.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-assets.css";

type Dept = { id: number; name: string };

const PAGE_SIZE = 25;
/** เนื้อหาหน้ากว้างตั้งแต่เท่านี้ แผงเครื่องอยู่ทางขวา · แคบกว่านั้นกางใต้แถว (ตรงกับคอมเมนต์หัวไฟล์ nx-assets.css) */
const SPLIT_PX = 1280;
/** เฉดของแถบสัดส่วน — สีกลางไล่ความเข้ม (สีสดสงวนไว้บอกสถานะ) */
const SHADES = ["92%", "66%", "44%", "28%", "18%", "12%"];

const CATEGORY_GROUPS: { group: string; items: { code: string; label: string; icon: LucideIcon }[] }[] = [
  { group: "อุปกรณ์หลัก", items: [
    { code: "01", label: "คอมพิวเตอร์", icon: Cpu }, { code: "02", label: "จอมอนิเตอร์", icon: Monitor }, { code: "03", label: "คีย์บอร์ด/เมาส์", icon: Keyboard },
    { code: "04", label: "อุปกรณ์เสริม", icon: Package }, { code: "05", label: "เครื่องสำรองไฟ", icon: Zap }, { code: "14", label: "เครื่องพิมพ์", icon: Printer },
  ] },
  { group: "สื่อสาร", items: [
    { code: "06", label: "โทรศัพท์ตั้งโต๊ะ", icon: Phone }, { code: "09", label: "โทรศัพท์มือถือ", icon: Smartphone }, { code: "07", label: "แท็บเล็ต", icon: Tablet },
  ] },
  { group: "โครงสร้างพื้นฐาน", items: [
    { code: "13", label: "อุปกรณ์เครือข่าย", icon: Network }, { code: "11", label: "Access Point", icon: Wifi }, { code: "08", label: "โทรทัศน์", icon: Tv2 },
    { code: "12", label: "กล้องวงจรปิด", icon: Camera }, { code: "10", label: "ระบบเข้าออก", icon: ShieldCheck },
  ] },
];

/** เนื้อหากว้างถึง px ไหม — null ก่อนวัดได้ (ไม่ setState ใน effect) */
function useWide(ref: RefObject<HTMLElement | null>, px: number): boolean | null {
  return useSyncExternalStore(
    (cb) => { const el = ref.current; if (!el) return () => {}; const ro = new ResizeObserver(cb); ro.observe(el); return () => ro.disconnect(); },
    () => (ref.current ? ref.current.clientWidth >= px : null),
    () => null,
  );
}

/** คอลัมน์ที่เปิดเพิ่ม จำต่อเครื่องแยกตามหมวด (localStorage) — แบบเดียวกับ access-list-view.tsx */
const colMemory = new Map<string, string>();
const colListeners = new Set<() => void>();
const readCols = (key: string): string => {
  if (colMemory.has(key)) return colMemory.get(key)!;
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
};
function writeCols(key: string, v: string) {
  colMemory.set(key, v);
  try { localStorage.setItem(key, v); } catch { /* ไม่จำข้ามครั้ง แต่ยังใช้ได้ในหน้านี้ */ }
  colListeners.forEach((l) => l());
}
const subscribeCols = (cb: () => void) => { colListeners.add(cb); return () => { colListeners.delete(cb); }; };

type ListState = ListFilter & { sort: SortKey; dir: 1 | -1; page: number; view: "list" | "cards" };
/**
 * ค่าที่ไม่ใช่ของหมวดนี้ถูกทิ้งตั้งแต่ตอนอ่าน (เช่นลิงก์ที่มี edr=… เปิดในหมวดจอ) — ไม่งั้นจะค้างอยู่ใน URL
 * ตลอดโดยไม่มีป้ายให้กดเอาออก
 */
function readState(sp: URLSearchParams, variant: RowVariant, categoryCode: string): ListState {
  const s = sp.get("sort"), p = Number(sp.get("p"));
  const moreKeys = new Set(moreFiltersFor(variant).map((f) => f.key));
  const care = sp.get("care") ?? "";
  return {
    q: sp.get("q") ?? "", st: sp.get("st") ?? "", type: sp.get("type") ?? "",
    care: careItems(variant, categoryCode).some((c) => c.key === care) ? care : "",
    more: Object.fromEntries(MORE_KEYS.filter((k) => moreKeys.has(k)).map((k) => [k, sp.get(k) ?? ""] as const).filter(([, v]) => v)),
    sort: isSortKey(s) ? s : "name", dir: sp.get("dir") === "desc" ? -1 : 1,
    page: Number.isInteger(p) && p > 0 ? p - 1 : 0, view: sp.get("v") === "cards" ? "cards" : "list",
  };
}
/** เก็บตัวกรอง/การเรียง/หน้า ไว้ใน URL — เปิดหน้าเครื่องแล้วกดกลับมายังเห็นชุดเดิม และส่งลิงก์ต่อได้ */
function writeState(s: ListState) {
  const sp = new URLSearchParams();
  for (const k of ["q", "st", "type", "care"] as const) if (s[k]) sp.set(k, s[k]);
  for (const [k, v] of Object.entries(s.more)) if (v) sp.set(k, v);
  if (s.sort !== "name") sp.set("sort", s.sort);
  if (s.dir === -1) sp.set("dir", "desc");
  if (s.page > 0) sp.set("p", String(s.page + 1));
  if (s.view === "cards") sp.set("v", "cards");
  const qs = sp.toString();
  window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
}

/**
 * หน้ารายการของหมวดอุปกรณ์ (ธีม nx) — แบบที่อนุมัติ: docs/mockups/assets-list-nx-minimal-c.html
 *
 * ตารางเขียนเอง ไม่ใช้ <DataTable> (แบบเดียวกับ repairs-nx-view.tsx): ต้องการบรรทัดรอง แผงเครื่อง และการ์ดจอแคบเฉพาะหน้า
 * ความสามารถเดิมของตาราง (ค้นหา กรอง เรียง เปิดคอลัมน์เพิ่ม เลือกหลายแถว ส่งออก แบ่งหน้า) ทำซ้ำไว้ที่นี่
 * ไดอะล็อกเบิก/คืน/ส่งซ่อม/แจ้งชำรุด ยังเป็นของ <AssetActions> ตัวเดิม (โหมด nx เปลี่ยนเฉพาะหน้าตาปุ่ม)
 * กติกา "หมวดนี้ต้องดูแลอะไร / โชว์ชิปอะไร" ยังมาจาก ROW_CONFIG (asset-row-config.ts) ที่เดียว
 */
export function AssetListNx({
  rows, departments, revalidatePath, variant, categoryCode, title, unit = "เครื่อง", nowMs, categoryCounts, canDelete = false, canRecode = false,
}: {
  rows: AssetRow[]; departments: Dept[]; revalidatePath: string; variant: RowVariant; categoryCode: string; title: string;
  /** ลักษณนามของหมวด (เครื่อง / จอ / ชิ้น) */
  unit?: string;
  /** "ตอนนี้" จาก server — ห้ามเรียก Date.now() ตอน render (SSR กับ hydrate ได้คนละค่า = React #418) */
  nowMs: number;
  categoryCounts: Record<string, number>;
  /** มีสิทธิ์ asset:delete — เมนู "…" ท้ายแถวมีรายการ "ลบ" (เซิร์ฟเวอร์เช็กซ้ำ) */
  canDelete?: boolean;
  /** ผู้ดูแลระบบ — แถบเลือกหลายรายการมีปุ่ม "เปลี่ยนรหัส" (asset-recode.ts · เซิร์ฟเวอร์เช็กซ้ำ) */
  canRecode?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [s, setS] = useState<ListState>(() => readState(new URLSearchParams(searchParams.toString()), variant, categoryCode));
  const update = (patch: Partial<ListState>) => { const n = { ...s, ...patch }; setS(n); writeState(n); };
  /** เปลี่ยนตัวกรอง = กลับไปหน้าแรกเสมอ */
  const filter = (patch: Partial<ListFilter>) => update({ ...patch, page: 0 });

  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [curId, setCurId] = useState<number | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [ovOpen, setOvOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [bulkPending, startBulk] = useTransition();
  const [bulkRecodeOpen, setBulkRecodeOpen] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const wrapRef = useRef<HTMLDivElement>(null);
  const wide = useWide(wrapRef, SPLIT_PX);

  const colsKey = `cols:assets-nx:${variant}`;
  const colsRaw = useSyncExternalStore(subscribeCols, () => readCols(colsKey), () => "");
  const extras = useMemo(() => extrasFor(rows, nowMs), [rows, nowMs]);
  const shownExtras = useMemo(() => { const on = new Set(colsRaw.split(",")); return extras.filter((e) => on.has(e.key)); }, [extras, colsRaw]);
  const toggleExtra = (key: string) => {
    const on = new Set(colsRaw.split(",").filter(Boolean));
    if (on.has(key)) on.delete(key); else on.add(key);
    writeCols(colsKey, [...on].join(","));
  };

  const commonSite = useMemo(() => commonSiteOf(rows), [rows]);
  const mix = useMemo(() => buildMix(rows, variant), [rows, variant]);
  const axis = useMemo(() => mixAxisOf(rows, variant), [rows, variant]);
  const nameMode = useMemo(() => nameModeOf(rows), [rows]);
  const showDetailCol = useMemo(() => detailWorthColumn(rows, variant, nowMs), [rows, variant, nowMs]);
  // แผง "ต้องดูแล" นับเฉพาะชนิดเครื่องที่เลือกอยู่ (ผู้ใช้ขอ 2569-10-17: กด Notebook แล้วต้องเห็นตัวเลขของ Notebook)
  // เปอร์เซ็นต์เทียบกับชนิดนั้นด้วย · ไม่ได้เลือกชนิด = ทั้งหมวดเหมือนเดิม
  const careScope = useMemo(() => (s.type ? rows.filter((r) => matchMix(variant, r, s.type, mix, axis)) : rows), [rows, s.type, variant, mix, axis]);
  const careOf = s.type ? ` ${s.type === MIX_OTHER ? "กลุ่มอื่น ๆ" : s.type}` : "หมวด"; // เว้นวรรคหน้าชื่อชนิด (มักเป็นอังกฤษ)
  const care = useMemo(() => careItems(variant, categoryCode).map((c) => ({ ...c, count: careScope.filter((r) => c.match(r, nowMs)).length })), [careScope, variant, categoryCode, nowMs]);
  const visible = useMemo(
    () => sortRows(filterRows(rows, s, variant, nowMs, mix, axis), s.sort, s.dir, commonSite, nameMode),
    [rows, s, variant, nowMs, mix, axis, commonSite, nameMode],
  );
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Math.min(s.page, pages - 1);
  const pageRows = visible.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const cur = curId != null ? visible.find((r) => r.id === curId) ?? null : null;

  const countOf = (st: string) => rows.filter((r) => r.status === st).length;
  // เครื่องที่โอนออกนอกองค์กรยังอยู่ในรายการ (กรองดูได้) แต่ไม่นับในยอดรวมของหมวด
  const ownedCount = rows.length - countOf("transferred");
  const statuses = (["active", "spare", "repair", "retired", "lost", "transferred"] as const).filter((st) => countOf(st) > 0);
  /**
   * ตัวเลขบนปุ่มสถานะ — นับตามตัวกรองอื่นที่เลือกอยู่ (ชนิดเครื่อง คำค้น ตัวกรองเพิ่มเติม รายการต้องดู) ยกเว้นสถานะเอง
   * ผู้ใช้ขอ 2569-10-17: กด Notebook 70 แล้วปุ่ม ทั้งหมด/ใช้งาน/สำรอง ต้องนับเฉพาะ Notebook ไม่ใช่ทั้งหมวด
   * ยอดใหญ่หัวหน้ายังเป็นของทั้งหมวด (countOf) · "ทั้งหมด" ไม่นับเครื่องที่โอนออก เหมือนเดิม (filterRows st="" ตัดออกให้)
   */
  const stCounts = useMemo(() => {
    const out: Record<string, number> = { "": filterRows(rows, { ...s, st: "" }, variant, nowMs, mix, axis).length };
    for (const st of statuses) out[st] = filterRows(rows, { ...s, st }, variant, nowMs, mix, axis).length;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, s.q, s.type, s.care, s.more, variant, nowMs, mix, axis, statuses.join(",")]);
  // ตัวกรองที่มีตัวเลือกเดียว (ทั้งหมวดค่าเดียวกัน) ไม่ขึ้น — เลือกแล้วไม่ได้คัดอะไรออก
  const moreFilters = useMemo(
    () => moreFiltersFor(variant).map((f) => ({ ...f, options: filterOptions(rows, f) })).filter((f) => f.options.length >= 2),
    [rows, variant],
  );
  const moreCount = moreFilters.filter((f) => s.more[f.key]).length;
  const setMore = (key: string, value: string) => update({ more: { ...s.more, [key]: value }, page: 0 });

  // เฉพาะแถวที่เลือกและยังอยู่ในชุดที่กรองอยู่ — เปลี่ยนสถานะหลายเครื่องต้องไม่โดนเครื่องที่มองไม่เห็นบนจอแล้ว
  const pickedRows = visible.filter((r) => picked.has(r.id));
  const allPicked = pageRows.length > 0 && pageRows.every((r) => picked.has(r.id));
  const togglePick = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setPicked((p) => { const n = new Set(p); for (const r of pageRows) { if (allPicked) n.delete(r.id); else n.add(r.id); } return n; });
  const toggleSort = (key: SortKey) => update(s.sort === key ? { dir: s.dir === 1 ? -1 : 1 } : { sort: key, dir: 1 });
  const select = (id: number) => setCurId((c) => (c === id ? null : id));

  const tags: { id: string; label: string; clear: () => void }[] = [];
  if (s.type) tags.push({ id: "type", label: s.type, clear: () => filter({ type: "" }) });
  // ค่าที่ค้างใน URL จากหมวดอื่น (เช่น care=noEdr ในหมวดจอ) ไม่ได้กรองอะไร จึงไม่ขึ้นป้าย
  const careNow = care.find((c) => c.key === s.care);
  if (careNow) tags.push({ id: "care", label: careNow.label, clear: () => filter({ care: "" }) });
  if (s.st) tags.push({ id: "st", label: statusLabel(s.st), clear: () => filter({ st: "" }) });
  for (const f of moreFiltersFor(variant)) {
    const v = s.more[f.key];
    if (v) tags.push({ id: f.key, label: v === NONE_VALUE ? `${f.label}: ${NONE_LABEL}` : v, clear: () => setMore(f.key, "") });
  }
  if (s.q.trim()) tags.push({ id: "q", label: `ค้นหา “${s.q.trim()}”`, clear: () => filter({ q: "" }) });
  const clearAll = () => filter({ q: "", st: "", type: "", care: "", more: {} });

  const fiscalYear = currentFiscalYearBE(new Date(nowMs));
  async function bulkStatus(v: string) {
    if (!v) return;
    const ids = pickedRows.map((r) => r.id);
    // ต้อง await confirm() นอก startTransition — React 19 หน่วง state ที่เปิดกล่องยืนยันไว้จน action จบ (กล่องไม่โผล่ ค้างถาวร)
    if (!(await confirm({ title: `เปลี่ยนสถานะ ${ids.length} ${unit}เป็น "${statusLabel(v)}"?`, description: "กระทบทุกรายการที่เลือกพร้อมกัน ย้อนกลับต้องแก้ทีละรายการ" }))) return;
    startBulk(async () => {
      const r = await bulkChangeStatus({ assetIds: ids, status: v as "spare" | "repair" | "retired" | "lost", revalidatePaths: [revalidatePath] });
      if (r.ok) { toast.success("เปลี่ยนสถานะแล้ว"); setPicked(new Set()); router.refresh(); } else toast.error(r.error ?? "เปลี่ยนสถานะไม่สำเร็จ");
    });
  }
  function bulkPm() {
    const ids = pickedRows.map((r) => r.id);
    startBulk(async () => {
      const r = await bulkInspect({ assetIds: ids, fiscalYear, revalidatePaths: [revalidatePath] });
      if (r.ok) { toast.success(`บันทึกตรวจ PM ปี ${fiscalYear} แล้ว`); setPicked(new Set()); router.refresh(); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  async function exportXlsx() {
    setExporting(true);
    try {
      const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
      await downloadXlsxSingle(`ทะเบียน${title}`, title.slice(0, 28), visible.map((r) => exportRow(variant, r, nowMs)));
    } catch {
      toast.error("ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setExporting(false);
    }
  }

  // ลบจากเมนู "…" ท้ายแถว — ข้อความยืนยันเดียวกับปุ่มลบในหน้ารายละเอียด (delete-asset-button.tsx)
  // await confirm() นอก startTransition (React 19 หน่วง state ที่เปิดกล่องยืนยันไว้จน action จบ)
  const deleteRow = async (r: AssetRow) => {
    const ok = await confirm({
      title: `ลบอุปกรณ์ ${r.assetId}?`,
      description: "ใช้สำหรับรายการที่คีย์ผิด/ซ้ำเท่านั้น กู้คืนได้ภายหลังจากถังขยะ — ถ้าเป็นเครื่องที่เลิกใช้งานจริงให้กด \"ปลดระวาง\" แทน เพื่อรักษาหลักฐานตามระบบ ISO",
      confirmLabel: "ลบอุปกรณ์",
      tone: "destructive",
    });
    if (!ok) return;
    startBulk(async () => {
      const res = await deleteAsset({ assetId: r.id, revalidatePaths: [revalidatePath] });
      if (res.ok) { toast.success(`ลบอุปกรณ์ ${r.assetId} แล้ว — กู้คืนได้ที่ถังขยะ`); router.refresh(); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  };

  const th = (k: SortKey, cls: string, label?: string) => {
    const active = s.sort === k;
    return (
      <th className={cls} aria-sort={active ? (s.dir === 1 ? "ascending" : "descending") : "none"}>
        <button type="button" className="nxas-sort" onClick={() => toggleSort(k)}>
          {label ?? SORT_LABEL[k as BaseSortKey]}
          {active ? (s.dir === 1 ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />) : <ChevronsUpDown aria-hidden="true" />}
        </button>
      </th>
    );
  };
  const nameHead = nameMode === "id" ? "รหัส" : variant === "computer" ? "ชื่อเครื่อง" : "ชื่อ";
  const detailHead = variant === "computer" ? "ระบบ" : "รายละเอียด";
  const panelProps = { variant, nowMs, care, departments, revalidatePath, needsDisposal: categoryCode === "01", onClose: () => setCurId(null) };
  const side = cur != null && wide === true;

  return (
    <div className="nxr nxas">
      {confirmDialog}
      <div className="nxr-wrap nx-enter" ref={wrapRef}>
        <header className="nxas-top">
          <div className="nxas-hero">
            <b>{ownedCount}</b>
            <div>
              <strong>{title}</strong>
              <span>{statuses.length > 0 ? statuses.map((st) => `${statusLabel(st)} ${countOf(st)}`).join(" · ") : `ยังไม่มี${title}ในทะเบียน`}</span>
            </div>
          </div>
          <div className="nxas-acts">
            <button type="button" className="nxas-btn" onClick={exportXlsx} disabled={exporting || visible.length === 0}>
              <Download aria-hidden="true" /> {exporting ? "กำลังส่งออก…" : "ส่งออก Excel"}
            </button>
            <AddAssetDialog categoryCode={categoryCode} departments={departments} triggerClassName="nxas-btn pri" />
          </div>
        </header>

        <nav className="nxas-cats nx-still" aria-label="หมวดอุปกรณ์">
          {CATEGORY_GROUPS.map((g) => (
            <div key={g.group} className="nxas-catg" role="group" aria-label={g.group}>
              {g.items.map((c) => (
                <Link key={c.code} href={ASSET_CATEGORY_ROUTES[c.code]} className="nxas-cat" aria-current={c.code === categoryCode ? "page" : undefined}>
                  <c.icon aria-hidden="true" />{c.label}<i>{categoryCounts[c.code] ?? 0}</i>
                </Link>
              ))}
            </div>
          ))}
          <div className="nxas-catg">
            <Link href="/assets/labels" className="nxas-cat"><Barcode aria-hidden="true" />พิมพ์ป้าย Barcode</Link>
            <Link href="/assets/recodes" className="nxas-cat"><Tag aria-hidden="true" />ประวัติเปลี่ยนรหัส</Link>
          </div>
        </nav>

        {rows.length > 0 && (
          <section className={cn("nx-card nxas-ov", ovOpen && "open")} aria-label="ภาพรวมของหมวด">
            <button type="button" className="nxas-ovt" aria-expanded={ovOpen} onClick={() => setOvOpen((o) => !o)}>
              <span>ภาพรวมของหมวด<small>ต้องดูแล {care.filter((c) => c.count > 0).length} เรื่อง · {mix.length} กลุ่ม</small></span>
              <ChevronDown aria-hidden="true" />
            </button>
            <div className="nxas-ovb">
              <div className="nxas-mix">
                <h2>{axis === "brand" ? "แบ่งตามยี่ห้อ" : variant === "computer" ? "ชนิดเครื่อง" : variant === "monitor" ? "แบ่งตามขนาดจอ" : "แบ่งตามประเภท"} · กดเพื่อกรอง</h2>
                <div className={cn("nxas-mixbar", s.type && "has")} aria-hidden="true">
                  {mix.map((m, i) => <s key={m.key} className={s.type === m.key ? "on" : undefined} style={{ flex: m.count, "--a": SHADES[i] ?? "12%" } as CSSProperties} />)}
                </div>
                <div className="nxas-legend">
                  {mix.map((m, i) => (
                    <button key={m.key} type="button" className="nxas-lg" style={{ "--a": SHADES[i] ?? "12%" } as CSSProperties}
                      aria-pressed={s.type === m.key} onClick={() => filter({ type: s.type === m.key ? "" : m.key })}>
                      {m.key} <b>{m.count}</b>
                    </button>
                  ))}
                </div>
              </div>
              <div className="nxas-care">
                <h2>ต้องดูแล{s.type ? ` เฉพาะ${careOf}` : ""} · กดเพื่อดูรายการ</h2>
                <div className="nxas-cells" style={{ "--n": Math.max(1, care.length) } as CSSProperties}>
                  {care.map((c) => c.count > 0 ? (
                    <button key={c.key} type="button" className={cn("nxas-cell", c.tone)} aria-pressed={s.care === c.key} onClick={() => filter({ care: s.care === c.key ? "" : c.key })}>
                      <span className="n">{c.count}</span><span className="k">{c.label}</span>
                      <span className="s">{Math.round((c.count / Math.max(1, careScope.length)) * 100)}% ของ{careOf}</span>
                    </button>
                  ) : (
                    <div key={c.key} className="nxas-cell zero"><span className="n">0</span><span className="k">{c.label}</span><span className="s">ไม่มี</span></div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="nxas-work" aria-label={`รายการ${title}`}>
          <div className="nxas-tools">
            <label className="nxas-search">
              <Search aria-hidden="true" />
              <input type="search" value={s.q} onChange={(e) => filter({ q: e.target.value })} placeholder="ค้นหาชื่อ รหัส ยี่ห้อ ผู้ใช้ แผนก ที่ตั้ง" aria-label="ค้นหาอุปกรณ์" />
            </label>
            <div className="nxas-sts" role="group" aria-label="กรองตามสถานะ">
              <button type="button" className="nxas-chip" aria-pressed={!s.st} onClick={() => filter({ st: "" })}>ทั้งหมด <i>{stCounts[""]}</i></button>
              {statuses.map((st) => (
                <button key={st} type="button" className="nxas-chip" aria-pressed={s.st === st} onClick={() => filter({ st })}>{statusLabel(st)} <i>{stCounts[st] ?? 0}</i></button>
              ))}
            </div>
            <button type="button" className="nxas-chip" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
              <SlidersHorizontal aria-hidden="true" />ตัวกรอง{moreCount > 0 && <i>{moreCount}</i>}
            </button>
            {extras.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger className="nxas-chip nxas-colbtn"><Columns3 aria-hidden="true" />คอลัมน์{shownExtras.length > 0 && <i>{shownExtras.length}</i>}</DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-[60vh] w-60 overflow-y-auto">
                  {extras.map((e) => {
                    const on = shownExtras.includes(e);
                    return (
                      <DropdownMenuItem key={e.key} className="min-h-11 text-sm" role="menuitemcheckbox" aria-checked={on}
                        onSelect={(ev) => { ev.preventDefault(); toggleExtra(e.key); }}>
                        <Check className={cn("h-4 w-4", !on && "opacity-0")} aria-hidden="true" /> {e.label}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {/* จอแคบแถวเป็นการ์ด หัวคอลัมน์หาย — เรียงผ่านรายการนี้แทน */}
            <Select className="nxas-in nxas-sortsel" aria-label="เรียงตาม" value={`${s.sort}.${s.dir}`}
              onChange={(e) => { const [k, d] = e.target.value.split("."); if (isSortKey(k)) update({ sort: k, dir: d === "-1" ? -1 : 1 }); }}>
              {(Object.keys(SORT_LABEL) as BaseSortKey[]).flatMap((k) => [
                <option key={`${k}.1`} value={`${k}.1`}>เรียง: {k === "name" ? nameHead : SORT_LABEL[k]} น้อย→มาก</option>,
                <option key={`${k}.-1`} value={`${k}.-1`}>เรียง: {k === "name" ? nameHead : SORT_LABEL[k]} มาก→น้อย</option>,
              ])}
              {shownExtras.flatMap((e) => {
                const k = extraSortKey(e.key);
                const [up, down] = e.kind === "date" ? ["เก่าสุดก่อน", "ล่าสุดก่อน"] : ["น้อย→มาก", "มาก→น้อย"];
                return [
                  <option key={`${k}.1`} value={`${k}.1`}>เรียง: {e.label} {up}</option>,
                  <option key={`${k}.-1`} value={`${k}.-1`}>เรียง: {e.label} {down}</option>,
                ];
              })}
            </Select>
            <div className="nx-seg nxas-view" role="group" aria-label="มุมมอง">
              <button type="button" aria-pressed={s.view === "list"} onClick={() => update({ view: "list" })}>รายการ</button>
              <button type="button" aria-pressed={s.view === "cards"} onClick={() => update({ view: "cards" })}>การ์ด</button>
            </div>
          </div>

          {moreOpen && (
            <div className="nxas-more">
              {moreFilters.map((f) => (
                <label key={f.key}>{f.label}
                  <Select className="nxas-in" value={s.more[f.key] ?? ""} onChange={(e) => setMore(f.key, e.target.value)}>
                    <option value="">ทั้งหมด</option>
                    {f.options.map((v) => <option key={v} value={v}>{v === NONE_VALUE ? NONE_LABEL : v}</option>)}
                  </Select>
                </label>
              ))}
            </div>
          )}

          {tags.length > 0 && (
            <p className="nxas-now" aria-live="polite">
              <span>แสดง <b>{visible.length}</b> จาก {s.st === "transferred" || s.q.trim() ? rows.length : ownedCount} {unit}</span>
              {tags.map((t) => (
                <button key={t.id} type="button" className="nxas-x" aria-label={`เอาตัวกรอง ${t.label} ออก`} onClick={t.clear}>{t.label}<X aria-hidden="true" /></button>
              ))}
              {tags.length > 1 && <button type="button" className="nxas-clear" onClick={clearAll}>ล้างทั้งหมด</button>}
            </p>
          )}

          {pickedRows.length > 0 && (
            <div className="nxas-bulk" role="region" aria-label="การกระทำกับรายการที่เลือก">
              <span>เลือกไว้ <b>{pickedRows.length}</b> {unit}</span>
              <div>
                {/* "ใช้งาน" ไม่อยู่ในรายการ — server ปฏิเสธเสมอเพราะเปลี่ยนทีละหลายเครื่องไม่มีผู้เบิกให้ผูก ใช้ปุ่ม "เบิก" ของแถวแทน */}
                <Select className="nxas-in" aria-label="เปลี่ยนสถานะของรายการที่เลือก" value="" disabled={bulkPending} onChange={(e) => bulkStatus(e.target.value)}>
                  <option value="">เปลี่ยนสถานะ…</option>
                  <option value="spare">สำรอง</option>
                  <option value="repair">ส่งซ่อม</option>
                  <option value="retired">ยกเลิก</option>
                </Select>
                <button type="button" className="nxas-btn" disabled={bulkPending} onClick={bulkPm}>บันทึกตรวจ PM {fiscalYear}</button>
                {canRecode && <button type="button" className="nxas-btn" disabled={bulkPending} onClick={() => setBulkRecodeOpen(true)}>เปลี่ยนรหัส</button>}
                <button type="button" className="nxas-btn" disabled={bulkPending} onClick={() => setPicked(new Set())}>ยกเลิกการเลือก</button>
              </div>
            </div>
          )}

          {canRecode && (
            <BulkRecodeDialog open={bulkRecodeOpen} onOpenChange={setBulkRecodeOpen} assetIds={pickedRows.map((r) => r.id)}
              departments={departments} onDone={() => { setPicked(new Set()); router.refresh(); }} />
          )}

          <div className={cn("nxas-split", side && "on")}>
            <div className="nxas-list">
              <div className={cn("nx-card nxas-tcard", s.view === "cards" && "cards")}>
                {pageRows.length === 0 ? (
                  <p className="nxas-empty">
                    {rows.length === 0 ? `ยังไม่มี${title}ในทะเบียน กด “เพิ่มอุปกรณ์” เพื่อเริ่มรายการแรก` : "ไม่พบรายการที่ตรงกับตัวกรอง ลองเอาตัวกรองออกทีละตัว หรือกด “ล้างทั้งหมด”"}
                  </p>
                ) : (
                  <div className="nxas-tscroll">
                  <table className={cn("nxas-tbl", !showDetailCol && "nosec")}>
                    <thead>
                      <tr>
                        <th className="c-sel"><label className="nxas-ck"><input type="checkbox" checked={allPicked} aria-label="เลือกทุกรายการในหน้านี้" onChange={toggleAll} /></label></th>
                        {th("name", "c-id", nameHead)}
                        {th("dev", "c-dev")}
                        {th("who", "c-who")}
                        <th className="c-sec">{detailHead}</th>
                        {th("war", "c-war")}
                        {/* คอลัมน์ที่เลือกจากเมนู "คอลัมน์" — กดเรียงได้ (แบบ: docs/mockups/asset-list-extra-columns.html) */}
                        {shownExtras.map((e) => <Fragment key={e.key}>{th(extraSortKey(e.key), "c-x", e.label)}</Fragment>)}
                        {th("st", "c-st")}
                        <th className="c-act"><span className="nx-sr">การจัดการ</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((r) => {
                        const who = whoWhere(r, commonSite), war = warrantyInfo(r, nowMs), lines = detailLines(variant, r, nowMs);
                        const type = typeBadgeOf(variant, r), isCur = cur?.id === r.id, name = nameOf(r);
                        const typeText = type === "SERVER" ? "Server" : type;
                        return (
                          <Fragment key={r.id}>
                            <tr className={cn(picked.has(r.id) && "sel", isCur && "cur")} onClick={() => select(r.id)}>
                              <td className="c-sel" onClick={(e) => e.stopPropagation()}>
                                <label className="nxas-ck"><input type="checkbox" checked={picked.has(r.id)} aria-label={`เลือก ${name}`} onChange={() => togglePick(r.id)} /></label>
                              </td>
                              <td className="c-id">
                                <button type="button" className="nxas-name" aria-expanded={isCur} aria-label={`ดูข้อมูลของ ${name}`}
                                  onClick={(e) => { e.stopPropagation(); select(r.id); }}>
                                  {nameMode === "id" ? (
                                    <><span className="nxas-mono">{r.assetId}</span>{hasName(r) && <span className="nxas-sub t">{r.deviceName}</span>}</>
                                  ) : (
                                    <><span>{name}</span>{hasName(r) ? <span className="nxas-sub">{r.assetId}</span> : <span className="nxas-sub t">ยังไม่ตั้งชื่อ</span>}</>
                                  )}
                                </button>
                              </td>
                              <td className="c-dev">
                                <b>{modelOf(r) || <span className="nxas-dim">ไม่ระบุยี่ห้อ</span>}</b>
                                {(typeText || lines.length > 0) && (
                                  <span className="nxas-sub">{typeText}<span className="nxas-only s">{typeText && lines.length > 0 ? " · " : ""}{lines.map((l) => l.text).join(" · ")}</span></span>
                                )}
                                {shownExtras.length > 0 && (
                                  <span className="nxas-exs">
                                    {/* แบบการ์ด (จอแคบ) ไม่มีหัวคอลัมน์ — แสดงเป็นบรรทัด ช่องว่างขึ้น "—" ให้เห็นว่าเลือกไว้แล้ว · แบบตารางซ่อนด้วย CSS */}
                                    {shownExtras.map((e) => { const v = e.get(r, nowMs); return <span key={e.key}><i>{e.label}</i> {isBlankValue(v) ? "—" : v}</span>; })}
                                  </span>
                                )}
                              </td>
                              <td className="c-who">
                                <b className={who.kind === "none" ? "nxas-dim" : undefined}>{who.main}</b>
                                {who.sub && <span className="nxas-sub">{who.sub}</span>}
                              </td>
                              <td className="c-sec">
                                {lines.length === 0 ? <span className="nxas-dim">—</span> : lines.map((l, i) => (
                                  i === 0 && !l.tone ? <span key={i} className="nxas-line">{l.text}</span> : <span key={i} className="nxas-sub"><span className={cn(l.tone && "nxas-pill", l.tone)}>{l.text}</span></span>
                                ))}
                              </td>
                              <td className={cn("c-war", war.late && "l")}>{war.known ? war.text : <span className="nxas-dim">{war.text}</span>}</td>
                              {/* ค่ายาวตัดบรรทัดในกรอบ .xv · วันที่/ราคา (.n) ไม่ตัด — ดู nx-assets.css */}
                              {shownExtras.map((e) => { const v = e.get(r, nowMs); return <td key={e.key} className={cn("c-x", (e.kind === "date" || e.key === "price") && "n")}>{isBlankValue(v) ? <span className="nxas-dim">—</span> : <span className="xv">{v}</span>}</td>; })}
                              <td className="c-st">
                                <span className={cn("nxas-pill", STATUS_TONE[r.status])}>{statusLabel(r.status)}</span>
                                {r.openRepair && (
                                  <span className="nxas-sub" onClick={(e) => e.stopPropagation()}>
                                    <Link href={`/repairs/${r.openRepair.ticketNo}`} className="nxas-fix">กำลังซ่อม {r.openRepair.ticketNo}</Link>
                                  </span>
                                )}
                                {(r.repairCount ?? 0) > 0 && !r.openRepair && <span className="nxas-sub">ซ่อม {r.repairCount} ครั้ง</span>}
                                <span className="nxas-sub nxas-only w">ประกัน {war.text}</span>
                              </td>
                              {/* stopPropagation ที่กล่องครอบ: ไดอะล็อกของ AssetActions เป็น portal แต่ event ยัง bubble ตามต้นไม้ React ขึ้นมาถึง <tr> */}
                              <td className="c-act" onClick={(e) => e.stopPropagation()}>
                                <AssetActions assetId={r.id} assetIdStr={r.assetId} assetLabel={r.deviceName ?? r.brand ?? ""} status={r.status}
                                  hasUser={!!r.assignedEmployee} departments={departments} revalidatePaths={[revalidatePath]}
                                  openRepair={r.openRepair ? { ticketNo: r.openRepair.ticketNo, type: r.openRepair.type } : null}
                                  needsDisposal={categoryCode === "01"} compact nx
                                  onEdit={() => router.push(`/assets/item/${encodeURIComponent(r.assetId)}?edit=1`)}
                                  onDelete={canDelete ? () => { void deleteRow(r); } : undefined} />
                              </td>
                            </tr>
                            {isCur && !side && (
                              <tr className="nxas-inl">
                                <td colSpan={8 + shownExtras.length} onClick={(e) => e.stopPropagation()}><AssetPanel r={r} {...panelProps} /></td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                  </div>
                )}
                {visible.length > 0 && (
                  <div className="nxas-pager">
                    <p><b>{page * PAGE_SIZE + 1}–{Math.min(visible.length, page * PAGE_SIZE + PAGE_SIZE)}</b> จาก {visible.length} {unit}</p>
                    <div>
                      <button type="button" className="nxas-btn" disabled={page === 0} onClick={() => update({ page: page - 1 })}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
                      <span className="pg">หน้า {page + 1} / {pages}</span>
                      <button type="button" className="nxas-btn" disabled={page >= pages - 1} onClick={() => update({ page: page + 1 })}>ถัดไป<ChevronRight aria-hidden="true" /></button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            {side && cur && <AssetPanel key={cur.id} r={cur} {...panelProps} />}
          </div>
        </section>
      </div>
    </div>
  );
}

/** แผงของอุปกรณ์ที่เลือก — อยู่กับใคร ที่ไหน เรื่องที่ต้องดูแล ปุ่มทำรายการครบชุด และข้อมูลของเครื่อง */
function AssetPanel({ r, variant, nowMs, care, departments, revalidatePath, needsDisposal, onClose }: {
  r: AssetRow; variant: RowVariant; nowMs: number; care: (CareItem & { count: number })[];
  departments: Dept[]; revalidatePath: string; needsDisposal: boolean; onClose: () => void;
}) {
  // ในแผงขึ้นสาขาเสมอ (ไม่ตัดสาขาหลักออกเหมือนในตาราง) — เปิดแผงคือถามว่า "เครื่องนี้อยู่ไหน" ตอบให้ครบ
  const who = whoWhere(r, null);
  const todo = care.filter((c) => c.key !== "unassigned" && c.match(r, nowMs));
  const facts = panelFacts(variant, r, nowMs);
  const name = nameOf(r), head = panelTitle(r);
  return (
    <aside className="nx-card nxas-p nx-still" aria-label={`ข้อมูลของ ${name}`}>
      <div className="nxas-pl">
        <div className="nxas-ph">
          <h2>{head.title}</h2>
          <button type="button" className="nxas-pclose" aria-label="ปิดแผงของอุปกรณ์" onClick={onClose}><X aria-hidden="true" /></button>
          <p>
            <span className={cn("nxas-pill", STATUS_TONE[r.status])}>{statusLabel(r.status)}</span>
            <span><span className="nxas-mono">{r.assetId}</span>{head.line ? ` · ${head.line}` : ""}</span>
          </p>
        </div>
        <div className="nxas-pw">
          <small>{who.kind === "user" ? "อยู่กับ" : who.kind === "place" ? "อยู่ที่" : "ที่อยู่"}</small>
          <b>{who.main}</b>
          {who.sub && <span>{who.sub}</span>}
        </div>
        {(todo.length > 0 || r.openRepair) && (
          <ul className="nxas-todo" aria-label="เรื่องที่ต้องดูแล">
            {todo.map((c) => <li key={c.key}><span className={cn("nxas-pill", c.tone)}>{c.label}</span></li>)}
            {r.openRepair && !todo.some((c) => c.key === "inRepair") && <li><span className="nxas-pill info">กำลังซ่อม</span></li>}
            {r.openRepair && <li><Link href={`/repairs/${r.openRepair.ticketNo}`} className="nxas-fix">ใบซ่อม {r.openRepair.ticketNo}</Link></li>}
          </ul>
        )}
        <AssetActions assetId={r.id} assetIdStr={r.assetId} assetLabel={r.deviceName ?? r.brand ?? ""} status={r.status}
          hasUser={!!r.assignedEmployee} departments={departments} revalidatePaths={[revalidatePath]}
          openRepair={r.openRepair ? { ticketNo: r.openRepair.ticketNo, type: r.openRepair.type } : null}
          needsDisposal={needsDisposal} nx />
        <Link href={`/assets/item/${r.assetId}`} className="nxas-plink">เปิดหน้ารายละเอียดของอุปกรณ์<ExternalLink aria-hidden="true" /></Link>
      </div>
      <dl className="nxas-kv">
        {facts.map((f) => <Fragment key={f.label}><dt>{f.label}</dt><dd className={f.late ? "l" : undefined}>{f.value}</dd></Fragment>)}
      </dl>
    </aside>
  );
}

