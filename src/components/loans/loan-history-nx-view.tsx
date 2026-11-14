"use client";

import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "@/components/ui/link";
import { ArrowDown, ArrowUp, ChevronLeft, Columns3, Download, Search } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { lateDays, loanDays, shortDate, shortRange } from "@/lib/loans/loan-view.pure";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { downloadCsv } from "@/lib/export/csv";
import "@/styles/nx-theme.css";
import "./nx-loans.css";

export type LoanHistoryNxRow = {
  id: number;
  loanNo: string;
  status: "returned" | "cancelled";
  assetId: string;
  deviceLabel: string;
  borrowerFullName: string;
  departmentName: string | null;
  /** yyyy-mm-dd */
  start: string;
  end: string;
  handoverAt: string | null;
  returnedAt: string | null;
  condition: "good" | "minor_flaw" | "damaged" | null;
  /** ตอนคืนมีอุปกรณ์เสริมไม่ครบ */
  missing: boolean;
  handoverByName: string | null;
  returnedByName: string | null;
};

type Filter = "all" | "ret" | "month" | "late" | "bad" | "can";
type SortKey = "date" | "who" | "device" | "result" | "staff";
type Sort = { key: SortKey; dir: 1 | -1 };
/** คอลัมน์ของตาราง — คอลัมน์แรก (ผู้ยืม · เลขที่ใบ) ซ่อนไม่ได้ */
const COLUMNS: { key: SortKey; label: string; width: string; hideable: boolean }[] = [
  { key: "who", label: "ผู้ยืม · เลขที่ใบ", width: "minmax(0, 1.2fr)", hideable: false },
  { key: "device", label: "อุปกรณ์", width: "minmax(0, 1fr)", hideable: true },
  { key: "date", label: "ช่วงที่ยืม", width: "minmax(0, 190px)", hideable: true },
  { key: "result", label: "ผลการคืน", width: "minmax(0, 170px)", hideable: true },
  { key: "staff", label: "ผู้ส่งมอบ / ผู้รับคืน", width: "minmax(0, 1fr)", hideable: true },
];
const COLS_STORAGE_KEY = "loan-history-hidden-cols";
/** ตัวเลือกเรียงสำเร็จรูป (ใช้บนจอแคบที่ไม่มีหัวคอลัมน์) */
const SORT_PRESETS: { value: string; label: string; sort: Sort }[] = [
  { value: "date:-1", label: "คืนล่าสุดก่อน", sort: { key: "date", dir: -1 } },
  { value: "date:1", label: "คืนเก่าสุดก่อน", sort: { key: "date", dir: 1 } },
  { value: "who:1", label: "ผู้ยืม ก–ฮ", sort: { key: "who", dir: 1 } },
  { value: "device:1", label: "อุปกรณ์ ก–ฮ", sort: { key: "device", dir: 1 } },
  { value: "result:-1", label: "คืนช้ามากก่อน", sort: { key: "result", dir: -1 } },
  { value: "staff:1", label: "ผู้ส่งมอบ ก–ฮ", sort: { key: "staff", dir: 1 } },
];
const PER_PAGE = 25;
const CONDITION: Record<NonNullable<LoanHistoryNxRow["condition"]>, string> = { good: "สมบูรณ์", minor_flaw: "มีตำหนิเล็กน้อย", damaged: "ชำรุด" };
const FILTER_LABEL: Record<Exclude<Filter, "all">, string> = { ret: "คืนแล้ว", month: "คืนเดือนนี้", late: "คืนช้ากว่ากำหนด", bad: "มีตำหนิ / ชำรุด", can: "ยกเลิก" };

/* คอลัมน์ที่ซ่อนไว้เก็บใน localStorage — อ่านผ่าน useSyncExternalStore (ฝั่ง server ได้ "[]" เสมอ จึงไม่เกิด hydration mismatch) */
const COLS_EVENT = "loan-history-cols-change";
function subscribeHiddenColumns(onChange: () => void): () => void {
  window.addEventListener(COLS_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => { window.removeEventListener(COLS_EVENT, onChange); window.removeEventListener("storage", onChange); };
}
function hiddenColumnsSnapshot(): string {
  try { return window.localStorage.getItem(COLS_STORAGE_KEY) ?? "[]"; } catch { return "[]"; }
}
function parseHiddenColumns(raw: string): SortKey[] {
  try {
    const saved = JSON.parse(raw) as unknown;
    return Array.isArray(saved) ? saved.filter((k): k is SortKey => COLUMNS.some((c) => c.hideable && c.key === k)) : [];
  } catch {
    return []; // ข้อมูลเสีย — ใช้ค่าเริ่มต้น (แสดงทุกคอลัมน์)
  }
}

const isBad = (r: LoanHistoryNxRow) => r.condition === "minor_flaw" || r.condition === "damaged";
/** วันที่ใช้เรียงและกรองช่วง: วันรับคืนจริง ถ้าไม่มี (ยกเลิก/ไม่ได้บันทึก) ใช้กำหนดคืน */
const closedOn = (r: LoanHistoryNxRow) => r.returnedAt ?? r.end;

function resultText(r: LoanHistoryNxRow): string {
  if (r.status === "cancelled") return "ยกเลิก";
  return [r.condition ? CONDITION[r.condition] : "คืนแล้ว", r.missing ? "ของไม่ครบ" : null].filter(Boolean).join(" · ");
}
function punctualText(r: LoanHistoryNxRow): string | null {
  const late = lateDays(r);
  return late === null ? null : late > 0 ? `ช้ากว่ากำหนด ${late} วัน` : "ตรงเวลา";
}

export function LoanHistoryNxView({ rows, today, capped }: {
  rows: LoanHistoryNxRow[];
  /** yyyy-mm-dd ตามเวลาไทย จาก server */
  today: string;
  /** true เมื่อข้อมูลถูกตัดที่จำนวนสูงสุดที่โหลด (500 ใบล่าสุด) */
  capped: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<Sort>({ key: "date", dir: -1 });
  const hiddenRaw = useSyncExternalStore(subscribeHiddenColumns, hiddenColumnsSnapshot, () => "[]");
  const hidden = useMemo(() => parseHiddenColumns(hiddenRaw), [hiddenRaw]);
  function toggleColumn(key: SortKey) {
    const next = hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key];
    try { window.localStorage.setItem(COLS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ไม่มีที่เก็บ — ซ่อนคอลัมน์ไม่ได้ในเบราว์เซอร์นี้ */ }
    window.dispatchEvent(new Event(COLS_EVENT));
  }
  const visible = COLUMNS.filter((c) => !hidden.includes(c.key));
  const show = (key: SortKey) => !hidden.includes(key);
  const sortBy = (key: SortKey) => { setSort((cur) => (cur.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: key === "date" || key === "result" ? -1 : 1 })); setPage(1); };
  const [page, setPage] = useState(1);

  const monthStart = `${today.slice(0, 7)}-01`;
  const match = (r: LoanHistoryNxRow, f: Filter) =>
    f === "all" ? true
      : f === "ret" ? r.status === "returned"
      : f === "month" ? r.status === "returned" && !!r.returnedAt && r.returnedAt >= monthStart
      : f === "late" ? (lateDays(r) ?? 0) > 0
      : f === "bad" ? r.status === "returned" && isBad(r)
      : r.status === "cancelled";
  const count = (f: Filter) => rows.filter((r) => match(r, f)).length;
  const n = { ret: count("ret"), month: count("month"), late: count("late"), bad: count("bad"), can: count("can") };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => match(r, filter)
      && (!q || `${r.loanNo} ${r.assetId} ${r.deviceLabel} ${r.borrowerFullName} ${r.departmentName ?? ""}`.toLowerCase().includes(q))
      && (!from || closedOn(r) >= from) && (!to || closedOn(r) <= to));
    // ทิศ 1 = น้อยไปมาก / ก–ฮ / เก่าก่อน
    const cmp: Record<SortKey, (a: LoanHistoryNxRow, b: LoanHistoryNxRow) => number> = {
      date: (a, b) => closedOn(a).localeCompare(closedOn(b)),
      who: (a, b) => a.borrowerFullName.localeCompare(b.borrowerFullName, "th"),
      device: (a, b) => a.deviceLabel.localeCompare(b.deviceLabel, "th"),
      result: (a, b) => (lateDays(a) ?? -1) - (lateDays(b) ?? -1),
      staff: (a, b) => (a.handoverByName ?? a.returnedByName ?? "").localeCompare(b.handoverByName ?? b.returnedByName ?? "", "th"),
    };
    return list.sort((a, b) => cmp[sort.key](a, b) * sort.dir || b.id - a.id);
    // match ใช้ monthStart ซึ่งมาจาก today — ใส่ today ใน deps แทนตัวฟังก์ชัน
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, query, from, to, sort, today]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const current = Math.min(page, pages);
  const slice = shown.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  const pick = (f: Exclude<Filter, "all">) => { setFilter((cur) => (cur === f ? "all" : f)); setPage(1); };
  const hasFilter = filter !== "all" || query !== "" || from !== "" || to !== "";

  const exportRows = () => shown.map((r) => ({
    เลขที่: r.loanNo, รหัสอุปกรณ์: r.assetId, อุปกรณ์: r.deviceLabel, ผู้ยืม: r.borrowerFullName, แผนก: r.departmentName ?? "",
    วันเริ่มยืม: r.start, กำหนดคืน: r.end, วันส่งมอบจริง: r.handoverAt ?? "", วันรับคืนจริง: r.returnedAt ?? "",
    สถานะ: r.status === "returned" ? "คืนแล้ว" : "ยกเลิก", สภาพตอนคืน: r.condition ? CONDITION[r.condition] : "", ของไม่ครบ: r.missing ? "ใช่" : "",
    คืนช้า_วัน: lateDays(r) ?? "", ผู้ส่งมอบ: r.handoverByName ?? "", ผู้รับคืน: r.returnedByName ?? "",
  }));
  function exportCsv() {
    const data = exportRows();
    const headers = Object.keys(data[0] ?? { เลขที่: "" });
    downloadCsv(`loan-history-${today}.csv`, headers, data.map((r) => headers.map((h) => (r as Record<string, string | number>)[h])));
  }

  const cell = (f: Exclude<Filter, "all">, label: string, value: number, note: string, crit = false) => (
    <button type="button" className={`nxln-st${crit && value ? " crit on" : ""}`} aria-pressed={filter === f} onClick={() => pick(f)}>
      <small>{label}</small><b>{value.toLocaleString()}</b><span>{note}</span>
    </button>
  );

  return (
    <div className="nxln">
      <div className="nxln-page nx-enter">
        <header className="nxln-head">
          <div>
            <Link className="nxln-back" href="/loans"><ChevronLeft aria-hidden="true" />ยืม-คืนอุปกรณ์</Link>
            <h1>ประวัติการยืม-คืน</h1>
            <p>ใบที่คืนแล้วหรือยกเลิกแล้ว {rows.length.toLocaleString()} ใบ{capped ? " (แสดง 500 ใบล่าสุด)" : ""}</p>
          </div>
          <div className="nxln-acts">
            <button type="button" className="nxln-btn" disabled={!shown.length} onClick={() => downloadXlsxSingle(`loan-history-${today}.xlsx`, "ประวัติการยืม", exportRows())}><Download aria-hidden="true" />ส่งออก Excel</button>
            <button type="button" className="nxln-btn" disabled={!shown.length} onClick={exportCsv}>ส่งออก CSV</button>
          </div>
        </header>

        <section className="nxln-flow c5" aria-label="สรุปประวัติ — กดเพื่อกรองตาราง">
          {cell("ret", "คืนแล้วทั้งหมด", n.ret, `จาก ${rows.length.toLocaleString()} ใบที่ปิด`)}
          {cell("month", "คืนเดือนนี้", n.month, `ตั้งแต่ ${shortDate(monthStart)}`)}
          {cell("late", "คืนช้ากว่ากำหนด", n.late, n.late ? "เทียบวันรับคืนกับกำหนดคืน" : "ไม่มีใบที่คืนช้า", true)}
          {cell("bad", "มีตำหนิ / ชำรุด", n.bad, n.bad ? "ควรตรวจสอบเพิ่มเติม" : "ไม่มีเครื่องเสียหาย", true)}
          {cell("can", "ยกเลิก", n.can, "คำขอที่ไม่ได้ดำเนินการต่อ")}
        </section>

        <div className="nxln-tools">
          <div style={{ flex: "1 1 280px" }}>
            <div className="nxln-find" style={{ flex: 1 }}>
              <Search aria-hidden="true" />
              <input className="nxln-in" type="search" placeholder="ค้นหา: เลขที่ใบ อุปกรณ์ ผู้ยืม แผนก" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} aria-label="ค้นหาประวัติการยืม" />
            </div>
          </div>
          <div>
            <span className="nxln-lbl">วันที่คืน</span>
            <DatePicker className="nxln-in" aria-label="คืนตั้งแต่วันที่" value={from} onChange={(nv: string) => { setFrom(nv); setPage(1); }} max={to || undefined} quick="from" />
            <span className="nxln-lbl">ถึง</span>
            <DatePicker className="nxln-in" aria-label="คืนถึงวันที่" value={to} onChange={(nv: string) => { setTo(nv); setPage(1); }} min={from || undefined} quick="to" />
            <Select className="nxln-in" value={`${sort.key}:${sort.dir}`} onChange={(e) => { const p = SORT_PRESETS.find((x) => x.value === e.target.value); if (p) { setSort(p.sort); setPage(1); } }} aria-label="เรียงตาม">
              {!SORT_PRESETS.some((p) => p.value === `${sort.key}:${sort.dir}`) && <option value={`${sort.key}:${sort.dir}`}>เรียง: ตามหัวคอลัมน์</option>}
              {SORT_PRESETS.map((p) => <option key={p.value} value={p.value}>เรียง: {p.label}</option>)}
            </Select>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="nxln-btn sm" aria-label="เลือกคอลัมน์ที่แสดง"><Columns3 aria-hidden="true" />คอลัมน์{hidden.length ? ` (ซ่อน ${hidden.length})` : ""}</button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {COLUMNS.filter((c) => c.hideable).map((c) => (
                  <DropdownMenuItem key={c.key} role="menuitemcheckbox" aria-checked={show(c.key)} onSelect={(e) => { e.preventDefault(); toggleColumn(c.key); }}>
                    {show(c.key) ? "✓ " : "    "}{c.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {hasFilter && (
              <button type="button" className="nxln-clear" onClick={() => { setFilter("all"); setQuery(""); setFrom(""); setTo(""); setPage(1); }}>
                {filter !== "all" ? `กำลังดู: ${FILTER_LABEL[filter]} ` : "พบ "}{shown.length.toLocaleString()} ใบ · ล้าง
              </button>
            )}
          </div>
        </div>

        <section className="nxln-q cols" style={{ "--cols": visible.map((c) => c.width).join(" ") } as React.CSSProperties} aria-label="ประวัติการยืม">
          {slice.length === 0 ? (
            <div className="nxln-empty">
              {rows.length ? <><b>ไม่พบใบยืมตามที่ค้นหา</b>ลองพิมพ์คำอื่น หรือกดล้างตัวกรอง</> : <><b>ยังไม่มีใบยืมที่ปิดแล้ว</b>ใบที่รับคืนหรือยกเลิกจะมาอยู่ที่นี่</>}
            </div>
          ) : (
            <>
              <div className="nxln-hrow hd">
                {visible.map((c) => (
                  <div key={c.key}>
                    <button type="button" className="nxln-th" aria-pressed={sort.key === c.key} title={`เรียงตาม${c.label}`} onClick={() => sortBy(c.key)}>
                      {c.label}
                      {sort.key === c.key && (sort.dir === 1 ? <ArrowUp aria-label="น้อยไปมาก" /> : <ArrowDown aria-label="มากไปน้อย" />)}
                    </button>
                  </div>
                ))}
              </div>
              {slice.map((r) => {
                const punctual = punctualText(r);
                const tone = r.status === "cancelled" ? "plain" : r.condition === "damaged" ? "crit" : r.condition === "minor_flaw" || r.missing ? "warn" : "ok";
                return (
                  <article className="nxln-hrow" key={r.id}>
                    <div className="nxln-who">
                      <Link href={`/loans/${r.loanNo}`}>{r.borrowerFullName}<code>{r.loanNo}</code></Link>
                      {r.departmentName && <span>{r.departmentName}</span>}
                    </div>
                    {show("device") && <div>{r.deviceLabel}<small>{r.assetId}</small></div>}
                    {show("date") && <div>
                      {shortRange(r.start, r.end)}
                      <small>{[`${loanDays(r)} วัน`, r.handoverAt ? `ส่งมอบ ${shortDate(r.handoverAt)}` : null, r.returnedAt ? `รับคืน ${shortDate(r.returnedAt)}` : null].filter(Boolean).join(" · ")}</small>
                    </div>}
                    {show("result") && <div>
                      <b className={`nxln-t ${tone}`}>{resultText(r)}</b>
                      {punctual && <small>{punctual}</small>}
                    </div>}
                    {show("staff") && <div>
                      {r.handoverByName || r.returnedByName
                        ? <>{r.handoverByName ?? "ไม่ได้บันทึก"}<small>รับคืน: {r.returnedByName ?? "ไม่ได้บันทึก"}</small></>
                        : <span className="nxln-lbl">ไม่ได้บันทึก</span>}
                    </div>}
                  </article>
                );
              })}
            </>
          )}
        </section>
        {pages > 1 && (
          <div className="nxln-pager">
            <span>{((current - 1) * PER_PAGE + 1).toLocaleString()}–{Math.min(current * PER_PAGE, shown.length).toLocaleString()} จาก {shown.length.toLocaleString()}</span>
            <div>
              <button type="button" className="nxln-btn sm" disabled={current === 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
              <button type="button" className="nxln-btn sm" disabled={current === pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
