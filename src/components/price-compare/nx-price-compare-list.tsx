"use client";

import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { deletePriceComparison } from "@/lib/actions/price-compare";
import { formatMoney2 } from "@/lib/price-compare/price-compare.pure";
import type { PriceLadder } from "@/lib/price-compare/price-compare-view.pure";
import type { PcListItem } from "@/lib/price-compare-query";
import { formatDate } from "@/lib/utils";
import { CopySheetDialog } from "./copy-sheet-dialog";
import { Pop } from "./nx-pc-bits";
import { SheetFormDialog } from "./sheet-form-dialog";
import "@/styles/nx-theme.css";
import "./nx-price-compare.css";

/**
 * รายการใบเปรียบเทียบราคา แบบ A "โต๊ะเทียบราคา" (docs/mockups/price-compare-nx-minimal.html)
 * ช่องค้นหา + ตัวกรองสถานะ + ปุ่มสร้าง → ตารางใบ (จอแคบเป็นบัตร) กดทั้งแถวเพื่อเปิดใบ
 * คอลัมน์ "ร้านที่เทียบ" = ทุกร้านในใบ · "ช่วงราคา" = จุดบนเส้นต่อร้านที่มียอดครบ (คำนวณฝั่ง server ด้วยสูตรเดียวกับหน้าใบ)
 * ยอดสุทธิมีเฉพาะใบที่เลือกผู้ชนะแล้ว (ใบร่างยังไม่มียอดที่ยึดถือ)
 */

const PAGE_SIZE = 20;
const COLS_KEY = "nxpc-cols";
type Status = PcListItem["status"];
export type PcListFilter = "all" | Status;
type SortState = { key: string; dir: 1 | -1 };

const STATUS_LABEL: Record<Status, string> = { draft: "ร่าง", selected: "เลือกผู้ชนะแล้ว" };
const FILTERS: [PcListFilter, string][] = [["all", "ทั้งหมด"], ["draft", STATUS_LABEL.draft], ["selected", STATUS_LABEL.selected]];
const baht0 = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

interface Col {
  key: string;
  label: string;
  /** ปิดเป็นค่าเริ่มต้น เปิดได้จากเมนูคอลัมน์ */
  optional?: boolean;
  cls?: string;
  sortValue?: (r: PcListItem) => string | number;
  /** ช่องที่ไม่มีข้อมูล — ซ่อนในมุมมองบัตรของจอแคบ */
  isNil?: (r: PcListItem) => boolean;
  /** ป้ายนำหน้าค่าในมุมมองบัตร (ไม่ใส่ = ไม่มีป้าย) */
  cardLabel?: boolean;
  render: (r: PcListItem) => ReactNode;
}

function Ladder({ ladder }: { ladder: PriceLadder }) {
  return (
    <span className="nxpc-lad">
      <i aria-hidden="true">{ladder.points.map((p, i) => <u key={i} className={p.highlight ? "win" : undefined} style={{ left: `${p.pos}%` }} title={`${p.vendorName} ฿${formatMoney2(p.net)}`} />)}</i>
      <span>{baht0(ladder.min)} ถึง {baht0(ladder.max)} · ต่างกัน {ladder.spreadPct.toFixed(1)}%</span>
    </span>
  );
}

const COLUMNS: Col[] = [
  { key: "no", label: "เลขที่", cls: "mono", sortValue: (r) => r.compareNo, render: (r) => <span translate="no">{r.compareNo}</span> },
  {
    key: "title", label: "เรื่อง", cls: "c-ttl", sortValue: (r) => r.title.toLowerCase(),
    render: (r) => <><span className="ttl">{r.title}</span><small>{r.itemCount} รายการ</small></>,
  },
  { key: "status", label: "สถานะ", render: (r) => <span className={`nxpc-tag${r.status === "selected" ? " ok" : ""}`}>{STATUS_LABEL[r.status]}</span> },
  {
    key: "counts", label: "รายการ / ร้าน", optional: true, cardLabel: true, sortValue: (r) => r.quoteCount,
    render: (r) => <span>{r.itemCount} รายการ · {r.quoteCount} ร้าน</span>,
  },
  {
    key: "shops", label: "ร้านที่เทียบ", cardLabel: true, sortValue: (r) => r.quoteCount, isNil: (r) => r.vendors.length === 0,
    render: (r) => r.vendors.length
      ? <span className="nxpc-shops">{r.vendors.map((v, i) => <span key={i} title={v}>{v}</span>)}</span>
      : <span className="nil">ยังไม่มีร้าน</span>,
  },
  {
    key: "ladder", label: "ช่วงราคา", cardLabel: true, isNil: (r) => !r.ladder && r.quoteCount === 0,
    render: (r) => r.ladder ? <Ladder ladder={r.ladder} />
      : r.quoteCount ? <span className="nil">มียอดครบ {r.rankedCount} จาก {r.quoteCount} ร้าน</span> : <span className="nil">—</span>,
  },
  {
    key: "selected", label: "ร้านที่เลือก", cardLabel: true, sortValue: (r) => (r.selectedVendor ?? "").toLowerCase(), isNil: (r) => !r.selectedVendor,
    render: (r) => r.selectedVendor ? <span>{r.selectedVendor}</span> : <span className="nil">—</span>,
  },
  {
    key: "net", label: "ยอดสุทธิ", cls: "r", cardLabel: true, sortValue: (r) => r.selectedNet ?? -1, isNil: (r) => r.selectedNet == null,
    render: (r) => r.selectedNet != null ? <span>฿{formatMoney2(r.selectedNet)}</span> : <span className="nil">—</span>,
  },
  { key: "by", label: "ผู้จัดทำ", optional: true, cardLabel: true, sortValue: (r) => (r.createdByName ?? "").toLowerCase(), render: (r) => <span>{r.createdByName ?? "-"}</span> },
  { key: "created", label: "สร้างเมื่อ", cls: "mono", cardLabel: true, sortValue: (r) => r.createdAt, render: (r) => <span>{formatDate(r.createdAt)}</span> },
];

export function NxPriceCompareList({ rows, initialQuery, initialFilter }: { rows: PcListItem[]; initialQuery: string; initialFilter: PcListFilter }) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<PcListFilter>(initialFilter);
  const [sort, setSort] = useState<SortState>({ key: "created", dir: -1 });
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const [copying, setCopying] = useState<PcListItem | null>(null);
  const [optional, setOptional] = useState<Set<string>>(() => new Set());

  // คอลัมน์ที่เลือกจำไว้ต่อเครื่อง (อ่านหลัง mount เพื่อไม่ให้ HTML ฝั่ง server กับ client ต่างกัน)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(COLS_KEY);
      if (saved) setOptional(new Set(JSON.parse(saved) as string[]));
    } catch { /* เปิดแบบส่วนตัว/ถูกบล็อก — ใช้ค่าเริ่มต้น */ }
  }, []);
  const toggleCol = (key: string) => setOptional((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    try { localStorage.setItem(COLS_KEY, JSON.stringify([...next])); } catch { /* ไม่จำก็ยังใช้งานได้ */ }
    return next;
  });

  // คำค้นและตัวกรองเก็บใน URL — กดเข้าใบแล้วย้อนกลับมายังอยู่ที่เดิม
  function writeUrl(q: string, f: PcListFilter) {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (f !== "all") params.set("status", f);
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }

  const counts = useMemo(() => ({
    all: rows.length, draft: rows.filter((r) => r.status === "draft").length, selected: rows.filter((r) => r.status === "selected").length,
  }), [rows]);

  const sorted = useMemo(() => {
    const k = norm(query);
    const filtered = rows.filter((r) => (filter === "all" || r.status === filter)
      && (!k || norm(`${r.compareNo} ${r.title} ${r.vendors.join(" ")} ${r.createdByName ?? ""}`).includes(k)));
    const col = COLUMNS.find((c) => c.key === sort.key);
    if (!col?.sortValue) return filtered;
    const value = col.sortValue;
    return [...filtered].sort((a, b) => { const x = value(a), y = value(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, query, filter, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const visible = sorted.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  const shown = COLUMNS.filter((c) => !c.optional || optional.has(c.key));
  const open =(r: PcListItem) => router.push(`/tools/price-compare/${r.compareNo}`);

  async function remove(r: PcListItem) {
    const ok = await confirm({
      title: "ลบใบเปรียบเทียบราคานี้?",
      description: `"${r.title}" (${r.compareNo}) จะถูกย้ายไปถังขยะ กู้คืนได้จากหน้าถังขยะ`,
      confirmLabel: "ลบใบ", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const res = await deletePriceComparison(r.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("ลบใบแล้ว");
      router.refresh();
    });
  }

  async function exportXlsx() {
    const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
    await downloadXlsxSingle("price-comparisons", "export", sorted.map((r) => ({
      "เลขที่": r.compareNo, "เรื่อง": r.title, "สถานะ": STATUS_LABEL[r.status], "จำนวนรายการ": r.itemCount, "จำนวนร้าน": r.quoteCount,
      "ร้านที่เทียบ": r.vendors.join(", "), "ยอดสุทธิต่ำสุด": r.ladder?.min ?? "", "ยอดสุทธิสูงสุด": r.ladder?.max ?? "",
      "ร้านที่เลือก": r.selectedVendor ?? "", "ยอดสุทธิของร้านที่เลือก": r.selectedNet ?? "", "ผู้จัดทำ": r.createdByName ?? "", "สร้างเมื่อ": formatDate(r.createdAt),
    })));
  }

  const createButton = (
    <button type="button" className="nxpc-btn solid" onClick={() => setCreating(true)}><Plus aria-hidden="true" />สร้างใบเปรียบเทียบ</button>
  );

  return (
    <div className="nxpc nx-enter">
      <div className="nxpc-bar">
        <label className="nxpc-find">
          <span className="nx-sr">ค้นหาใบเปรียบเทียบ</span>
          <Search aria-hidden="true" />
          <input type="search" autoComplete="off" placeholder="ค้นหาเลขที่ เรื่อง ชื่อร้าน" value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(0); writeUrl(e.target.value, filter); }} />
        </label>
        <div className="nxpc-flt" role="group" aria-label="กรองสถานะ">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" className="nxpc-fc" aria-pressed={filter === key}
              onClick={() => { setFilter(key); setPage(0); writeUrl(query, key); }}>
              {label} <b>{counts[key]}</b>
            </button>
          ))}
        </div>
        {createButton}
      </div>

      <section className="nxpc-box">
        <div className="nxpc-bh">
          <h2>ใบเปรียบเทียบ<span>{sorted.length} ใบ</span></h2>
          <div className="nxpc-tools">
            <Pop summary="คอลัมน์" summaryClass="nxpc-btn sm">
              {COLUMNS.filter((c) => c.optional).map((c) => (
                <label key={c.key}><input type="checkbox" checked={optional.has(c.key)} onChange={() => toggleCol(c.key)} />{c.label}</label>
              ))}
            </Pop>
            <button type="button" className="nxpc-btn sm" onClick={exportXlsx} disabled={!sorted.length}>ส่งออก Excel</button>
          </div>
        </div>

        {!rows.length ? (
          <div className="nxpc-empty">
            <b>ยังไม่มีใบเปรียบเทียบราคา</b>
            <p>สร้างใบ ใส่รายการที่จะซื้อ แล้วเพิ่มใบเสนอราคาของแต่ละร้าน ระบบคิด VAT ให้คะแนนถ่วงน้ำหนัก จัดอันดับ และพิมพ์เป็น PDF แนบผู้บริหารได้</p>
          </div>
        ) : !sorted.length ? (
          <div className="nxpc-empty">
            <b>ไม่พบใบที่ตรงกับตัวกรอง</b>
            <p>ลองพิมพ์คำอื่น หรือล้างตัวกรองเพื่อดูทั้งหมด</p>
            <button type="button" className="nxpc-btn sm" onClick={() => { setQuery(""); setFilter("all"); setPage(0); writeUrl("", "all"); }}>ล้างตัวกรอง</button>
          </div>
        ) : (
          <table className="nxpc-tbl">
            <thead>
              <tr>
                {shown.map((c) => (
                  <th key={c.key} className={c.cls === "r" ? "r" : undefined} aria-sort={sort.key === c.key && c.sortValue ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                    {c.sortValue
                      ? <button type="button" onClick={() => { setSort((s) => ({ key: c.key, dir: s.key === c.key ? (s.dir > 0 ? -1 : 1) : 1 })); setPage(0); }}>{c.label}</button>
                      : c.label}
                  </th>
                ))}
                <th className="act"><span className="nx-sr">ตัวเลือก</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} tabIndex={0} aria-label={`เปิดใบ ${r.compareNo} ${r.title}`} onClick={() => open(r)}
                  onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(r); } }}>
                  {shown.map((c) => (
                    <td key={c.key} className={[c.cls, c.isNil?.(r) ? "is-nil" : ""].filter(Boolean).join(" ") || undefined} data-l={c.cardLabel ? c.label : undefined}>
                      {/* คอลัมน์ "รายการ / ร้าน" เปิดอยู่ = ไม่บอกจำนวนรายการซ้ำใต้ชื่อเรื่อง */}
                      {c.key === "title" && optional.has("counts") ?<span className="ttl">{r.title}</span> : c.render(r)}
                    </td>
                  ))}
                  <td className="act">
                    <Pop summary="⋯" summaryClass="nxpc-more" label={`ตัวเลือกของ ${r.compareNo}`}>
                      <Link href={`/tools/price-compare/${r.compareNo}`}>เปิดใบ</Link>
                      <button type="button" onClick={() => setCopying(r)}>คัดลอกเป็นใบใหม่</button>
                      <Link href={`/tools/price-compare/${r.compareNo}/print`}>{r.status === "selected" ? "ใบเปรียบเทียบ PDF" : "ตัวอย่าง PDF (ฉบับร่าง)"}</Link>
                      <button type="button" className="danger" disabled={pending} onClick={() => remove(r)}>ลบใบ</button>
                    </Pop>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {sorted.length > PAGE_SIZE && (
          <div className="nxpc-pg">
            <span>{cur * PAGE_SIZE + 1}–{Math.min(sorted.length, cur * PAGE_SIZE + PAGE_SIZE)} จาก {sorted.length}</span>
            <div>
              <button type="button" className="nxpc-btn sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
              <button type="button" className="nxpc-btn sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</button>
            </div>
          </div>
        )}
      </section>

      {creating && <SheetFormDialog onClose={() => setCreating(false)} />}
      {copying && <CopySheetDialog source={{ id: copying.id, compareNo: copying.compareNo, title: copying.title, itemCount: copying.itemCount, quoteCount: copying.quoteCount }} onClose={() => setCopying(null)} />}
      {confirmDialog}
    </div>
  );
}
