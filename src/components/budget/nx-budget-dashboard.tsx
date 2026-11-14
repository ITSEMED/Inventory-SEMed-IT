"use client";

import Link from "@/components/ui/link";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import "@/styles/nx-theme.css";
import "./nx-budget.css";
import { NxFx } from "@/components/nx/nx-fx";
import { formatCurrency } from "@/lib/utils";
import {
  budgetLine, buildTodo, cumulative, docStatusLabel, niceScale, pctOf, shortBaht, sum, usageBar,
  type BudgetDashboardData, type DashProject, type DashProjectStatus,
} from "@/lib/budget/dashboard-view.pure";

/**
 * แดชบอร์ดงบประมาณ — ธีม nx แบบ A "เส้นงบ" (docs/mockups/budget-nx-minimal.html)
 * ยอดเงินและ % ทุกตัวคำนวณมาแล้วจาก server (aggregateBudgetSummary / projectProgress) — ไฟล์นี้วาดอย่างเดียว
 * ห้ามคำนวณ %Result/%Plan หรือ "จองแล้ว" ซ้ำเองที่นี่
 */

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const STATUS_META: Record<DashProjectStatus, { label: string; cls: string }> = {
  in_progress: { label: "กำลังดำเนินการ", cls: "s-run" },
  done: { label: "เสร็จสิ้น", cls: "s-done" },
  delayed: { label: "ล่าช้ากว่าแผน", cls: "s-late" },
  pending: { label: "รอเริ่ม", cls: "s-wait" },
};
const STATUS_ORDER: DashProjectStatus[] = ["in_progress", "done", "delayed", "pending"];
/** ความทึบของสีกลางต่อหมวด (ลำดับตาม sortOrder ของหมวด) — หมวดที่เกิน 6 ใช้ค่าสุดท้าย */
const SHADES = [0.72, 0.5, 0.36, 0.25, 0.17, 0.11];
const shadeOf = (i: number) => SHADES[Math.min(i, SHADES.length - 1)];
const TIMELINE_LIMIT = 8;
const baht = formatCurrency;

type ChartMode = "cum" | "mon" | "tbl";

function Arrow() {
  return <ArrowRight aria-hidden />;
}

/** โดนัทวาดด้วยเส้นวง — สีของแต่ละท่อนมาจากคลาส (สถานะ) หรือ style (สีกลางไล่เฉด) ไม่ใส่ var() ใน attribute */
function Ring({ segments, label, children }: {
  segments: { key: string; value: number; cls?: string; style?: CSSProperties }[];
  label: string;
  children: ReactNode;
}) {
  const R = 50, C = 2 * Math.PI * R;
  const shown = segments.filter((s) => s.value > 0);
  const total = sum(shown.map((s) => s.value));
  const gap = shown.length > 1 ? 2.5 : 0;
  let offset = 0;
  return (
    <div className="nxbg-ring" role="img" aria-label={label}>
      <svg viewBox="0 0 120 120">
        <circle className="trk" cx="60" cy="60" r={R} />
        {total > 0 && shown.map((s) => {
          const len = (s.value / total) * C;
          const el = (
            <circle key={s.key} className={s.cls} style={s.style} cx="60" cy="60" r={R}
              strokeDasharray={`${Math.max(0.5, len - gap)} ${C - Math.max(0.5, len - gap)}`} strokeDashoffset={-offset} />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="c">{children}</div>
    </div>
  );
}

function Hero({ d }: { d: BudgetDashboardData }) {
  const l = budgetLine(d);
  const q = `?y=${d.year}`;
  const side = l.markPct === null ? "" : l.markPct > 72 ? "r" : l.markPct < 28 ? "l" : "";
  const monthName = MONTHS[Math.max(0, d.nowMonth)];
  return (
    <section className="nxbg-hero">
      <p className="nx-k">{l.remaining < 0 ? "ใช้เกินงบ" : "คงเหลือใช้ได้"} · ปีงบ {d.year}</p>
      <p className={`nxbg-num ${l.tone === "ok" ? "" : l.tone}`}><b>{baht(l.remaining)}</b></p>
      <p className="nx-sub">จากงบตามแผน <b>{baht(l.plan)}</b> · ใช้ไปแล้ว <b>{l.usedPct}%</b></p>
      <Link className="nxbg-status" href={`/budget/planning${q}`}>
        <span className={`nxbg-tone ${d.planStatus === "approved" ? "ok" : "warn"}`}>แผนงบ: {docStatusLabel(d.planStatus)}</span>
        <ArrowRight width={15} height={15} aria-hidden />
      </Link>
      <div className="nxbg-line">
        <div className="nxbg-pace" aria-hidden="true">
          {l.markPct !== null && (
            <>
              <span className={side} style={{ left: `${l.markPct}%` }}>แผนถึงสิ้น {monthName} {baht(l.planToDate)}</span>
              <i style={{ left: `${l.markPct}%` }} />
            </>
          )}
        </div>
        <div className="nxbg-track" role="img"
          aria-label={`งบทั้งปี ${baht(l.plan)} จ่ายจริง ${baht(l.paid)} จองแล้วยังไม่จ่าย ${baht(l.committed)} คงเหลือ ${baht(l.remaining)}${l.markPct !== null ? ` แผนถึงสิ้น${monthName} ${baht(l.planToDate)}` : ""}`}>
          <i className="nxbg-paid" style={{ width: `${l.bar.paidW}%` }} />
          <i className="nxbg-hold" style={{ width: `${l.bar.holdW}%` }} />
          <i className="nxbg-over" style={{ width: `${l.bar.overW}%` }} />
        </div>
        <div className="nxbg-keys">
          <Link className="nxbg-key" href={`/budget/expenses${q}&status=paid`}>
            <span><i className="nxbg-paid" />จ่ายจริง</span><b>{baht(l.paid)}</b><small>{l.paidPct}% ของงบ</small>
          </Link>
          <Link className="nxbg-key" href={`/budget/expenses${q}&status=committed`}>
            <span><i className="nxbg-hold" />จองแล้ว (ยังไม่จ่าย)</span><b>{baht(l.committed)}</b><small>{l.committedPct}% ของงบ</small>
          </Link>
          <Link className="nxbg-key" href={`/budget/planning${q}`}>
            <span><i className="plan" />งบตามแผน</span><b>{baht(l.plan)}</b>
            <small>{l.over > 0 ? <span className="nxbg-tone crit">เกินงบ {baht(l.over)}</span> : `ปีงบ ${d.year}`}</small>
          </Link>
        </div>
      </div>
    </section>
  );
}

function Todo({ d }: { d: BudgetDashboardData }) {
  const items = buildTodo(d, baht);
  return (
    <section className="nx-card nxbg-todo">
      <div className="nxbg-head"><h2>ต้องดู{items.length > 0 && <small>{items.length} เรื่อง</small>}</h2></div>
      {items.length === 0 ? (
        <p className="nxbg-clear">ไม่มีเรื่องที่ต้องดู — ทุกหมวดอยู่ในกรอบงบ และทุกโครงการเดินตามแผน</p>
      ) : (
        <ul>
          {items.map((it) => (
            <li key={it.key}>
              <Link href={it.href}>
                <span><b>{it.title}</b><small>{it.detail}</small></span>
                <Arrow />
                <span className={`nxbg-tone ${it.tone}`} style={{ gridColumn: "1 / -1" }}>{it.tag}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MonthTable({ d }: { d: BudgetDashboardData }) {
  const cp = cumulative(d.planByMonth), ca = cumulative(d.paidByMonth);
  return (
    <div className="nxbg-mt">
      <table>
        <thead>
          <tr>
            <th scope="col">เดือน</th><th scope="col">แผน</th><th scope="col">จ่ายจริง</th><th scope="col">จองแล้ว</th>
            <th scope="col">แผนสะสม</th><th scope="col">จ่ายจริงสะสม</th>
          </tr>
        </thead>
        <tbody>
          {MONTHS.map((m, i) => {
            const future = i > d.nowMonth;
            return (
              <tr key={m} className={i === d.nowMonth ? "cur" : future ? "fut" : undefined}>
                <td>{m}{i === d.nowMonth ? " (เดือนนี้)" : ""}</td>
                <td>{baht(d.planByMonth[i])}</td>
                <td>{future ? "—" : baht(d.paidByMonth[i])}</td>
                <td>{future ? "—" : baht(d.committedByMonth[i])}</td>
                <td>{baht(cp[i])}</td>
                <td>{future ? "—" : baht(ca[i])}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** กราฟ 12 เดือน — วัดความกว้างจริงแล้ววาด viewBox 1:1 (DESIGN.md §15: viewBox ตายตัวทำให้ตัวหนังสือถูกย่อ) */
function MonthChart({ d, mode, sel, onSel }: { d: BudgetDashboardData; mode: "cum" | "mon"; sel: number; onSel: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const H = w < 520 ? 220 : 270, L = 58, RP = 10, T = 12, B = 30;
  const cw = Math.max(1, (w - L - RP) / 12), ph = H - T - B;
  const used = d.paidByMonth.map((v, i) => v + d.committedByMonth[i]);
  const cp = cumulative(d.planByMonth), ca = cumulative(d.paidByMonth), co = cumulative(used);
  const { step, top: yTop } = niceScale(Math.max(...(mode === "cum" ? [...cp, ...co] : [...d.planByMonth, ...used])));
  const X = (i: number) => L + (i + 0.5) * cw;
  const Y = (v: number) => T + ph - (v / yTop) * ph;
  const every = cw < 24 ? 3 : cw < 38 ? 2 : 1;
  const n = d.nowMonth + 1; // จำนวนเดือนที่มีผลจริงให้วาด
  const pts = (a: number[]) => a.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
  const bw = Math.max(4, Math.min(18, cw * 0.3));
  const hasHold = sum(d.committedByMonth) > 0;

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    onSel(Math.max(0, Math.min(11, sel + dir)));
  }

  return (
    <div ref={box} className="nxbg-chart" tabIndex={0} role="group" onKeyDown={onKey}
      aria-label={`กราฟงบ 12 เดือน ปีงบ ${d.year} กดลูกศรซ้ายขวาเพื่ออ่านค่าทีละเดือน`} style={{ minHeight: H }}>
      {w > 0 && (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
          {[0, 1, 2, 3, 4].map((k) => (
            <g key={k}>
              <line className="g" x1={L} x2={w - RP} y1={Y(step * k)} y2={Y(step * k)} />
              <text x={L - 8} y={Y(step * k) + 4} textAnchor="end">{shortBaht(step * k)}</text>
            </g>
          ))}
          <rect className="band" x={L + sel * cw} y={T} width={cw} height={ph} rx={6} />
          {d.nowMonth >= 0 && d.nowMonth < 11 && <line className="now" x1={X(d.nowMonth)} x2={X(d.nowMonth)} y1={T} y2={T + ph} />}
          {MONTHS.map((m, i) => (i % every === 0 ? <text key={m} x={X(i)} y={H - 8} textAnchor="middle">{m}</text> : null))}
          {mode === "cum" ? (
            <>
              <polyline className="lp" points={pts(cp)} />
              <text className="dl p" x={w - RP - 2} y={Math.max(T + 12, Y(cp[11]) - 9)} textAnchor="end">แผนสะสม</text>
              {n > 0 && (
                <>
                  {hasHold && <polyline className="lo" points={pts(co.slice(0, n))} />}
                  <polyline className="la" points={pts(ca.slice(0, n))} />
                  <circle className="dot" cx={X(n - 1)} cy={Y(ca[n - 1])} r={4.5} />
                  <text className="dl" x={X(n - 1) + (n > 10 ? -10 : 10)} textAnchor={n > 10 ? "end" : "start"}
                    y={Math.abs(Y(cp[11]) - Y(ca[n - 1])) < 22 && n > 9 ? Y(ca[n - 1]) + 20 : Y(ca[n - 1]) - 10}>
                    จ่ายจริง {shortBaht(ca[n - 1])}
                  </text>
                </>
              )}
            </>
          ) : (
            d.planByMonth.map((v, i) => {
              const a = d.paidByMonth[i], h = d.committedByMonth[i];
              return (
                <g key={i}>
                  <rect className="bp" x={X(i) - bw - 1} y={Y(v)} width={bw} height={T + ph - Y(v)} rx={3} />
                  <rect className="ba" x={X(i) + 1} y={Y(a)} width={bw} height={T + ph - Y(a)} rx={3} />
                  {h > 0 && <rect className="bh" x={X(i) + 1} y={Y(a + h)} width={bw} height={Y(a) - Y(a + h)} rx={3} />}
                </g>
              );
            })
          )}
          {MONTHS.map((m, i) => (
            <rect key={m} className="hit" x={L + i * cw} y={T} width={cw} height={ph + B} onPointerEnter={() => onSel(i)} onClick={() => onSel(i)} />
          ))}
        </svg>
      )}
    </div>
  );
}

function Months({ d }: { d: BudgetDashboardData }) {
  const [mode, setMode] = useState<ChartMode>("cum");
  const [sel, setSel] = useState(Math.max(0, d.nowMonth));
  const isCum = mode === "cum";
  const src = isCum
    ? [cumulative(d.planByMonth), cumulative(d.paidByMonth), cumulative(d.committedByMonth)]
    : [d.planByMonth, d.paidByMonth, d.committedByMonth];
  const [p, a, h] = [src[0][sel], src[1][sel], src[2][sel]];
  const sfx = isCum ? "สะสม" : "";
  const diff = p - a - h;
  const seg = (m: ChartMode, label: string) => (
    <button type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>{label}</button>
  );
  return (
    <section className="nx-card nxbg-months">
      <div className="nxbg-head">
        <h2>งบ 12 เดือน: แผนเทียบจ่ายจริง</h2>
        <div className="nx-seg" role="group" aria-label="มุมมองกราฟ">{seg("cum", "สะสม")}{seg("mon", "รายเดือน")}{seg("tbl", "ตาราง")}</div>
      </div>
      {mode === "tbl" ? <MonthTable d={d} /> : (
        <>
          <MonthChart d={d} mode={mode} sel={sel} onSel={setSel} />
          <p className="nxbg-read" aria-live="polite">
            <b className="m">{MONTHS[sel]}</b>
            <span>แผน{sfx} <b>{baht(p)}</b></span>
            {sel > d.nowMonth ? <span>ยังไม่ถึงเดือนนี้</span> : (
              <>
                <span>จ่ายจริง{sfx} <b>{baht(a)}</b></span>
                <span>จองแล้ว <b>{baht(h)}</b></span>
                <span>{diff < 0 ? <span className="nxbg-tone crit">▲ เกินแผน {baht(-diff)}</span> : <>ต่ำกว่าแผน <b>{baht(diff)}</b></>}</span>
              </>
            )}
          </p>
          <div className="nx-lgd">
            {isCum ? (
              <><span><i className="nxbg-lg-plan" />แผนสะสม</span><span><i className="nxbg-lg-paid" />จ่ายจริงสะสม</span><span><i className="nxbg-lg-hold" />จ่ายจริง + จองแล้ว</span></>
            ) : (
              <><span><i className="nxbg-lg-bp" />แผน</span><span><i className="nxbg-lg-ba" />จ่ายจริง</span><span><i className="nxbg-lg-bh" />จองแล้ว (ยังไม่จ่าย)</span></>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Categories({ d }: { d: BudgetDashboardData }) {
  const total = sum(d.categories.map((c) => c.plan));
  const indexed = d.categories.map((c, i) => ({ c, i }));
  const planned = indexed.filter((x) => x.c.plan > 0);
  const active = indexed.filter((x) => x.c.plan || x.c.committed || x.c.paid);
  const unset = d.categories.filter((c) => !c.plan && !c.committed && !c.paid);
  const totals = { id: 0, name: "รวม", plan: total, committed: sum(d.categories.map((c) => c.committed)), paid: sum(d.categories.map((c) => c.paid)) };

  function row(c: typeof totals, isSum?: boolean) {
    const used = c.committed + c.paid, rem = c.plan - used, p = pctOf(used, c.plan), b = usageBar(c.plan, c.committed, c.paid);
    const over = c.plan > 0 && p > 100;
    return (
      <div key={c.id} className={`nxbg-tr${isSum ? " sum" : ""}`} role="row">
        <span className="nm" role="cell">{c.name}</span>
        <span className="bar" role="cell">
          {!isSum && (c.plan > 0 ? (
            <span className="nxbg-rb" aria-hidden="true">
              <i className="nxbg-paid" style={{ width: `${b.paidW}%` }} /><i className="nxbg-hold" style={{ width: `${b.holdW}%` }} /><i className="nxbg-over" style={{ width: `${b.overW}%` }} />
            </span>
          ) : <span className="nxbg-none">ไม่ได้ตั้งงบ</span>)}
        </span>
        <span className="n" role="cell" data-l="งบ">{baht(c.plan)}</span>
        <span className="n dim" role="cell" data-l="จองแล้ว">{baht(c.committed)}</span>
        <span className="n dim" role="cell" data-l="จ่ายจริง">{baht(c.paid)}</span>
        <span className={`n${rem < 0 ? " neg" : ""}`} role="cell" data-l="คงเหลือ">{baht(rem)}</span>
        <span className={`n pc${over ? " neg" : " dim"}`} role="cell">{c.plan ? `${p}%` : "—"}{over ? " เกินงบ" : ""}</span>
      </div>
    );
  }

  return (
    <section className="nx-card nxbg-cats">
      <div className="nxbg-head">
        <h2>งบตามหมวด<small>สัดส่วนของงบทั้งปี และการใช้ของแต่ละหมวด</small></h2>
        <Link className="nxbg-more" href={`/budget/compare?y=${d.year}`}>เทียบแผนกับจริงรายหมวด <Arrow /></Link>
      </div>
      <div className="nxbg-catg">
        <div className="nxbg-dn">
          <Ring label={total > 0 ? `สัดส่วนงบตามหมวด ${planned.map((x) => `${x.c.name} ${pctOf(x.c.plan, total)}%`).join(" ")}` : "ยังไม่มีข้อมูลงบ"}
            segments={planned.map((x) => ({ key: String(x.c.id), value: x.c.plan, style: { stroke: `rgb(var(--nx-w) / ${shadeOf(x.i)})` } }))}>
            {total > 0 ? <><b className="sm">{baht(total)}</b><small>งบทั้งปี</small></> : <small>ยังไม่มีข้อมูลงบ</small>}
          </Ring>
          {planned.length > 0 && (
            <ul className="nxbg-mixl">
              {planned.map((x) => (
                <li key={x.c.id}><i style={{ "--o": shadeOf(x.i) } as CSSProperties} /><span>{x.c.name}</span><b>{pctOf(x.c.plan, total)}%</b></li>
              ))}
            </ul>
          )}
        </div>
        <div className="nxbg-tbl" role="table" aria-label="สรุปการใช้งบตามหมวด">
          <div className="nxbg-tr hd" role="row">
            <span role="columnheader">หมวด</span><span role="columnheader">ใช้ไปเทียบงบ</span>
            <span className="n" role="columnheader">งบ</span><span className="n" role="columnheader">จองแล้ว</span>
            <span className="n" role="columnheader">จ่ายจริง</span><span className="n" role="columnheader">คงเหลือ</span>
            <span className="n" role="columnheader">% ใช้</span>
          </div>
          {active.map((x) => row(x.c))}
          {unset.length > 0 && (
            <p className="nxbg-unset">ยังไม่ตั้งงบและยังไม่มีรายจ่าย {unset.length} หมวด: <b>{unset.map((c) => c.name).join(" · ")}</b></p>
          )}
          {row(totals, true)}
        </div>
      </div>
    </section>
  );
}

function toneClass(p: DashProject): string {
  return p.tone === "behind" ? "warn" : p.tone === "ahead" || p.tone === "on-track" ? "ok" : "";
}
const mark = (tone: DashProject["tone"]) => (tone === "behind" ? "▼ " : tone === "ahead" ? "▲ " : "");

function Projects({ d }: { d: BudgetDashboardData }) {
  const P = d.projects, q = `?y=${d.year}`;
  if (P.length === 0) {
    return (
      <section className="nx-card nxbg-proj">
        <div className="nxbg-head"><h2>โครงการปีงบ {d.year}</h2><Link className="nxbg-more" href={`/budget/projects${q}`}>ไปหน้าโครงการ <Arrow /></Link></div>
        <p className="nxbg-empty">ยังไม่มีโครงการในปีงบนี้</p>
      </section>
    );
  }
  const count = (k: DashProjectStatus) => P.filter((p) => p.status === k).length;
  const { avgResultPct, avgPlanPct, variancePct: dv } = d.portfolio;
  const runs = (rs: { start: number; end: number }[], est?: boolean) => rs.map((r) => (
    <i key={r.start} className={est ? "est" : undefined} style={{ left: `${(r.start / 48) * 100}%`, width: `${((r.end - r.start + 1) / 48) * 100}%` }} />
  ));
  return (
    <section className="nx-card nxbg-proj">
      <div className="nxbg-head">
        <h2>โครงการปีงบ {d.year}<small>{P.length} โครงการ · งบรวม {baht(sum(P.map((p) => p.budget)))}</small></h2>
        <Link className="nxbg-more" href={`/budget/projects${q}`}>ดูแผนงานโครงการทั้งหมด <Arrow /></Link>
      </div>
      <div className="nxbg-pjg">
        <Ring label={`สถานะโครงการ ${STATUS_ORDER.map((k) => `${STATUS_META[k].label} ${count(k)}`).join(" ")}`}
          segments={STATUS_ORDER.map((k) => ({ key: k, value: count(k), cls: STATUS_META[k].cls }))}>
          <b>{P.length}</b><small>โครงการ</small>
        </Ring>
        <div className="nxbg-strip">
          {STATUS_ORDER.map((k) => (
            <Link key={k} className={`nxbg-cell${count(k) ? "" : " z"}`} href={`/budget/projects${q}&status=${k}`}>
              <span><i className={STATUS_META[k].cls} />{STATUS_META[k].label}</span><b>{count(k)}</b><small>โครงการ</small>
            </Link>
          ))}
          <Link className="nxbg-cell avg" href={`/budget/projects/gantt${q}`}>
            <span>ผลจริงเฉลี่ย (% Result)</span><b>{avgResultPct}%</b>
            <small>แผน {avgPlanPct}% · <span className={`nxbg-tone ${dv < 0 ? "warn" : "ok"}`}>{dv < 0 ? `▼ ต่ำกว่าแผน ${-dv}%` : dv > 0 ? `▲ เร็วกว่าแผน ${dv}%` : "ตามแผน"}</span></small>
          </Link>
        </div>
      </div>
      <div className="nxbg-ax" aria-hidden="true">
        <span>โครงการ</span>
        <span className="nxbg-mo">{MONTHS.map((m, i) => <span key={m} className={i === d.nowMonth && d.nowSlot !== null ? "cur" : undefined}>{m}</span>)}</span>
        <span style={{ textAlign: "right" }}>ผลจริงเทียบแผน</span>
      </div>
      {P.slice(0, TIMELINE_LIMIT).map((p) => (
        <Link key={p.id} className="nxbg-pr" href={`/budget/projects/${p.id}`}>
          <span className="nxbg-pn">
            <b>{p.name}</b>
            <small>{STATUS_META[p.status].label} · {p.usesManual ? "ยังไม่มีกิจกรรม (กรอก % เอง)" : `กิจกรรมเสร็จ ${p.activitiesDone}/${p.activitiesTotal}`} · งบ {baht(p.budget)} · เบิกแล้ว {baht(p.spent)}</small>
          </span>
          <span className="nxbg-gw">
            <span className="nxbg-gt" role="img" aria-label={`แผนและผลจริงบนแกน 12 เดือน ผลจริง ${p.resultPct}% แผน ${p.planPct}%`}>
              <span className="nxbg-gr p">{runs(p.planRuns)}</span>
              <span className="nxbg-gr a">{runs(p.actualRuns, p.usesManual)}</span>
              {d.nowSlot !== null && <i className="nxbg-td" style={{ left: `${((d.nowSlot + 0.5) / 48) * 100}%` }} aria-hidden="true" />}
            </span>
            <span className="nxbg-qx" aria-hidden="true"><span>ม.ค.</span><span>เม.ย.</span><span>ก.ค.</span><span>ต.ค.</span></span>
          </span>
          <span className="nxbg-pv">
            <b>{p.resultPct}%</b><small>แผน {p.planPct}%</small>
            <span className={`nxbg-tone ${toneClass(p)}`}>{mark(p.tone)}{p.label}</span>
          </span>
        </Link>
      ))}
      <div className="nx-lgd">
        <span><i className="nxbg-lg-p" />ช่วงที่วางแผน</span><span><i className="nxbg-lg-a" />สัปดาห์ที่ทำจริง</span>
        {d.nowSlot !== null && <span><i className="nxbg-lg-t" />วันนี้</span>}
      </div>
      <p className="nx-note">
        แผน = ควรได้เท่าไร ณ วันนี้ · ผลจริง = ทำได้จริง (เกิน 100% ได้เมื่อทำนอกช่วงที่วางแผนไว้)
        {P.length > TIMELINE_LIMIT ? ` · แสดง ${TIMELINE_LIMIT} จาก ${P.length} โครงการ (เรียงตามวันเริ่ม) ที่เหลือดูได้ที่หน้ารายการโครงการ` : ""}
      </p>
    </section>
  );
}

export function NxBudgetDashboard({ data }: { data: BudgetDashboardData }) {
  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        {/* key ตามปีงบ: เปลี่ยนปีแล้วเดือนที่เลือกบนกราฟกลับไปเดือนปัจจุบันของปีนั้น */}
        <div className="nxbg-wrap nx-enter" key={data.year}>
          <Hero d={data} />
          <div className="nxbg-two">
            <Todo d={data} />
            <Months d={data} />
          </div>
          <Categories d={data} />
          <Projects d={data} />
        </div>
      </div>
    </div>
  );
}
