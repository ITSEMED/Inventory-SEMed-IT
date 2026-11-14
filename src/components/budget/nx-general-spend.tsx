"use client";

import { useMemo, useState } from "react";
import Link from "@/components/ui/link";
import "@/styles/nx-theme.css";
import "./nx-budget-spend.css";
import { NxFx } from "@/components/nx/nx-fx";
import { formatCurrency } from "@/lib/utils";
import { defaultMonth, diffFromPrev, monthlyTotals, sumNet, type SpendRow } from "@/lib/budget/general-spend.pure";

/**
 * ใช้จ่ายทั่วไปรายเดือน — ธีม nx แบบ B "ใบแจ้งยอดรายเดือน" (docs/mockups/budget-general-spend-nx-minimal-b.src.html · ADR 0027)
 * อ่านอย่างเดียว เลือกเดือนจากแถบบน แล้วอ่านเดือนนั้นเป็นใบเดียว แบ่งตามหมวด
 * ยอดรวมใบเบิกจ่ายกับรายการ PR ที่ได้ของแล้ว — ทั้งหมดมาจาก general-spend.pure.ts ไฟล์นี้วาดอย่างเดียว
 */

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const baht = formatCurrency;
const dayOf = (r: SpendRow) => `${Number(r.date.slice(8, 10))} ${MONTHS[r.month]}`;

export type GeneralSpendData = {
  year: number;
  /** เดือนล่าสุดที่ถึงแล้ว 0–11 · 11 = ปีที่ผ่านไป · -1 = ปีที่ยังไม่ถึง */
  nowMonth: number;
  rows: SpendRow[];
  /** ใบ PR ปีนี้ที่ยังมีของค้าง */
  openReqs: number;
};

export function NxGeneralSpend({ data }: { data: GeneralSpendData }) {
  const { year, nowMonth, rows, openReqs } = data;
  const [scope, setScope] = useState<"general" | "all">("general");
  const [st, setSt] = useState<"all" | "paid" | "committed">("all");
  const [cat, setCat] = useState("all");

  const base = useMemo(() => rows.filter((r) => scope === "all" || !r.project), [rows, scope]);
  const [sel, setSel] = useState(() => defaultMonth(rows.filter((r) => !r.project), nowMonth));

  const totals = useMemo(() => monthlyTotals(base), [base]);
  const monthSums = totals.map((t) => t.paid + t.committed);
  const maxM = Math.max(1, ...monthSums);
  const all = base.filter((r) => r.month === sel);
  const shownRows = all.filter((r) => (st === "all" || r.status === st) && (cat === "all" || r.category === cat));
  const shown = sumNet(shownRows);
  const yearNet = sumNet(base);
  const elapsed = Math.max(1, nowMonth + 1);
  const diff = diffFromPrev(monthSums, sel);
  const pending = base.filter((r) => r.status === "committed").sort((a, b) => a.date.localeCompare(b.date));
  const cats = [...new Set(shownRows.map((r) => r.category))];
  const monthCats = [...new Set(all.map((r) => r.category))]
    .map((c) => ({ c, v: sumNet(all.filter((r) => r.category === c)) }))
    .sort((a, b) => b.v - a.v);
  const monthNet = Math.max(1, sumNet(all));
  const unpriced = shownRows.filter((r) => r.unpriced).length;
  const fromPr = sumNet(shownRows.filter((r) => r.source === "pr"));
  const add = (k: "base" | "vat" | "wht") => shownRows.reduce((s, r) => s + r[k], 0);

  const pickMonth = (m: number) => { setSel(m); setCat("all"); };
  const seg = (k: typeof st, label: string) => <button type="button" aria-pressed={st === k} onClick={() => setSt(k)}>{label}</button>;

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxgb">
        <div className="nxgb-head">
          <div className="nx-seg" role="group" aria-label="ขอบเขต">
            <button type="button" aria-pressed={scope === "general"} onClick={() => { setScope("general"); setCat("all"); }}>ไม่ผูกโครงการ</button>
            <button type="button" aria-pressed={scope === "all"} onClick={() => { setScope("all"); setCat("all"); }}>ทุกรายการ</button>
          </div>
        </div>

        <div className="nxgb-card nxgb-strip" role="group" aria-label="เลือกเดือน">
          {MONTHS.map((name, m) => {
            const { paid, committed } = totals[m];
            const future = m > nowMonth;
            return (
              <button key={name} type="button" className="nxgb-mo" aria-pressed={sel === m} disabled={future} onClick={() => pickMonth(m)}
                aria-label={`${name} ${future ? "ยังไม่ถึง" : paid + committed ? `ยอด ${baht(paid + committed)}` : "ไม่มีรายการ"}`}>
                <span className="nxgb-col" aria-hidden>
                  {committed > 0 && <i className="c" style={{ height: `${(committed / maxM) * 100}%` }} />}
                  {paid > 0 && <i className="p" style={{ height: `${(paid / maxM) * 100}%` }} />}
                  {paid + committed === 0 && <i className="z" />}
                </span>
                {name}
              </button>
            );
          })}
        </div>

        <div className="nxgb-body">
          <div className="nxgb-card nxgb-st">
            <div className="nxgb-kick">ใบแจ้งยอด {MONTHS[sel]} {year}{st !== "all" || cat !== "all" ? " · กรองอยู่" : ""}</div>
            <div className="nxgb-big">{baht(shown)}</div>
            <div className="nxgb-cmp">
              <span>{diff == null ? "เดือนแรกของปี" : diff === 0 ? "เท่าเดือนก่อน" : <b>{diff > 0 ? "มากกว่า" : "น้อยกว่า"}เดือนก่อน {baht(Math.abs(diff))}</b>}</span>
              <span>เฉลี่ยทั้งปี {baht(yearNet / elapsed)} / เดือน</span>
            </div>
            <div className="nx-seg" role="group" aria-label="สถานะ" style={{ marginTop: 14 }}>
              {seg("all", "ทั้งหมด")}{seg("paid", "จ่ายแล้ว/ได้ของ")}{seg("committed", "จองงบ")}
            </div>
            {unpriced > 0 && <div className="nxgb-warn">มี {unpriced} รายการที่ได้ของแล้วแต่ยังไม่ใส่ราคา ยอดนี้จึงยังต่ำกว่าจริง · <Link href={`/budget/purchase-reqs?y=${year}`}>ไปใส่ราคา</Link></div>}
            {shownRows.length === 0 ? (
              <div className="nxgb-empty">{all.length ? "ไม่มีรายการตามตัวกรองนี้" : `ไม่มีรายการใน ${MONTHS[sel]}`}</div>
            ) : (
              <>
                {cats.map((c) => {
                  const g = shownRows.filter((r) => r.category === c);
                  return (
                    <div key={c} className="nxgb-grp">
                      <div className="nxgb-gh"><span>{c}</span><span>{baht(sumNet(g))}</span></div>
                      {g.map((r) => (
                        <div key={r.key} className="nxgb-ln">
                          <span className="d">{dayOf(r)}</span>
                          <span className="t">{r.title}<small>{[r.docNo, r.detail, r.project ? `โครงการ: ${r.project}` : null].filter(Boolean).join(" · ")}</small></span>
                          <span className="s"><span className={`nxgb-tag ${r.unpriced ? "unpriced" : r.status}`}>{r.unpriced ? "ยังไม่ใส่ราคา" : r.status === "committed" ? "จองงบ" : r.source === "pr" ? "ได้ของแล้ว" : "จ่ายแล้ว"}</span></span>
                          <span className="n">{baht(r.net)}</span>
                        </div>
                      ))}
                    </div>
                  );
                })}
                <div className="nxgb-tot">
                  {fromPr > 0 && <div><span>จาก PR (รวม VAT)</span><span>{baht(fromPr)}</span></div>}
                  {add("base") > 0 && <>
                    <div><span>ก่อน VAT</span><span>{baht(add("base"))}</span></div>
                    <div><span>VAT</span><span>{baht(add("vat"))}</span></div>
                    <div><span>หัก ณ ที่จ่าย</span><span>{add("wht") ? "−" : ""}{baht(add("wht"))}</span></div>
                  </>}
                  <div className="g"><span>สุทธิ</span><span>{baht(shown)}</span></div>
                </div>
              </>
            )}
          </div>

          <div className="nxgb-side">
            <div className="nxgb-card nxgb-pn">
              <h3>ค้างทั้งปี</h3>
              <small>{pending.length ? `PO จองงบที่ยังไม่จ่าย ${pending.length} ใบ รวม ${baht(sumNet(pending))} · กดเพื่อไปเดือนนั้น` : "ไม่มี PO ที่จองงบค้าง"}</small>
              {pending.map((r) => (
                <button key={r.key} type="button" className="nxgb-link" onClick={() => { pickMonth(r.month); setSt("all"); }}>
                  <span>{r.title}</span><span className="n">{baht(r.net)}</span><small>{dayOf(r)}{r.detail ? ` · ${r.detail}` : ""}</small>
                </button>
              ))}
              <Link className="nxgb-go" href={`/budget/purchase-reqs?y=${year}`}><span>ใบ PR ที่ยังมีของค้าง {openReqs} ใบ</span><span aria-hidden>→</span></Link>
            </div>
            <div className="nxgb-card nxgb-pn">
              <h3>หมวดใน {MONTHS[sel]}</h3>
              <small>{monthCats.length ? "กดเพื่อกรองใบแจ้งยอด" : "ยังไม่มีข้อมูล"}</small>
              {monthCats.map(({ c, v }) => (
                <button key={c} type="button" className="nxgb-share" aria-pressed={cat === c} onClick={() => setCat(cat === c ? "all" : c)}>
                  <span className="r"><span>{c}</span><span>{baht(v)} · {Math.round((v / monthNet) * 100)}%</span></span>
                  <span className="tr"><i style={{ width: `${(v / monthNet) * 100}%` }} /></span>
                </button>
              ))}
            </div>
            <div className="nxgb-card nxgb-pn">
              <h3>ทั้งปี {year}</h3>
              <div className="nxgb-yr"><span>จ่ายแล้ว/ได้ของ</span><b>{baht(sumNet(base.filter((r) => r.status === "paid")))}</b></div>
              <div className="nxgb-yr"><span>จองงบ รอจ่าย</span><b>{baht(sumNet(pending))}</b></div>
              <div className="nxgb-yr"><span>รวม {base.length} รายการ</span><b>{baht(yearNet)}</b></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
