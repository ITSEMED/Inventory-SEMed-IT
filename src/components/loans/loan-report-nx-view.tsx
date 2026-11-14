"use client";

import { useState, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { shortRange, type AnyLoanStatus } from "@/lib/loans/loan-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-loans.css";

export type LoanReportRow = {
  id: number;
  loanNo: string;
  status: AnyLoanStatus;
  /** ยังถือเครื่องอยู่และเลยกำหนดคืน (สถานะ ณ ตอนนี้) */
  overdue: boolean;
  assetId: string;
  deviceLabel: string;
  borrowerFullName: string;
  departmentName: string | null;
  /** yyyy-mm-dd */
  start: string;
  end: string;
};
export type LoanRank = { name: string; count: number };
export type LoanMonth = { key: string; label: string; count: number; returned: number; cancelled: number };

type Filter = "all" | "ret" | "out" | "late" | "can";
const PER_PAGE = 25;
const STATUS: Record<AnyLoanStatus, { label: string; tone: string }> = {
  requested: { label: "รออนุมัติ", tone: "plain" }, approved: { label: "รอมารับ", tone: "info" }, picked_up: { label: "กำลังยืม", tone: "warn" },
  returned: { label: "คืนแล้ว", tone: "ok" }, cancelled: { label: "ยกเลิก", tone: "plain" },
};
const FILTER_LABEL: Record<Exclude<Filter, "all">, string> = { ret: "คืนแล้ว", out: "กำลังยืม", late: "เกินกำหนดคืน", can: "ยกเลิก" };

export function LoanReportNxView({ toolbar, periodLabel, rangeLabel, generatedAt, rows, months, ranks }: {
  /** <NxReportToolbar> — ช่วงเวลา + ตัวเลือก PDF + พิมพ์/ดาวน์โหลด */
  toolbar: ReactNode;
  periodLabel: string; rangeLabel: string; generatedAt: string;
  /** ใบยืมในช่วงที่เลือก (นับตามวันที่ทำรายการ) ใหม่สุดก่อน */
  rows: LoanReportRow[];
  /** 12 เดือนล่าสุด — ไม่ผูกกับช่วงที่เลือก */
  months: LoanMonth[];
  ranks: { borrower: LoanRank[]; department: LoanRank[]; asset: LoanRank[]; overdue: LoanRank[] };
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);

  const match = (r: LoanReportRow, f: Filter) =>
    f === "all" ? true : f === "ret" ? r.status === "returned" : f === "out" ? r.status === "picked_up" : f === "late" ? r.overdue : r.status === "cancelled";
  const n = { all: rows.length, ret: rows.filter((r) => match(r, "ret")).length, out: rows.filter((r) => match(r, "out")).length, late: rows.filter((r) => match(r, "late")).length, can: rows.filter((r) => match(r, "can")).length };
  const shown = rows.filter((r) => match(r, filter));
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const current = Math.min(page, pages);
  const monthMax = Math.max(1, ...months.map((m) => m.count));
  const pick = (f: Filter) => { setFilter((cur) => (cur === f || f === "all" ? "all" : f)); setPage(1); };

  /** เส้นแนวโน้ม 12 เดือนล่าสุด (ไม่ผูกกับช่วงที่เลือก) — จุดท้ายคือเดือนนี้ */
  const spark = (series: number[], what: string) => {
    const max = Math.max(1, ...series), W = 84, H = 30, step = W / Math.max(1, series.length - 1);
    const pts = series.map((v, i) => [i * step, H - 2 - (v / max) * (H - 4)] as const);
    const lastPt = pts[pts.length - 1];
    return (
      <svg className="nxln-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`แนวโน้ม${what} 12 เดือน: ${months.map((m, i) => `${m.label} ${series[i]}`).join(", ")}`}>
        <polyline points={pts.map((p) => p.join(",")).join(" ")} />
        <circle cx={lastPt[0]} cy={lastPt[1]} r="2.4" />
      </svg>
    );
  };
  const cell = (f: Filter, label: string, value: number, note: string, crit = false, trend?: ReactNode) => (
    <button type="button" className={`nxln-st${crit && value ? " crit on" : ""}`} aria-pressed={f !== "all" && filter === f} onClick={() => pick(f)}>
      <small>{label}</small><b>{value.toLocaleString()}</b><span>{note}</span>{trend}
    </button>
  );
  const rankCard = (title: string, list: LoanRank[], crit = false) => {
    const max = Math.max(1, ...list.map((r) => r.count));
    return (
      <section className="nxln-box" aria-label={title}>
        <div className="nxln-cardh"><h2>{title}</h2><span>จำนวนครั้ง</span></div>
        {list.length === 0 ? <div className="nxln-empty">ไม่มีข้อมูลในช่วงนี้</div> : list.slice(0, 10).map((r, i) => (
          <div className={`nxln-rk${crit ? " crit" : ""}`} key={r.name}>
            <span>{i + 1}. {r.name}</span>
            <i aria-hidden="true"><u style={{ width: `${(r.count / max) * 100}%` }} /></i>
            <b>{r.count.toLocaleString()}</b>
          </div>
        ))}
      </section>
    );
  };

  return (
    <div className="nxln">
      <div className="nxln-page nx-enter">
        <header className="nxln-head">
          <div>
            <h1>รายงานการยืม-คืน</h1>
            <p>{periodLabel} · {rangeLabel} · นับตามวันที่ทำรายการยืม · ข้อมูล ณ {generatedAt}</p>
          </div>
        </header>
        <div className="nxr">{toolbar}</div>

        <section className="nxln-flow c5" aria-label="สรุป — กดเพื่อกรองรายการยืมด้านล่าง">
          {cell("all", "การยืมทั้งหมด", n.all, "ในช่วงที่เลือก", false, spark(months.map((m) => m.count), "การยืมทั้งหมด"))}
          {cell("ret", "คืนแล้ว", n.ret, n.all ? `${Math.round((n.ret / n.all) * 100)}% ของทั้งหมด` : "ไม่มีข้อมูล", false, spark(months.map((m) => m.returned), "คืนแล้ว"))}
          {cell("out", "กำลังยืม", n.out, "สถานะ ณ ตอนนี้")}
          {cell("late", "เกินกำหนดคืน", n.late, n.late ? "ยังถือเครื่องอยู่" : "ไม่มีของค้าง", true)}
          {cell("can", "ยกเลิก", n.can, "ไม่ได้ดำเนินการต่อ", false, spark(months.map((m) => m.cancelled), "ยกเลิก"))}
        </section>

        <section className="nxln-box" aria-label="การยืมรายเดือน">
          <div className="nxln-cardh"><h2>การยืมรายเดือน · 12 เดือนล่าสุด</h2><span>จำนวนใบตามวันที่ทำรายการ ไม่ขึ้นกับช่วงที่เลือก</span></div>
          <div className="nxln-mbars" role="img" aria-label={months.map((m) => `${m.label} ${m.count} ใบ`).join(", ")}>
            {months.map((m, i) => (
              <div className={`nxln-mb${i === months.length - 1 ? " now" : ""}`} key={m.key}>
                <b>{m.count}</b>
                <i style={{ height: `${Math.round((m.count / monthMax) * 96)}px` }} />
                <span>{m.label}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="nxln-ranks">
          {rankCard("ผู้ยืมบ่อยที่สุด", ranks.borrower)}
          {rankCard("แผนกที่ยืมบ่อยที่สุด", ranks.department)}
          {rankCard("อุปกรณ์ที่ถูกยืมบ่อยที่สุด", ranks.asset)}
          {rankCard("ผู้ที่ค้างคืนเกินกำหนด", ranks.overdue, true)}
        </div>

        <section className="nxln-q" aria-label="รายการยืม">
          <div className="nxln-cardh">
            <h2>รายการยืม ({shown.length.toLocaleString()})</h2>
            {filter !== "all"
              ? <button type="button" className="nxln-clear" onClick={() => pick("all")}>กำลังดู: {FILTER_LABEL[filter]} · ล้าง</button>
              : <span>กดช่องสรุปด้านบนเพื่อกรอง · วันส่งมอบและรับคืนจริงดูที่ <Link href="/loans/history" style={{ color: "inherit" }}>ประวัติการยืม-คืน</Link></span>}
          </div>
          {shown.length === 0 ? (
            <div className="nxln-empty"><b>ไม่มีการยืมในช่วงนี้</b>ลองเลือกช่วงเวลาที่กว้างขึ้น</div>
          ) : shown.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((r) => (
            <article className="nxln-hrow" key={r.id}>
              <div className="nxln-who"><Link href={`/loans/${r.loanNo}`}>{r.borrowerFullName}<code>{r.loanNo}</code></Link></div>
              <div>{r.deviceLabel}<small>{r.assetId}</small></div>
              <div>{shortRange(r.start, r.end)}</div>
              <div><b className={`nxln-t ${r.overdue ? "crit" : STATUS[r.status].tone}`}>{r.overdue ? "เกินกำหนดคืน" : STATUS[r.status].label}</b></div>
              <div>{r.departmentName ?? <span className="nxln-lbl">ไม่ระบุแผนก</span>}</div>
            </article>
          ))}
        </section>
        {pages > 1 && (
          <div className="nxln-pager">
            <span>{((current - 1) * PER_PAGE + 1).toLocaleString()}–{Math.min(current * PER_PAGE, shown.length).toLocaleString()} จาก {shown.length.toLocaleString()}</span>
            <div>
              <button type="button" className="nxln-btn sm" disabled={current === 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
              <button type="button" className="nxln-btn sm" disabled={current === pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
