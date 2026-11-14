"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { AlertTriangle, ArrowUpRight, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { calendarOnlyHref } from "@/lib/calendar-kinds";
import {
  CHANGE_TYPE_TH, RISK_TH, RISK_TONE, activeStep, canDecideChange, changeStatusView, fmtChangeMinutes, type Level,
} from "@/lib/changes";
import type { ChangeRow, ChangeSystemRow, PersonOption, ScheduleDay } from "@/lib/changes-server";
import { ChangeFormDialog, type ChangeFormOptions } from "@/components/changes/change-form-dialog";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-changes.css";

const LIST_ID = "nxcg-list";
const PAGE_SIZES = [25, 50, 100] as const;
type Focus = { by: "pend" | "soon" | "back" } | { by: "clash" | "biz"; label: string; ids: number[] } | { by: "sys"; id: number; label: string };
type SortKey = "start" | "no" | "risk";
const SORT_LABEL: Record<SortKey, string> = { start: "ช่วงลงมือ", no: "เลขที่", risk: "ความเสี่ยง" };
type GroupBy = "none" | "sys" | "status";
const GROUPS: { key: GroupBy; label: string }[] = [{ key: "none", label: "ไม่จัดกลุ่ม" }, { key: "sys", label: "ตามระบบ" }, { key: "status", label: "ตามสถานะ" }];
const LANE_STATUSES = new Set(["draft", "pending", "approved", "in_progress"]);

export type ChangeViewer = { email: string | null; employeeId: number | null; isAdmin: boolean };

/** ขั้นที่รอ "คนที่เปิดหน้า" ตัดสิน — กติกาเดียวกับ decideChangeStep ฝั่ง server (server ตรวจซ้ำเสมอ) */
export function waitsFor(row: ChangeRow, viewer: ChangeViewer): boolean {
  const step = activeStep(row.steps);
  if (!step) return false;
  if (!step.retroactive && row.status !== "pending") return false;
  const isImplementer = !!viewer.email && viewer.email.toLowerCase() === row.implementerEmail.toLowerCase();
  const full = row.steps.find((s) => s.id === step.id);
  return canDecideChange({ approverEmployeeId: step.approverEmployeeId, approverIsImplementer: full?.approverIsImplementer ?? false }, { employeeId: viewer.employeeId, isAdmin: viewer.isAdmin, isImplementer });
}

export function RiskMark({ level }: { level: Level }) {
  return (
    <span className="nxcg-risk" style={{ "--c": RISK_TONE[level] } as CSSProperties}>
      <i aria-hidden="true">{[1, 2, 3].map((n) => <b key={n} className={n <= level ? "on" : undefined} />)}</i>{RISK_TH[level]}
    </span>
  );
}
export function TypeMark({ type }: { type: ChangeRow["changeType"] }) {
  return (
    <span className={cn("nxcg-tag", type === "emergency" && "emer", type === "standard" && "std")}>
      {type === "emergency" && <AlertTriangle width={14} height={14} aria-hidden="true" />}{CHANGE_TYPE_TH[type]}
    </span>
  );
}

/**
 * ทะเบียนการเปลี่ยนแปลงระบบ (ธีม nx) — แบบที่ผู้ใช้เลือก: docs/mockups/changes-nx-a.html "ตารางช่วงลงมือ"
 * การ์ดตัวเลข 4 ใบ (กดกรอง) → ช่วงลงมือ 7/14 วันแยกตามระบบ (เตือนงานชนกัน/ลงในเวลาทำการ) → ทะเบียน
 * ความเสี่ยง/สายอนุมัติ/สถานะมาจาก lib/changes.ts · วันที่จัดรูปตามเวลาไทยจาก server · nowMs มาจาก server
 */
export function ChangesView({ rows, systems, days, businessHoursText, viewer, canCreate, canAdmin, nowMs, capped, options }: {
  rows: ChangeRow[]; systems: ChangeSystemRow[]; days: ScheduleDay[]; businessHoursText: string;
  viewer: ChangeViewer; canCreate: boolean; canAdmin: boolean; nowMs: number; capped: number | null;
  options: ChangeFormOptions & { employees: PersonOption[]; itHeadEmployeeId: number | null; directorEmployeeId: number | null };
}) {
  const [focus, setFocus] = useState<Focus | null>(null);
  const [query, setQuery] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>("none");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "start", dir: -1 });
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [span, setSpan] = useState<7 | 14>(7);
  const [formSeq, setFormSeq] = useState<number | null>(null);

  const n = rows.length;
  const missingApprovers = [options.itHeadEmployeeId == null && "หัวหน้า IT", options.directorEmployeeId == null && "ผู้อำนวยการ"].filter(Boolean) as string[];
  const status = useMemo(() => new Map(rows.map((r) => [r.id, changeStatusView(r)])), [rows]);
  const week = useMemo(() => new Set(days.slice(0, 7).map((d) => d.key)), [days]);
  const since90 = nowMs - 90 * 86400000;
  const pend = rows.filter((r) => r.status === "pending" || status.get(r.id)?.key === "retro" || (r.status === "in_progress" && r.steps.some((s) => s.retroactive && s.decision === "pending")));
  const mine = rows.filter((r) => waitsFor(r, viewer));
  const emerRetro = rows.filter((r) => r.changeType === "emergency" && r.steps.some((s) => s.retroactive && s.decision === "pending")).length;
  const soon = rows.filter((r) => (r.status === "pending" || r.status === "approved") && week.has(r.dayKey));
  const past90 = rows.filter((r) => r.status === "done" && r.plannedMs >= since90);
  const back = past90.filter((r) => r.result === "rolled_back");
  const rate = past90.length ? Math.round(((past90.length - back.length) / past90.length) * 100) : null;

  const hit = (r: ChangeRow) => {
    if (!focus) return true;
    switch (focus.by) {
      case "pend": return pend.includes(r);
      case "soon": return soon.includes(r);
      case "back": return back.includes(r);
      case "clash": case "biz": return focus.ids.includes(r.id);
      case "sys": return r.systemId === focus.id;
    }
  };
  const q = query.trim().toLowerCase();
  const match = (r: ChangeRow) => !q || [r.title, r.changeNo, r.systemName, r.implementerName, CHANGE_TYPE_TH[r.changeType]].some((v) => v.toLowerCase().includes(q));
  const groupKey = (r: ChangeRow) => (groupBy === "sys" ? r.systemName : (status.get(r.id)?.label ?? "").replace(/ ขั้น .+/, ""));
  const shown = useMemo(() => {
    const val = (r: ChangeRow) => (sort.key === "start" ? r.plannedMs : sort.key === "no" ? r.id : r.riskLevel * 10 + r.impact);
    const by = (a: ChangeRow, b: ChangeRow) => (val(a) - val(b)) * sort.dir || b.id - a.id;
    const list = rows.filter((r) => hit(r) && match(r));
    if (groupBy === "none") return list.sort(by);
    return list.sort((a, b) => (groupKey(a) !== groupKey(b) ? groupKey(a).localeCompare(groupKey(b), "th") : by(a, b)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, focus, q, sort, groupBy, status]);
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const page = Math.min(Math.max(1, pageNo), pages);
  const from = (page - 1) * pageSize;
  const pageRows = shown.slice(from, from + pageSize);
  const totals = new Map<string, number>();
  if (groupBy !== "none") for (const r of shown) totals.set(groupKey(r), (totals.get(groupKey(r)) ?? 0) + 1);

  // ───── ช่วงลงมือ ─────
  const lanedays = days.slice(0, span);
  const laneKeys = new Set(lanedays.map((d) => d.key));
  const lane = rows.filter((r) => LANE_STATUSES.has(r.status) && laneKeys.has(r.dayKey));
  const clashGroups = new Map<string, number[]>();
  for (const r of lane) if (r.clashWith.length) {
    const k = `${r.systemId}|${r.dayKey}`;
    clashGroups.set(k, [...new Set([...(clashGroups.get(k) ?? []), r.id, ...r.clashWith])]);
  }
  const bizIds = lane.filter((r) => r.inBusinessHours && r.status !== "draft").map((r) => r.id);
  const laneSystems = systems.filter((s) => s.isActive || lane.some((r) => r.systemId === s.id));
  const blockCls = (r: ChangeRow) => cn("nxcg-blk", r.status === "pending" && "pend", r.status === "draft" && "draft", r.status === "in_progress" && "run",
    r.inBusinessHours && "biz", r.clashWith.length > 0 && "clash");
  const blockLabel = (r: ChangeRow) => [`${r.changeNo} ${r.title}`, r.systemName, `${r.dateLabel} ${r.timeRange} น.`, status.get(r.id)?.label,
    r.clashWith.length ? "ชนกับงานอื่นในระบบเดียวกัน" : null, r.inBusinessHours ? `ลงในเวลาทำการ ระบบหยุด ${fmtChangeMinutes(r.downtimeMinutes)}` : null].filter(Boolean).join(" · ");

  function toList() {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(LIST_ID)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }
  const same = (a: Focus | null, b: Focus) => !!a && a.by === b.by && ("ids" in a ? "ids" in b && a.label === b.label : "id" in a ? "id" in b && a.id === b.id : true);
  function pick(f: Focus) { const next = same(focus, f) ? null : f; setFocus(next); setPageNo(1); if (next) toList(); }
  const focusLabel = (f: Focus) => ("label" in f ? f.label : f.by === "pend" ? "รออนุมัติ" : f.by === "soon" ? "ลงมือ 7 วันข้างหน้า" : "ย้อนกลับใน 90 วัน");
  function sortBy(key: SortKey) { setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 })); setPageNo(1); }
  function exportXlsx() {
    void downloadXlsxSingle("การเปลี่ยนแปลงระบบ", "การเปลี่ยนแปลง", shown.map((r) => ({
      "เลขที่": r.changeNo, "เรื่อง": r.title, "ระบบ": r.systemName, "ประเภท": CHANGE_TYPE_TH[r.changeType], "ความเสี่ยง": RISK_TH[r.riskLevel],
      "วันลงมือ": r.dateLabel, "เวลา": r.timeRange, "ระบบหยุด (นาที)": r.downtimeMinutes, "ผู้ลงมือ": r.implementerName,
      "สถานะ": status.get(r.id)?.label ?? "", "เริ่มจริง": r.startedLabel ?? "", "เสร็จจริง": r.endedLabel ?? "", "ระบบหยุดจริง (นาที)": r.actualDowntimeMinutes ?? "",
      "เหตุผล": r.reason, "แผนย้อนกลับ": r.rollbackPlan, "ผล/หมายเหตุ": r.resultNote ?? "",
    })));
  }

  const pod = (tone: string, k: string, v: React.ReactNode, sub: string, pressed: boolean | undefined, onClick: () => void, zero: boolean) => (
    <button type="button" className={cn("nxrp-pod", zero && "zero")} style={{ "--c": `var(--nx-${tone})` } as CSSProperties} aria-pressed={pressed} onClick={onClick}>
      <span className="k">{k}</span><span className={cn("v", typeof v !== "number" && "m")}>{v}</span><span className="s">{sub}</span>
    </button>
  );
  const th = (key: SortKey, cls: string) => (
    <th className={cls} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className="nxcg-sort" onClick={() => sortBy(key)}>{SORT_LABEL[key]}<ChevronDown aria-hidden="true" /></button>
    </th>
  );

  return (
    <div className="nxr nxrp nxcg">
      <div className="nxr-wrap nx-enter">
        <header className="nxrp-title">
          <div>
            <h1>การเปลี่ยนแปลงระบบ</h1>
            <p>ขอ · อนุมัติ · ลงมือ · บันทึกผล ทุกครั้งที่แก้ระบบ {systems.filter((s) => s.isActive && s.code !== "OTHER").map((s) => s.name).join(" ")}</p>
          </div>
          <div className="nxcg-head-r">
            <Link href={calendarOnlyHref("change", "changes")} className="nxr-btn"><CalendarRange aria-hidden="true" />ดูในปฏิทิน</Link>
            {canCreate && <button type="button" className="nxr-btn pri" onClick={() => setFormSeq((s) => (s ?? 0) + 1)}><Plus aria-hidden="true" />ขอเปลี่ยนแปลง</button>}
          </div>
        </header>

        {/* ตั้งผู้อนุมัติอยู่ที่ /settings/change-approval (ผู้ดูแลระบบ) — แถบนี้เห็นเฉพาะผู้ดูแลระบบ และเฉพาะตอนยังตั้งไม่ครบ */}
        {canAdmin && missingApprovers.length > 0 && (
          <p className="nxcg-note warn nxcg-setnote">
            ยังไม่ได้ตั้ง {missingApprovers.join(" และ ")} — ระหว่างนี้ผู้ดูแลระบบอนุมัติแทน และไม่มีการ์ด LINE ส่งให้ใคร
            <Link href="/settings/change-approval">ตั้งผู้อนุมัติ</Link>
          </p>
        )}

        <div className="nxrp-pods">
          {pod(mine.length ? "warn" : "ok", "รออนุมัติ", pend.length,
            pend.length ? `รอคุณ ${mine.length} ใบ${emerRetro ? ` · ฉุกเฉินรออนุมัติย้อนหลัง ${emerRetro}` : ""}` : "ไม่มีใบค้างอนุมัติ",
            same(focus, { by: "pend" }), () => pick({ by: "pend" }), !pend.length)}
          {pod("info", "ลงมือ 7 วันข้างหน้า", soon.length, soon.length ? `ยังรออนุมัติ ${soon.filter((r) => r.status === "pending").length} ใบ` : "ยังไม่มีงานกำหนดไว้",
            same(focus, { by: "soon" }), () => pick({ by: "soon" }), !soon.length)}
          {pod(rate == null ? "info" : rate >= 90 ? "ok" : "warn", "สำเร็จโดยไม่ย้อนกลับ",
            rate == null ? "—" : <>{rate}<small>%</small></>, past90.length ? `90 วันล่าสุด · ลงมือ ${past90.length} ใบ` : "ยังไม่มีงานที่ลงมือแล้ว",
            undefined, () => { setFocus(null); setPageNo(1); toList(); }, !past90.length)}
          {pod(back.length ? "crit" : "ok", "ย้อนกลับ", back.length, back.length ? "90 วันล่าสุด · กดเพื่อดูว่าเกิดอะไรขึ้น" : "ไม่มีงานย้อนกลับใน 90 วัน",
            same(focus, { by: "back" }), () => pick({ by: "back" }), !back.length)}
        </div>

        {n > 0 && (
          <section className="nx-card nxcg-sch" aria-labelledby="nxcg-sch-h">
            <div className="nxcg-sch-h">
              <h2 id="nxcg-sch-h">ช่วงลงมือ {span} วันข้างหน้า</h2>
              <div className="nx-seg" role="group" aria-label="ช่วงที่แสดง">
                {([7, 14] as const).map((d) => <button key={d} type="button" aria-pressed={span === d} onClick={() => setSpan(d)}>{d} วัน</button>)}
              </div>
            </div>
            {(clashGroups.size > 0 || bizIds.length > 0) && (
              <div className="nxcg-warns">
                {[...clashGroups.values()].map((ids) => {
                  const r = rows.find((x) => x.id === ids[0])!;
                  const label = `${r.systemName} มี ${ids.length} งานใน ${r.dateLabel}`;
                  return (
                    <button key={ids.join(",")} type="button" className="nxcg-warn" aria-pressed={!!focus && focus.by === "clash" && "label" in focus && focus.label === label} onClick={() => pick({ by: "clash", label, ids })}>
                      <AlertTriangle aria-hidden="true" />{label}
                    </button>
                  );
                })}
                {bizIds.length > 0 && (
                  <button type="button" className="nxcg-warn biz" aria-pressed={focus?.by === "biz"} onClick={() => pick({ by: "biz", label: "ลงในเวลาทำการ", ids: bizIds })}>
                    <Clock aria-hidden="true" />ลงในเวลาทำการแล้วระบบหยุด {bizIds.length} งาน
                  </button>
                )}
              </div>
            )}
            <div className="nxcg-lane" style={{ "--days": span } as CSSProperties} role="table" aria-label={`ช่วงลงมือ ${span} วันข้างหน้า แยกตามระบบ`}>
              <div className="corner" role="columnheader">ระบบ</div>
              {lanedays.map((d) => (
                <div key={d.key} role="columnheader" className={cn("hd", d.isToday && "today", d.off && "off")}>
                  {d.weekday}<b>{d.day}</b>
                  {d.holiday ? <small title={d.holiday}>{d.holiday}</small> : (d.day === 1 || d.isToday) ? <small style={{ color: "var(--nx-muted)" }}>{d.month}</small> : null}
                </div>
              ))}
              {laneSystems.map((s) => (
                <div key={s.id} role="row" style={{ display: "contents" }}>
                  <div className="sys" role="rowheader">{s.name}{s.description && <small>{s.description}</small>}</div>
                  {lanedays.map((d) => (
                    <div key={d.key} role="cell" className={cn("cell", d.off && "off")}>
                      {lane.filter((r) => r.systemId === s.id && r.dayKey === d.key).sort((a, b) => a.plannedMs - b.plannedMs).map((r) => (
                        <Link key={r.id} href={`/changes/${r.changeNo}`} className={blockCls(r)} aria-label={blockLabel(r)} title={blockLabel(r)}>
                          <span className="t">{r.timeRange}</span><span className="n">{r.title}</span>
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <ul className="nxcg-agenda">
              {lanedays.map((d) => {
                const list = lane.filter((r) => r.dayKey === d.key).sort((a, b) => a.plannedMs - b.plannedMs);
                if (!list.length && !d.off && !d.isToday) return null;
                return (
                  <li key={d.key}>
                    <h3 className={d.isToday ? "today" : undefined}>{d.isToday ? "วันนี้ · " : ""}{d.weekday} {d.day} {d.month}{d.holiday ? <small>{d.holiday}</small> : d.off ? <small>วันหยุด</small> : null}</h3>
                    {list.length ? (
                      <ul>
                        {list.map((r) => (
                          <li key={r.id}>
                            <Link href={`/changes/${r.changeNo}`} className="nxcg-ag">
                              <span className="t">{r.timeRange}</span><span className="n">{r.title}</span>
                              <span className="m">
                                <span>{r.systemName}</span><span>{status.get(r.id)?.label}</span>
                                {r.clashWith.length > 0 && <span className="x">ชนกับงานอื่นใน {r.systemName}</span>}
                                {r.inBusinessHours && <span className="b">ลงในเวลาทำการ</span>}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="none">ไม่มีงาน</p>}
                  </li>
                );
              })}
              {!lane.length && <li><p className="none">ไม่มีงานที่กำหนดลงมือใน {span} วันข้างหน้า</p></li>}
            </ul>
            <ul className="nxcg-legend">
              <li><i />อนุมัติแล้ว</li><li><i className="pend" />ยังรออนุมัติ</li>
              <li className="lane-only"><i className="biz" />ลงในเวลาทำการ ({businessHoursText})</li><li className="lane-only"><i className="off" />วันหยุด</li>
            </ul>
          </section>
        )}

        <section className="nxrp-box nx-still" id={LIST_ID} aria-label="ทะเบียนใบขอเปลี่ยนแปลง">
          <div className="nxrp-bh">
            <h2>ทะเบียน · {focus || q ? `${shown.length} จาก ${n} ใบ` : `${n} ใบ`}{capped != null ? ` (ล่าสุด ${capped} ใบ)` : ""}</h2>
            <div className="nxrp-bh-r">
              {focus && <button type="button" className="nxrp-fx" aria-label={`เอาตัวกรอง ${focusLabel(focus)} ออก`} onClick={() => { setFocus(null); setPageNo(1); }}>{focusLabel(focus)}<X aria-hidden="true" /></button>}
            </div>
          </div>
          {n > 0 && (
            <div className="nxcg-tools">
              <input type="search" className="nxcg-q" value={query} placeholder="ค้นหาเรื่อง เลขที่ ระบบ หรือผู้ลงมือ" aria-label="ค้นหาในทะเบียน" onChange={(e) => { setQuery(e.target.value); setPageNo(1); }} />
              <div className="nxcg-tools-r">
                <Select className="nxrp-sel nxcg-sortsel" value={sort.key} aria-label="เรียงตาม" onChange={(e) => { setSort({ key: e.target.value as SortKey, dir: -1 }); setPageNo(1); }}>
                  {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => <option key={k} value={k}>{`เรียงตาม: ${SORT_LABEL[k]}`}</option>)}
                </Select>
                <div className="nx-seg" role="group" aria-label="การจัดกลุ่มรายการ">
                  {GROUPS.map((g) => <button key={g.key} type="button" aria-pressed={groupBy === g.key} onClick={() => { setGroupBy(g.key); setPageNo(1); }}>{g.label}</button>)}
                </div>
                <button type="button" className="nxr-btn" disabled={!shown.length} onClick={exportXlsx}><Download aria-hidden="true" />ส่งออก Excel</button>
              </div>
            </div>
          )}
          {shown.length ? (
            <>
              <table className="nxcg-list">
                <thead>
                  <tr>
                    <th>เรื่อง</th>{th("no", "w-no")}<th className="w-sy">ระบบ</th><th className="w-ty">ประเภท</th>{th("risk", "w-rk")}{th("start", "w-wd")}
                    <th className="w-by">ผู้ลงมือ</th><th className="w-st">สถานะ</th><th className="w-x"><span className="nx-sr">เปิด</span></th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r, i) => {
                    const st = status.get(r.id)!;
                    const g = groupBy !== "none" && (i === 0 || groupKey(pageRows[i - 1]) !== groupKey(r)) ? groupKey(r) : null;
                    return [
                      g && <tr key={`g-${g}`} className="grp"><th colSpan={9} scope="colgroup">{g}<span>{totals.get(g)} ใบ</span></th></tr>,
                      <tr key={r.id} className="row">
                        <td className="c-tt">
                          <span className="k">เรื่อง</span><Link href={`/changes/${r.changeNo}`}>{r.title}</Link>
                          {r.incident ? <span className="sub x">ทำให้เกิดเหตุขัดข้อง: {r.incident.title}</span> : r.sourceRequest ? <span className="sub">จากคำร้อง {r.sourceRequest.requestNo}</span> : null}
                        </td>
                        <td className="c-no"><span className="k">เลขที่</span>{r.changeNo}</td>
                        <td className="c-sy"><span className="k">ระบบ</span>{r.systemName}</td>
                        <td className="c-ty"><span className="k">ประเภท</span><TypeMark type={r.changeType} /></td>
                        <td className="c-rk"><span className="k">ความเสี่ยง</span><RiskMark level={r.riskLevel} /></td>
                        <td className="c-wd"><span className="k">ช่วงลงมือ</span><b>{r.dateLabel}</b> {r.timeRange} น.</td>
                        <td className="c-by"><span className="k">ผู้ลงมือ</span>{r.implementerName}</td>
                        <td className="c-st"><span className="nxrp-pill" style={{ "--c": st.tone } as CSSProperties}>{st.label}</span>{st.sub && <span className="sub">{st.sub}</span>}</td>
                        <td className="c-x"><Link href={`/changes/${r.changeNo}`} className="nxcg-ib" aria-label={`เปิดใบ ${r.changeNo} ${r.title}`} title="เปิดใบ"><ArrowUpRight aria-hidden="true" /></Link></td>
                      </tr>,
                    ];
                  })}
                </tbody>
              </table>
              {shown.length > PAGE_SIZES[0] && (
                <div className="nxcg-pager">
                  <p>แสดง <b>{from + 1}–{from + pageRows.length}</b> จาก <b>{shown.length}</b> ใบ</p>
                  <div className="nxcg-pager-r">
                    <Select className="nxrp-sel" value={pageSize} aria-label="จำนวนรายการต่อหน้า" onChange={(e) => { setPageSize(Number(e.target.value)); setPageNo(1); }}>
                      {PAGE_SIZES.map((s) => <option key={s} value={s}>{`หน้าละ ${s} ใบ`}</option>)}
                    </Select>
                    <button type="button" className="nxr-btn" disabled={page <= 1} onClick={() => { setPageNo(page - 1); toList(); }}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
                    <span className="pg" aria-live="polite">หน้า {page} จาก {pages}</span>
                    <button type="button" className="nxr-btn" disabled={page >= pages} onClick={() => { setPageNo(page + 1); toList(); }}>ถัดไป<ChevronRight aria-hidden="true" /></button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="nxrp-none">
              <b>{n ? "ไม่มีใบที่ตรงกับที่เลือก" : "ยังไม่มีใบขอเปลี่ยนแปลง"}</b>
              {n ? "ลบคำค้นหรือกดป้ายตัวกรองด้านบนเพื่อเอาออก" : "กด ขอเปลี่ยนแปลง ก่อนแก้ระบบทุกครั้ง · แก้ด่วนตอนระบบล่มเลือกประเภทฉุกเฉิน ลงมือก่อนแล้วขออนุมัติย้อนหลังได้"}
            </div>
          )}
        </section>
      </div>

      {canCreate && formSeq != null && (
        <ChangeFormDialog key={formSeq} row={null} systems={systems.filter((s) => s.isActive)} options={options} viewerEmail={viewer.email} rows={rows} onClose={() => setFormSeq(null)} />
      )}
    </div>
  );
}
