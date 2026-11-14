"use client";

import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { REPAIR_OUTCOME_LABEL } from "@/lib/repair-outcome";
import {
  REPORT_KIND_LABEL, REPORT_OUTCOME_SHORT, REPORT_STATE_LABEL, focusLabel, matchesFocus, sameFocus, summarizeReport,
  type ReportFocus, type ReportRow, type ReportState,
} from "@/lib/repair-report";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-repair-report.css";

export type ReportTrendMonth = { key: string; label: string; n: number; claims: number; cost: number; inRange: boolean };

const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");
const STATE_COLOR: Record<ReportState, string> = { done: "var(--nx-ok)", active: "var(--nx-warn)", cancelled: "rgb(var(--nx-w) / 0.28)" };
const STATE_ORDER: ReportState[] = ["done", "active", "cancelled"];
const RING = 2 * Math.PI * 80;

/**
 * หน้ารายงานงานซ่อม / บำรุงรักษา (ธีม nx) — แบบที่อนุมัติ: docs/mockups/repair-report-nx-minimal-b.html
 * ชิ้นส่วนสรุปทุกชิ้นกดได้: กรอง "รายการงานซ่อม" ด้านล่างแล้วเลื่อนลงไปให้ (กดซ้ำเพื่อเอาตัวกรองออก)
 * ตัวเลขทั้งหมดมาจาก summarizeReport() ชุดเดียวกับที่ page.tsx ใช้สร้าง PDF — ที่นี่ไม่คำนวณสูตรเอง
 * วันที่ทุกค่า server จัดรูปตามเวลาไทยมาแล้ว (row.startLabel / endLabel)
 */
export function RepairReportView({ rows, trend, periodLabel, rangeLabel, generatedAt, toolbar }: {
  rows: ReportRow[];
  /** 12 เดือนล่าสุด เรียงเก่า→ใหม่ — ไม่ขึ้นกับช่วงที่เลือก (inRange บอกว่าเดือนนั้นอยู่ในช่วงหรือไม่) */
  trend: ReportTrendMonth[];
  periodLabel: string; rangeLabel: string; generatedAt: string;
  toolbar: ReactNode;
}) {
  const [focus, setFocus] = useState<ReportFocus | null>(null);
  const [listBy, setListBy] = useState<"date" | "category">("date");
  const listRef = useRef<HTMLElement>(null);

  const sum = useMemo(() => summarizeReport(rows), [rows]);
  const shown = useMemo(() => rows.filter((r) => matchesFocus(r, focus)), [rows, focus]);
  const n = sum.n;

  function pick(next: ReportFocus | null) {
    const value = sameFocus(focus, next) ? null : next;
    setFocus(value);
    if (value) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      listRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    }
  }
  const on = (f: ReportFocus) => sameFocus(focus, f);

  const ring = STATE_ORDER.map((st, i) => {
    const count = sum.states[st];
    if (!count || !n) return null;
    const before = STATE_ORDER.slice(0, i).reduce((s, k) => s + sum.states[k], 0);
    const len = (count / n) * RING, gap = count === n ? 0 : 3, dash = Math.max(0, len - gap);
    return <circle key={st} cx={100} cy={100} r={80} fill="none" strokeWidth={14} stroke={STATE_COLOR[st]} strokeDasharray={`${dash} ${RING - dash}`} strokeDashoffset={-(before / n) * RING} transform="rotate(-90 100 100)" />;
  });
  const outcomeMax = Math.max(1, ...sum.outcomes.map((o) => o.count));
  const trendMax = Math.max(1, ...trend.map((m) => m.n));
  const catMax = Math.max(1, ...sum.categories.map((c) => c.n));

  const row = (r: ReportRow) => (
    <tr key={r.no} className={cn("row", r.state === "cancelled" && "off")}>
      <td className="c-no"><Link href={r.href} className="nxrp-id" translate="no">{r.no}</Link></td>
      <td className="c-m"><b title={r.detail}>{r.detail}</b><span className="nxr-tag">{r.typeLabel}</span></td>
      <td className="c-a"><b>{r.assetLabel}</b><span><span className="nxrp-id" translate="no">{r.assetId}</span>{listBy === "date" ? ` · ${r.category}` : ""}</span></td>
      <td className="c-v"><span className="k">ร้าน / ช่าง</span>{r.vendor ?? <span className="nxrp-dash">—</span>}</td>
      <td className="c-d"><span className="k">ช่วงเวลา</span><span>{r.startLabel ?? "ไม่ระบุวันเริ่ม"}</span><span className="to">{r.endLabel ? `ถึง ${r.endLabel}` : "ยังไม่เสร็จ"}</span></td>
      <td className="c-c r">{(r.cost ?? 0) > 0 ? baht(r.cost ?? 0) : r.cost === 0 ? <span className="nxrp-dash">ไม่มีค่าใช้จ่าย</span> : <span className="nxrp-dash">—</span>}</td>
      <td className="c-s">
        <span className="nxrp-pill" style={{ "--c": STATE_COLOR[r.state] } as CSSProperties}>{r.statusLabel}</span>
        {r.outcome && <span className="nxrp-o" title={REPAIR_OUTCOME_LABEL[r.outcome]}>{REPORT_OUTCOME_SHORT[r.outcome]}</span>}
      </td>
    </tr>
  );
  // ปุ่มการ์ดตัวเลข — ฟังก์ชันธรรมดา ไม่ใช่ component (ประกาศ component ในตัว render จะ remount ทุกครั้ง)
  const pod = (tone: string, label: string, value: ReactNode, sub: string, target: ReportFocus | null, opts: { zero?: boolean; money?: boolean; progress?: number } = {}) => (
    <button type="button" className={cn("nxrp-pod", `c-${tone}`, opts.zero && "zero")} aria-pressed={target ? on(target) : undefined}
      aria-label={`${label} ${typeof value === "string" || typeof value === "number" ? value : ""} กดเพื่อ${target ? "ดูเฉพาะรายการกลุ่มนี้" : "ดูรายการทั้งหมด"}`}
      onClick={() => (target ? pick(target) : (setFocus(null), listRef.current?.scrollIntoView({ block: "start" })))}>
      <span className="k">{label}</span>
      <span className={cn("v", opts.money && "m")}>{value}</span>
      <span className="s">{sub}</span>
      {opts.progress != null && <span className="mini" aria-hidden="true"><i style={{ width: `${Math.round(opts.progress * 100)}%` }} /></span>}
    </button>
  );

  return (
    <div className="nxr nxrp">
      <div className="nxr-wrap nx-enter">
        {toolbar}

        <div className="nxrp-sum">
          <header className="nxrp-title">
            <div>
              <h1>รายงานงานซ่อม / บำรุงรักษา</h1>
              <p><b>{periodLabel}</b> · {rangeLabel}</p>
            </div>
            <p>ข้อมูล ณ {generatedAt}</p>
          </header>

          <div className="nxrp-pods">
            {pod("info", "งานทั้งหมด", n, n ? `ซ่อม ${sum.repairs} · เคลมประกัน ${sum.claims}` : "ไม่มีงานในช่วงนี้", null, { zero: n === 0 })}
            {pod("ok", "รับคืนแล้ว", sum.returned, n ? `${pct(sum.returned, n)} ของงานทั้งหมด` : "—", { by: "returned" }, { zero: sum.returned === 0, progress: n ? sum.returned / n : 0 })}
            {pod("warn", "ค่าซ่อมรวม", sum.costedCount ? baht(sum.cost) : 0, sum.costedCount ? `จาก ${sum.costedCount} ใบ · เฉลี่ย ${baht(sum.cost / sum.costedCount)} ต่อใบ` : "ยังไม่มีใบที่มีค่าใช้จ่าย", { by: "costed" }, { zero: sum.costedCount === 0, money: sum.costedCount > 0 })}
            {pod(sum.unrepairable ? "crit" : "ok", "ซ่อมไม่ได้", sum.unrepairable, sum.unrepairable ? `${pct(sum.unrepairable, sum.returned)} ของใบที่รับคืนแล้ว` : "ไม่มีเครื่องที่ซ่อมไม่ได้ในช่วงนี้", { by: "unrepairable" }, { zero: sum.unrepairable === 0 })}
          </div>

          <div className="nxrp-two">
            <section className="nx-card nxrp-c">
              <h2>งานจบอย่างไร</h2>
              {n ? (
                <div className="nxrp-ringrow">
                  <div className="nxrp-ring">
                    <svg viewBox="0 0 200 200" aria-hidden="true">
                      <circle cx={100} cy={100} r={80} fill="none" strokeWidth={14} style={{ stroke: "rgb(var(--nx-w) / 0.05)" }} />
                      {ring}
                    </svg>
                    <div><b>{pct(sum.states.done, n)}</b><span>{REPORT_STATE_LABEL.done}</span></div>
                  </div>
                  <div className="nxrp-rows">
                    {STATE_ORDER.map((st) => (
                      <button key={st} type="button" className="nxrp-row" aria-pressed={on({ by: "state", state: st })} onClick={() => pick({ by: "state", state: st })}>
                        <i style={{ background: STATE_COLOR[st] }} /><span>{REPORT_STATE_LABEL[st]}</span><b>{sum.states[st]}</b><em>{pct(sum.states[st], n)}</em>
                      </button>
                    ))}
                  </div>
                </div>
              ) : <div className="nxrp-empty">ไม่มีงานในช่วงนี้</div>}
            </section>

            <section className="nx-card nxrp-c">
              <h2>ผลการซ่อมของใบที่รับคืนแล้ว{sum.returned ? ` · ${sum.returned} ใบ` : ""}</h2>
              <div className="nxrp-outs">
                {sum.returned ? (
                  <div className="nxrp-bars">
                    {sum.outcomes.map((o) => (
                      <button key={o.key} type="button" className={cn("nxrp-barrow", !o.count && "zero")} aria-pressed={on({ by: "outcome", outcome: o.key })} onClick={() => pick({ by: "outcome", outcome: o.key })}>
                        <span>{o.label}</span><span className="t"><i style={{ width: `${(o.count / outcomeMax) * 100}%` }} /></span><b>{o.count}</b>
                      </button>
                    ))}
                  </div>
                ) : <div className="nxrp-empty">ยังไม่มีใบที่รับคืนในช่วงนี้</div>}
                {sum.topCost && sum.topCost.cost > 0 && (
                  <button type="button" className="nxrp-top1" onClick={() => pick({ by: "category", name: sum.topCost!.name })}>
                    <span>หมวดที่จ่ายมากที่สุด</span>
                    <b>{sum.topCost.name}</b>
                    <em>{baht(sum.topCost.cost)} · {pct(sum.topCost.cost, sum.cost)} ของค่าซ่อมทั้งหมด</em>
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>

        <section className="nx-card nxrp-trend">
          <header>
            <h2>งานซ่อม 12 เดือนล่าสุด ตามวันที่ส่งซ่อม</h2>
            <div className="nxrp-key">
              <span style={{ "--c": "var(--nx-fill-a)" } as CSSProperties}>ซ่อม</span>
              <span style={{ "--c": "var(--nx-info)" } as CSSProperties}>เคลมประกัน</span>
              <span style={{ "--c": "transparent" } as CSSProperties}>ตัวเลขล่าง = ค่าซ่อมของเดือน · เดือนนอกช่วงที่เลือกจางลง</span>
            </div>
          </header>
          <div className="nxrp-months">
            {trend.map((m) => (
              <div key={m.key} className={cn("nxrp-mo", m.inRange ? "in" : "out")} title={`${m.label}: ${m.n} งาน${m.claims ? ` (เคลม ${m.claims})` : ""} · ${baht(m.cost)}`}>
                <b>{m.n || ""}</b>
                <div className="bar" style={{ "--h": `${(m.n / trendMax) * 100}%` } as CSSProperties}>
                  {m.claims > 0 && <i style={{ "--v": m.claims, "--c": "var(--nx-info)" } as CSSProperties} />}
                  {m.n - m.claims > 0 && <i className="rp" style={{ "--v": m.n - m.claims } as CSSProperties} />}
                </div>
                <span>{m.label}</span>
                <em>{m.cost ? baht(m.cost) : "—"}</em>
              </div>
            ))}
          </div>
        </section>

        <section className="nxrp-box nx-still">
          <div className="nxrp-bh"><h2>ประเภทอุปกรณ์ × ชนิดงาน</h2><span>{sum.categories.length} ประเภท · กดชื่อประเภทเพื่อดูรายการ</span></div>
          {n ? (
            <div className="nxrp-scroll">
              <table className="nxrp-x">
                <thead>
                  <tr>
                    <th scope="col">ประเภทอุปกรณ์</th>
                    {sum.kinds.map((k) => <th key={k} scope="col">{REPORT_KIND_LABEL[k]}</th>)}
                    <th scope="col">รวม</th><th scope="col">ค่าซ่อม</th>
                  </tr>
                </thead>
                <tbody>
                  {sum.categories.map((c) => (
                    <tr key={c.name}>
                      <th scope="row"><button type="button" className="nxrp-catbtn" aria-pressed={on({ by: "category", name: c.name })} onClick={() => pick({ by: "category", name: c.name })}>{c.name}</button></th>
                      {sum.kinds.map((k) => (c.byKind[k] ? <td key={k}>{c.byKind[k]}</td> : <td key={k} className="z">·</td>))}
                      <td className="sum">{c.n}<span className="share" style={{ "--p": `${(c.n / catMax) * 100}%` } as CSSProperties} /></td>
                      {c.cost ? <td>{baht(c.cost)}</td> : <td className="z">—</td>}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">รวม</th>
                    {sum.kinds.map((k) => <td key={k}>{rows.filter((r) => r.kind === k).length}</td>)}
                    <td>{n}<span className="share" style={{ "--p": "0%", visibility: "hidden" } as CSSProperties} /></td>
                    <td>{baht(sum.cost)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : <div className="nxrp-none"><b>ไม่มีงานซ่อมในช่วงนี้</b></div>}
        </section>

        <section className="nxrp-box nx-still nxrp-list-anchor" ref={listRef} aria-label="รายการงานซ่อม">
          <div className="nxrp-bh">
            <h2>รายการงานซ่อม · {focus ? `${shown.length} จาก ${n} รายการ` : `${n} รายการ`}</h2>
            <div className="nxrp-bh-r">
              {focus && (
                <button type="button" className="nxrp-fx" aria-label={`เอาตัวกรอง ${focusLabel(focus)} ออก`} onClick={() => setFocus(null)}>{focusLabel(focus)}<X aria-hidden="true" /></button>
              )}
              <div className="nx-seg" role="group" aria-label="การเรียงรายการ">
                <button type="button" aria-pressed={listBy === "date"} onClick={() => setListBy("date")}>เรียงตามวันที่</button>
                <button type="button" aria-pressed={listBy === "category"} onClick={() => setListBy("category")}>จัดกลุ่มตามประเภท</button>
              </div>
            </div>
          </div>
          {shown.length ? (
            <table className="nxrp-list">
              <thead>
                <tr>
                  <th className="w-no">เลขที่</th><th>อาการ / รายละเอียด</th><th className="w-a">อุปกรณ์</th><th className="w-v">ร้าน / ช่าง</th>
                  <th className="w-d">เริ่ม – เสร็จ</th><th className="w-c r">ค่าใช้จ่าย</th><th className="w-s">สถานะ</th>
                </tr>
              </thead>
              {listBy === "date" ? <tbody>{shown.map(row)}</tbody> : sum.categories.map((c) => {
                const list = shown.filter((r) => r.category === c.name);
                if (!list.length) return null;
                const cost = list.reduce((s, r) => s + (r.cost ?? 0), 0);
                return (
                  <tbody key={c.name}>
                    <tr className="grp"><th colSpan={7} scope="colgroup">{c.name}<span>{list.length} งาน · {cost ? baht(cost) : "ไม่มีค่าใช้จ่าย"}</span></th></tr>
                    {list.map(row)}
                  </tbody>
                );
              })}
            </table>
          ) : (
            <div className="nxrp-none">
              <b>{n ? "ไม่มีรายการในกลุ่มที่เลือก" : "ไม่มีงานซ่อมในช่วงนี้"}</b>
              {n ? "กดปุ่มตัวกรองด้านบนเพื่อเอาออก" : "ลองเลือกช่วงเวลาที่กว้างขึ้น เช่น ปีนี้"}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
