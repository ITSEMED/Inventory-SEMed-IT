"use client";

import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown, Download, X } from "lucide-react";
import { toast } from "sonner";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { BATCH_MIN, MOVE_KINDS, MOVE_RANGES, chartBuckets, groupBatches, type MoveKind, type MoveSource, type MoveUnit } from "@/lib/movements/movement-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/stock/nx-stock-report.css";
import "./nx-movements.css";

/**
 * ประวัติเบิก-จ่าย /movements (ธีม nx) — แบบที่ผู้ใช้เลือก: B "เส้นเวลา" docs/mockups/movements-nx-minimal-b.html
 * กราฟแท่งรายวัน (กดแท่ง = ดูวันนั้น · คำอธิบายสี = กรองชนิด) → ตารางแบ่งหัวตามวัน รายการที่ทำเป็นชุดพับเป็นแถวเดียว
 * ช่วงเวลาอยู่ใน query ของ URL และดึงจากฐานข้อมูลตามช่วงนั้น (app/(main)/movements/page.tsx) — ตัวกรองที่เหลือกรองในหน้า
 * วันที่และเวลาทุกค่า server จัดตามเวลาไทยมาแล้ว (day = yyyy-mm-dd, time = HH:mm) ไฟล์นี้ไม่อ่านเวลาปัจจุบัน
 */
export type MoveRef = { label: string; href: string | null };
/** ช่องเพิ่มเติมในแผงที่กดขยาย (ผู้เบิก แผนก ผู้อนุมัติ เลขครุภัณฑ์ ราคา ฯลฯ) — server คัดค่าว่างออกแล้ว */
export type MoveDetail = { label: string; value: string; href?: string };

export type MoveRow = {
  key: string;
  src: MoveSource; type: string; kind: MoveKind;
  /** ป้ายชนิดเป็นคำ เช่น "เบิก" "โอนย้าย" */
  label: string;
  day: string; time: string;
  /** ลำดับเวลา — มาก = ใหม่กว่า */
  order: number;
  /** รหัสอุปกรณ์ (ฝั่งคลังไม่มี) */
  code: string;
  name: string; href: string;
  qty: number | null; unit: string;
  from: string; to: string;
  note: string; refs: MoveRef[];
  who: string;
  details: MoveDetail[];
};

const PER_PAGE = 50;
const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_DOW = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const SOURCES: [MoveSource | "all", string][] = [["all", "ทั้งหมด"], ["a", "อุปกรณ์"], ["s", "คลัง"]];
const SORTS = { date: "วันที่", type: "ชนิด", name: "รายการ" } as const;
type SortKey = keyof typeof SORTS;
const KIND_COLOR = Object.fromEntries(MOVE_KINDS.map((k) => [k.key, k.color])) as Record<MoveKind, string>;

const num = (n: number) => n.toLocaleString("en-US");
/** yyyy-mm-dd → "8 ต.ค. 69" หรือแบบเต็ม "พฤหัสบดี 8 ต.ค. 2569" (คิดบนปฏิทินล้วน ไม่ผ่านเขตเวลา) */
function dayText(day: string, full = false): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  const be = d.getUTCFullYear() + 543;
  return `${full ? `${TH_DOW[d.getUTCDay()]} ` : ""}${d.getUTCDate()} ${TH_MONTH[d.getUTCMonth()]} ${full ? be : String(be).slice(2)}`;
}
const bucketText = (b: string[]) => (b.length === 1 ? dayText(b[0]) : `${dayText(b[0])}–${dayText(b[b.length - 1])}`);
const whoText = (w: string) => (w.endsWith("@semed.co.th") ? w.split("@")[0] : w || "-");
const tagColor = (r: MoveRow) => (r.type === "lost" ? "var(--nx-crit)" : KIND_COLOR[r.kind]);
const typeKey = (r: MoveRow) => `${r.src}:${r.type}`;

function Refs({ refs }: { refs: MoveRef[] }) {
  return (
    <>
      {refs.map((r) => r.href
        ? <Link key={r.label} href={r.href} translate="no" onClick={(e) => e.stopPropagation()}>{r.label}</Link>
        : <span key={r.label} className="nxsr-id" translate="no" style={{ marginRight: 10 }}>{r.label}</span>)}
    </>
  );
}

export function MovementsNxView({ rows, rangeKey, fromDay, toDay, capped }: {
  /** เรียงใหม่สุดก่อนมาแล้ว */
  rows: MoveRow[];
  rangeKey: string; fromDay: string; toDay: string;
  /** จำนวนแถวที่ดึงต่อแหล่งชนเพดานของ server — มีรายการเก่ากว่านี้ในช่วงที่ไม่ได้แสดง */
  capped: boolean;
}) {
  const router = useRouter();
  const [customOpen, setCustomOpen] = useState(rangeKey === "custom");
  const [cf, setCf] = useState(rangeKey === "custom" ? fromDay : "");
  const [ct, setCt] = useState(rangeKey === "custom" ? toDay : "");
  const [src, setSrc] = useState<MoveSource | "all">("all");
  const [kind, setKind] = useState<MoveKind | "all">("all");
  const [type, setType] = useState("all");
  const [who, setWho] = useState("all");
  /** วัน (หรือสัปดาห์) ที่กดเลือกจากแท่งของกราฟ */
  const [pick, setPick] = useState<string[] | null>(null);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [dir, setDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(1);
  const [openRows, setOpenRows] = useState<Set<string>>(() => new Set());
  const [openBatches, setOpenBatches] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // ความกว้างของกราฟ กำหนดว่าแท่งละวันหรือแท่งละสัปดาห์ — วัดหลัง mount (ค่าตั้งต้นเท่ากันทั้ง server และ client)
  const chartRef = useRef<HTMLElement>(null);
  const [chartWidth, setChartWidth] = useState(1000);
  useEffect(() => {
    const el = chartRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setChartWidth((w) => (Math.abs(entry.contentRect.width - w) > 40 ? entry.contentRect.width : w)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scope = useMemo(() => (src === "all" ? rows : rows.filter((r) => r.src === src)), [rows, src]);
  const ql = query.trim().toLowerCase();
  const filtered = kind !== "all" || type !== "all" || who !== "all" || ql !== "" || pick !== null || src !== "all";
  const reset = () => { setSrc("all"); setKind("all"); setType("all"); setWho("all"); setPick(null); setQuery(""); setPage(1); };
  /** ตั้งตัวกรองแล้วกลับไปหน้า 1 เสมอ */
  const filter = (fn: () => void) => { fn(); setPage(1); };

  const list = useMemo(() => {
    const out = scope.filter((r) => (kind === "all" || r.kind === kind) && (type === "all" || typeKey(r) === type) && (who === "all" || r.who === who)
      && (!pick || pick.includes(r.day))
      && (!ql || [r.code, r.name, r.from, r.to, r.note, r.who, r.label, ...r.refs.map((x) => x.label)].join(" ").toLowerCase().includes(ql)));
    const value = (r: MoveRow) => (sortKey === "type" ? r.label : r.name);
    // rows เรียงใหม่สุดก่อนมาแล้ว — ค่าเท่ากันคงลำดับนั้นไว้
    return out.map((r, i) => ({ r, i })).sort((a, b) => (sortKey === "date" ? a.r.order - b.r.order : value(a.r).localeCompare(value(b.r), "th")) * dir || a.i - b.i).map((x) => x.r);
  }, [scope, kind, type, who, pick, ql, sortKey, dir]);

  const grouped = sortKey === "date";
  const units = useMemo<MoveUnit<MoveRow>[]>(() => (grouped ? groupBatches(list, BATCH_MIN) : list.map((row) => ({ row }))), [list, grouped]);
  const pages = Math.max(1, Math.ceil(units.length / PER_PAGE));
  const current = Math.min(page, pages);
  const perDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of list) m.set(r.day, (m.get(r.day) ?? 0) + 1);
    return m;
  }, [list]);

  // ── กราฟ: นับตามตัวกรองประเภทและผู้ทำรายการ (ไม่นับตามคำค้นและวันที่กดเลือก) ──
  const chartRows = useMemo(() => scope.filter((r) => (type === "all" || typeKey(r) === type) && (who === "all" || r.who === who)), [scope, type, who]);
  const chart = useMemo(() => {
    if (chartRows.length === 0) return null;
    const first = chartRows.reduce((m, r) => (r.day < m ? r.day : m), toDay);
    const start = first > fromDay ? first : fromDay;
    const buckets = chartBuckets(start, toDay, Math.max(8, Math.floor(chartWidth / 14)));
    const index = new Map<string, number>();
    buckets.forEach((b, i) => b.forEach((d) => index.set(d, i)));
    const counts = buckets.map(() => ({ n: 0, out: 0, back: 0, in: 0, move: 0, oth: 0 }));
    for (const r of chartRows) {
      if (kind !== "all" && r.kind !== kind) continue;
      const c = counts[index.get(r.day) ?? -1];
      if (c) { c[r.kind] += 1; c.n += 1; }
    }
    const max = Math.max(1, ...counts.map((c) => c.n));
    return { start, buckets, counts, max, peak: buckets[counts.findIndex((c) => c.n === max)], weekly: buckets.some((b) => b.length > 1) };
  }, [chartRows, kind, fromDay, toDay, chartWidth]);

  const typeOptions = useMemo(() => {
    const m = new Map<string, { src: MoveSource; label: string; n: number }>();
    for (const r of scope) {
      const o = m.get(typeKey(r)) ?? { src: r.src, label: r.label, n: 0 };
      o.n += 1; m.set(typeKey(r), o);
    }
    return [...m.entries()].map(([key, o]) => ({ key, ...o })).sort((a, b) => b.n - a.n);
  }, [scope]);
  const people = useMemo(() => [...new Set(scope.map((r) => r.who).filter(Boolean))].sort(), [scope]);

  const go = (key: string, extra = "") => router.push(`/movements?range=${key}${extra}`);
  const toggle = (set: Set<string>, key: string) => { const next = new Set(set); if (next.has(key)) next.delete(key); else next.add(key); return next; };
  function sortBy(k: SortKey) {
    if (k === sortKey) setDir((d) => (d === 1 ? -1 : 1));
    else { setSortKey(k); setDir(k === "date" ? -1 : 1); }
    setPage(1);
  }
  async function exportXlsx() {
    setExporting(true);
    try {
      await downloadXlsxSingle("movements", "ประวัติเบิก-จ่าย", list.map((r) => ({
        "วันที่": dayText(r.day, true), "เวลา": r.time, "แหล่ง": r.src === "a" ? "อุปกรณ์" : "คลังสิ้นเปลือง", "ชนิด": r.label,
        "รหัส": r.code, "รายการ": r.name, "จำนวน": r.qty ?? "", "หน่วย": r.unit, "จาก": r.from, "ไป": r.to,
        "อ้างอิง": r.refs.map((x) => x.label).join(", "), "หมายเหตุ": r.note, "ผู้ทำรายการ": r.who,
        "รายละเอียด": r.details.map((d) => `${d.label}: ${d.value}`).join(" · "),
      })));
    } catch (e) { toast.error(`ส่งออก Excel ไม่สำเร็จ: ${(e as Error).message}`); }
    finally { setExporting(false); }
  }

  const th = (k: SortKey, label: string) => (
    <th key={k} aria-sort={sortKey === k ? (dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => sortBy(k)} title={`เรียงตาม${label}`}>{label}</button>
    </th>
  );

  function renderRow(r: MoveRow, inBatch: boolean) {
    const isOpen = openRows.has(r.key);
    const none = !r.from && !r.to;
    const side = (v: string, cls: string) => <td className={v ? cls : `${cls} no`} title={v || undefined}>{v || "ไม่ระบุ"}</td>;
    const cell = (label: string, value: React.ReactNode, wide = false) => (
      <div className={wide ? "w" : undefined}><dt>{label}</dt><dd className={value ? undefined : "blank"}>{value || "ไม่ระบุ"}</dd></div>
    );
    return (
      <Fragment key={r.key}>
        <tr className={`nxmv-row${isOpen ? " open" : ""}${inBatch ? " inb" : ""}`} onClick={() => setOpenRows((s) => toggle(s, r.key))}>
          <td className="dt">{grouped ? r.time : <>{dayText(r.day)} <span className="nxsr-mu">{r.time}</span></>}</td>
          <td className="kd"><span className="nxsr-tag" style={{ "--c": tagColor(r) } as CSSProperties}>{r.label}</span></td>
          <td className="nm">
            <Link href={r.href} onClick={(e) => e.stopPropagation()}>
              {r.src === "a" ? <i translate="no">{r.code}</i> : <em>คลัง</em>}
              <span title={r.name}>{r.name || "ไม่มีชื่อ"}</span>
              {r.qty != null && <u>× {num(r.qty)} {r.unit}</u>}
            </Link>
          </td>
          {none ? <><td className="fr no">—</td><td className="ar" /><td className="to" /></> : <>{side(r.from, "fr")}<td className="ar"><ArrowRight aria-hidden="true" /></td>{side(r.to, "to")}</>}
          <td className="nxmv-nt" title={r.note || undefined}><Refs refs={r.refs} />{r.note}</td>
          <td className="xp">
            <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "ซ่อน" : "ดู"}รายละเอียดของ ${r.code} ${r.name}`}
              onClick={(e) => { e.stopPropagation(); setOpenRows((s) => toggle(s, r.key)); }}><ChevronDown aria-hidden="true" /></button>
          </td>
        </tr>
        {isOpen && (
          <tr className="nxmv-x">
            <td colSpan={8}>
              <dl>
                {r.details.map((d) => <Fragment key={d.label}>{cell(d.label, d.href ? <Link href={d.href} className="nxmv-open" translate="no">{d.value}</Link> : d.value)}</Fragment>)}
                {cell("จาก", r.from)}
                {cell("ไป", r.to)}
                {cell("วันที่ทำรายการ", `${dayText(r.day, true)} เวลา ${r.time} น.`)}
                {cell("ผู้ทำรายการ", r.who)}
                {cell("เลขที่เอกสาร / อ้างอิง", r.refs.length > 0 ? <Refs refs={r.refs} /> : null)}
                {cell(r.src === "a" ? "อุปกรณ์" : "รายการของคลัง", <Link href={r.href} className="nxmv-open">{r.src === "a" ? `เปิดหน้าอุปกรณ์ ${r.code}` : `เปิดบัตรของ ${r.name}`}</Link>)}
                {cell("หมายเหตุ", r.note, true)}
              </dl>
            </td>
          </tr>
        )}
      </Fragment>
    );
  }

  // หัวของวันขึ้นเมื่อวันของแถวต่างจากแถวก่อนหน้าในหน้าเดียวกัน (เฉพาะตอนเรียงตามเวลา)
  const firstOf = (u: MoveUnit<MoveRow>) => (u.row ? u.row : u.batch[0]);
  const pageUnits = units.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((u, i, arr) => ({ u, first: firstOf(u), head: grouped && (i === 0 || firstOf(arr[i - 1]).day !== firstOf(u).day) }));
  return (
    <div className="nxr nxsr nxmv">
      <div className="nxr-wrap nx-enter">
        <div className="nxrp-bar">
          <div className="nxrp-period" role="group" aria-label="ช่วงเวลา">
            {MOVE_RANGES.map((p) => (
              <button key={p.key} type="button" className="nxr-chip" aria-pressed={rangeKey === p.key && !customOpen} onClick={() => { setCustomOpen(false); go(p.key); }}>{p.label}</button>
            ))}
            <button type="button" className="nxr-chip" aria-pressed={customOpen} aria-expanded={customOpen} onClick={() => setCustomOpen((v) => !v)}>กำหนดเอง</button>
          </div>
          <div className="nxrp-out">
            <div className="nx-seg" role="group" aria-label="แหล่งของรายการ">
              {SOURCES.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={src === k} onClick={() => filter(() => { setSrc(k); setType("all"); })}>
                  {l}<i>{num(k === "all" ? rows.length : rows.filter((r) => r.src === k).length)}</i>
                </button>
              ))}
            </div>
          </div>
        </div>
        {customOpen && (
          <div className="nxrp-custom nx-still">
            <label>ตั้งแต่วันที่<DatePicker aria-label="ตั้งแต่วันที่" value={cf} onChange={(nv: string) => setCf(nv)} max={ct || undefined} quick="from" /></label>
            <label>ถึงวันที่<DatePicker aria-label="ถึงวันที่" value={ct} onChange={(nv: string) => setCt(nv)} min={cf || undefined} quick="to" /></label>
            <button type="button" className="nxr-btn" disabled={!cf || !ct} title={cf && ct ? undefined : "กรอกวันที่ให้ครบทั้งสองช่องก่อน"}
              onClick={() => go("custom", `&from=${cf}&to=${ct}`)}>ใช้ช่วงนี้</button>
          </div>
        )}

        <section className="nx-card nxmv-chart nx-still" ref={chartRef} aria-label="จำนวนรายการต่อวัน">
          <div className="nxmv-ch">
            <h2>รายการต่อวัน<span>{dayText(fromDay)} – {dayText(toDay)} · {num(chartRows.length)} รายการ</span></h2>
            <div className={kind !== "all" ? "nxmv-leg has" : "nxmv-leg"} role="group" aria-label="กรองตามชนิด">
              {MOVE_KINDS.map((k) => (
                <button key={k.key} type="button" aria-pressed={kind === k.key} style={{ "--c": k.color } as CSSProperties}
                  onClick={() => filter(() => setKind(kind === k.key ? "all" : k.key))}>
                  {k.label} <b>{num(chartRows.filter((r) => r.kind === k.key).length)}</b>
                </button>
              ))}
            </div>
          </div>
          {!chart ? <div className="nxsr-none"><b>ไม่มีรายการในช่วงนี้</b>ลองเลือกช่วงเวลาที่กว้างขึ้น</div> : (
            <>
              <div className={pick ? "nxmv-bars dim" : "nxmv-bars"}>
                {chart.buckets.map((b, i) => {
                  const c = chart.counts[i];
                  const on = pick !== null && pick[0] === b[0];
                  return (
                    <button key={b[0]} type="button" aria-pressed={on} disabled={c.n === 0} title={`${bucketText(b)} · ${num(c.n)} รายการ`} aria-label={`${bucketText(b)} ${num(c.n)} รายการ`}
                      onClick={() => filter(() => setPick(on ? null : b))}>
                      {MOVE_KINDS.map((k) => c[k.key] > 0 && <i key={k.key} style={{ "--h": `${((c[k.key] / chart.max) * 100).toFixed(2)}%`, "--c": k.color } as CSSProperties} />)}
                    </button>
                  );
                })}
              </div>
              <div className="nxmv-ax">
                <span>{dayText(chart.start)}</span>
                <span>{chart.weekly ? "1 แท่ง = 1 สัปดาห์" : "1 แท่ง = 1 วัน"} · สูงสุด {num(chart.max)} รายการ ({bucketText(chart.peak)})</span>
                <span>{dayText(toDay)}</span>
              </div>
            </>
          )}
        </section>

        <div className="nxsr-box nx-still" ref={boxRef}>
          <div className="nxsr-bh">
            <h2>รายการ<span>{num(list.length)} รายการ{kind !== "all" ? ` · ${MOVE_KINDS.find((k) => k.key === kind)?.label}` : ""}</span></h2>
            <div className="nxsr-tools">
              {filtered && (
                <div className="nxsr-chips">
                  {pick && <button type="button" onClick={() => filter(() => setPick(null))} aria-label={`เลิกกรองวันที่ ${bucketText(pick)}`}><span>วันที่</span>{bucketText(pick)}<X aria-hidden="true" /></button>}
                  <button type="button" className="clr" onClick={reset}>ล้างตัวกรอง</button>
                </div>
              )}
              <Select className="nxrp-sel" aria-label="กรองตามประเภทของรายการ" value={type} onChange={(e) => filter(() => setType(e.target.value))}>
                <option value="all">ทุกประเภท</option>
                {(["a", "s"] as const).map((s) => typeOptions.some((o) => o.src === s) && (
                  <optgroup key={s} label={s === "a" ? "อุปกรณ์" : "คลังสิ้นเปลือง"}>
                    {typeOptions.filter((o) => o.src === s).map((o) => <option key={o.key} value={o.key}>{`${o.label} (${num(o.n)})`}</option>)}
                  </optgroup>
                ))}
              </Select>
              <Select className="nxrp-sel" aria-label="กรองตามผู้ทำรายการ" value={who} onChange={(e) => filter(() => setWho(e.target.value))}>
                <option value="all">ผู้ทำรายการ: ทุกคน</option>
                {people.map((p) => <option key={p} value={p}>{whoText(p)}</option>)}
              </Select>
              <input type="search" className="nxsr-find" placeholder="ค้นหารหัส ชื่อ ผู้รับ หมายเหตุ เลขอ้างอิง" aria-label="ค้นหารายการ" value={query} onChange={(e) => filter(() => setQuery(e.target.value))} />
              <Select className="nxrp-sel nxsr-sortsel" aria-label="เรียงตาม" value={`${sortKey}:${dir}`}
                onChange={(e) => { const [k, d] = e.target.value.split(":"); setSortKey(k as SortKey); setDir(d === "1" ? 1 : -1); setPage(1); }}>
                {(Object.keys(SORTS) as SortKey[]).flatMap((k) => [
                  <option key={`${k}:-1`} value={`${k}:-1`}>{`${SORTS[k]} ${k === "date" ? "ใหม่→เก่า" : "ฮ→ก"}`}</option>,
                  <option key={`${k}:1`} value={`${k}:1`}>{`${SORTS[k]} ${k === "date" ? "เก่า→ใหม่" : "ก→ฮ"}`}</option>,
                ])}
              </Select>
              <button type="button" className="nxr-btn" disabled={exporting || list.length === 0} onClick={exportXlsx}><Download aria-hidden="true" />{exporting ? "กำลังสร้าง…" : "Excel"}</button>
            </div>
          </div>

          {list.length === 0 ? (
            <div className="nxsr-none">
              <b>{filtered ? "ไม่พบรายการที่ตรงกับตัวกรอง" : "ไม่มีรายการในช่วงนี้"}</b>
              {filtered ? "ลองปรับคำค้นหา ประเภท ผู้ทำรายการ หรือช่วงวันที่" : "ลองเลือกช่วงเวลาที่กว้างขึ้น"}
            </div>
          ) : (
            <>
              <table className="nxsr-tbl nxmv-tbl">
                <thead>
                  <tr>
                    {th("date", grouped ? "เวลา" : "วันที่")}{th("type", "ชนิด")}{th("name", "รายการ")}
                    <th>จาก</th><th className="ar" /><th>ไป</th><th className="nxmv-nt">อ้างอิง · หมายเหตุ</th><th className="xp"><span className="nx-sr">รายละเอียด</span></th>
                  </tr>
                </thead>
                <tbody>
                  {pageUnits.map(({ u, first, head }) => {
                    const dayHead = head
                      ? <tr className="nxmv-day"><td colSpan={8}><b>{dayText(first.day, true)}</b>{num(perDay.get(first.day) ?? 0)} รายการ</td></tr>
                      : null;
                    if (u.row) return <Fragment key={u.row.key}>{dayHead}{renderRow(u.row, false)}</Fragment>;
                    const b = u.batch, key = first.key, isOpen = openBatches.has(key);
                    const early = b.reduce((m, r) => (r.time < m ? r.time : m), first.time), late = b.reduce((m, r) => (r.time > m ? r.time : m), first.time);
                    const notes = new Set(b.map((r) => r.note).filter(Boolean));
                    const common = notes.size === 1 ? [...notes][0] : notes.size === 0 ? "" : `หมายเหตุต่างกัน ${notes.size} แบบ`;
                    return (
                      <Fragment key={`b${key}`}>
                        {dayHead}
                        <tr className={isOpen ? "nxmv-batch open" : "nxmv-batch"} onClick={() => setOpenBatches((s) => toggle(s, key))}>
                          <td className="dt">{early === late ? early : `${early}–${late}`}</td>
                          <td className="kd"><span className="nxsr-tag" style={{ "--c": tagColor(first) } as CSSProperties}>{first.label}</span></td>
                          <td className="sum" colSpan={5} title={common || undefined}><b>{num(b.length)} รายการ</b><em>ทำเป็นชุด</em>โดย {whoText(first.who)}{common ? ` · ${common}` : ""}</td>
                          <td className="xp">
                            <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "พับ" : "กางดู"}ชุด${first.label} ${b.length} รายการ`}
                              onClick={(e) => { e.stopPropagation(); setOpenBatches((s) => toggle(s, key)); }}><ChevronDown aria-hidden="true" /></button>
                          </td>
                        </tr>
                        {isOpen && b.map((r) => renderRow(r, true))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              {pages > 1 && (
                <div className="nxsr-pager">
                  <span>หน้า {current} จาก {pages} · {num(list.length)} รายการ</span>
                  <div>
                    <button type="button" disabled={current === 1} onClick={() => { setPage(current - 1); boxRef.current?.scrollIntoView({ block: "start" }); }}>ก่อนหน้า</button>
                    <button type="button" disabled={current === pages} onClick={() => { setPage(current + 1); boxRef.current?.scrollIntoView({ block: "start" }); }}>ถัดไป</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        <p className="nxsr-foot">
          {capped ? "ช่วงนี้มีรายการมากเกินกว่าที่แสดงได้ในครั้งเดียว — แสดงเฉพาะรายการล่าสุดของแต่ละแหล่ง ให้เลือกช่วงเวลาที่แคบลงเพื่อดูรายการที่เก่ากว่า · " : ""}
          ไม่รวมรายการส่งซ่อม (อยู่ที่หมวดซ่อม) และรายการที่ถูกยกเลิกเพราะคีย์ผิด · บันทึกระบบทั้งหมดอยู่ที่ ตั้งค่า › บันทึกระบบ
        </p>
      </div>
    </div>
  );
}
