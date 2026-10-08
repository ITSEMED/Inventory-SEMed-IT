"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signed, type FlowKey } from "@/lib/stock/stock-report.pure";
import { STOCK_LEVEL_LABEL, type StockLevel } from "@/lib/stock/stock-view.pure";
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
  refs: { label: string; href: string }[];
};

export type ReportMonthRow = { key: string; label: string; received: number; issued: number; lines: number };
export type ReportTopRow = { id: number; name: string; unit: string; qty: number; value: number };

const PER_PAGE = 25;
const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");
const FLOW_LABEL: Record<FlowKey | "all", string> = { all: "ทุกชนิด", in: "รับเข้า", int: "จ่ายใช้ในองค์กร", cus: "จ่ายให้ลูกค้า", oth: "คืน · ปรับยอด · ยกเลิก" };
const LEVEL_COLOR: Record<StockLevel, string> = { out: "var(--nx-crit)", low: "var(--nx-warn)", ok: "var(--nx-ok)" };

/** สลับระหว่างรายงานสองหน้าของคลัง — คงช่วงเวลาที่เลือกไว้ */
export function StockReportSwitch({ current, query }: { current: "all" | "dept"; query: string }) {
  const router = useRouter();
  return (
    <div className="nx-seg" role="group" aria-label="รายงานของคลัง">
      <button type="button" aria-pressed={current === "all"} onClick={() => { if (current !== "all") router.push(`/stock/report${query}`); }}>รับ-จ่ายทั้งคลัง</button>
      <button type="button" aria-pressed={current === "dept"} onClick={() => { if (current !== "dept") router.push(`/stock/report/by-department${query}`); }}>เบิกรายแผนก / รายคน</button>
    </div>
  );
}

export function StockReportNxView({ toolbar, switchQuery, periodLabel, rangeLabel, generatedAt, flows, other, statement, moves, months, top }: {
  toolbar: ReactNode; switchQuery: string;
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
  const rows = statement.filter((s) => !movedOnly || s.lines > 0);
  const total = (f: (s: StatementViewRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const list = flow === "all" ? moves : moves.filter((m) => m.flow === flow);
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
          <StockReportSwitch current="all" query={switchQuery} />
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
            <div className="nx-seg" role="group" aria-label="รายการที่แสดง">
              <button type="button" aria-pressed={movedOnly} onClick={() => setMovedOnly(true)}>เฉพาะที่เคลื่อนไหว</button>
              <button type="button" aria-pressed={!movedOnly} onClick={() => setMovedOnly(false)}>ทุกรายการ</button>
            </div>
          </div>
          {rows.length === 0 ? (
            <div className="nxsr-none"><b>ไม่มีรายการที่เคลื่อนไหวในช่วงนี้</b>ลองเลือกช่วงเวลาที่กว้างขึ้น หรือกด “ทุกรายการ” เพื่อดูยอดคงเหลือ</div>
          ) : (
            <table className="nxsr-tbl">
              <thead><tr><th>รายการ</th><th className="num">ยกมา</th><th className="num">รับเข้า</th><th className="num">จ่ายในองค์กร</th><th className="num">จ่ายลูกค้า</th><th className="num">คืน · ปรับ</th><th className="num">คงเหลือปลายงวด</th><th className="num w-val">มูลค่าที่จ่าย</th></tr></thead>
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
          <div className="nxsr-bh"><h2>รายการเคลื่อนไหว<span>{num(list.length)} บรรทัด · {FLOW_LABEL[flow]} · ใหม่สุดอยู่บน</span></h2></div>
          {list.length === 0 ? (
            <div className="nxsr-none">
              <b>{moves.length ? "ไม่มีรายการชนิดนี้ในช่วงนี้" : "ไม่มีการเคลื่อนไหวในช่วงนี้"}</b>
              {moves.length ? "กดช่อง “รายการเคลื่อนไหว” ในแถบด้านบนเพื่อดูทุกชนิด" : "ลองเลือกช่วงเวลาที่กว้างขึ้น เช่น ปีนี้"}
            </div>
          ) : (
            <>
              <table className="nxsr-tbl">
                <thead><tr><th>วันที่</th><th>รายการ</th><th>ชนิด · ไปไหน / มาจากไหน</th><th className="num">รับ</th><th className="num">จ่าย</th><th className="num">คงเหลือ</th><th>อ้างอิง</th></tr></thead>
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
