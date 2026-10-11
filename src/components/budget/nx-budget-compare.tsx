"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import "@/styles/nx-theme.css";
import "./nx-budget.css";
import "./nx-budget-money.css";
import { NxFx } from "@/components/nx/nx-fx";
import { formatCurrency } from "@/lib/utils";
import { niceScale, pctOf, shortBaht, sum } from "@/lib/budget/dashboard-view.pure";

/**
 * เปรียบเทียบงบประมาณ — ธีม nx แบบ A (docs/mockups/budget-money-nx-minimal.html)
 * อ่านอย่างเดียว: เดือนไหนจ่ายเกิน/ต่ำกว่าแผน และงบปีนี้ต่างจากปีก่อนอย่างไร
 * ตัวเลขทั้งหมดมาจาก getBudgetSummary()/getYearlyPlanTotals() ฝั่ง server — ไฟล์นี้วาดอย่างเดียว
 */

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const baht = formatCurrency;

export type BudgetCompareData = {
  year: number;
  /** เดือนล่าสุดที่ถึงแล้วของปีงบที่ดู: 0–11 · 11 = ปีที่ผ่านไปแล้ว · -1 = ปีที่ยังไม่ถึง */
  nowMonth: number;
  planByMonth: number[];
  paidByMonth: number[];
  yearly: { year: number; plan: number }[];
  categories: { id: number; name: string; plan: number; prevPlan: number }[];
};

/** กราฟแท่งแผนคู่จ่ายจริง 12 เดือน — วัดความกว้างจริงแล้ววาด viewBox 1:1 (DESIGN.md §15) */
function MonthBars({ d, sel, onSel }: { d: BudgetCompareData; sel: number; onSel: (i: number) => void }) {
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
  const H = w < 520 ? 230 : 400, L = 58, RP = 10, T = 12, B = 30;
  const cw = Math.max(1, (w - L - RP) / 12), ph = H - T - B;
  const { step, top: yTop } = niceScale(Math.max(...d.planByMonth, ...d.paidByMonth));
  const X = (i: number) => L + (i + 0.5) * cw;
  const Y = (v: number) => T + ph - (v / yTop) * ph;
  const every = cw < 24 ? 3 : cw < 38 ? 2 : 1;
  const bw = Math.max(4, Math.min(20, cw * 0.3));

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    onSel(Math.max(0, Math.min(11, sel + dir)));
  }
  return (
    <div ref={box} className="nxbg-chart" tabIndex={0} role="group" onKeyDown={onKey} style={{ minHeight: H }}
      aria-label={`กราฟแผนเทียบจ่ายจริงรายเดือน ปีงบ ${d.year} กดลูกศรซ้ายขวาเพื่อเลือกเดือน`}>
      {w > 0 && (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
          {[0, 1, 2, 3, 4].map((k) => (
            <g key={k}>
              <line className="g" x1={L} x2={w - RP} y1={Y(step * k)} y2={Y(step * k)} />
              <text x={L - 8} y={Y(step * k) + 4} textAnchor="end">{shortBaht(step * k)}</text>
            </g>
          ))}
          <rect className="band" x={L + sel * cw} y={T} width={cw} height={ph} rx={6} />
          {MONTHS.map((m, i) => (i % every === 0 ? <text key={m} x={X(i)} y={H - 8} textAnchor="middle">{m}</text> : null))}
          {d.planByMonth.map((v, i) => (
            <g key={i}>
              <rect className="bp" x={X(i) - bw - 1} y={Y(v)} width={bw} height={T + ph - Y(v)} rx={3} />
              <rect className="ba" x={X(i) + 1} y={Y(d.paidByMonth[i])} width={bw} height={T + ph - Y(d.paidByMonth[i])} rx={3} />
            </g>
          ))}
          {MONTHS.map((m, i) => <rect key={m} className="hit" x={L + i * cw} y={T} width={cw} height={ph + B} onClick={() => onSel(i)} />)}
        </svg>
      )}
    </div>
  );
}

/** การเปลี่ยนแปลงเทียบปีก่อน — ปีก่อนไม่มีงบ = "ใหม่ปีนี้" (เดิมแสดง +100% ซึ่งไม่ใช่ตัวเลขจริง) */
function Change({ prev, cur }: { prev: number; cur: number }) {
  if (!prev && !cur) return <span className="dim">–</span>;
  if (!prev) return <span className="nxbg-tone info">ใหม่ปีนี้</span>;
  if (cur === prev) return <span className="dim">เท่าเดิม</span>;
  const p = Math.round(((cur - prev) / prev) * 100);
  return <span className={`nxbg-tone ${cur > prev ? "" : "warn"}`} style={{ justifyContent: "flex-end" }}>{cur > prev ? `▲ +${p}%` : `▼ ${p}%`}</span>;
}

export function NxBudgetCompare({ data: d }: { data: BudgetCompareData }) {
  const [sel, setSel] = useState(Math.max(0, d.nowMonth));
  const totalPlan = sum(d.planByMonth), totalPaid = sum(d.paidByMonth);
  const paidMonths = d.paidByMonth.map((v, i) => ({ v, i })).filter((x) => x.v > 0);
  const maxMonth = paidMonths.length ? paidMonths.reduce((a, b) => (b.v > a.v ? b : a)).i : -1;
  const minMonth = paidMonths.length ? paidMonths.reduce((a, b) => (b.v < a.v ? b : a)).i : -1;
  const yearMax = Math.max(...d.yearly.map((y) => y.plan), 1);
  const prevTotal = sum(d.categories.map((c) => c.prevPlan));
  const selPlan = d.planByMonth[sel], selPaid = d.paidByMonth[sel];

  const fact = (label: string, big: string, small: string, month: number) => {
    const body = <><span>{label}</span><b>{big}</b><small>{small}</small></>;
    // ช่องที่ชี้ไปที่เดือน กดแล้วเลือกเดือนนั้นในกราฟและตาราง
    return month >= 0
      ? <button type="button" className="nxbc-fact" onClick={() => setSel(month)}>{body}</button>
      : <div className="nxbc-fact">{body}</div>;
  };

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter" key={d.year}>
          <div className="nxbc-facts">
            {fact("เดือนจ่ายสูงสุด", maxMonth >= 0 ? MONTHS[maxMonth] : "—", maxMonth >= 0 ? baht(d.paidByMonth[maxMonth]) : "ยังไม่มีการจ่าย", maxMonth)}
            {fact("เดือนจ่ายต่ำสุด (ที่มีการจ่าย)", minMonth >= 0 ? MONTHS[minMonth] : "—", minMonth >= 0 ? baht(d.paidByMonth[minMonth]) : "ยังไม่มีการจ่าย", minMonth)}
            {fact("เฉลี่ยแผนต่อเดือน", baht(Math.round(totalPlan / 12)), `งบทั้งปี ${baht(totalPlan)}`, -1)}
            {fact("จ่ายจริงรวม", baht(totalPaid), `${pctOf(totalPaid, totalPlan)}% ของแผน`, -1)}
          </div>

          <div className="nxbc-two">
            <section className="nx-card">
              <div className="nxbg-head"><h2>แผนเทียบจ่ายจริง รายเดือน</h2></div>
              <MonthBars d={d} sel={sel} onSel={setSel} />
              <p className="nxbg-read" aria-live="polite">
                <b className="m">{MONTHS[sel]}</b>
                <span>แผน <b>{baht(selPlan)}</b></span>
                {sel > d.nowMonth ? <span>ยังไม่ถึงเดือนนี้</span> : (
                  <>
                    <span>จ่ายจริง <b>{baht(selPaid)}</b></span>
                    <span>{selPaid > selPlan ? <span className="nxbg-tone crit">▲ เกินแผน {baht(selPaid - selPlan)}</span> : <>ต่ำกว่าแผน <b>{baht(selPlan - selPaid)}</b></>}</span>
                  </>
                )}
              </p>
              <div className="nx-lgd"><span><i className="nxbg-lg-bp" />แผน</span><span><i className="nxbg-lg-ba" />จ่ายจริง</span></div>
            </section>
            <section className="nx-card">
              <div className="nxbg-head"><h2>ตารางรายเดือน</h2></div>
              <div className="nxbc-mt" role="table" aria-label="แผนเทียบจ่ายจริงรายเดือน">
                <div className="nxbc-mr hd" role="row"><span>เดือน</span><span>แผน</span><span>จ่ายจริง</span><span>% ของแผน</span></div>
                {MONTHS.map((m, i) => {
                  const future = i > d.nowMonth, plan = d.planByMonth[i], paid = d.paidByMonth[i];
                  const over = !future && (plan > 0 ? paid > plan : paid > 0);
                  return (
                    <div key={m} className={`nxbc-mr${i === sel ? " on" : ""}${future ? " fut" : ""}`} role="row" onClick={() => setSel(i)}>
                      <span>{m}</span>
                      <span>{plan ? baht(plan) : "–"}</span>
                      <span>{future ? "—" : paid ? baht(paid) : "–"}</span>
                      <span className={over ? "neg" : undefined}>{future ? "" : plan ? `${pctOf(paid, plan)}%` : paid ? "นอกแผน" : "–"}</span>
                    </div>
                  );
                })}
                <div className="nxbc-mr sum" role="row"><span>รวม</span><span>{baht(totalPlan)}</span><span>{baht(totalPaid)}</span><span>{pctOf(totalPaid, totalPlan)}%</span></div>
              </div>
            </section>
          </div>

          <h2 className="nxbc-h">เปรียบเทียบรายปี <small>งบตามแผน</small></h2>
          <div className="nxbc-two">
            <section className="nx-card">
              <div className="nxbg-head"><h2>งบรวมย้อนหลัง {d.yearly.length} ปี</h2></div>
              <div className="nxbc-yrs" role="img" aria-label={d.yearly.map((y) => `ปี ${y.year} ${baht(y.plan)}`).join(" ")}>
                {d.yearly.map((y) => (
                  <div key={y.year} className={`nxbc-yr${y.year === d.year ? " cur" : ""}`}>
                    <b>{y.plan ? shortBaht(y.plan) : "ไม่มีแผน"}</b>
                    <span><i style={{ height: `${(y.plan / yearMax) * 100}%` }} /></span>
                    <em>{y.year}</em>
                  </div>
                ))}
              </div>
            </section>
            <section className="nx-card">
              <div className="nxbg-head"><h2>แยกหมวด {d.year - 1} เทียบ {d.year}</h2></div>
              <div className="nxbc-ct" role="table" aria-label="งบตามหมวด ปีก่อนเทียบปีนี้">
                <div className="nxbc-cr hd" role="row"><span>หมวด</span><span>แผน {d.year - 1}</span><span>แผน {d.year}</span><span>เปลี่ยน</span></div>
                {d.categories.map((c) => (
                  <div key={c.id} className="nxbc-cr" role="row">
                    <span>{c.name}</span>
                    <span className="dim">{c.prevPlan ? baht(c.prevPlan) : "–"}</span>
                    <span>{c.plan ? baht(c.plan) : "–"}</span>
                    <span><Change prev={c.prevPlan} cur={c.plan} /></span>
                  </div>
                ))}
                <div className="nxbc-cr sum" role="row">
                  <span>รวม</span><span>{baht(prevTotal)}</span><span>{baht(totalPlan)}</span><span><Change prev={prevTotal} cur={totalPlan} /></span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
