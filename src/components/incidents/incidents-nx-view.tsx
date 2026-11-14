"use client";

import { Select } from "@/components/ui/select";
import { Fragment, useMemo, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpRight, BarChart3, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, FileText, Pencil, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { stampIncident } from "@/lib/actions/incidents";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { CATEGORY_TH, RESPONSIBILITY_TH, fmtMinutes, type IncidentCategoryKey, type IncidentSummary } from "@/lib/incident-report";
import {
  barScaleMinutes, DEFAULT_INCIDENT_SORT, groupIncidents, impactMinutesNow, incidentCalendar, incidentFocusLabel, incidentMonthLabel, incidentMonths,
  incidentMonthShort, incidentOrigin, incidentOrigins, incidentState, INCIDENT_PAGE_SIZES, INCIDENT_SORT_LABEL, INCIDENT_STATE_LABEL, matchesIncidentFocus,
  matchesIncidentQuery, nextStamps, orderIncidents, paginateIncidents, responseMinutes, sameIncidentFocus, STAMP_BUTTON_LABEL, waitMinutesNow,
  type IncidentFocus, type IncidentGroupBy, type IncidentSort, type IncidentSortKey, type IncidentStampField, type IncidentViewRow,
} from "@/lib/incidents-view";
import { IncidentBarView, IncidentPoints, STATE_COLOR } from "@/components/incidents/incident-parts";
import { IncidentFormDialog } from "@/components/incidents/incident-form-dialog";
import { IncidentDeleteButton } from "@/components/incidents/incident-delete-button";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-incidents.css";

const LIST_ID = "nxi-list";
const GROUPS: { key: IncidentGroupBy; label: string }[] = [
  { key: "none", label: "ไม่จัดกลุ่ม" },
  { key: "category", label: "ตามระบบ" },
  { key: "origin", label: "ตามต้นเหตุ" },
];
const SORT_KEYS: IncidentSortKey[] = ["detected", "response", "impact", "wait"];
// เฉดของแถบสัดส่วนระบบ — เข้ม→จาง ตามลำดับมาก→น้อย
const SHADES = [0.85, 0.5, 0.26];
const shade = (i: number) => `rgb(var(--nx-w) / ${SHADES[Math.min(i, SHADES.length - 1)]})`;
const DAY_CLASS = { 0: "", 1: "l1", 2: "l2", 3: "l3", open: "op", future: "fu" } as const;
const STAMP_DONE: Record<IncidentStampField, string> = {
  actionStartedAt: "ลงเวลาเริ่มลงมือแล้ว",
  mitigatedAt: "ลงเวลาผู้ใช้กลับมาทำงานได้แล้ว",
  restoredAt: "ลงเวลาระบบกลับมาปกติแล้ว",
};
/** ตัวเลขใหญ่ + หน่วย จากนาที (รูปเดียวกับ fmtMinutes ของ lib/incident-report.ts) */
function big(v: number | null): [string, string] {
  if (v == null) return ["—", ""];
  const [n, unit] = fmtMinutes(v).split(" ");
  return [n, unit ?? ""];
}

export type IncidentM3 = {
  /** ค่าเฉลี่ยนาทีของเดือนนี้จากสูตร KPI M3 — null = เดือนนี้ยังไม่มีเหตุที่บันทึกเวลาเริ่มลงมือ */
  avg: number | null;
  /** เป้าของ KPI (นาที) จากตาราง KpiMetric — null = ยังไม่ได้ตั้งเป้า */
  target: number | null;
  monthLabel: string;
  /** จำนวนเหตุของเดือนนี้ */
  count: number;
};

/**
 * หน้าทะเบียนเหตุขัดข้องของระบบ (ธีม nx) — แบบที่อนุมัติ: docs/mockups/incidents-nx-minimal-b.html
 * เรียงตามคำถามของคนที่เปิดหน้านี้: ตอนนี้มีอะไรล่มอยู่ไหม → ล่มบ่อยแค่ไหน → เวลาที่เสียไปเป็นของใคร → รายการทั้งหมด
 * เวลา 2 ช่วง (ผู้ใช้เดือดร้อน / รอผู้ให้บริการ) ไม่ถูกบวกรวมเป็นเลขเดียวที่ไหนเลย (docs/adr/0019)
 * ตัวเลข การกรอง การเรียง และการแบ่งหน้ามาจาก lib/incidents-view.ts กับ lib/incident-report.ts — ที่นี่ไม่คำนวณเอง
 * วันที่ทุกค่า server จัดรูปตามเวลาไทยมาแล้ว · nowMs/todayKey มาจาก server (ห้ามเรียก Date.now() ตอน render)
 */
export function IncidentsNxView({ rows, summary, m3, vendors, canWrite, canDelete, nowMs, todayKey, capped }: {
  rows: IncidentViewRow[];
  /** สรุปของทั้งทะเบียนจาก summarizeIncidents() */
  summary: IncidentSummary;
  m3: IncidentM3;
  vendors: { id: number; name: string }[];
  /** มีสิทธิ์ kpi:update — เห็นปุ่มบันทึก/แก้ไข/ลงเวลา (action ฝั่ง server ตรวจซ้ำ) */
  canWrite: boolean;
  /** มีสิทธิ์ kpi:admin — เห็นปุ่มลบ (สำหรับรายการที่บันทึกผิด) */
  canDelete: boolean;
  nowMs: number;
  todayKey: string;
  /** ทะเบียนถูกตัดที่จำนวนนี้ (แสดงเฉพาะรายการล่าสุด) — null = แสดงครบ */
  capped: number | null;
}) {
  const router = useRouter();
  const [focus, setFocus] = useState<IncidentFocus | null>(null);
  const [query, setQuery] = useState("");
  const [groupBy, setGroupBy] = useState<IncidentGroupBy>("none");
  const [sort, setSort] = useState<IncidentSort>(DEFAULT_INCIDENT_SORT);
  const [openId, setOpenId] = useState<number | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState<number>(INCIDENT_PAGE_SIZES[0]);
  const [editing, setEditing] = useState<{ row: IncidentViewRow | null; seq: number } | null>(null);
  const [stamping, startStamp] = useTransition();

  const n = rows.length;
  const live = useMemo(() => rows.filter((r) => r.resMs == null).sort((a, b) => a.detMs - b.detMs), [rows]);
  const lastRestored = useMemo(() => rows.reduce<IncidentViewRow | null>((best, r) => (r.resMs != null && (!best || r.resMs > (best.resMs ?? 0)) ? r : best), null), [rows]);
  const days = useMemo(() => incidentCalendar(rows, todayKey, nowMs), [rows, todayKey, nowMs]);
  const months = useMemo(() => incidentMonths(rows, todayKey), [rows, todayKey]);
  const origins = useMemo(() => incidentOrigins(rows), [rows]);
  const shown = useMemo(
    () => orderIncidents(rows.filter((r) => matchesIncidentFocus(r, focus) && matchesIncidentQuery(r, query)), sort, groupBy, nowMs),
    [rows, focus, query, sort, groupBy, nowMs],
  );
  const page = paginateIncidents(shown, pageNo, pageSize);
  const groups = groupIncidents(page.rows, shown, groupBy);
  const scale = barScaleMinutes(page.rows, nowMs);
  const cats = (Object.keys(CATEGORY_TH) as IncidentCategoryKey[]).map((k) => ({ key: k, n: summary.byCategory[k] })).sort((a, b) => b.n - a.n);
  const inYear = days.reduce((s, d) => s + d.count, 0);
  const monthFocus = focus?.by === "month" ? focus.index : null;
  const undetermined = summary.byResponsibility.undetermined;

  function toList(smooth: boolean) {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(LIST_ID)?.scrollIntoView({ behavior: smooth && !calm ? "smooth" : "auto", block: "start" });
  }
  function reset() { setPageNo(1); setOpenId(null); }
  function pick(next: IncidentFocus) {
    const value = sameIncidentFocus(focus, next) ? null : next;
    setFocus(value);
    reset();
    if (value) toList(true);
  }
  const on = (f: IncidentFocus) => sameIncidentFocus(focus, f);
  function sortBy(key: IncidentSortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 }));
    reset();
  }
  function turn(to: number) { setPageNo(to); setOpenId(null); toList(false); }
  function stamp(row: IncidentViewRow, field: IncidentStampField) {
    startStamp(async () => {
      const r = await stampIncident(row.id, field);
      if (!r.success) { toast.error(r.error ?? "ลงเวลาไม่สำเร็จ"); return; }
      toast.success(`${STAMP_DONE[field]} แก้เวลาได้ที่ปุ่มแก้ไขถ้าเกิดก่อนหน้านี้`);
      router.refresh();
    });
  }
  function exportXlsx() {
    const cell = (v: number | null) => (v == null ? "" : Math.round(v));
    void downloadXlsxSingle("เหตุขัดข้องของระบบ", "เหตุขัดข้อง", shown.map((r) => ({
      "เริ่มเกิดเหตุ": r.detLabel, "เรื่อง": r.title, "ระบบ": CATEGORY_TH[r.category], "สถานะ": INCIDENT_STATE_LABEL[incidentState(r)],
      "เริ่มลงมือเมื่อ": r.actLabel ?? "", "ผู้ใช้กลับมาทำงานได้เมื่อ": r.mitLabel ?? "", "ระบบกลับมาปกติเมื่อ": r.resLabel ?? "",
      "เริ่มลงมือใน (นาที)": cell(responseMinutes(r)),
      "ผู้ใช้เดือดร้อน (นาที)": r.resMs != null || r.mitMs != null ? cell(impactMinutesNow(r, nowMs)) : "",
      "รอผู้ให้บริการ (นาที)": r.resMs != null ? cell(waitMinutesNow(r, nowMs)) : "",
      "สาเหตุอยู่ที่": RESPONSIBILITY_TH[r.responsibility], "ผู้ให้บริการ": r.vendorName ?? "", "จากคำร้อง": r.requestNo ?? "",
      "สาเหตุ": r.cause ?? "", "การแก้ไข / หมายเหตุ": r.note ?? "",
    })));
  }

  const dash = <span className="nxrp-dash">—</span>;
  const [avgV, avgU] = big(m3.avg);
  const [impV, impU] = big(summary.userImpactCounted ? summary.userImpactTotal : null);
  const [waitV, waitU] = big(summary.vendorWaitCounted ? summary.vendorWaitTotal : null);
  const withinTarget = m3.avg != null && m3.target != null ? m3.avg <= m3.target : null;
  const cols = 9;

  const th = (key: IncidentSortKey, cls: string) => (
    <th className={cls} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className="nxi-sort" onClick={() => sortBy(key)}>{INCIDENT_SORT_LABEL[key]}<ChevronDown aria-hidden="true" /></button>
    </th>
  );

  const row = (r: IncidentViewRow) => {
    const isOpen = openId === r.id;
    const state = incidentState(r);
    const response = responseMinutes(r);
    const wait = waitMinutesNow(r, nowMs);
    return (
      <Fragment key={r.id}>
        <tr className={cn("row", isOpen && "open")}>
          <td className="c-d"><span className="k">เริ่มเกิดเหตุ</span><b>{r.detDate}</b> {r.detTime}</td>
          {/* ระบบอยู่บรรทัดรองใต้ชื่อเรื่อง ไม่มีคอลัมน์ของตัวเอง — ตารางที่ความกว้างเนื้อหา ~1100px (จอ 1440) ไม่พอสำหรับ 10 คอลัมน์ */}
          <td className="c-t"><Link href={`/incidents/${r.id}`}>{r.title}</Link><span className="sys">{CATEGORY_TH[r.category]}</span></td>
          <td className="c-b"><IncidentBarView row={r} nowMs={nowMs} scaleMinutes={scale} /></td>
          <td className={cn("c-n c-a", response == null && "none")}><span className="k">เริ่มลงมือใน</span>{response == null ? "ยังไม่บันทึก" : fmtMinutes(response)}</td>
          <td className="c-n c-u"><span className="k">ผู้ใช้เดือดร้อน</span>{fmtMinutes(impactMinutesNow(r, nowMs))}</td>
          <td className="c-n c-p"><span className="k">รอผู้ให้บริการ</span>{wait == null ? dash : fmtMinutes(wait)}</td>
          <td className={cn("c-w", r.responsibility === "undetermined" && "und")}><span className="k">ต้นเหตุ</span>{incidentOrigin(r)}</td>
          <td className="c-s"><span className="nxrp-pill" style={{ "--c": STATE_COLOR[state] } as CSSProperties}>{INCIDENT_STATE_LABEL[state]}</span></td>
          <td className="c-x">
            <button type="button" className="nxi-tog" aria-expanded={isOpen} aria-label={`${isOpen ? "ซ่อน" : "ดู"}รายละเอียด ${r.title}`} onClick={() => setOpenId(isOpen ? null : r.id)}>
              <ChevronDown aria-hidden="true" />
            </button>
          </td>
        </tr>
        {isOpen && (
          <tr className="more">
            <td colSpan={cols}>
              <div className="nxi-more">
                <IncidentPoints row={r} />
                <dl className="nxi-kv">
                  <div><dt>สาเหตุ</dt><dd>{r.cause ?? "ยังไม่ได้บันทึก"}</dd></div>
                  <div><dt>การแก้ไข / หมายเหตุ</dt><dd>{r.note ?? "ยังไม่ได้บันทึก"}</dd></div>
                  {r.requestNo && r.requestId && <div><dt>ที่มา</dt><dd><Link href={`/repairs/requests/${r.requestId}`}>คำร้อง {r.requestNo}</Link></dd></div>}
                </dl>
                <div className="nxi-more-act">
                  {canWrite && <button type="button" className="nxr-btn" onClick={() => setEditing((e) => ({ row: r, seq: (e?.seq ?? 0) + 1 }))}><Pencil aria-hidden="true" />แก้ไข</button>}
                  <Link href={`/incidents/${r.id}`} className="nxr-btn"><ArrowUpRight aria-hidden="true" />เปิดหน้ารายละเอียด</Link>
                  {canDelete && <IncidentDeleteButton id={r.id} title={r.title} onDeleted={() => { setOpenId(null); router.refresh(); }} />}
                </div>
              </div>
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  return (
    <div className="nxr nxrp nxi">
      <div className="nxr-wrap nx-enter">
        <header className="nxrp-title">
          <div>
            <h1>เหตุขัดข้องของระบบ</h1>
            <p>ทะเบียน downtime ของระบบส่วนกลาง</p>
          </div>
          <div className="nxi-head-r">
            <Link href="/reports/incidents" className="nxr-btn"><FileText aria-hidden="true" />รายงานเหตุขัดข้อง</Link>
            <Link href="/kpi" className="nxr-btn"><BarChart3 aria-hidden="true" />ตัวชี้วัด KPI</Link>
            {canWrite && <button type="button" className="nxr-btn pri" onClick={() => setEditing((e) => ({ row: null, seq: (e?.seq ?? 0) + 1 }))}><Plus aria-hidden="true" />บันทึกเหตุขัดข้อง</button>}
          </div>
        </header>

        <section className="nx-card nxi-now" aria-label="สถานะตอนนี้">
          {live.length > 0 ? (
            <div className="nxi-st" style={{ "--tone": "var(--nx-crit)" } as CSSProperties}>
              <h2>กำลังขัดข้อง {live.length} เหตุ</h2>
              <ul className="nxi-live">
                {live.map((r) => {
                  const marks = [true, r.actMs != null, r.mitMs != null, false];
                  return (
                    <li key={r.id}>
                      <Link href={`/incidents/${r.id}`}>{r.title}</Link>
                      {r.mitMs != null
                        ? <p>ผู้ใช้ทำงานได้ด้วยทางเลี่ยง รอระบบจริงมาแล้ว <b style={{ color: "var(--nx-warn)" }}>{fmtMinutes(waitMinutesNow(r, nowMs))}</b></p>
                        : <p>ผู้ใช้เดือดร้อนมาแล้ว <b>{fmtMinutes(impactMinutesNow(r, nowMs))}</b></p>}
                      <div className="nxi-marks" role="img" aria-label={`ลงเวลาแล้ว ${marks.filter(Boolean).length} จาก 4 จุด`}>
                        {marks.map((m, i) => <i key={i} className={m ? "on" : undefined} />)}
                      </div>
                      {canWrite && (
                        <div className="nxi-stamp">
                          {nextStamps(r).map((field) => (
                            <button key={field} type="button" className="nxr-btn" disabled={stamping} onClick={() => stamp(r, field)}><Clock aria-hidden="true" />{STAMP_BUTTON_LABEL[field]}</button>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : lastRestored ? (
            <div className="nxi-st" style={{ "--tone": "var(--nx-ok)" } as CSSProperties}>
              <h2>ระบบส่วนกลางปกติ</h2>
              <Link href={`/incidents/${lastRestored.id}`} className="nxi-days">
                <b>{Math.max(0, Math.floor((nowMs - (lastRestored.resMs ?? nowMs)) / 86400000))}<small>วัน</small></b>
                <span>ไม่มีเหตุขัดข้องนับจาก<br /><u>{lastRestored.title}</u> เมื่อ {lastRestored.resDate}</span>
              </Link>
            </div>
          ) : (
            <div className="nxi-st" style={{ "--tone": "var(--nx-muted)" } as CSSProperties}>
              <h2>ยังไม่มีเหตุขัดข้องที่บันทึกไว้</h2>
              <p>บันทึกเมื่อระบบส่วนกลางใช้งานไม่ได้ตั้งแต่ 10 นาทีขึ้นไป</p>
            </div>
          )}

          <div className="nxi-calw">
            <header><h2>52 สัปดาห์ล่าสุด</h2><span>{inYear} เหตุ</span></header>
            <div className="nxi-cal" aria-hidden="true">
              {days.map((d) => (
                <i key={d.key} className={cn(DAY_CLASS[d.level], monthFocus != null && d.monthIndex !== monthFocus && "dim") || undefined}
                  title={d.count ? `${d.key.slice(8, 10)} ${incidentMonthLabel(d.monthIndex)}: ${d.count} เหตุ ผู้ใช้เดือดร้อนนานสุด ${fmtMinutes(d.worstMinutes)}` : undefined} />
              ))}
            </div>
            <div className="nxi-mo" role="group" aria-label="กรองทะเบียนตามเดือน">
              {months.map((m) => (
                <button key={m.index} type="button" className={m.count ? "has" : undefined} disabled={!m.count} aria-pressed={m.count ? on({ by: "month", index: m.index }) : undefined}
                  aria-label={`${incidentMonthLabel(m.index)} ${m.count} เหตุ`} title={`${incidentMonthLabel(m.index)}: ${m.count} เหตุ`} onClick={() => pick({ by: "month", index: m.index })}>
                  {incidentMonthShort(m.index)}
                </button>
              ))}
            </div>
            <ul className="nxi-key" aria-label="ความหมายของสีในปฏิทิน: เวลาที่ผู้ใช้เดือดร้อนนานสุดของวันนั้น">
              <li style={{ "--c": "color-mix(in srgb, var(--imp) 42%, transparent)" } as CSSProperties}>ไม่ถึง 30 นาที</li>
              <li style={{ "--c": "color-mix(in srgb, var(--imp) 72%, transparent)" } as CSSProperties}>30 นาที ถึง 2 ชม.</li>
              <li style={{ "--c": "var(--imp)" } as CSSProperties}>นานกว่า 2 ชม.</li>
              <li style={{ "--c": "var(--nx-crit)" } as CSSProperties}>ยังไม่จบ</li>
            </ul>
          </div>
        </section>

        <section className="nx-card nxi-spans" aria-label="เวลาแยกตามเจ้าของ">
          <button type="button" className="nxi-span" aria-pressed={on({ by: "noAction" })} onClick={() => pick({ by: "noAction" })}>
            <span className="k"><i className="sw act" />เริ่มลงมือเฉลี่ย {m3.monthLabel}</span>
            <span className="v">{avgV}{avgU && <small>{avgU}</small>}</span>
            {m3.avg != null && m3.target != null && (
              <>
                <span className="nxi-goal" role="img" aria-label={`${withinTarget ? "อยู่ใน" : "เกิน"}เป้า ${m3.target} นาทีของ KPI M3`}
                  style={{ "--p": `${Math.min(100, (m3.avg / (m3.target * 2)) * 100).toFixed(1)}%`, "--tone": withinTarget ? "var(--nx-ok)" : "var(--nx-crit)" } as CSSProperties}><i /></span>
                <span className="s" style={{ color: "var(--nx-soft)" }}>{withinTarget ? "อยู่ในเป้า" : "เกินเป้า"} {m3.target} นาทีของ KPI M3</span>
              </>
            )}
            <span className="s">
              {m3.avg == null ? (m3.count ? "เหตุของเดือนนี้ยังไม่ได้บันทึกเวลาเริ่มลงมือ" : "เดือนนี้ยังไม่มีเหตุขัดข้อง") : `จาก ${m3.count} เหตุของเดือนนี้`}
              {summary.noActionTime > 0 && ` · ทั้งทะเบียนยังไม่บันทึกเวลา ${summary.noActionTime} เหตุ กดเพื่อดู`}
            </span>
          </button>
          <button type="button" className="nxi-span" aria-pressed={sort.key === "impact"}
            onClick={() => { const next = sort.key === "impact" ? DEFAULT_INCIDENT_SORT : { key: "impact" as const, dir: -1 as const }; setSort(next); reset(); if (next.key === "impact") toList(true); }}>
            <span className="k"><i className="sw imp" />ผู้ใช้เดือดร้อนรวม</span>
            <span className="v">{impV}{impU && <small>{impU}</small>}</span>
            <span className="s">รู้เหตุ ถึงผู้ใช้กลับมาทำงานได้ กดเพื่อเรียงจากนานสุด</span>
          </button>
          <button type="button" className="nxi-span" aria-pressed={on({ by: "wait" })} onClick={() => pick({ by: "wait" })}>
            <span className="k"><i className="sw wait" />รอผู้ให้บริการรวม</span>
            <span className="v">{waitV}{waitU && <small>{waitU}</small>}</span>
            <span className="s">ผู้ใช้ทำงานได้แล้ว ถึงระบบปกติจริง อยู่นอกมือ IT</span>
          </button>
        </section>

        <div className="nxi-two">
          <section className="nx-card nxi-c">
            <h2>ระบบที่ขัดข้อง</h2>
            {n ? (
              <>
                <div className="nxi-seg" aria-hidden="true">
                  {cats.filter((c) => c.n > 0).map((c, i) => <i key={c.key} style={{ "--v": c.n, "--c": shade(i) } as CSSProperties} />)}
                </div>
                <div className="nxi-cats">
                  {cats.map((c, i) => (
                    <button key={c.key} type="button" className="nxi-cat" disabled={!c.n} aria-pressed={c.n ? on({ by: "category", key: c.key }) : undefined} onClick={() => pick({ by: "category", key: c.key })}>
                      <i style={{ "--c": c.n ? shade(i) : "rgb(var(--nx-w) / 0.1)" } as CSSProperties} />
                      <span>{CATEGORY_TH[c.key]}</span><b>{c.n}</b><em>{Math.round((c.n / n) * 100)}%</em>
                    </button>
                  ))}
                </div>
              </>
            ) : <div className="nxrp-empty">ยังไม่มีรายการ</div>}
          </section>

          <section className="nx-card nxi-c">
            <h2>ต้นเหตุ</h2>
            {n ? (
              <div className="nxi-whos">
                <div className="nxi-whos-h" aria-hidden="true"><span>สาเหตุอยู่ที่</span><span>ครั้ง</span><span>รอผู้ให้บริการ</span><span>ผู้ใช้เดือดร้อน</span></div>
                {origins.map((o) => (
                  <button key={o.name} type="button" className={cn("nxi-who", o.undetermined && "und")} aria-pressed={on({ by: "origin", name: o.name })} onClick={() => pick({ by: "origin", name: o.name })}>
                    <span>{o.name}</span>
                    <span><i className="k">ครั้ง</i><b>{o.count}</b></span>
                    <span><i className="k">รอผู้ให้บริการ</i>{o.waitMinutes ? fmtMinutes(o.waitMinutes) : "—"}</span>
                    <span><i className="k">ผู้ใช้เดือดร้อน</i>{o.impactMinutes ? fmtMinutes(o.impactMinutes) : "—"}</span>
                  </button>
                ))}
              </div>
            ) : <div className="nxrp-empty">ยังไม่มีรายการ</div>}
          </section>
        </div>

        <section className="nxrp-box nx-still nxrp-list-anchor" id={LIST_ID} aria-label="ทะเบียนเหตุขัดข้อง">
          <div className="nxrp-bh">
            <h2>ทะเบียน · {focus || query.trim() ? `${shown.length} จาก ${n} รายการ` : `${n} รายการ`}{capped != null && n >= capped ? ` (ล่าสุด ${capped} รายการ)` : ""}</h2>
            <div className="nxrp-bh-r">
              {focus && (
                <button type="button" className="nxrp-fx" aria-label={`เอาตัวกรอง ${incidentFocusLabel(focus)} ออก`} onClick={() => { setFocus(null); reset(); }}>{incidentFocusLabel(focus)}<X aria-hidden="true" /></button>
              )}
              {(summary.noActionTime > 0 || undetermined > 0) && (
                <div className="nxi-todo" role="group" aria-label="รายการที่ยังกรอกไม่ครบ">
                  {summary.noActionTime > 0 && <button type="button" aria-pressed={on({ by: "noAction" })} onClick={() => pick({ by: "noAction" })}>ยังไม่บันทึกเวลาเริ่มลงมือ <b>{summary.noActionTime}</b></button>}
                  {undetermined > 0 && <button type="button" aria-pressed={on({ by: "origin", name: RESPONSIBILITY_TH.undetermined })} onClick={() => pick({ by: "origin", name: RESPONSIBILITY_TH.undetermined })}>ยังสรุปสาเหตุไม่ได้ <b>{undetermined}</b></button>}
                </div>
              )}
            </div>
          </div>
          <div className="nxi-tools">
            <input type="search" className="nxi-q" value={query} placeholder="ค้นหาเรื่อง สาเหตุ หรือผู้ให้บริการ" aria-label="ค้นหาในทะเบียน" onChange={(e) => { setQuery(e.target.value); reset(); }} />
            <div className="nxi-tools-r">
              <Select className="nxrp-sel nxi-sortsel" value={sort.key} aria-label="เรียงตาม" onChange={(e) => { setSort({ key: e.target.value as IncidentSortKey, dir: -1 }); reset(); }}>
                {SORT_KEYS.map((k) => <option key={k} value={k}>{`เรียงตาม: ${INCIDENT_SORT_LABEL[k]}`}</option>)}
              </Select>
              <div className="nx-seg" role="group" aria-label="การจัดกลุ่มรายการ">
                {GROUPS.map((g) => <button key={g.key} type="button" aria-pressed={groupBy === g.key} onClick={() => { setGroupBy(g.key); reset(); }}>{g.label}</button>)}
              </div>
              <button type="button" className="nxr-btn" disabled={!shown.length} onClick={exportXlsx}><Download aria-hidden="true" />ส่งออก Excel</button>
            </div>
          </div>

          {shown.length ? (
            <>
              <table className="nxi-led">
                <thead>
                  <tr>
                    {th("detected", "w-d")}
                    <th>เรื่อง</th><th className="w-b">ช่วงเวลา</th>
                    {th("response", "w-n")}{th("impact", "w-n")}{th("wait", "w-n")}
                    <th className="w-w">ต้นเหตุ</th><th className="w-s">สถานะ</th>
                    <th className="w-x"><span className="nx-sr">รายละเอียด</span></th>
                  </tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={g.key}>
                    {groupBy !== "none" && <tr className="grp"><th colSpan={cols} scope="colgroup">{g.key}<span>{g.total} รายการ</span></th></tr>}
                    {g.rows.map(row)}
                  </tbody>
                ))}
              </table>
              {shown.length > INCIDENT_PAGE_SIZES[0] && (
                <div className="nxi-pager">
                  <p>แสดง <b>{page.from}–{page.to}</b> จาก <b>{shown.length}</b> รายการ</p>
                  <div className="nxi-pager-r">
                    <Select className="nxrp-sel" value={pageSize} aria-label="จำนวนรายการต่อหน้า" onChange={(e) => { setPageSize(Number(e.target.value)); reset(); }}>
                      {INCIDENT_PAGE_SIZES.map((s) => <option key={s} value={s}>{`หน้าละ ${s} รายการ`}</option>)}
                    </Select>
                    <button type="button" className="nxr-btn" disabled={page.page <= 1} onClick={() => turn(page.page - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
                    <span className="pg" aria-live="polite">หน้า {page.page} จาก {page.pages}</span>
                    <button type="button" className="nxr-btn" disabled={page.page >= page.pages} onClick={() => turn(page.page + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="nxrp-none">
              <b>{n ? "ไม่มีรายการที่ตรงกับที่เลือก" : "ยังไม่มีเหตุขัดข้องที่บันทึกไว้"}</b>
              {n ? "ลบคำค้นหรือกดป้ายตัวกรองด้านบนเพื่อเอาออก" : "บันทึกเมื่อระบบส่วนกลางใช้งานไม่ได้ตั้งแต่ 10 นาทีขึ้นไป"}
            </div>
          )}
        </section>

        <ul className="nxi-foot nx-still">
          <li><b>บันทึกเมื่อ</b> ระบบส่วนกลางใช้งานไม่ได้ตั้งแต่ 10 นาทีขึ้นไป</li>
          <li><b>ไม่ต้องบันทึก</b> เครื่องของผู้ใช้รายคนเสีย</li>
          <li><b>หนึ่งสาเหตุ หนึ่งรายการ</b> ระบบอื่นที่ล่มตามให้เขียนไว้ในหมายเหตุ</li>
        </ul>
      </div>

      {canWrite && editing && (
        <IncidentFormDialog key={editing.seq} row={editing.row} vendors={vendors} open onOpenChange={(o) => { if (!o) setEditing(null); }} />
      )}
    </div>
  );
}
