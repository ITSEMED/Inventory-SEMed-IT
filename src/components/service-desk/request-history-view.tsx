"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, Search } from "lucide-react";
import { cn, formatDate, TH_TIME_ZONE } from "@/lib/utils";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import type { RequestHistoryRow } from "@/lib/request-history";
import "@/components/service-desk/nx-requests.css";
import "@/components/service-desk/nx-history.css";

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const PER_PAGE = 20;
type Range = "all" | "month" | "prev" | "90" | "custom";
type SortKey = "no" | "closed" | "time" | "rating";
const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
/** เวลาทำการแบบสั้นสำหรับช่องตาราง — ตั้งแต่ 1 วันขึ้นไปตัดนาทีทิ้ง ("8 วัน 2 ชม.") ให้พอดีคอลัมน์ ค่าเต็มอยู่ใน title */
function shortDur(mins: number, day: number): string {
  const t = Math.round(mins);
  if (t < 60) return `${t} นาที`;
  const d = Math.floor(t / day), rest = t - d * day, h = Math.floor(rest / 60), m = rest % 60;
  if (d > 0) return h > 0 ? `${d} วัน ${h} ชม.` : `${d} วัน`;
  return m > 0 ? `${h} ชม. ${m} น.` : `${h} ชม.`;
}
/** ตัวเลขพระเอกของการ์ด: ค่าเดียว + หน่วยเดียว (ตัวเลขยาวหลายหน่วยทำให้การ์ดสูงไม่เท่ากัน) */
function heroDur(mins: number, day: number): [string, string] {
  if (mins >= day) return [(mins / day).toFixed(1).replace(/\.0$/, ""), "วันทำการโดยเฉลี่ย"];
  if (mins >= 60) return [(mins / 60).toFixed(1).replace(/\.0$/, ""), "ชม. โดยเฉลี่ย (เวลาทำการ)"];
  return [String(Math.round(mins)), "นาทีโดยเฉลี่ย (เวลาทำการ)"];
}
const RANGE_LABEL: Record<Range, string> = { all: "ทุกช่วงเวลา", month: "เดือนนี้", prev: "เดือนก่อน", "90": "90 วันล่าสุด", custom: "ช่วงที่กำหนดเอง" };

/**
 * หน้าประวัติคำร้องที่ปิดแล้ว (ธีม nx) — ใช้ร่วมกัน 3 หน้า: IT, HIS, CRM
 * แบบที่อนุมัติ: docs/mockups/request-history-nx-minimal.html (แบบ A)
 *
 * ต่างกันตาม variant: การ์ดใบที่สาม (IT = ความพึงพอใจ · programmer = ตอบรับทันกำหนด KPI P1)
 * และคอลัมน์ที่ 6 ของตาราง (IT = ใบซ่อม · programmer = ตอบรับใน)
 * เวลาทั้งหมดเป็น "นาทีทำการ" ที่ server คิดมาให้แล้ว (lib/request-history.ts) — ที่นี่ไม่คำนวณเวลาเอง
 * ตัวย่อ class ของหน้านี้คือ nxh-
 */
export function RequestHistoryView({ rows, variant, backHref, backLabel, scope, showRating, perDay, nowYm, nowMs, capped, exportName, p1, kpiP1 = true }: {
  rows: RequestHistoryRow[];
  variant: "it" | "programmer";
  backHref: string; backLabel: string;
  /** คำบอกขอบเขตใต้ตัวเลขใหญ่ เช่น "เฉพาะงาน IT support" */
  scope: string;
  showRating: boolean;
  /** นาทีต่อ 1 วันทำการ (จากการตั้งค่าเวลาทำการจริง) */
  perDay: number;
  /** เดือนปัจจุบันตามปฏิทินไทย (ปี×12+เดือน) และเวลาปัจจุบัน — มาจาก server กัน hydration ไม่ตรง */
  nowYm: number; nowMs: number;
  /** ดึงมาเต็มเพดานแล้ว (มีใบเก่ากว่านี้ที่ไม่ได้แสดง) */
  capped: boolean;
  exportName: string;
  /** KPI P1 ของเดือนนี้ — คำนวณฝั่ง server ด้วยสูตรเดียวกับหน้า KPI (เฉพาะ programmer) */
  p1?: { pct: number | null; ontime: number; total: number };
  /** false = stream นี้ไม่อยู่ใน KPI P1 (facility) — ตัวเลขยังเป็น %ตอบรับทันของ stream นี้ แต่ไม่ติดป้าย/ลิงก์ KPI */
  kpiP1?: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [range, setRange] = useState<Range>("all");
  const [month, setMonth] = useState<number | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<{ k: SortKey; d: "asc" | "desc" }>({ k: "closed", d: "desc" });
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);

  const dayMin = perDay > 0 ? perDay : 420;
  const closedThisMonth = rows.filter((r) => r.closedYm === nowYm).length;

  const inRange = (r: RequestHistoryRow) => {
    if (month != null) return r.closedYm === month;
    if (range === "month") return r.closedYm === nowYm;
    if (range === "prev") return r.closedYm === nowYm - 1;
    if (range === "90") return !!r.closedAt && nowMs - new Date(r.closedAt).getTime() <= 90 * 86_400_000;
    if (range === "custom") return !!r.closedDay && (!from || r.closedDay >= from) && (!to || r.closedDay <= to);
    return true;
  };
  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => inRange(r) && (!term || [r.requestNo, r.reporter, r.dept, r.location, r.description, r.ticketNo].filter(Boolean).join(" ").toLowerCase().includes(term)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, range, month, from, to, nowYm, nowMs]);

  const sorted = useMemo(() => {
    const val = (r: RequestHistoryRow): number | string =>
      sort.k === "no" ? r.requestNo : sort.k === "time" ? r.resolveMinutes ?? -1 : sort.k === "rating" ? r.rating ?? -1 : r.closedAt ?? "";
    const dir = sort.d === "asc" ? 1 : -1;
    return [...visible].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * dir || b.id - a.id; });
  }, [visible, sort]);
  const pages = Math.max(1, Math.ceil(sorted.length / PER_PAGE));
  const cur = Math.min(page, pages - 1);
  const pageRows = sorted.slice(cur * PER_PAGE, cur * PER_PAGE + PER_PAGE);

  // ── การ์ด 1: ปิดงานรายเดือน (6 เดือนล่าสุด นับจากทั้งหมด ไม่ขึ้นกับตัวกรอง — เป็นตัวกรองเสียเอง) ──
  const months = Array.from({ length: 6 }, (_, i) => {
    const ym = nowYm - (5 - i);
    return { ym, label: MONTHS[((ym % 12) + 12) % 12], n: rows.filter((r) => r.closedYm === ym).length };
  });
  const monthMax = Math.max(1, ...months.map((m) => m.n));
  const activeMonths = months.filter((m) => m.n > 0).length;
  const monthLabel = (ym: number) => `${MONTHS[((ym % 12) + 12) % 12]} ${Math.floor(ym / 12) + 543}`;

  // ── การ์ด 2: ใช้เวลาตั้งแต่แจ้งจนปิด (นาทีทำการ) ──
  const timed = visible.filter((r) => r.resolveMinutes != null).map((r) => r.resolveMinutes as number);
  const within = timed.filter((m) => m <= dayMin).length;
  const mid = timed.filter((m) => m > dayMin && m <= dayMin * 3).length;
  const long = timed.filter((m) => m > dayMin * 3).length;
  const avgTime = timed.length ? timed.reduce((s, m) => s + m, 0) / timed.length : null;
  const pctOf = (n: number) => (timed.length ? (n / timed.length) * 100 : 0);

  // ── การ์ด 3 ──
  const rated = visible.filter((r) => r.rating != null);
  const avgRating = rated.length ? rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length : null;
  const responded = visible.filter((r) => r.respondMinutes != null).map((r) => r.respondMinutes as number);
  const avgRespond = responded.length ? responded.reduce((s, m) => s + m, 0) / responded.length : null;
  const ticketCount = visible.filter((r) => r.ticketNo).length;
  const declinedCount = visible.filter((r) => r.declined).length;
  const RING = 2 * Math.PI * 38;
  const p1Tone = p1?.pct == null ? "var(--nx-muted)" : p1.pct >= 90 ? "var(--nx-ok)" : p1.pct >= 70 ? "var(--nx-warn)" : "var(--nx-crit)";

  const filtered = month != null || range !== "all" || q.trim() !== "";
  const filterText = month != null ? `ปิดใน ${monthLabel(month)}` : RANGE_LABEL[range];
  const clear = () => { setQ(""); setRange("all"); setMonth(null); setFrom(""); setTo(""); setPage(0); };
  const pickRange = (r: Range) => { setRange(r); setMonth(null); setPage(0); };
  const sortBy = (k: SortKey) => setSort((s) => (s.k === k ? { k, d: s.d === "asc" ? "desc" : "asc" } : { k, d: "desc" }));
  // หัวคอลัมน์ที่เรียงได้ — เป็นฟังก์ชันธรรมดา ไม่ใช่ component (ประกาศ component ในตัว render จะ remount ทุกครั้ง)
  const th = (k: SortKey, label: string, cls: string) => (
    <th className={cls} aria-sort={sort.k === k ? (sort.d === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => sortBy(k)} data-dir={sort.k === k ? sort.d : undefined}>{label}</button>
    </th>
  );
  const thirdLabel = variant === "it" ? "ใบซ่อม" : "ตอบรับใน";

  async function exportExcel() {
    if (!sorted.length) return;
    setExporting(true);
    try {
      await downloadXlsxSingle(exportName, "ประวัติคำร้อง", sorted.map((r) => ({
        "เลขที่": r.requestNo, "อาการ": r.description, "ผู้แจ้ง": r.reporter, "แผนก": r.dept ?? "", ...(variant === "it" ? { "สถานที่": r.location } : {}),
        "ความสำคัญ": r.priorityLabel, "แจ้งเมื่อ": formatDate(r.createdAt), "ปิดเมื่อ": r.closedAt ? formatDate(r.closedAt) : "",
        "ใช้เวลา (นาทีทำการ)": r.resolveMinutes ?? "", "ตอบรับใน (นาทีทำการ)": r.respondMinutes ?? "",
        ...(variant === "it" ? { "ใบซ่อม": r.ticketNo ?? "" } : { "ตอบรับทัน SLA": r.respondOnTime == null ? "" : r.respondOnTime ? "ทัน" : "เกิน" }),
        "ไม่รับดำเนินการ": r.declined ? "ใช่" : "", "คะแนน": r.rating ?? "", "ความเห็น": r.ratingComment ?? "",
      })));
    } finally { setExporting(false); }
  }

  return (
    <div className="nxr">
      <div className="nxr-wrap nx-enter">
        <div className="nxr-bar">
          <Link href={backHref} className="nxr-link"><ArrowLeft aria-hidden="true" /><span>{backLabel}</span></Link>
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="ค้นหา เลขคำร้อง ผู้แจ้ง แผนก อาการ" aria-label="ค้นหาในประวัติ" />
          </label>
          <span className="nxr-sp" />
          <button type="button" className="nxr-link" onClick={exportExcel} disabled={exporting || sorted.length === 0}>
            <Download aria-hidden="true" /><span>{exporting ? "กำลังส่งออก" : "ส่งออก Excel"}</span>
          </button>
        </div>

        <div className="nxr-sum">
          <div className="nxr-hero nxh-hero">
            <b>{rows.length}</b>
            <div>
              <strong>{rows.length ? "คำร้องที่ปิดแล้ว" : "ยังไม่มีคำร้องที่ปิด"}</strong>
              <span>{rows.length ? `ปิดเดือนนี้ ${closedThisMonth} ใบ · ${scope}${capped ? ` · แสดง ${rows.length} ใบล่าสุด` : ""}` : "ใบที่ปิดจากกระดานจะมาอยู่ที่นี่"}</span>
            </div>
          </div>
          <div className="nxh-range" role="group" aria-label="ช่วงวันที่ปิด">
            {(["all", "month", "prev", "90", "custom"] as Range[]).map((r) => (
              <button key={r} type="button" className="nxr-chip" aria-pressed={month == null && range === r} onClick={() => pickRange(r)}>
                {r === "all" ? "ทั้งหมด" : r === "month" ? "เดือนนี้" : r === "prev" ? "เดือนก่อน" : r === "90" ? "90 วัน" : "กำหนดเอง"}
              </button>
            ))}
          </div>
        </div>
        {range === "custom" && month == null && (
          <div className="nxh-custom nx-still">
            <label>ปิดตั้งแต่วันที่<input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(0); }} /></label>
            <label>ถึงวันที่<input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(0); }} /></label>
          </div>
        )}

        <div className="nxh-cards">
          <section className="nx-card nxh-card">
            <h2>ปิดงานรายเดือน</h2>
            <div className={cn("nxh-fig", !rows.length && "none")}>
              {rows.length && activeMonths ? (months.reduce((s, m) => s + m.n, 0) / activeMonths).toFixed(1).replace(/\.0$/, "") : "—"}
              <small>ใบต่อเดือนโดยเฉลี่ย</small>
            </div>
            <div className="nxh-body">
              <div className="nxh-months">
                {months.map((m) => (
                  <button key={m.ym} type="button" className="nxh-m" aria-pressed={month === m.ym}
                    aria-label={`${monthLabel(m.ym)} ปิด ${m.n} ใบ กดเพื่อกรองตาราง`}
                    onClick={() => { setMonth(month === m.ym ? null : m.ym); setPage(0); }}>
                    <span className="n">{m.n}</span>
                    <span className="bar" style={{ "--h": `${(m.n / monthMax) * 100}%` } as CSSProperties} />
                    <span className="l">{m.label}</span>
                  </button>
                ))}
              </div>
              <p className="nx-note">กดแท่งเดือนเพื่อดูเฉพาะใบที่ปิดในเดือนนั้น</p>
            </div>
          </section>

          <section className="nx-card nxh-card">
            <h2>ใช้เวลาตั้งแต่แจ้งจนปิด</h2>
            <div className={cn("nxh-fig", avgTime == null && "none")}>
              {avgTime == null ? "—" : heroDur(avgTime, dayMin)[0]}
              <small>{avgTime == null ? "ยังไม่มีใบในช่วงนี้" : heroDur(avgTime, dayMin)[1]}</small>
            </div>
            <div className="nxh-body">
              <div className="nxh-dur">
                {([["ภายใน 1 วันทำการ", within, "var(--nx-ok)"], ["1–3 วันทำการ", mid, "var(--nx-warn)"], ["เกิน 3 วันทำการ", long, "var(--nx-crit)"]] as const).map(([label, n, c]) => (
                  <div key={label} style={{ "--c": c, "--p": `${pctOf(n)}%` } as CSSProperties}>
                    <span>{label}</span><em><b>{n}</b>{Math.round(pctOf(n))}%</em><i />
                  </div>
                ))}
              </div>
              <p className="nx-note">
                {timed.length ? `ช้าที่สุด ${shortDur(Math.max(...timed), dayMin)} · เร็วที่สุด ${shortDur(Math.min(...timed), dayMin)} (เวลาทำการ)` : "ยังไม่มีใบในช่วงนี้"}
              </p>
            </div>
          </section>

          {variant === "it" ? (
            <section className="nx-card nxh-card">
              <h2>ความพึงพอใจของผู้แจ้ง</h2>
              <div className={cn("nxh-fig", avgRating == null && "none")}>
                {avgRating == null ? "—" : avgRating.toFixed(1)}
                <small>{avgRating == null ? "ยังไม่มีคนให้คะแนน" : `จาก 5 · ${rated.length} ใบที่ให้คะแนน`}</small>
              </div>
              <div className="nxh-body">
                <div className="nxh-stars">
                  {[5, 4, 3, 2, 1].map((s) => {
                    const n = rated.filter((r) => r.rating === s).length;
                    return <div key={s}><span>{s} ดาว</span><i style={{ "--p": `${rated.length ? (n / rated.length) * 100 : 0}%` } as CSSProperties} /><em>{n}</em></div>;
                  })}
                </div>
                <p className="nx-note">ผ่านใบซ่อม {ticketCount} ใบ · ไม่รับดำเนินการ {declinedCount} ใบ</p>
              </div>
            </section>
          ) : (
            <section className="nx-card nxh-card">
              <h2>{kpiP1 ? "ตอบรับทันกำหนดเดือนนี้ (KPI P1)" : "ตอบรับทันกำหนดเดือนนี้"}</h2>
              <div className={cn("nxh-fig", p1?.pct == null && "none")}>
                {p1?.pct == null ? "—" : `${Math.round(p1.pct)}%`}
                <small>{p1?.pct == null ? "ยังไม่มีคำร้องแจ้งเข้าเดือนนี้" : `เป้า 90% · ${p1.ontime}/${p1.total} ใบที่แจ้งเข้าเดือนนี้`}</small>
              </div>
              <div className="nxh-body">
                <div className="nxh-ringrow">
                  <svg className="nxh-ring" viewBox="0 0 92 92" aria-hidden="true" style={{ "--c": p1Tone } as CSSProperties}>
                    <circle className="bg" cx="46" cy="46" r="38" />
                    <circle className="fg" cx="46" cy="46" r="38" strokeDasharray={RING} strokeDashoffset={RING * (1 - (p1?.pct ?? 0) / 100)} />
                  </svg>
                  <div className="nxh-kv">
                    <div><span>เวลาตอบรับเฉลี่ย</span><b>{avgRespond == null ? "—" : fmtBusinessMinutes(avgRespond, dayMin)}</b></div>
                    {showRating && <div><span>คะแนนเฉลี่ย</span><b>{avgRating == null ? "—" : `${avgRating.toFixed(1)} / 5`}</b></div>}
                    <div><span>ไม่รับดำเนินการ</span><b>{declinedCount} ใบ</b></div>
                  </div>
                </div>
                {kpiP1 && <p className="nx-note">ตัวเลขที่ส่ง QMR ดูที่หน้า <Link href="/kpi/p1_ack_sla" style={{ textDecoration: "underline" }}>KPI</Link></p>}
              </div>
            </section>
          )}
        </div>

        <div className="nxh-tblw nx-still">
          <div className="nxh-thead">
            <span><b>{sorted.length}</b> ใบ · {filterText}{q.trim() ? ` · ค้นหา "${q.trim()}"` : ""}</span>
            {filtered && <button type="button" className="nxr-btn" onClick={clear}>ล้างตัวกรอง</button>}
          </div>
          {pageRows.length === 0 ? (
            <div className="nxh-none">
              <b>{rows.length ? "ไม่มีใบที่ตรงกับตัวกรอง" : "ยังไม่มีคำร้องที่ปิด"}</b>
              {rows.length ? "ลองเปลี่ยนช่วงเวลาหรือคำค้นหา" : "ใบที่ปิดจากกระดานจะมาอยู่ที่นี่"}
            </div>
          ) : (
            <table className="nxh-tbl">
              <thead>
                <tr>
                  {th("no", "เลขที่", "w-no")}
                  <th>อาการ</th>
                  <th className="w-who">ผู้แจ้ง</th>
                  {th("closed", "ปิดเมื่อ", "w-d")}
                  {th("time", "ใช้เวลา", "w-t")}
                  <th className="w-x">{thirdLabel}</th>
                  {showRating && th("rating", "คะแนน", "w-r")}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => (
                  <tr key={r.id} onClick={() => router.push(`/repairs/requests/${r.id}`)}>
                    <td className="c-no"><Link href={`/repairs/requests/${r.id}`} onClick={(e) => e.stopPropagation()} translate="no">{r.requestNo}</Link></td>
                    <td className="c-sub">
                      <b title={r.description}>{r.description || "ไม่ได้ระบุอาการ"}</b>
                      <span>
                        <span className={cn("nxr-pr", r.priority)}>{r.priorityLabel}</span>
                        {r.declined && <span className="nxr-tag sig" style={{ "--c": "var(--nx-crit)" } as CSSProperties}>ไม่รับดำเนินการ</span>}
                        <span className="who2">{r.reporter}{r.dept ? ` · ${r.dept}` : ""}</span>
                        {r.location && <span>{r.location}</span>}
                      </span>
                    </td>
                    <td className="c-who"><b>{r.reporter}</b><span>{r.dept ?? "ไม่ระบุแผนก"}</span></td>
                    <td className="num"><span className="k">ปิดเมื่อ</span>{r.closedAt ? SHORT_DATE.format(new Date(r.closedAt)) : "—"}</td>
                    <td className={cn("num", r.resolveMinutes != null && r.resolveMinutes > dayMin * 3 && "late")} title={r.resolveMinutes == null ? undefined : `${fmtBusinessMinutes(r.resolveMinutes, dayMin)} (เวลาทำการ)`}>
                      <span className="k">ใช้เวลา</span>{r.resolveMinutes == null ? "—" : shortDur(r.resolveMinutes, dayMin)}
                    </td>
                    <td className="num">
                      <span className="k">{thirdLabel}</span>
                      {variant === "it"
                        ? (r.ticketNo ? <Link href={`/repairs/${r.ticketNo}`} className="tk" onClick={(e) => e.stopPropagation()} translate="no">{r.ticketNo}</Link> : <span className="dash">—</span>)
                        : r.respondMinutes == null ? <span className="dash">ไม่ได้กดรับเรื่อง</span>
                          : <span className={cn(r.respondOnTime === false && "late num")}>{shortDur(r.respondMinutes, dayMin)}{r.respondOnTime === false ? " · เกิน SLA" : ""}</span>}
                    </td>
                    {showRating && (
                      <td>
                        <span className="k">คะแนน</span>
                        {r.rating != null ? <><span className="star">★ {r.rating}</span>{r.ratingComment && <span className="cm" title={r.ratingComment}>{r.ratingComment}</span>}</> : <span className="dash">—</span>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {sorted.length > 0 && (
            <div className="nxh-foot">
              <span>แสดง {cur * PER_PAGE + 1}–{Math.min(sorted.length, cur * PER_PAGE + PER_PAGE)} จาก {sorted.length} ใบ</span>
              {pages > 1 && (
                <div>
                  <button type="button" className="nxr-btn" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
                  <span>หน้า {cur + 1} / {pages}</span>
                  <button type="button" className="nxr-btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
