"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ScanLine } from "lucide-react";
import { confirmCountLine, recordCount, type CountSessionItemRow } from "@/lib/actions/stock-count";
import { sheetStatus, validateCountedQty, type SheetStatus } from "@/lib/actions/stock-count.pure";
import { formatDateTime } from "@/lib/utils";
import { CountHistoryButton } from "./count-history-button";
import { CloseCountSessionButton } from "./close-count-session-button";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import "./nx-stock-count.css";

/**
 * ใบนับของรอบ /stock/count/[sessionId] (ธีม nx) — แบบ A docs/mockups/stock-count-nx-minimal.html
 * แถบสถานะ 5 ช่องกดกรอง · ใบนับ: ค้นหา เรียงจากหัวคอลัมน์ กรอกจำนวนในแถว (recordCount method "list") ยืนยันปรับยอด ดูประวัตินับซ้ำ
 * สถานะของแถวมาจาก sheetStatus() ที่เดียวกับแถบสรุป · รอบที่ปิดแล้วดูได้อย่างเดียว
 */
type Row = { item: CountSessionItemRow; status: SheetStatus; diff: number | null };
type SortKey = "name" | "sys" | "cnt" | "diff" | "st";
type Filter = SheetStatus | "all";

const STATUS: Record<SheetStatus, { label: string; tone: string }> = {
  none: { label: "ยังไม่นับ", tone: "none" }, match: { label: "ตรง รอยืนยัน", tone: "ok" },
  diff: { label: "มีส่วนต่าง รอยืนยัน", tone: "low" }, done: { label: "ยืนยันแล้ว", tone: "ok" },
};
const STATUS_ORDER: SheetStatus[] = ["none", "diff", "match", "done"];
const SORT_OPTIONS = [
  { value: "name:1", label: "ชื่อ ก→ฮ" }, { value: "st:1", label: "ยังไม่นับก่อน" }, { value: "diff:1", label: "ขาดมากสุดก่อน" },
  { value: "diff:-1", label: "เกินมากสุดก่อน" }, { value: "sys:-1", label: "ยอดระบบมากสุดก่อน" },
];
const SORT_VALUE: Record<SortKey, (r: Row) => string | number> = {
  name: (r) => r.item.name, sys: (r) => r.item.latestLine?.systemOnHand ?? r.item.systemOnHand, cnt: (r) => r.item.latestLine?.countedQty ?? -1,
  diff: (r) => r.diff ?? Number.NEGATIVE_INFINITY, st: (r) => STATUS_ORDER.indexOf(r.status),
};

export function StockCountSheetNx({ sessionId, categoryName, open, openedLabel, closedLabel, openedBy, items }: {
  sessionId: number; categoryName: string; open: boolean;
  openedLabel: string; closedLabel: string | null; openedBy: string | null;
  items: CountSessionItemRow[];
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [dir, setDir] = useState<1 | -1>(1);
  const [editing, setEditing] = useState<number | null>(null);
  const [qty, setQty] = useState("");
  const [qtyError, setQtyError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const all: Row[] = useMemo(() => items.map((item) => {
    const l = item.latestLine;
    return { item, status: sheetStatus(l), diff: l ? l.countedQty - l.systemOnHand : null };
  }), [items]);
  const count = (s: SheetStatus) => all.filter((r) => r.status === s).length;
  const counted = all.length - count("none");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all
      .filter((r) => (filter === "all" || r.status === filter) && (!q || `${r.item.name} ${r.item.location ?? ""}`.toLowerCase().includes(q)))
      .sort((a, b) => {
        const x = SORT_VALUE[sortKey](a), y = SORT_VALUE[sortKey](b);
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th");
        return c * dir || a.item.name.localeCompare(b.item.name, "th");
      });
  }, [all, filter, query, sortKey, dir]);

  const toggle = (k: SortKey) => { if (k === sortKey) setDir(dir === 1 ? -1 : 1); else { setSortKey(k); setDir(k === "name" || k === "st" ? 1 : -1); } };
  const th = (k: SortKey, label: string, className?: string) => (
    <th className={className} aria-sort={sortKey === k ? (dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => toggle(k)} title={`เรียงตาม${label}`}>{label}</button>
    </th>
  );
  const cell = (k: Filter, label: string, color: string, n: number, sub: string) => (
    <button type="button" aria-pressed={filter === k} onClick={() => setFilter(filter === k ? "all" : k)} style={{ "--c": color } as CSSProperties}>
      <span className="l">{label}</span><span className="v">{n.toLocaleString()}<small>รายการ</small></span><span className="s">{sub}</span>
    </button>
  );

  function startEdit(r: Row) {
    setEditing(r.item.stockItemId);
    setQty(String(r.item.latestLine?.countedQty ?? r.item.systemOnHand));
    setQtyError(null);
  }
  async function saveCount(r: Row) {
    const n = Number(qty);
    const err = qty.trim() === "" ? "กรอกจำนวนที่นับได้" : validateCountedQty(n);
    if (err) { setQtyError(err); return; }
    setBusy(r.item.stockItemId);
    const res = await recordCount({ sessionId, stockItemId: r.item.stockItemId, countedQty: n, method: "list" });
    setBusy(null);
    if (!res.ok) { setQtyError(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    const diff = n - r.item.systemOnHand;
    toast.success(diff === 0 ? `นับแล้ว: ${r.item.name} ตรงระบบ` : `นับแล้ว: ${r.item.name} ต่างจากระบบ ${diff > 0 ? "+" : ""}${diff}`);
    setEditing(null);
    start(() => router.refresh());
  }
  async function confirmRow(r: Row) {
    if (!r.item.latestLine) return;
    setBusy(r.item.stockItemId);
    const res = await confirmCountLine({ lineId: r.item.latestLine.id });
    setBusy(null);
    if (!res.ok) { toast.error(res.error ?? "ยืนยันไม่สำเร็จ"); return; }
    toast.success(r.status === "diff" ? "ยืนยันปรับยอดแล้ว" : "ยืนยันแล้ว");
    start(() => router.refresh());
  }

  return (
    <div className="nxsk nxct">
      <div className="nxsk-page nx-enter">
        <header className="nxsk-head">
          <div>
            <Link className="nxsk-back" href="/stock/count"><ArrowLeft aria-hidden="true" />รอบนับทั้งหมด</Link>
            <h1>{categoryName}</h1>
            <p><span className={`nxsk-st ${open ? "low" : "none"}`}>{open ? "กำลังนับ" : "ปิดรอบแล้ว"}</span> · รอบที่ {sessionId} · เปิดเมื่อ {openedLabel}{openedBy ? ` โดย ${openedBy}` : ""}{closedLabel ? ` · ปิดเมื่อ ${closedLabel}` : ""}</p>
          </div>
          {open && (
            <div className="nxsk-acts">
              <CloseCountSessionButton sessionId={sessionId} uncountedCount={count("none")} triggerClassName="nxsk-btn" />
              <Link className="nxsk-btn solid" href={`/stock/count/${sessionId}/entry`}><ScanLine aria-hidden="true" />{counted ? "นับต่อ" : "เริ่มนับ"}</Link>
            </div>
          )}
        </header>
        {!open && <div className="nxct-closed">รอบนี้ปิดแล้ว ดูผลได้อย่างเดียว นับเพิ่มหรือยืนยันปรับยอดไม่ได้</div>}

        <div className="nx-card nxct-strip nx-still" role="group" aria-label="กรองใบนับตามสถานะ">
          {cell("all", "ทั้งหมดในกลุ่ม", "var(--nx-soft)", all.length, `นับแล้ว ${counted} · เหลือ ${count("none")}`)}
          {cell("none", "ยังไม่นับ", "var(--nx-muted)", count("none"), count("none") ? "ต้องเดินนับ" : "นับครบแล้ว")}
          {cell("match", "ตรง รอยืนยัน", "var(--nx-ok)", count("match"), "ยอดนับเท่ายอดระบบ")}
          {cell("diff", "มีส่วนต่าง รอยืนยัน", "var(--nx-warn)", count("diff"), "ยืนยันแล้วจะปรับยอดคลัง")}
          {cell("done", "ยืนยันแล้ว", "var(--nx-info)", count("done"), "ปรับยอดเรียบร้อย")}
        </div>

        <div className="nxct-box nx-still">
          <div className="nxct-bh">
            <h2>ใบนับ<span>{rows.length.toLocaleString()} รายการ</span></h2>
            <div className="nxct-tools">
              <input type="search" className="nxsk-in" placeholder="ค้นหารายการ ที่เก็บ" aria-label="ค้นหารายการในใบนับ" value={query} onChange={(e) => setQuery(e.target.value)} />
              <Select className="nxct-sortsel" aria-label="เรียงตาม" value={`${sortKey}:${dir}`} onChange={(e) => { const [k, d] = e.target.value.split(":"); setSortKey(k as SortKey); setDir(d === "1" ? 1 : -1); }}>
                {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </div>
          </div>
          {rows.length === 0 ? (
            <div style={{ padding: "0 18px 18px" }}>
              <div className="nxsk-empty">
                <b>{all.length === 0 ? "กลุ่มนี้ยังไม่มีรายการในคลัง" : query.trim() ? "ไม่พบรายการที่ตรงกับคำค้น" : "ไม่มีรายการในสถานะนี้"}</b>
                {all.length === 0 ? "เพิ่มรายการเข้ากลุ่มนี้ที่หน้าคลัง แล้วรายการจะขึ้นในใบนับเอง" : query.trim() ? "ลองพิมพ์คำอื่น" : "กดช่อง “ทั้งหมดในกลุ่ม” เพื่อดูทุกรายการ"}
              </div>
            </div>
          ) : (
            <table className="nxct-tbl">
              <thead><tr>{th("name", "รายการ")}{th("sys", "ยอดระบบ", "num")}{th("cnt", "นับได้", "num")}{th("diff", "ส่วนต่าง", "num")}{th("st", "สถานะ")}<th><span className="nx-sr">การกระทำ</span></th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const { item } = r, l = item.latestLine, id = item.stockItemId, waiting = busy === id;
                  return (
                    <tr key={id}>
                      <td className="nm">
                        <Link href={`/stock/${id}`}>
                          <b title={item.name}>{item.name}</b>
                          <small>{item.location ?? "ยังไม่ระบุที่เก็บ"}{l ? ` · นับเมื่อ ${formatDateTime(l.countedAt)}` : ""}</small>
                        </Link>
                      </td>
                      <td className="num" data-l="ยอดระบบ">{(l?.systemOnHand ?? item.systemOnHand).toLocaleString()}<span className="u">{item.unit}</span></td>
                      <td className="num" data-l="นับได้">{l && <><b style={{ fontWeight: 600 }}>{l.countedQty.toLocaleString()}</b><span className="u">{item.unit}</span></>}</td>
                      <td className="num" data-l="ส่วนต่าง">
                        {r.diff == null ? null : r.diff === 0
                          ? <span className="nxct-diff zero">ตรง</span>
                          : <span className={`nxct-diff ${r.diff > 0 ? "plus" : "minus"}`}>{r.diff > 0 ? "เกิน +" : "ขาด −"}{Math.abs(r.diff).toLocaleString()}</span>}
                      </td>
                      <td>
                        <span className={`nxsk-st ${STATUS[r.status].tone}`} title={r.status === "done" && l?.confirmedByEmail ? `ผู้ตรวจ: ${l.confirmedByEmail}` : undefined}>{STATUS[r.status].label}</span>
                      </td>
                      <td className="act">
                        {open && editing === id ? (
                          <>
                            <span className="nxct-qty">
                              <input type="text" inputMode="numeric" autoFocus aria-label={`จำนวนที่นับได้ของ ${item.name}`} aria-invalid={qtyError ? true : undefined} value={qty}
                                onChange={(e) => { setQty(e.target.value); setQtyError(null); }}
                                onKeyDown={(e) => { if (e.key === "Enter") void saveCount(r); if (e.key === "Escape") setEditing(null); }} />
                              <button type="button" className="nxsk-btn sm solid" disabled={waiting} onClick={() => saveCount(r)}>{waiting ? "กำลังบันทึก…" : "บันทึก"}</button>
                              <button type="button" className="nxsk-btn sm" disabled={waiting} onClick={() => setEditing(null)}>ยกเลิก</button>
                            </span>
                            {qtyError && <p className="nxct-err" role="alert">{qtyError}</p>}
                          </>
                        ) : (
                          <>
                            <CountHistoryButton item={item} triggerClassName="nxsk-btn sm" />
                            {open && r.status === "none" && <button type="button" className="nxsk-btn sm" onClick={() => startEdit(r)}>กรอกจำนวน</button>}
                            {open && (r.status === "match" || r.status === "diff") && (
                              <>
                                <button type="button" className="nxsk-btn sm" onClick={() => startEdit(r)}>นับใหม่</button>
                                <button type="button" className="nxsk-btn sm solid" disabled={waiting} onClick={() => confirmRow(r)}>{waiting ? "กำลังยืนยัน…" : r.status === "diff" ? "ยืนยันปรับยอด" : "ยืนยัน"}</button>
                              </>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <p className="nxct-note">ยอดระบบของรายการที่นับแล้วคือยอด ณ ตอนนับ · ตอนกดยืนยัน ระบบเทียบกับยอดคลังล่าสุดอีกครั้งก่อนปรับ · สินค้าที่เพิ่มเข้ากลุ่มระหว่างรอบจะขึ้นในใบนับเอง</p>
      </div>
    </div>
  );
}
