"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { signed, type FlowKey } from "@/lib/stock/stock-report.pure";
import { STOCK_LEVEL_LABEL, type StockLevel } from "@/lib/stock/stock-view.pure";
import { TableTools, Th, useTableTools, type SortCol } from "./stock-report-table-tools";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-stock-report.css";

/**
 * รายงานรับ-จ่ายของคลัง /stock/report (ธีม nx) — แบบที่ผู้ใช้เลือก: A docs/mockups/stock-report-nx-minimal.html
 * + การ์ดรับ-จ่ายรายเดือนและป้ายสถานะของแบบ B + ช่องคงเหลือปลายงวดต่อท้ายแถบสรุป
 * ตัวเลขทั้งหมดคิดที่ฝั่ง server (lib/stock/stock-report.pure.ts) ชุดเดียวกับ PDF — ไฟล์นี้กรอง สลับมุมมอง และแบ่งหน้าอย่างเดียว
 * วันที่ทุกค่า server จัดรูปตามเวลาไทยมาแล้ว
 */
export type FlowSummary = { count: number; qty: number; value: number };

export type StatementViewRow = {
  id: number; name: string; unit: string;
  opening: number; received: number; issuedInternal: number; issuedCustomer: number; other: number; closing: number;
  issuedValue: number; lines: number;
  /** ระดับของคงเหลือปลายงวดเทียบจุดสั่งซื้อ */
  level: StockLevel;
};

export type ReportMoveRow = {
  id: number; itemId: number; itemName: string; unit: string;
  flow: FlowKey;
  /** ชนิดของรายการเป็นคำ เช่น "จ่ายใช้ในองค์กร" "ปรับยอดเป็น 3" */
  label: string;
  /** ไปไหน / มาจากไหน */
  where: string;
  color: string;
  date: string; time: string;
  /** 1 = ลงคอลัมน์รับ · -1 = ลงคอลัมน์จ่าย · 0 = ไม่ลง (ปรับยอด) */
  side: 1 | -1 | 0;
  voided: boolean;
  quantity: number; balanceAfter: number;
  /** ลำดับเวลา — มาก = ใหม่กว่า (ใช้เรียงคอลัมน์วันที่) */
  order: number;
  refs: { label: string; href: string }[];
};

export type ReportMonthRow = { key: string; label: string; received: number; issued: number; lines: number };
export type ReportTopRow = { id: number; name: string; unit: string; qty: number; value: number };

const PER_PAGE = 25;
const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const FLOW_LABEL: Record<FlowKey | "all", string> = { all: "ทุกชนิด", in: "รับเข้า", int: "จ่ายใช้ในองค์กร", cus: "จ่ายให้ลูกค้า", oth: "คืน · ปรับยอด · ยกเลิก" };
const LEVEL_COLOR: Record<StockLevel, string> = { out: "var(--nx-crit)", low: "var(--nx-warn)", ok: "var(--nx-ok)" };

const STATEMENT_COLS: SortCol<StatementViewRow>[] = [
  { key: "out", label: "จ่ายออก", value: (s) => s.issuedInternal + s.issuedCustomer, numeric: true },
  { key: "name", label: "รายการ", value: (s) => s.name },
  { key: "opening", label: "ยกมา", value: (s) => s.opening, numeric: true },
  { key: "received", label: "รับเข้า", value: (s) => s.received, numeric: true },
  { key: "int", label: "จ่ายในองค์กร", value: (s) => s.issuedInternal, numeric: true },
  { key: "cus", label: "จ่ายลูกค้า", value: (s) => s.issuedCustomer, numeric: true },
  { key: "other", label: "คืน · ปรับ", value: (s) => s.other, numeric: true },
  { key: "closing", label: "คงเหลือปลายงวด", value: (s) => s.closing, numeric: true },
  { key: "value", label: "มูลค่าที่จ่าย", value: (s) => s.issuedValue, numeric: true },
];
const MOVE_COLS: SortCol<ReportMoveRow>[] = [
  { key: "date", label: "วันที่", value: (m) => m.order, numeric: true },
  { key: "item", label: "รายการ", value: (m) => m.itemName },
  { key: "label", label: "ชนิด", value: (m) => m.label },
  { key: "in", label: "รับ", value: (m) => (m.side === 1 ? m.quantity : 0), numeric: true },
  { key: "out", label: "จ่าย", value: (m) => (m.side === -1 ? m.quantity : 0), numeric: true },
  { key: "balance", label: "คงเหลือ", value: (m) => m.balanceAfter, numeric: true },
];

export function StockReportNxView({ toolbar, periodLabel, rangeLabel, generatedAt, flows, other, statement, moves, months, top }: {
  toolbar: ReactNode;
  periodLabel: string; rangeLabel: string; generatedAt: string;
  flows: Record<FlowKey, FlowSummary>;
  other: { returns: number; adjusts: number; cancels: number };
  statement: StatementViewRow[];
  /** เรียงใหม่สุดก่อนมาแล้ว */
  moves: ReportMoveRow[];
  /** 12 เดือนล่าสุด เฉพาะเดือนที่มีรายการ ใหม่สุดอยู่บน — ไม่ขึ้นกับช่วงที่เลือก */
  months: ReportMonthRow[];
  top: ReportTopRow[];
}) {
  const [flow, setFlow] = useState<FlowKey | "all">("all");
  const [movedOnly, setMovedOnly] = useState(true);
  const [page, setPage] = useState(1);

  const pick = (k: FlowKey | "all") => { setFlow(flow === k ? "all" : k); setPage(1); };
  const st = useTableTools(statement.filter((s) => !movedOnly || s.lines > 0), STATEMENT_COLS, { defaultKey: "out", searchText: (s) => s.name });
  const rows = st.shown;
  const total = (f: (s: StatementViewRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const mv = useTableTools(flow === "all" ? moves : moves.filter((m) => m.flow === flow), MOVE_COLS, {
    defaultKey: "date", searchText: (m) => [m.itemName, m.label, m.where, m.date, ...m.refs.map((r) => r.label)].join(" "),
  });
  const list = mv.shown;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const current = Math.min(page, pages);
  const issuedQty = flows.int.qty + flows.cus.qty;
  const monthMax = Math.max(1, ...months.map((m) => Math.max(m.received, m.issued)));
  const topMax = Math.max(1, ...top.map((t) => t.qty));
  const sub = (f: FlowSummary) => `${num(f.count)} ครั้ง${f.value ? ` · ${baht(f.value)}` : ""}`;

  const cell = (k: FlowKey | "all", label: string, color: string, big: ReactNode, small: string) => (
    <button type="button" aria-pressed={flow === k} onClick={() => pick(k)} style={{ "--c": color } as CSSProperties}>
      <span className="l">{label}</span><span className="v">{big}</span><span className="s">{small}</span>
    </button>
  );

  return (
    <div className="nxr nxsr">
      <div className="nxr-wrap nx-enter">
        {toolbar}
        <div className="nxsr-head">
          <p>ช่วง <b>{periodLabel}</b> · {rangeLabel}<br />ข้อมูล ณ {generatedAt}</p>
        </div>

        <div className="nx-card nxsr-flow nx-still" role="group" aria-label="กรองรายการเคลื่อนไหวตามชนิด">
          {cell("all", "รายการเคลื่อนไหว", "var(--nx-soft)", <>{num(moves.length)}<small>บรรทัด</small></>, `${num(statement.filter((s) => s.lines > 0).length)} รายการของคลังที่ขยับ`)}
          {cell("in", "รับเข้า", "var(--nx-ok)", <>+{num(flows.in.qty)}<small>หน่วย</small></>, sub(flows.in))}
          {cell("int", "จ่ายใช้ในองค์กร", "var(--nx-text)", <>−{num(flows.int.qty)}<small>หน่วย</small></>, sub(flows.int))}
          {cell("cus", "จ่ายให้ลูกค้า", "var(--nxr-violet)", <>−{num(flows.cus.qty)}<small>หน่วย</small></>, sub(flows.cus))}
          {cell("oth", "คืน · ปรับยอด · ยกเลิก", "var(--nx-info)", <>{num(flows.oth.count)}<small>บรรทัด</small></>, `คืน ${other.returns} · ปรับ ${other.adjusts} · ยกเลิก ${other.cancels}`)}
          <div className="end" style={{ "--c": "var(--nx-text)" } as CSSProperties}>
            <span className="l">คงเหลือปลายงวด</span>
            <span className="v">{num(statement.reduce((s, r) => s + r.closing, 0))}<small>หน่วย</small></span>
            <span className="s">{statement.filter((s) => s.level === "out").length} รายการหมด · {statement.filter((s) => s.level === "low").length} ถึงจุดสั่งซื้อ</span>
          </div>
        </div>
        <p className="nxsr-cap">จำนวนหน่วยรวมทุกรายการของคลัง (หน่วยนับต่างกันได้) · มูลค่าคิดจากราคาที่บันทึกไว้กับรายการนั้น ถ้าไม่ได้บันทึกใช้ราคาต่อหน่วยปัจจุบันของรายการ · รายการที่ไม่มีราคาคิดเป็น 0</p>

        <div className="nxsr-pair">
          <section className="nx-card nxsr-card">
            <h2>รับ-จ่ายรายเดือน<span>12 เดือนล่าสุด · จำนวนหน่วย · ไม่ขึ้นกับช่วงที่เลือก</span></h2>
            {months.length === 0 ? <div className="nxsr-none"><b>12 เดือนล่าสุดยังไม่มีการรับหรือจ่าย</b></div> : (
              <>
                <table className="nxsr-mon">
                  <thead><tr><th>เดือน</th><th className="bar"><span className="nx-sr">สัดส่วน</span></th><th>รับเข้า</th><th>จ่ายออก</th><th>สุทธิ</th><th>บรรทัด</th></tr></thead>
                  <tbody>
                    {months.map((m) => (
                      <tr key={m.key}>
                        <td>{m.label}</td>
                        <td className="bar"><div aria-hidden="true"><i style={{ "--p": `${(m.received / monthMax) * 100}%` } as CSSProperties} /><i style={{ "--p": `${(m.issued / monthMax) * 100}%` } as CSSProperties} /></div></td>
                        <td className="in">+{num(m.received)}</td>
                        <td className="out">−{num(m.issued)}</td>
                        <td>{signed(m.received - m.issued) || "0"}</td>
                        <td className="nxsr-mu">{num(m.lines)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="nxsr-leg"><span style={{ "--c": "var(--nx-ok)" } as CSSProperties}>รับเข้า</span><span style={{ "--c": "rgb(var(--nx-w) / .55)" } as CSSProperties}>จ่ายออก</span></div>
              </>
            )}
          </section>
          <section className="nx-card nxsr-card">
            <h2>จ่ายออกมากสุด<span>ในช่วงที่เลือก · รวม {num(issuedQty)} หน่วย</span></h2>
            {top.length === 0 ? <div className="nxsr-none"><b>ไม่มีการจ่ายออกในช่วงนี้</b></div> : (
              <ul className="nxsr-rank">
                {top.map((t) => (
                  <li key={t.id}><div>
                    <span className="n" title={t.name}>{t.name}</span>
                    <span className="q">{t.value ? baht(t.value) : ""}</span>
                    <b>{num(t.qty)} <span className="nxsr-mu" style={{ fontWeight: 400, fontSize: 13 }}>{t.unit}</span></b>
                    <em style={{ "--p": `${(t.qty / topMax) * 100}%` } as CSSProperties} />
                  </div></li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="nxsr-box nx-still">
          <div className="nxsr-bh">
            <h2>งบรับ-จ่ายรายรายการ<span>{num(rows.length)} รายการ</span></h2>
            <div className="nxsr-tools">
              <div className="nx-seg" role="group" aria-label="รายการที่แสดง">
                <button type="button" aria-pressed={movedOnly} onClick={() => setMovedOnly(true)}>เฉพาะที่เคลื่อนไหว</button>
                <button type="button" aria-pressed={!movedOnly} onClick={() => setMovedOnly(false)}>ทุกรายการ</button>
              </div>
              <TableTools tools={st} cols={STATEMENT_COLS} placeholder="ค้นหาชื่อรายการ" exportName="stock-statement"
                exportRows={(list) => list.map((s) => ({ "รายการ": s.name, "หน่วย": s.unit, "ยกมา": s.opening, "รับเข้า": s.received, "จ่ายในองค์กร": s.issuedInternal, "จ่ายลูกค้า": s.issuedCustomer, "คืน · ปรับ": s.other, "คงเหลือปลายงวด": s.closing, "สถานะ": STOCK_LEVEL_LABEL[s.level], "มูลค่าที่จ่าย": s.issuedValue }))} />
            </div>
          </div>
          {rows.length === 0 ? (
            <div className="nxsr-none"><b>{st.query.trim() ? "ไม่พบรายการที่ชื่อมีคำนี้" : "ไม่มีรายการที่เคลื่อนไหวในช่วงนี้"}</b>{st.query.trim() ? "ลองพิมพ์คำอื่น หรือกด “ทุกรายการ”" : "ลองเลือกช่วงเวลาที่กว้างขึ้น หรือกด “ทุกรายการ” เพื่อดูยอดคงเหลือ"}</div>
          ) : (
            <table className="nxsr-tbl">
              <thead><tr><Th tools={st} k="name" label="รายการ" /><Th tools={st} k="opening" label="ยกมา" className="num" /><Th tools={st} k="received" label="รับเข้า" className="num" /><Th tools={st} k="int" label="จ่ายในองค์กร" className="num" /><Th tools={st} k="cus" label="จ่ายลูกค้า" className="num" /><Th tools={st} k="other" label="คืน · ปรับ" className="num" /><Th tools={st} k="closing" label="คงเหลือปลายงวด" className="num" /><Th tools={st} k="value" label="มูลค่าที่จ่าย" className="num w-val" /></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td className="nm"><Link href={`/stock/${s.id}`}><span title={s.name}>{s.name}</span></Link></td>
                    <td className={s.opening ? "num" : "num z"} data-l="ยกมา">{num(s.opening)}</td>
                    <td className="num in" data-l="รับเข้า">{s.received ? `+${num(s.received)}` : ""}</td>
                    <td className="num out" data-l="จ่ายในองค์กร">{s.issuedInternal ? `−${num(s.issuedInternal)}` : ""}</td>
                    <td className="num out" data-l="จ่ายลูกค้า">{s.issuedCustomer ? `−${num(s.issuedCustomer)}` : ""}</td>
                    <td className="num" data-l="คืน · ปรับ">{signed(s.other)}</td>
                    <td className="num bal" data-l="คงเหลือปลายงวด">
                      {s.level !== "ok" && <span className="nxsr-flag" style={{ "--c": LEVEL_COLOR[s.level] } as CSSProperties}>{STOCK_LEVEL_LABEL[s.level]}</span>}
                      {num(s.closing)}<span className="u">{s.unit}</span>
                    </td>
                    <td className="num w-val sub" data-l="มูลค่าที่จ่าย">{s.issuedValue ? baht(s.issuedValue) : ""}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="nm full">รวม {num(rows.length)} รายการ</td>
                  <td className="num" data-l="ยกมา">{num(total((s) => s.opening))}</td>
                  <td className="num in" data-l="รับเข้า">+{num(total((s) => s.received))}</td>
                  <td className="num" data-l="จ่ายในองค์กร">−{num(total((s) => s.issuedInternal))}</td>
                  <td className="num" data-l="จ่ายลูกค้า">−{num(total((s) => s.issuedCustomer))}</td>
                  <td className="num" data-l="คืน · ปรับ">{signed(total((s) => s.other)) || "0"}</td>
                  <td className="num bal" data-l="คงเหลือปลายงวด">{num(total((s) => s.closing))}</td>
                  <td className="num w-val" data-l="มูลค่าที่จ่าย">{baht(total((s) => s.issuedValue))}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>

        <div className="nxsr-box nx-still">
          <div className="nxsr-bh">
            <h2>รายการเคลื่อนไหว<span>{num(list.length)} บรรทัด · {FLOW_LABEL[flow]}</span></h2>
            <TableTools tools={mv} cols={MOVE_COLS} placeholder="ค้นหารายการ ผู้รับ เลขที่อ้างอิง" exportName="stock-movements"
              exportRows={(rs) => rs.map((m) => ({ "วันที่": m.date, "เวลา": m.time, "รายการ": m.itemName, "ชนิด": m.label, "ไปไหน / มาจากไหน": m.where, "รับ": m.side === 1 ? m.quantity : "", "จ่าย": m.side === -1 ? m.quantity : "", "หน่วย": m.unit, "คงเหลือ": m.balanceAfter, "อ้างอิง": m.refs.map((r) => r.label).join(", ") }))} />
          </div>
          {list.length === 0 ? (
            <div className="nxsr-none">
              <b>{mv.query.trim() ? "ไม่พบรายการที่ตรงกับคำค้น" : moves.length ? "ไม่มีรายการชนิดนี้ในช่วงนี้" : "ไม่มีการเคลื่อนไหวในช่วงนี้"}</b>
              {mv.query.trim() ? "ลองพิมพ์คำอื่น" : moves.length ? "กดช่อง “รายการเคลื่อนไหว” ในแถบด้านบนเพื่อดูทุกชนิด" : "ลองเลือกช่วงเวลาที่กว้างขึ้น เช่น ปีนี้"}
            </div>
          ) : (
            <>
              <table className="nxsr-tbl">
                <thead><tr><Th tools={mv} k="date" label="วันที่" /><Th tools={mv} k="item" label="รายการ" /><Th tools={mv} k="label" label="ชนิด · ไปไหน / มาจากไหน" /><Th tools={mv} k="in" label="รับ" className="num" /><Th tools={mv} k="out" label="จ่าย" className="num" /><Th tools={mv} k="balance" label="คงเหลือ" className="num" /><th>อ้างอิง</th></tr></thead>
                <tbody>
                  {list.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((m) => (
                    <tr key={m.id}>
                      <td className="dt">{m.date} <span className="nxsr-mu">{m.time}</span></td>
                      <td className="nm" style={{ width: "26%" }}><Link href={`/stock/${m.itemId}`}><span title={m.itemName}>{m.itemName}</span></Link></td>
                      <td className="what" title={[m.label, m.where].filter(Boolean).join(" · ")}>
                        <span className="nxsr-tag" style={{ "--c": m.color } as CSSProperties}>{m.label}</span>
                        {m.where && <span className="sub"> · {m.where}</span>}
                      </td>
                      <td className="num in" data-l="รับ">{m.side === 1 && <>+{num(m.quantity)}<span className="u">{m.unit}</span></>}</td>
                      <td className={m.voided ? "num out void" : "num out"} data-l="จ่าย">{m.side === -1 && <>−{num(m.quantity)}<span className="u">{m.unit}</span></>}</td>
                      <td className="num" data-l="คงเหลือ">{num(m.balanceAfter)}</td>
                      <td className="ref">{m.refs.map((r) => <Link key={r.href} href={r.href} className="nxsr-id" translate="no">{r.label}</Link>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pages > 1 && (
                <div className="nxsr-pager">
                  <span>{num((current - 1) * PER_PAGE + 1)}–{num(Math.min(current * PER_PAGE, list.length))} จาก {num(list.length)}</span>
                  <div>
                    <button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
                    <button type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
