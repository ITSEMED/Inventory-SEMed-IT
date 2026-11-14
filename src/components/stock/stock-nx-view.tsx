"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowRight, ImagePlus, MoreHorizontal, Search } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { deleteStockTransaction } from "@/lib/actions/stock";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { formatCurrency, todayISOInThailand } from "@/lib/utils";
import type { ReorderRow, UnlinkedWaiting } from "@/lib/stock-reorder";
import {
  bulletScale, compareStock, countLevels, groupStockRows, inventoryValue, matchesStockFilter, stockGroupSummary, stockLevel, stockMissing, stockSwatch, stockTarget, STOCK_MISSING_LABEL, type StockMissing,
  STOCK_LEVEL_LABEL, STOCK_SORT_LABEL, type StockFilter, type StockLevel, type StockRow, type StockSort,
} from "@/lib/stock/stock-view.pure";
import { NewStockItem } from "./new-stock-item";
import { StockRowActions } from "./stock-row-actions";
import { StockScanButton } from "./stock-scan-button";
import { StockThumb } from "./stock-thumb";
import { StockImageDialog, type StockImageTarget } from "./stock-image-dialog";
import type { ViewerImage } from "@/lib/image-viewer.pure";
import { ReceiveStockDialog } from "./receive-stock-dialog";
import "@/styles/nx-theme.css";
import "./nx-stock.css";

/**
 * หน้าคลังอุปกรณ์สิ้นเปลืองในธีม nx — แบบ C (docs/mockups/stock-nx-minimal-c.html) + แถบฐานะคลังของแบบ B (ผู้ใช้เลือก 2569-10-08)
 * แถบฐานะคลัง → ช่องค้นหา → 3 มุมมอง (ของในคลัง · ต้องสั่ง · รับ-จ่ายล่าสุด) · ของหนึ่งอย่างเป็นหนึ่งแถว มีปุ่มจ่าย/รับในแถว
 * ระดับของ ตัวกรอง การเรียง และสัดส่วนของแท่งมาจาก lib/stock/stock-view.pure.ts · ยอดควรสั่งมาจาก lib/stock-reorder.ts ห้ามคิดเองในไฟล์นี้
 */

type Dept = { id: number; name: string };
type Category = { id: number; code: string; nameTh: string };
type StockGroupOpt = { id: number; name: string };
const NO_GROUP = "ไม่ระบุกลุ่ม";
type Emp = { id: number; fullName: string; department: string | null };
type SiteOpt = { id: number; code: string; name: string };

export type StockMoveRow = {
  id: number;
  /** issue_cancelled = รายการเบิกที่ถูกยกเลิกแล้ว (คงแถวไว้) · cancel = บรรทัดยกเลิกที่คืนยอดเข้าคลัง */
  type: "receive" | "issue" | "return" | "adjust" | "issue_cancelled" | "cancel";
  quantity: number;
  unit: string;
  itemId: number;
  itemName: string;
  /** ผู้รับ / ร้าน / หมายเหตุ รวมเป็นบรรทัดเดียว */
  detail: string;
  date: string;
  /** คงเหลือหลังรายการ — ใช้กับ "ปรับยอด" ซึ่งเก็บขนาดของส่วนต่างโดยไม่มีทิศทาง */
  balanceAfter: number;
};

type View = "shelf" | "order" | "moves";
const PER_PAGE = 25;
const MOVE_LABEL: Record<StockMoveRow["type"], string> = { receive: "รับเข้า", issue: "จ่ายออก", return: "คืนเข้าคลัง", adjust: "ปรับยอด", issue_cancelled: "จ่ายออก (ยกเลิกแล้ว)", cancel: "ยกเลิกรายการเบิก" };
const REASON_LABEL: Record<ReorderRow["reason"], string> = { waiting: "มีคนรอ", out: "หมด", low: "ถึงจุดสั่งซื้อ" };
const REASON_LEVEL: Record<ReorderRow["reason"], StockLevel | "info"> = { waiting: "info", out: "out", low: "low" };

/** แท่งคงเหลือเทียบจุดสั่งซื้อ — มีตัวเลขกำกับใต้แท่งเสมอ ไม่สื่อด้วยสีอย่างเดียว */
export function StockBullet({ onHand, reorderLevel, unit }: { onHand: number; reorderLevel: number; unit: string }) {
  const b = bulletScale(onHand, reorderLevel);
  const target = stockTarget(reorderLevel);
  return (
    <>
      <div className="nxsk-bul" role="img" aria-label={`คงเหลือ ${onHand} ${unit}${reorderLevel > 0 ? ` จุดสั่งซื้อ ${reorderLevel} เป้า ${target}` : " ยังไม่ได้ตั้งจุดสั่งซื้อ"}`}>
        {b.markPct != null && <span className="z" style={{ width: `${b.markPct}%` }} />}
        <i style={{ width: `${b.fillPct}%` }} />
        {b.markPct != null && <u style={{ left: `calc(${b.markPct}% - 1px)` }} />}
      </div>
      <div className="nxsk-bl">
        {reorderLevel > 0
          ? <><span>จุดสั่งซื้อ <b>{reorderLevel.toLocaleString()}</b></span><span>เป้า <b>{target.toLocaleString()}</b></span></>
          : <span>ยังไม่ได้ตั้งจุดสั่งซื้อ</span>}
      </div>
    </>
  );
}

export function StockNxView({
  rows, reorder, moves, pendingReady, pendingWaiting, initialView,
  departments, categories, stockGroups, employees, sites, vendorNames, brands, units, locations, variantLabels,
}: {
  rows: StockRow[];
  reorder: { rows: ReorderRow[]; unlinked: UnlinkedWaiting[] };
  moves: StockMoveRow[];
  /** คำขอเบิกรายชิ้นที่พร้อมจ่าย / ที่รอของเข้า */
  pendingReady: number;
  pendingWaiting: number;
  initialView: View;
  departments: Dept[];
  categories: Category[];
  stockGroups: StockGroupOpt[];
  employees: Emp[];
  sites: SiteOpt[];
  vendorNames: string[];
  brands: string[];
  units: string[];
  locations: string[];
  variantLabels: string[];
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [, startTransition] = useTransition();
  const [view, setView] = useState<View>(initialView);
  // มุมมองเริ่มต้นคือ "มีของ" ไม่ใช่ทั้งหมด (docs/adr/0017) — ของหมดดูได้จากแถบฐานะคลังและปุ่ม "ทั้งหมด"
  const [filter, setFilter] = useState<StockFilter>("instock");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<StockSort>("need");
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  /** รายการในมุมมองต้องสั่งที่ถูกติ๊กออก (ค่าเริ่มต้น = เลือกทุกรายการที่คิดยอดได้) */
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [receiving, setReceiving] = useState<ReorderRow | null>(null);
  /** หน้าต่างใส่/เปลี่ยนรูป (วาดครั้งเดียวที่ระดับหน้า) · คำขอเปิดฟอร์มแก้ไขจากป้าย "ยังขาด" */
  const [imageFor, setImageFor] = useState<StockImageTarget | null>(null);
  const [editReq, setEditReq] = useState<{ id: number; n: number; focusId: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // ปุ่มลัด "/" ไปช่องค้นหา (ไม่ทำงานตอนกำลังพิมพ์อยู่ในช่องอื่น)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (el instanceof HTMLElement && (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const counts = useMemo(() => countLevels(rows), [rows]);
  const incompleteCount = useMemo(() => rows.filter((r) => stockMissing(r).length > 0).length, [rows]);
  const totalValue = useMemo(() => rows.reduce((s, r) => s + inventoryValue(r), 0), [rows]);
  // ตัวกรองกลุ่ม: แสดงเฉพาะกลุ่มที่มีรายการ พร้อมจำนวน (กลุ่มว่างจากหน้าตั้งค่าไม่ต้องให้เลือกมาเจอหน้าว่าง)
  const categoryOptions = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of rows) { const k = r.groupName ?? NO_GROUP; n.set(k, (n.get(k) ?? 0) + 1); }
    return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0], "th"));
  }, [rows]);
  const reorderById = useMemo(() => new Map(reorder.rows.map((r) => [r.stockItemId, r])), [reorder.rows]);

  const q = query.trim().toLowerCase();
  // พิมพ์ค้นหาในมุมมองเริ่มต้น = ค้นทั้งคลังรวมของหมด — ไม่งั้นรายการที่เพิ่งเพิ่ม (คงเหลือ 0) หรือของที่หมดจะหาไม่เจอทั้งที่มีอยู่
  const activeFilter: StockFilter = q && filter === "instock" ? "all" : filter;
  const shown = useMemo(() => rows
    .filter((r) => matchesStockFilter(r, activeFilter)
      && (!category || (r.groupName ?? NO_GROUP) === category)
      && (!q || [r.name, r.sku, r.barcode, r.brand, r.model, r.variantLabel, r.groupName, r.categoryName, r.location, r.latestVendor].filter(Boolean).join(" ").toLowerCase().includes(q)))
    .sort(compareStock(sort)), [rows, activeFilter, category, q, sort]);
  // ของชื่อเดียวกันรวมเป็นกล่องเดียว (ยี่ห้อ/รุ่นต่างกัน) — ลำดับกล่องตามแถวแรกของกลุ่มในลำดับที่เรียงแล้ว
  // แบ่งหน้าตามกล่อง ไม่ตัดกล่องข้ามหน้า (docs/mockups/stock-naming-d.html)
  const groups = useMemo(() => groupStockRows(shown), [shown]);
  const pages = Math.max(1, Math.ceil(groups.length / PER_PAGE));
  const current = Math.min(page, pages);
  const pageGroups = groups.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  // รูปทั้งหมดในหน้านี้ตามลำดับที่เห็น — หน้าต่างดูรูปเลื่อนต่อกันได้
  const pageImages = useMemo<ViewerImage[]>(() => pageGroups.flatMap((g) => g.rows).filter((r) => r.imageSrc)
    .map((r) => ({ src: r.imageSrc as string, name: [r.brand, r.name, r.model].filter(Boolean).join(" ") })), [pageGroups]);
  const nameOptions = useMemo(() => [...new Set(rows.map((r) => r.name.trim()))].sort((a, b) => a.localeCompare(b, "th")), [rows]);
  const modelOptions = useMemo(() => [...new Set(rows.map((r) => r.model?.trim()).filter((m): m is string => !!m))].sort((a, b) => a.localeCompare(b, "th")), [rows]);
  const pickedRows = rows.filter((r) => picked.has(r.id));

  function pickFilter(f: StockFilter) { setFilter((cur) => (cur === f ? "instock" : f)); setView("shelf"); setPage(1); }
  function togglePick(id: number, on: boolean) { setPicked((cur) => { const n = new Set(cur); if (on) n.add(id); else n.delete(id); return n; }); }

  function exportStock(list: StockRow[]) {
    downloadXlsxSingle(`stock-${todayISOInThailand()}.xlsx`, "คลังอุปกรณ์", list.map((r) => ({
      SKU: r.sku ?? "",
      รายการ: r.name,
      ยี่ห้อ: r.brand ?? "",
      รุ่น: r.model ?? "",
      กลุ่ม: r.groupName ?? "",
      หมวดทรัพย์สิน: r.categoryName ?? "",
      คงเหลือ: r.onHand,
      หน่วย: r.unit,
      จุดสั่งซื้อ: r.reorderLevel,
      ที่จัดเก็บ: r.location ?? "",
      "ราคา/หน่วย": r.unitPrice ?? "",
      มูลค่าคงคลัง: r.unitPrice != null ? r.onHand * r.unitPrice : "",
      ร้านที่ซื้อล่าสุด: r.latestVendor ?? "",
    })));
  }
  /** ใบสำหรับเขียน PR — IT ไม่ได้เปิด PO เอง ส่งรายการให้ฝ่ายจัดซื้อ */
  function exportPr(list: ReorderRow[]) {
    if (list.length === 0) { toast.error("ยังไม่ได้เลือกรายการที่จะสั่ง"); return; }
    downloadXlsxSingle("รายการสำหรับเขียน-PR", "ต้องสั่ง", list.map((r, i) => ({
      "ลำดับ": i + 1,
      "รายการ": r.name,
      "รายละเอียด": r.detail ?? "",
      // 0 = คำนวณไม่ได้ (ไม่ได้ตั้งจุดสั่งซื้อและไม่มีคนรอ) — เว้นว่างให้กรอกเอง ไม่ใช่ 0 ชิ้น
      "จำนวนที่สั่ง": r.suggested > 0 ? r.suggested : "",
      "หน่วย": r.unit,
      "ราคา/หน่วย (ครั้งล่าสุด)": r.lastUnitPrice ?? "",
      "รวมโดยประมาณ": r.lastUnitPrice != null && r.suggested > 0 ? r.lastUnitPrice * r.suggested : "",
      "ร้านที่ซื้อล่าสุด": r.lastVendor ?? "",
      "เหตุผล": [
        r.waitingQty > 0 ? `คำขอรอ ${r.waitingQty} ${r.unit} (${r.waitingRequests.map((w) => w.requestNo).join(", ")})` : null,
        r.onHand <= 0 ? "ของหมด" : r.reorderLevel > 0 && r.onHand <= r.reorderLevel ? `คงเหลือ ${r.onHand} ต่ำกว่าจุดสั่งซื้อ ${r.reorderLevel}` : null,
      ].filter(Boolean).join(" · "),
    })));
  }
  /** รายการที่เลือกในชั้นวาง → แถวใบขอซื้อ (รายการที่ยังไม่ถึงจุดสั่งซื้อก็ใส่ได้ เว้นจำนวนให้กรอกเอง) */
  function prRowsOf(list: StockRow[]): ReorderRow[] {
    return list.map((r) => reorderById.get(r.id) ?? {
      stockItemId: r.id, name: r.name, detail: [r.brand, r.model, r.variantLabel].filter(Boolean).join(" · ") || null, unit: r.unit,
      onHand: r.onHand, reorderLevel: r.reorderLevel, waitingQty: 0, waitingRequests: [], suggested: 0, reason: "low" as const,
      lastVendor: r.latestVendor, lastUnitPrice: r.unitPrice,
    });
  }

  async function cancelIssue(m: StockMoveRow) {
    // ถามให้จบก่อนค่อยเริ่ม transition — เรียก confirm() ใน startTransition แล้วหน้าต่างไม่เปิด (React 19)
    const ok = await confirm({
      title: "ยกเลิกรายการเบิกนี้?",
      description: `จะคืนยอด ${m.quantity} ${m.unit} ของ “${m.itemName}” กลับเข้าคลัง รายการจ่ายออกเดิมยังอยู่ในประวัติโดยขึ้นว่ายกเลิกแล้ว`,
      confirmLabel: "ยกเลิกรายการ",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await deleteStockTransaction(m.id);
      if (res.ok) { toast.success("ยกเลิกรายการเบิกแล้ว — คืนยอดเข้าคลังเรียบร้อย"); router.refresh(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  const orderPicked = reorder.rows.filter((r) => r.suggested > 0 && !skipped.has(r.stockItemId));
  // ราคาสำหรับประมาณยอด: ราคาที่รับเข้าครั้งล่าสุด ถ้าไม่มี (รับเข้าโดยไม่ระบุร้าน) ใช้ราคาต่อหน่วยที่ตั้งไว้ในรายการ
  const priceById = useMemo(() => new Map(rows.map((r) => [r.id, r.unitPrice])), [rows]);
  const priceOf = (r: ReorderRow) => r.lastUnitPrice ?? priceById.get(r.stockItemId) ?? null;
  const orderSum = orderPicked.reduce((s, r) => s + r.suggested * (priceOf(r) ?? 0), 0);
  const filterName: Partial<Record<StockFilter, string>> = { ok: "มีของพอ", low: "ถึงจุดสั่งซื้อ", out: "หมด", noreorder: "ยังไม่ตั้งจุดสั่งซื้อ", incomplete: "ข้อมูลไม่ครบ", all: "ทั้งหมด" };
  /** บัตรหนึ่งรายการ: ยี่ห้อตัวหนานำหน้าชื่อ + ป้ายสี · บรรทัดสอง รุ่น + หมวด (ซ่อนหมวดเมื่อหัวกล่องบอกแล้ว) */
  const shelfCard = (r: StockRow, hideCategory: boolean) => {
    const lv = stockLevel(r.onHand, r.reorderLevel);
    const on = picked.has(r.id);
    const sw = stockSwatch(r.variantLabel);
    const miss = activeFilter === "incomplete" ? stockMissing(r) : [];
    return (
      <article key={r.id} className={`nxsk-card has-th ${lv}${on ? " sel" : ""}`}>
        <label className="nxsk-chk"><input type="checkbox" checked={on} onChange={(e) => togglePick(r.id, e.target.checked)} aria-label={`เลือก ${[r.brand, r.name, r.model].filter(Boolean).join(" ")}`} /></label>
        <StockThumb label={[r.brand, r.name, r.model].filter(Boolean).join(" ")} src={r.imageSrc} images={pageImages} categoryName={r.categoryName} onAdd={() => setImageFor(r)} />
        <div className="nxsk-nm">
          <div className="nxsk-t">
            <b className={r.brand ? "brt" : "brt none"}>{r.brand || "ไม่ระบุยี่ห้อ"}</b>
            <Link href={`/stock/${r.id}`}>{r.name}</Link>
            {r.variantLabel && <em className={sw ? "sw" : undefined} style={sw ? { ["--sw" as string]: sw } : undefined}>{r.variantLabel}</em>}
          </div>
          {(r.model || !hideCategory) && (
            <div className="nxsk-meta">
              {r.model && <span className="md">{r.model}</span>}
              {!hideCategory && <span className="ct">{r.groupName ?? NO_GROUP}</span>}
            </div>
          )}
          {activeFilter === "incomplete" && miss.length > 0 && (
            <div className="nxsk-miss">ยังขาด{miss.map((m) => (
              <button key={m} type="button" onClick={() => fillMissing(r, m)}>{STOCK_MISSING_LABEL[m]}</button>
            ))}</div>
          )}
        </div>
        <div className="nxsk-gauge">
          <div className="nxsk-gt">
            <b>{r.onHand.toLocaleString()}<small>{r.unit}</small></b>
            <span className={`nxsk-st ${lv}`}>{STOCK_LEVEL_LABEL[lv]}</span>
          </div>
          <StockBullet onHand={r.onHand} reorderLevel={r.reorderLevel} unit={r.unit} />
        </div>
        <div className="nxsk-loc">
          {r.location ? r.location : <span className="nxsk-cnt">ยังไม่ระบุที่เก็บ</span>}
          <small>{r.unitPrice != null ? `${formatCurrency(r.unitPrice)} / ${r.unit}` : "ยังไม่มีราคา"}</small>
        </div>
        <StockRowActions
          variant="nx" stockItemId={r.id} unit={r.unit} onHand={r.onHand} itemName={r.name} warrantyEnd={r.warrantyEnd}
          departments={departments} canConvertToAsset={r.canConvertToAsset} employees={employees} sites={sites} vendorNames={vendorNames}
          edit={{ item: r, categories, groups: stockGroups, brands, units, locations, variantLabels, names: nameOptions, models: modelOptions }}
          editRequest={editReq?.id === r.id ? editReq : null}
          extraMenuItems={<DropdownMenuItem onSelect={() => setImageFor(r)}><ImagePlus className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> {r.imageSrc ? "เปลี่ยนรูป" : "ใส่รูป"}</DropdownMenuItem>}
        />
      </article>
    );
  };
  const MISSING_FIELD: Record<Exclude<StockMissing, "image">, string> = { price: "f-unitPrice", location: "f-location", reorder: "f-reorderLevel" };
  function fillMissing(r: StockRow, m: StockMissing) {
    if (m === "image") setImageFor(r);
    else setEditReq((p) => ({ id: r.id, n: (p?.n ?? 0) + 1, focusId: MISSING_FIELD[m] }));
  }
  const seg = (k: StockLevel, label: string) => counts[k] > 0 && (
    <button type="button" className={`nxsk-seg ${k}`} style={{ ["--n" as string]: counts[k] }} aria-pressed={view === "shelf" && filter === k} onClick={() => pickFilter(k)}>
      <i /><span><b>{counts[k].toLocaleString()}</b>{label}</span>
    </button>
  );

  return (
    <div className="nxsk">
      {confirmDialog}
      <div className="nxsk-page nx-enter">
        <header className="nxsk-head">
          <div>
            <h1>คลังอุปกรณ์สิ้นเปลือง</h1>
            <p>{rows.length.toLocaleString()} รายการในคลัง IT</p>
          </div>
          <div className="nxsk-acts">
            <NewStockItem triggerClassName="nxsk-btn solid" categories={categories} groups={stockGroups} brands={brands} names={nameOptions} models={modelOptions} units={units} locations={locations} variantLabels={variantLabels} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="nxsk-btn ic" aria-label="เพิ่มเติม"><MoreHorizontal aria-hidden="true" /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => exportStock(rows)}>ส่งออก Excel ทั้งคลัง</DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/stock/report">รายงานคลัง (PDF)</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/stock/report/by-department">เบิกรายแผนก / รายคน</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/stock/count">นับสต็อก</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <section className="nxsk-box nxsk-pos" aria-label="ฐานะคลัง">
          <div className="nxsk-segs">{seg("ok", "มีของพอ")}{seg("low", "ถึงจุดสั่งซื้อ")}{seg("out", "หมด")}</div>
          <div className="nxsk-side">
            <div className="nxsk-kv"><small>มูลค่าคงคลัง</small><b>{formatCurrency(totalValue)}</b></div>
            <button type="button" className="nxsk-kv" aria-pressed={view === "shelf" && filter === "noreorder"} onClick={() => pickFilter("noreorder")}>
              <small>ยังไม่ตั้งจุดสั่งซื้อ</small><b>{counts.noReorder.toLocaleString()} รายการ</b>
            </button>
            <button type="button" className="nxsk-kv" aria-pressed={view === "shelf" && filter === "incomplete"} onClick={() => pickFilter("incomplete")}
              title="ขาดรูป ราคา ที่เก็บ หรือจุดสั่งซื้อ อย่างใดอย่างหนึ่ง">
              <small>ข้อมูลไม่ครบ</small><b>{incompleteCount.toLocaleString()} รายการ</b>
            </button>
            <Link className="nxsk-kv" href="/procurement">
              <small>คำขอเบิกรอจ่าย</small><b>{pendingReady.toLocaleString()} ชิ้น{pendingWaiting > 0 ? ` · รอของ ${pendingWaiting.toLocaleString()}` : ""}</b>
            </Link>
          </div>
        </section>

        <div className="nxsk-find">
          <Search aria-hidden="true" />
          <input ref={searchRef} className="nxsk-in" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setView("shelf"); setPage(1); }}
            placeholder="หาของ: พิมพ์ชื่อ ยี่ห้อ รุ่น หรือที่เก็บ" aria-label="ค้นหารายการในคลัง" aria-keyshortcuts="/" />
          <kbd aria-hidden="true">/</kbd>
          <StockScanButton triggerClassName="nxsk-btn" />
        </div>

        <div className="nxsk-bar">
          <div className="nx-seg" role="group" aria-label="มุมมอง">
            <button type="button" aria-pressed={view === "shelf"} onClick={() => setView("shelf")}>ของในคลัง<i>{rows.length.toLocaleString()}</i></button>
            <button type="button" aria-pressed={view === "order"} onClick={() => setView("order")}>ต้องสั่ง<i>{reorder.rows.length.toLocaleString()}</i></button>
            <button type="button" aria-pressed={view === "moves"} onClick={() => setView("moves")}>รับ-จ่ายล่าสุด</button>
          </div>
          {view === "shelf" && (
            <div className="nxsk-filters">
              <button type="button" className="nxsk-pick" aria-pressed={activeFilter === "instock"} onClick={() => { setFilter("instock"); setPage(1); }}>มีของ<i>{(counts.ok + counts.low).toLocaleString()}</i></button>
              <button type="button" className="nxsk-pick" aria-pressed={activeFilter === "all"} onClick={() => { setFilter("all"); setPage(1); }}>ทั้งหมด<i>{rows.length.toLocaleString()}</i></button>
              {filter !== "instock" && filter !== "all" && (
                <button type="button" className="nxsk-clear" onClick={() => { setFilter("instock"); setPage(1); }}>กำลังดู: {filterName[filter]} · ล้าง</button>
              )}
              <Select className="nxsk-in" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} aria-label="กลุ่ม">
                <option value="">ทุกกลุ่ม</option>
                {categoryOptions.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
              </Select>
              <Select className="nxsk-in" value={sort} onChange={(e) => { setSort(e.target.value as StockSort); setPage(1); }} aria-label="เรียงตาม">
                {(Object.keys(STOCK_SORT_LABEL) as StockSort[]).map((s) => <option key={s} value={s}>เรียง: {STOCK_SORT_LABEL[s]}</option>)}
              </Select>
            </div>
          )}
        </div>

        {view === "shelf" && (shown.length === 0 ? (
          <div className="nxsk-empty">
            <b>{rows.length === 0 ? "ยังไม่มีรายการในคลัง" : "ไม่พบรายการตามที่ค้นหา"}</b>
            {rows.length === 0 ? "กดเพิ่มรายการเพื่อเริ่มคุมของชิ้นแรก" : "ลองพิมพ์คำอื่น เปลี่ยนตัวกรอง หรือกดเพิ่มรายการถ้าเป็นของใหม่"}
          </div>
        ) : (
          <>
            <div className="nxsk-shelf grouped">
              {pageGroups.map((g) => {
                if (g.rows.length === 1) return <div key={g.key} className="nxsk-unit">{shelfCard(g.rows[0], false)}</div>;
                const sum = stockGroupSummary(g.rows.map((r) => ({ ...r, categoryName: r.groupName })));
                return (
                  <section key={g.key} className="nxsk-unit nxsk-grp" aria-label={g.rows[0].name}>
                    <div className="nxsk-gh">
                      <h3>{g.rows[0].name}{sum.categoryName && <small>{sum.categoryName}</small>}</h3>
                      <span>{g.rows.length} ยี่ห้อ/รุ่น{sum.total != null && <> · รวม <b>{sum.total.toLocaleString()}</b> {sum.unit}</>}</span>
                    </div>
                    {g.rows.map((r) => shelfCard(r, sum.categoryName != null))}
                  </section>
                );
              })}
            </div>
            {pickedRows.length > 0 && (
              <div className="nxsk-sel" role="region" aria-label="รายการที่เลือก">
                <span>เลือกไว้ <b>{pickedRows.length.toLocaleString()}</b> รายการ</span>
                <div>
                  <button type="button" className="nxsk-btn sm" onClick={() => exportPr(prRowsOf(pickedRows))}>ส่งออกใบขอซื้อ</button>
                  <button type="button" className="nxsk-btn sm" onClick={() => exportStock(pickedRows)}>ส่งออก Excel</button>
                  <button type="button" className="nxsk-btn sm" onClick={() => setPicked(new Set())}>ยกเลิกการเลือก</button>
                </div>
              </div>
            )}
            {pages > 1 && (
              <div className="nxsk-pager">
                <span>กลุ่มที่ {((current - 1) * PER_PAGE + 1).toLocaleString()}–{Math.min(current * PER_PAGE, groups.length).toLocaleString()} จาก {groups.length.toLocaleString()} ({shown.length.toLocaleString()} รายการ)</span>
                <div>
                  <button type="button" className="nxsk-btn sm" disabled={current === 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
                  <button type="button" className="nxsk-btn sm" disabled={current === pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
                </div>
              </div>
            )}
          </>
        ))}

        {view === "order" && (reorder.rows.length === 0 && reorder.unlinked.length === 0 ? (
          <div className="nxsk-empty"><b>ไม่มีอะไรต้องสั่ง</b>คลังพอและไม่มีคำขอรอของ</div>
        ) : (
          <section className="nx-card nxsk-order">
            <div className="nxsk-oh"><h2>ต้องสั่งรอบนี้</h2><span>ควรสั่ง = เติมให้ถึงเป้า (2 เท่าของจุดสั่งซื้อ) + ที่มีคนรอ</span></div>
            {reorder.rows.map((r) => {
              const on = r.suggested > 0 && !skipped.has(r.stockItemId);
              const lv = REASON_LEVEL[r.reason];
              return (
                <div key={r.stockItemId} className="nxsk-orow">
                  <label className="nxsk-chk">
                    <input type="checkbox" checked={on} disabled={r.suggested <= 0} aria-label={`เลือกสั่ง ${r.name}`}
                      onChange={(e) => setSkipped((cur) => { const n = new Set(cur); if (e.target.checked) n.delete(r.stockItemId); else n.add(r.stockItemId); return n; })} />
                  </label>
                  <div className="nxsk-nm"><Link href={`/stock/${r.stockItemId}`}>{r.name}</Link>{r.detail && <span>{r.detail}</span>}</div>
                  <div className="why">
                    <span className={`nxsk-st ${lv === "info" ? "none" : lv}`}>{REASON_LABEL[r.reason]}</span> · เหลือ {r.onHand.toLocaleString()} {r.unit}
                    {r.reorderLevel > 0 ? ` จุดสั่งซื้อ ${r.reorderLevel.toLocaleString()}` : ""}
                    {r.waitingQty > 0 ? ` · คำขอรอ ${r.waitingQty.toLocaleString()} ${r.unit} (${r.waitingRequests.map((w) => w.requestNo).join(", ")})` : ""}
                  </div>
                  <div className="q">{r.suggested > 0 ? <><b>{r.suggested.toLocaleString()}</b> {r.unit}<small>ควรสั่ง</small></> : <small>ยังไม่ได้ตั้งจุดสั่งซื้อ จึงคิดยอดให้ไม่ได้</small>}</div>
                  <div className="p">
                    {r.suggested > 0 && priceOf(r) != null
                      ? <>{formatCurrency(r.suggested * priceOf(r)!)}<small>{formatCurrency(priceOf(r)!)} / {r.unit}{r.lastVendor ? ` · ${r.lastVendor}` : ""}</small></>
                      : <small>{r.lastVendor ?? "ยังไม่มีราคา"}</small>}
                  </div>
                  <button type="button" className="nxsk-btn sm" aria-label={`รับเข้า ${r.name}`} onClick={() => setReceiving(r)}><ArrowDown aria-hidden="true" />รับ</button>
                </div>
              );
            })}
            {reorder.rows.length > 0 && (
              <div className="nxsk-ofoot">
                <span>เลือก <b>{orderPicked.length.toLocaleString()}</b> รายการ · ประมาณ <b>{formatCurrency(orderSum)}</b> จากราคาล่าสุดของรายการ</span>
                <button type="button" className="nxsk-btn" disabled={orderPicked.length === 0} onClick={() => exportPr(orderPicked)}>ส่งออกใบขอซื้อ (Excel)</button>
              </div>
            )}
            {reorder.unlinked.length > 0 && (
              <>
                <p className="nxsk-sub"><b>ของที่ยังไม่มีในทะเบียนคลัง {reorder.unlinked.length.toLocaleString()} รายการ</b> — คำขอพิมพ์เป็นข้อความ จึงรวมยอดกับรายการข้างบนไม่ได้</p>
                <ul className="nxsk-unl">
                  {reorder.unlinked.map((u, i) => (
                    <li key={`${u.requestNo}-${i}`}>
                      <span>{u.itemDescription} ×{u.qty.toLocaleString()}</span>
                      <span className="nxsk-cnt">{u.reporterName} · <Link href={`/procurement/${u.requestNo}`}>{u.requestNo}</Link></span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        ))}

        {view === "moves" && (
          <section className="nx-card nxsk-ledger">
            <div className="nxsk-oh"><h2>รับ-จ่ายล่าสุด</h2><Link className="nxsk-back" href="/movements">ดูประวัติทั้งหมด<ArrowRight aria-hidden="true" /></Link></div>
            {moves.length === 0 ? (
              <div style={{ padding: "0 18px 16px" }}><div className="nxsk-empty"><b>ยังไม่มีการรับหรือจ่าย</b>รับของเข้าหรือจ่ายออกแล้วรายการจะขึ้นที่นี่</div></div>
            ) : (
              <table className="nxsk-tbl">
                <thead><tr><th>วันที่</th><th>รายการ</th><th>ใคร / ไปไหน</th><th className="num">รับ</th><th className="num">จ่าย</th><th><span className="nx-sr">เพิ่มเติม</span></th></tr></thead>
                <tbody>
                  {moves.map((m) => {
                    const plus = m.type === "receive" || m.type === "return" || m.type === "cancel";
                    const voided = m.type === "issue_cancelled";
                    const adjust = m.type === "adjust";
                    const n = Math.abs(m.quantity).toLocaleString();
                    return (
                      <tr key={m.id}>
                        <td className="c2 mu">{m.date}</td>
                        <td className="c2"><Link href={`/stock/${m.itemId}`} style={{ color: "inherit" }}>{m.itemName}</Link></td>
                        <td className="c2 mu">{[adjust ? `ปรับยอดเป็น ${m.balanceAfter.toLocaleString()} ${m.unit}` : MOVE_LABEL[m.type], m.detail].filter(Boolean).join(" · ")}</td>
                        <td className="num in" data-l="รับ">{plus ? `+${n} ${m.unit}` : ""}</td>
                        <td className="num out" data-l="จ่าย" style={voided ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{plus || adjust ? "" : `−${n} ${m.unit}`}</td>
                        <td className="act">
                          {m.type === "issue" && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button type="button" className="nxsk-btn ic" aria-label={`เพิ่มเติม ${m.itemName}`}><MoreHorizontal aria-hidden="true" /></button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => { void cancelIssue(m); }}>ยกเลิกรายการเบิกนี้ (คืนยอดเข้าคลัง)</DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>

      <StockImageDialog target={imageFor} onClose={() => setImageFor(null)} />
      {receiving && (
        <ReceiveStockDialog
          open onOpenChange={(o) => { if (!o) setReceiving(null); }}
          stockItemId={receiving.stockItemId} unit={receiving.unit} onHand={receiving.onHand} vendorNames={vendorNames} info={{ name: receiving.name, detail: receiving.detail, reorderLevel: receiving.reorderLevel }}
          onSuccess={() => setReceiving(null)}
        />
      )}
    </div>
  );
}
