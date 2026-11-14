"use client";

import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { ArrowLeft, ChevronRight, Download, Search, X } from "lucide-react";
import { cn, formatDate, TH_TIME_ZONE } from "@/lib/utils";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import {
  EMPTY_HISTORY_FILTER, REPAIR_HISTORY_KINDS, REPAIR_HISTORY_KIND_LABEL, filterHistory, groupHistory, isOpenHistoryRow,
  repairHistoryStatusLabel, repeatAssetFacet, sumCost, vendorFacet,
  type HistoryFilter, type HistoryGroupBy, type HistoryGroupOrder, type HistoryRange, type RepairHistoryRow,
} from "@/lib/repair-history";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/service-desk/nx-history.css";
import "./nx-repair-history.css";

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const MONTHS_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
const RANGES: [HistoryRange, string][] = [["all", "ทั้งหมด"], ["month", "เดือนนี้"], ["prev", "เดือนก่อน"], ["90", "90 วัน"], ["custom", "กำหนดเอง"]];
const RANGE_LABEL: Record<HistoryRange, string> = { all: "ทุกช่วงเวลา", month: "เดือนนี้", prev: "เดือนก่อน", "90": "90 วันล่าสุด", custom: "ช่วงที่กำหนดเอง" };
const GROUPS: [HistoryGroupBy, string, string][] = [["month", "เดือน", "เดือน"], ["asset", "อุปกรณ์", "เครื่อง"], ["vendor", "ร้าน", "ร้าน"]];
const NO_VENDOR = "ไม่ระบุร้าน";
/** แต่ละกลุ่มโชว์กี่งานก่อนต้องกด "ดูอีก" */
const GROUP_CAP = 8;
const STATUS_TONE: Record<string, string> = { open: "var(--nx-info)", in_progress: "var(--nx-warn)", waiting_parts: "var(--nx-warn)", returned: "var(--nx-ok)", completed: "var(--nx-ok)" };
const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
const monthName = (ym: number) => `${MONTHS_FULL[((ym % 12) + 12) % 12]} ${Math.floor(ym / 12) + 543}`;
const vendorLabel = (v: string) => v || NO_VENDOR;

/**
 * หน้าประวัติซ่อม / เคลม (ธีม nx) — แบบที่อนุมัติ: docs/mockups/repair-history-nx-minimal-c.html
 * ส่วนบนใช้โครงเดียวกับหน้าประวัติคำร้อง (nxh-) · ส่วนล่างเป็นรางตัวกรอง + รายการจัดกลุ่ม (nxl-)
 * ตรรกะกรอง/จัดกลุ่มอยู่ที่ lib/repair-history.ts — ที่นี่แสดงผลอย่างเดียว
 * วันที่ทุกค่า server แปลงเป็นปฏิทินไทยมาแล้ว (row.day / row.ym) และ "ตอนนี้" ก็มาจาก server กัน hydration ไม่ตรง
 */
export function RepairHistoryView({ rows, nowYm, nowMs, capped }: {
  rows: RepairHistoryRow[];
  nowYm: number; nowMs: number;
  /** แหล่งใดแหล่งหนึ่งดึงมาเต็มเพดานแล้ว (มีใบเก่ากว่านี้ที่ไม่ได้แสดง) */
  capped: boolean;
}) {
  const [f, setF] = useState<HistoryFilter>(EMPTY_HISTORY_FILTER);
  const [groupBy, setGroupBy] = useState<HistoryGroupBy>("month");
  const [order, setOrder] = useState<HistoryGroupOrder>("recent");
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState<ReadonlySet<string>>(new Set());
  const [railOpen, setRailOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const now = useMemo(() => ({ ym: nowYm, ms: nowMs }), [nowYm, nowMs]);
  const patch = (p: Partial<HistoryFilter>) => setF((cur) => ({ ...cur, ...p }));
  const visible = useMemo(() => filterHistory(rows, f, now), [rows, f, now]);
  const groups = useMemo(() => groupHistory(visible, groupBy, order), [visible, groupBy, order]);

  const ticketCount = rows.filter((r) => r.kind !== "visit").length;
  const openedThisMonth = rows.filter((r) => r.ym === nowYm).length;

  // ── การ์ด 1: งานที่เปิดรายเดือน (6 เดือนล่าสุด นับจากทั้งหมด ไม่ขึ้นกับตัวกรอง — เป็นตัวกรองเสียเอง) ──
  const months = Array.from({ length: 6 }, (_, i) => {
    const ym = nowYm - (5 - i);
    return { ym, label: MONTHS[((ym % 12) + 12) % 12], n: rows.filter((r) => r.ym === ym).length };
  });
  const monthMax = Math.max(1, ...months.map((m) => m.n));
  const activeMonths = months.filter((m) => m.n > 0).length;

  // ── การ์ด 2: ค่าใช้จ่ายของรายการที่แสดง + ชนิดงาน (จำนวนนับโดยไม่ใช้ตัวกรองชนิดงานเอง) ──
  const costed = visible.filter((r) => (r.cost ?? 0) > 0);
  const total = sumCost(visible);
  const byKind = filterHistory(rows, f, now, "kind");

  // ── การ์ด 3: ยังไม่จบงาน ──
  const openRows = visible.filter(isOpenHistoryRow).sort((a, b) => a.dateMs - b.dateMs);
  const ageDays = (r: RepairHistoryRow) => Math.max(0, Math.floor((nowMs - r.dateMs) / 86_400_000));

  // ── รางตัวกรอง ──
  const byStatus = filterHistory(rows, f, now, "status");
  const vendors = vendorFacet(filterHistory(rows, f, now, "vendor"));
  const repeats = repeatAssetFacet(filterHistory(rows, f, now, "asset"), f.assetId);

  const applied: { key: string; label: string; clear: Partial<HistoryFilter> }[] = [];
  if (f.month != null) applied.push({ key: "month", label: `เปิดใน ${monthName(f.month)}`, clear: { month: null } });
  else if (f.range !== "all") applied.push({ key: "range", label: RANGE_LABEL[f.range], clear: { range: "all", from: "", to: "" } });
  if (f.status) applied.push({ key: "status", label: f.status === "active" ? "ยังไม่จบงาน" : "จบแล้ว", clear: { status: null } });
  if (f.kind) applied.push({ key: "kind", label: REPAIR_HISTORY_KIND_LABEL[f.kind], clear: { kind: null } });
  if (f.vendor != null) applied.push({ key: "vendor", label: vendorLabel(f.vendor), clear: { vendor: null } });
  if (f.assetId) applied.push({ key: "asset", label: `${rows.find((r) => r.assetId === f.assetId)?.assetLabel ?? ""} · ${f.assetId}`, clear: { assetId: null } });
  if (f.q.trim()) applied.push({ key: "q", label: `ค้นหา "${f.q.trim()}"`, clear: { q: "" } });
  const railCount = applied.filter((a) => a.key === "status" || a.key === "vendor" || a.key === "asset").length;

  const pickGroup = (g: HistoryGroupBy) => { setGroupBy(g); setFolded(new Set()); setShowAll(new Set()); };
  const toggle = (set: ReadonlySet<string>, key: string) => { const next = new Set(set); if (next.has(key)) next.delete(key); else next.add(key); return next; };
  const groupUnit = GROUPS.find((g) => g[0] === groupBy)?.[2] ?? "";
  const maxGroupCost = Math.max(1, ...groups.map((g) => g.cost));

  // ปุ่มตัวเลือกของราง — เป็นฟังก์ชันธรรมดา ไม่ใช่ component (ประกาศ component ในตัว render จะ remount ทุกครั้ง)
  const facet = (key: string, label: string, count: number, pressed: boolean, onPick: () => void) => (
    <button key={key} type="button" className={cn("nxl-f", count === 0 && "zero")} aria-pressed={pressed} onClick={onPick}>
      <span title={label}>{label}</span><i>{count}</i>
    </button>
  );

  async function exportExcel() {
    if (!visible.length) return;
    setExporting(true);
    try {
      const sorted = [...visible].sort((a, b) => b.dateMs - a.dateMs);
      await downloadXlsxSingle("repair-history", "ประวัติซ่อม", sorted.map((r) => ({
        "เลขที่": r.no, "วันที่เปิด": formatDate(new Date(r.dateMs)), "ชนิดงาน": REPAIR_HISTORY_KIND_LABEL[r.kind], "อาการ / สรุปงาน": r.detail ?? "",
        "รหัสอุปกรณ์": r.assetId, "อุปกรณ์": r.assetLabel, "ผู้ใช้": r.assignedUser ?? "", "ร้าน / ผู้ดำเนินการ": r.vendorName ?? "",
        "ค่าใช้จ่าย": r.cost ?? "", "สถานะ": repairHistoryStatusLabel(r.status), "ผลการซ่อม": r.outcomeLabel ?? "",
        "เฉพาะชิ้นส่วน": r.isComponent ? "ใช่" : "", "ผู้สร้างรายการ": r.createdByName ?? "",
      })));
    } finally { setExporting(false); }
  }

  return (
    <div className="nxr nxl">
      <div className="nxr-wrap nx-enter">
        <div className="nxr-bar">
          <Link href="/repairs" className="nxr-link"><ArrowLeft aria-hidden="true" /><span>กลับหน้างานซ่อม</span></Link>
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input type="search" value={f.q} onChange={(e) => patch({ q: e.target.value })} placeholder="ค้นหา เลขที่ใบ อุปกรณ์ ผู้ใช้ ร้าน อาการ" aria-label="ค้นหาในประวัติซ่อม" />
          </label>
          <span className="nxr-sp" />
          <button type="button" className="nxr-link" onClick={exportExcel} disabled={exporting || visible.length === 0}>
            <Download aria-hidden="true" /><span>{exporting ? "กำลังส่งออก" : "ส่งออก Excel"}</span>
          </button>
        </div>

        <div className="nxr-sum">
          <div className="nxr-hero nxh-hero">
            <b>{rows.length}</b>
            <div>
              <strong>{rows.length ? "งานซ่อมและเคลมทั้งหมด" : "ยังไม่มีประวัติซ่อม"}</strong>
              <span>
                {rows.length
                  ? `ใบซ่อม ${ticketCount} · ช่างเข้าหน้างาน ${rows.length - ticketCount} · เปิดเดือนนี้ ${openedThisMonth} ใบ${capped ? " · แสดง 500 รายการล่าสุดต่อแหล่ง" : ""}`
                  : "ใบซ่อมและใบช่างเข้าหน้างานจะมาอยู่ที่นี่"}
              </span>
            </div>
          </div>
          <div className="nxh-range" role="group" aria-label="ช่วงวันที่เปิดใบ">
            {RANGES.map(([r, label]) => (
              <button key={r} type="button" className="nxr-chip" aria-pressed={f.month == null && f.range === r} onClick={() => patch({ range: r, month: null })}>{label}</button>
            ))}
          </div>
        </div>
        {f.range === "custom" && f.month == null && (
          <div className="nxh-custom nx-still">
            <label>เปิดใบตั้งแต่วันที่<DatePicker aria-label="เปิดใบตั้งแต่วันที่" value={f.from} onChange={(nv: string) => patch({ from: nv })} max={f.to || undefined} quick="from" /></label>
            <label>ถึงวันที่<DatePicker aria-label="ถึงวันที่" value={f.to} onChange={(nv: string) => patch({ to: nv })} min={f.from || undefined} quick="to" /></label>
          </div>
        )}

        <div className="nxh-cards">
          <section className="nx-card nxh-card">
            <h2>งานที่เปิดรายเดือน</h2>
            <div className={cn("nxh-fig", !activeMonths && "none")}>
              {activeMonths ? (months.reduce((s, m) => s + m.n, 0) / activeMonths).toFixed(1).replace(/\.0$/, "") : "—"}
              <small>ใบต่อเดือนโดยเฉลี่ย</small>
            </div>
            <div className="nxh-body">
              <div className="nxh-months">
                {months.map((m) => (
                  <button key={m.ym} type="button" className="nxh-m" aria-pressed={f.month === m.ym}
                    aria-label={`${monthName(m.ym)} เปิด ${m.n} ใบ กดเพื่อกรองรายการ`}
                    onClick={() => patch({ month: f.month === m.ym ? null : m.ym })}>
                    <span className="n">{m.n}</span>
                    <span className="bar" style={{ "--h": `${(m.n / monthMax) * 100}%` } as CSSProperties} />
                    <span className="l">{m.label}</span>
                  </button>
                ))}
              </div>
              <p className="nx-note">กดแท่งเดือนเพื่อดูเฉพาะใบที่เปิดในเดือนนั้น</p>
            </div>
          </section>

          <section className="nx-card nxh-card">
            <h2>ค่าใช้จ่ายรวม</h2>
            <div className={cn("nxh-fig sm nxl-cost", !costed.length && "none")}>
              {costed.length ? baht(total) : "—"}
              <small>{costed.length ? `เฉลี่ย ${baht(total / costed.length)} ต่อใบ · จาก ${costed.length} ใบที่ระบุราคา` : "ยังไม่มีใบที่ระบุราคา"}</small>
            </div>
            <div className="nxh-body">
              <div className="nxl-kinds">
                {REPAIR_HISTORY_KINDS.map((k) => {
                  const list = byKind.filter((r) => r.kind === k);
                  const cost = sumCost(list);
                  return (
                    <button key={k} type="button" className={cn("nxl-kind", !list.length && "zero")} aria-pressed={f.kind === k}
                      aria-label={`${REPAIR_HISTORY_KIND_LABEL[k]} ${list.length} ใบ กดเพื่อกรองรายการ`}
                      style={{ "--p": `${byKind.length ? (list.length / byKind.length) * 100 : 0}%` } as CSSProperties}
                      onClick={() => patch({ kind: f.kind === k ? null : k })}>
                      <span>{REPAIR_HISTORY_KIND_LABEL[k]}</span><em><b>{list.length} ใบ</b>{cost ? baht(cost) : "—"}</em><i />
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="nx-card nxh-card">
            <h2>ยังไม่จบงาน</h2>
            <div className={cn("nxh-fig", !openRows.length && "none")}>
              {openRows.length}
              <small>{openRows.length ? `ใบ · เก่าสุดเปิดมา ${ageDays(openRows[0])} วัน` : "ไม่มีงานค้างในช่วงนี้"}</small>
            </div>
            <div className="nxh-body nxl-body-top">
              {openRows.length ? (
                <>
                  <ul className="nxl-open">
                    {openRows.slice(0, 3).map((r) => (
                      <li key={r.key}>
                        <Link href={r.href}>
                          <span className="nxl-id" translate="no" style={{ color: "var(--nx-text)" }}>{r.no}</span>
                          <span>{r.assetLabel} · {repairHistoryStatusLabel(r.status)}</span>
                          <em>{ageDays(r)} วัน</em>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="nx-note">{openRows.length > 3 ? `และอีก ${openRows.length - 3} ใบ · ` : ""}เรียงจากใบที่ค้างนานที่สุด</p>
                </>
              ) : <div className="nxl-calm">ทุกใบในช่วงนี้รับคืนหรือปิดงานแล้ว</div>}
            </div>
          </section>
        </div>

        <div className="nxl-cols">
          <nav className="nxl-rail" aria-label="ตัวกรองประวัติซ่อม">
            <button type="button" className="nxl-railbtn" aria-expanded={railOpen} aria-controls="nxl-rail-in" onClick={() => setRailOpen((v) => !v)}>
              ตัวกรอง<i>{railCount ? `ใช้อยู่ ${railCount} ข้อ` : railOpen ? "ซ่อน" : "สถานะ ร้าน เครื่องที่ซ่อมซ้ำ"}</i>
            </button>
            <div className="nxl-rail-in" id="nxl-rail-in" data-open={railOpen}>
              <section className="nxl-facet">
                <h2>สถานะ</h2>
                {facet("active", "ยังไม่จบงาน", byStatus.filter(isOpenHistoryRow).length, f.status === "active", () => patch({ status: f.status === "active" ? null : "active" }))}
                {facet("done", "จบแล้ว", byStatus.filter((r) => !isOpenHistoryRow(r)).length, f.status === "done", () => patch({ status: f.status === "done" ? null : "done" }))}
              </section>
              {vendors.length > 0 && (
                <section className="nxl-facet">
                  <h2>ร้าน / ผู้ดำเนินการ</h2>
                  {vendors.map((v) => facet(`v:${v.key}`, vendorLabel(v.key), v.count, f.vendor === v.key, () => patch({ vendor: f.vendor === v.key ? null : v.key })))}
                </section>
              )}
              {repeats.length > 0 && (
                <section className="nxl-facet">
                  <h2>เครื่องที่ซ่อมซ้ำ</h2>
                  {repeats.map((a) => facet(`a:${a.assetId}`, `${a.label} · ${a.assetId}`, a.count, f.assetId === a.assetId, () => patch({ assetId: f.assetId === a.assetId ? null : a.assetId })))}
                  <p className="nx-note">เครื่องที่มีงานตั้งแต่ 2 ครั้งในช่วงที่เลือก</p>
                </section>
              )}
            </div>
          </nav>

          <div className="nxl-main">
            <div className="nxl-tools">
              <div className="nx-seg" role="group" aria-label="จัดกลุ่มตาม">
                {GROUPS.map(([g, label]) => <button key={g} type="button" aria-pressed={groupBy === g} onClick={() => pickGroup(g)}>{label}</button>)}
              </div>
              <label>เรียงกลุ่ม
                <Select aria-label="เรียงกลุ่ม" className="nxl-sel" value={order} onChange={(e) => setOrder(e.target.value as HistoryGroupOrder)}>
                  <option value="recent">งานล่าสุดก่อน</option>
                  <option value="cost">ค่าใช้จ่ายมากสุดก่อน</option>
                  <option value="count">จำนวนงานมากสุดก่อน</option>
                </Select>
              </label>
            </div>

            {applied.length > 0 && (
              <div className="nxl-on">
                {applied.map((a) => (
                  <button key={a.key} type="button" className="nxl-x" aria-label={`เอาตัวกรอง ${a.label} ออก`} onClick={() => patch(a.clear)}>{a.label}<X aria-hidden="true" /></button>
                ))}
                <button type="button" className="nxr-btn" onClick={() => setF(EMPTY_HISTORY_FILTER)}>ล้างทั้งหมด</button>
              </div>
            )}

            {groups.length === 0 ? (
              <div className="nxl-none">
                <b>{rows.length ? "ไม่มีงานที่ตรงกับตัวกรอง" : "ยังไม่มีประวัติซ่อม"}</b>
                {rows.length ? "ลองเอาตัวกรองออกทีละข้อ หรือเปลี่ยนคำค้นหา" : "เปิดใบซ่อมจากหน้างานซ่อม แล้วใบจะมาอยู่ที่นี่"}
              </div>
            ) : (
              <div className="nxl-groups">
                {groups.map((g) => {
                  const expanded = !folded.has(g.key);
                  const all = showAll.has(g.key) || g.rows.length <= GROUP_CAP;
                  const list = all ? g.rows : g.rows.slice(0, GROUP_CAP);
                  const bodyId = `nxl-g-${groupBy}-${g.key || "none"}`;
                  return (
                    <section key={g.key} className="nxl-g">
                      <button type="button" className="nxl-gh" aria-expanded={expanded} aria-controls={bodyId} onClick={() => setFolded((s) => toggle(s, g.key))}>
                        <ChevronRight aria-hidden="true" />
                        <h3>
                          {groupBy === "month" ? monthName(Number(g.key))
                            : groupBy === "asset" ? <>{g.rows[0].assetLabel}<small className="nxl-id" translate="no">{g.key}</small></>
                              : vendorLabel(g.key)}
                        </h3>
                        <em>{g.rows.length} งาน{g.openCount ? ` · ค้าง ${g.openCount}` : ""}<b>{g.cost ? baht(g.cost) : "—"}</b></em>
                        <u style={{ "--p": `${(g.cost / maxGroupCost) * 100}%` } as CSSProperties} />
                      </button>
                      <ul className="nxl-rows" id={bodyId} hidden={!expanded}>
                        {list.map((r) => (
                          <li key={r.key} className="nxl-r">
                            <span className="nxl-d">{SHORT_DATE.format(new Date(r.dateMs))}</span>
                            <div className="nxl-m">
                              <b title={r.detail ?? undefined}>{r.detail || "ไม่ได้ระบุอาการ"}</b>
                              <p>
                                <Link href={r.href} className="nxl-id nxl-no" translate="no">{r.no}</Link>
                                <span className="nxr-tag">{REPAIR_HISTORY_KIND_LABEL[r.kind]}</span>
                                {r.isComponent && <span className="nxr-tag">เฉพาะชิ้นส่วน</span>}
                                {groupBy !== "asset" && <Link href={`/assets/item/${r.assetId}`} className="nxl-as">{r.assetLabel}</Link>}
                                {r.assignedUser && <span>{r.assignedUser}</span>}
                                {r.vendorName && groupBy !== "vendor" && <span className="v2">{r.vendorName}</span>}
                              </p>
                            </div>
                            <span className="nxl-v" title={r.vendorName ?? undefined}>
                              {groupBy === "vendor" ? null : r.vendorName ?? <span className="nxl-dash">—</span>}
                            </span>
                            <span className="nxl-c">{(r.cost ?? 0) > 0 ? baht(r.cost ?? 0) : <span className="nxl-dash">—</span>}</span>
                            <span className="nxl-s">
                              <span className="nxl-pill" style={{ "--c": STATUS_TONE[r.status] ?? "var(--nx-muted)" } as CSSProperties}>{repairHistoryStatusLabel(r.status)}</span>
                              {r.outcomeLabel && <small title={r.outcomeLabel}>{r.outcomeLabel}</small>}
                            </span>
                          </li>
                        ))}
                        {!all && (
                          <li className="nxl-more">
                            <button type="button" className="nxr-btn" onClick={() => setShowAll((s) => toggle(s, g.key))}>ดูอีก {g.rows.length - GROUP_CAP} งานในกลุ่มนี้</button>
                          </li>
                        )}
                      </ul>
                    </section>
                  );
                })}
              </div>
            )}
            {groups.length > 0 && <p className="nxl-foot">{visible.length} งาน ใน {groups.length} {groupUnit} · แถบใต้ชื่อกลุ่มเทียบค่าใช้จ่ายกับกลุ่มที่สูงสุด</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
