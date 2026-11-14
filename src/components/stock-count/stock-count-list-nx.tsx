"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { OpenCountSessionDialog } from "./open-count-session-dialog";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import "./nx-stock-count.css";

/**
 * รอบนับสต็อก /stock/count (ธีม nx) — แบบ A docs/mockups/stock-count-nx-minimal.html
 * การ์ดกลุ่มของคลัง (นับล่าสุดเมื่อไร + เปิดรอบของกลุ่มนั้น) และตารางรอบ: กรองสถานะ ค้นหา เรียงจากหัวคอลัมน์ (จอแคบใช้ตัวเลือก)
 * วันที่ server จัดรูปตามเวลาไทยมาแล้ว · ความคืบหน้ามาจาก listCountSessions (sessionProgress)
 */
export type CountCategoryCard = { id: number; name: string; items: number; openSessionId: number | null; openedLabel: string | null; lastClosedLabel: string | null };
export type CountSessionView = {
  id: number; categoryName: string; open: boolean;
  openedLabel: string; closedLabel: string | null; openedBy: string | null;
  /** ลำดับเวลาเปิดรอบ — มาก = ใหม่กว่า */
  order: number;
  total: number; counted: number; variance: number;
};

type SortKey = "cat" | "opened" | "prog" | "var";
const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "opened:-1", label: "เปิดล่าสุดก่อน" }, { value: "opened:1", label: "เปิดเก่าสุดก่อน" },
  { value: "cat:1", label: "กลุ่ม ก→ฮ" }, { value: "prog:1", label: "นับได้น้อยสุดก่อน" }, { value: "var:-1", label: "ส่วนต่างมากสุดก่อน" },
];
const ratio = (s: CountSessionView) => (s.total ? s.counted / s.total : 0);

export function StockCountListNx({ categories, allCategories, sessions }: {
  /** กลุ่มที่มีของให้นับ */
  categories: CountCategoryCard[];
  /** ตัวเลือกของหน้าต่างเปิดรอบ (ทุกกลุ่ม เหมือนเดิม) */
  allCategories: { id: number; nameTh: string }[];
  sessions: CountSessionView[];
}) {
  const router = useRouter();
  const [status, setStatus] = useState<"all" | "open" | "closed">("all");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("opened");
  const [dir, setDir] = useState<1 | -1>(-1);
  const openCount = sessions.filter((s) => s.open).length;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions
      .filter((s) => (status === "all" || (status === "open") === s.open) && (!q || `${s.categoryName} ${s.openedBy ?? ""} ${s.openedLabel}`.toLowerCase().includes(q)))
      .sort((a, b) => (sortKey === "cat" ? a.categoryName.localeCompare(b.categoryName, "th") : sortKey === "opened" ? a.order - b.order : sortKey === "prog" ? ratio(a) - ratio(b) : a.variance - b.variance) * dir || b.order - a.order);
  }, [sessions, status, query, sortKey, dir]);

  const toggle = (k: SortKey) => { if (k === sortKey) setDir(dir === 1 ? -1 : 1); else { setSortKey(k); setDir(k === "cat" ? 1 : -1); } };
  const th = (k: SortKey, label: string, className?: string) => (
    <th className={className} aria-sort={sortKey === k ? (dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => toggle(k)} title={`เรียงตาม${label}`}>{label}</button>
    </th>
  );

  return (
    <div className="nxsk nxct">
      <div className="nxsk-page nx-enter">
        <header className="nxsk-head">
          <div><h1>นับสต็อกเป็นรอบ</h1><p>เปิดรอบตามกลุ่ม เดินนับ แล้วยืนยันปรับยอดทีละรายการที่ไม่ตรง</p></div>
          <div className="nxsk-acts"><OpenCountSessionDialog categories={allCategories} triggerClassName="nxsk-btn solid" /></div>
        </header>

        {categories.length > 0 && (
          <>
            <div className="nxct-sec"><h2>กลุ่มของคลัง</h2><span>{categories.length} กลุ่ม · นับได้ทีละกลุ่มต่อรอบ</span></div>
            <div className="nxct-cats">
              {categories.map((c) => (
                <div key={c.id} className={c.openSessionId ? "nxct-cat live" : "nxct-cat"}>
                  <b title={c.name}>{c.name}</b>
                  <small>{c.items.toLocaleString()} รายการ · {c.openSessionId ? `กำลังนับ เปิดเมื่อ ${c.openedLabel}` : c.lastClosedLabel ? `นับล่าสุด ${c.lastClosedLabel}` : "ยังไม่เคยนับ"}</small>
                  {c.openSessionId
                    ? <Link className="nxsk-btn sm" href={`/stock/count/${c.openSessionId}`}>ไปที่รอบ</Link>
                    : <OpenCountSessionDialog categories={allCategories} presetCategoryId={c.id} triggerClassName="nxsk-btn sm" triggerLabel="เปิดรอบ" hideIcon />}
                </div>
              ))}
            </div>
          </>
        )}

        <div className="nxct-box nx-still">
          <div className="nxct-bh">
            <h2>รอบนับ<span>{rows.length.toLocaleString()} รอบ</span></h2>
            <div className="nxct-tools">
              <div className="nx-seg" role="group" aria-label="สถานะของรอบ">
                <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")}>ทั้งหมด {sessions.length}</button>
                <button type="button" aria-pressed={status === "open"} onClick={() => setStatus("open")}>กำลังนับ {openCount}</button>
                <button type="button" aria-pressed={status === "closed"} onClick={() => setStatus("closed")}>ปิดแล้ว {sessions.length - openCount}</button>
              </div>
              <input type="search" className="nxsk-in" placeholder="ค้นหากลุ่ม ผู้เปิดรอบ" aria-label="ค้นหารอบนับ" value={query} onChange={(e) => setQuery(e.target.value)} />
              <Select className="nxct-sortsel" aria-label="เรียงตาม" value={`${sortKey}:${dir}`} onChange={(e) => { const [k, d] = e.target.value.split(":"); setSortKey(k as SortKey); setDir(d === "1" ? 1 : -1); }}>
                {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </div>
          </div>
          {rows.length === 0 ? (
            <div style={{ padding: "0 18px 18px" }}>
              <div className="nxsk-empty">
                <b>{sessions.length ? "ไม่มีรอบที่ตรงกับตัวกรอง" : "ยังไม่เคยเปิดรอบนับสต็อก"}</b>
                {sessions.length ? "ลองล้างคำค้นหรือเลือกทั้งหมด" : "เลือกกลุ่มด้านบนแล้วกด “เปิดรอบ” เพื่อเริ่มนับรอบแรก"}
              </div>
            </div>
          ) : (
            <table className="nxct-tbl">
              <thead><tr>{th("cat", "กลุ่ม")}{th("opened", "เปิดเมื่อ")}{th("prog", "ความคืบหน้า")}{th("var", "มีส่วนต่าง", "num")}<th>สถานะ</th><th><span className="nx-sr">เปิดรอบ</span></th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="row-link" onClick={() => router.push(`/stock/count/${s.id}`)}>
                    <td className="nm"><Link href={`/stock/count/${s.id}`} onClick={(e) => e.stopPropagation()}><b>{s.categoryName}</b><small>รอบที่ {s.id}{s.openedBy ? ` · ${s.openedBy}` : ""}</small></Link></td>
                    <td data-l="เปิดเมื่อ">{s.openedLabel}{s.closedLabel && <span className="nxct-mu"> · ปิด {s.closedLabel}</span>}</td>
                    <td><div className="nxct-prog"><i style={{ "--p": `${ratio(s) * 100}%` } as CSSProperties} /><span>นับแล้ว {s.counted.toLocaleString()} จาก {s.total.toLocaleString()} รายการ</span></div></td>
                    <td className="num" data-l="มีส่วนต่าง">{s.variance ? <span className="nxct-diff minus">{s.variance.toLocaleString()}</span> : <span className="nxct-mu">0</span>}<span className="u">รายการ</span></td>
                    <td><span className={`nxsk-st ${s.open ? "low" : "none"}`}>{s.open ? "กำลังนับ" : "ปิดรอบแล้ว"}</span></td>
                    <td className="act"><Link className="nxsk-btn sm" href={`/stock/count/${s.id}`} onClick={(e) => e.stopPropagation()}>{s.open ? "เปิดใบนับ" : "ดูผล"}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
