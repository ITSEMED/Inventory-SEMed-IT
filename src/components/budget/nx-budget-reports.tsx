"use client";

import Link from "@/components/ui/link";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import "@/styles/nx-theme.css";
import "./nx-budget.css";
import "./nx-budget-money.css";
import "./nx-budget-projects.css";
import "./nx-budget-admin.extra.css";
import { NxFx } from "@/components/nx/nx-fx";
import { formatCurrency } from "@/lib/utils";
import { docStatusLabel, usageBar } from "@/lib/budget/dashboard-view.pure";
import type { ReportSpec } from "@/lib/export/report-document";
import { NxBudgetPdf } from "./nx-budget-pdf";
import { BudgetExport } from "./budget-export";

/**
 * รายงาน & ส่งออก — ธีม nx แบบ A (docs/mockups/budget-admin-nx-minimal.html ฟังก์ชัน rep())
 * แบ่ง 3 โซนตาม "ใครอ่าน": บอร์ด/ผู้บริหาร · บัญชี/จัดซื้อ · ทีม IT เอง (wayfinder ticket #42)
 * ตัวเลขทุกตัวคำนวณมาแล้วจาก server (app/(main)/budget/reports/page.tsx) — ไฟล์นี้วาดอย่างเดียว
 * ห้ามคำนวณยอดเงิน % ใช้ หรือ %Result/%Plan ซ้ำเองที่นี่
 */

type Run = { start: number; end: number };

export type BudgetReportsData = {
  year: number;
  /** null = ปีนี้ยังไม่มีเอกสารแผนงบ */
  planStatus: string | null;
  totals: { plan: number; committed: number; paid: number; obligated: number; remaining: number; usedPct: number };
  /** แผนปีก่อน — 0 = ปีก่อนไม่มีแผนงบ (yoyPct เป็น null) */
  priorPlan: number;
  yoyPct: number | null;
  projectCount: number;
  delayedProjects: number;
  /** ช่องสัปดาห์ของวันนี้ (0–47) — null เมื่อไม่ได้ดูปีปัจจุบัน */
  nowSlot: number | null;
  /** เฉพาะโครงการที่แสดงบนไทม์ไลน์ (ตัดจำนวนแล้วที่ server) */
  timeline: { id: number; name: string; status: string; resultPct: number; planPct: number; usesManual: boolean; planRuns: Run[]; actualRuns: Run[] }[];
  categories: { id: number; name: string; plan: number; committed: number; paid: number; remaining: number; usedPct: number }[];
  vendors: { name: string; total: number; count: number }[];
  cross: {
    linked: number; unlinked: number; grandTotal: number; unlinkedPct: number;
    byProject: { primary: string; secondary: string; amount: number }[];
    byCategory: { primary: string; secondary: string; amount: number }[];
    unlinkedRows: { category: string; amount: number }[];
  };
  /** ยอดรวมต่อโครงการ มาก → น้อย (ตัดเหลืออันดับต้นแล้วที่ server) + จำนวนโครงการทั้งหมดที่มียอด */
  projectTotals: { name: string; total: number }[];
  projectTotalsCount: number;
  planLines: { name: string; category: string; capex: string; total: number }[];
  expenses: { docNo: string; date: string; title: string; net: number; paid: boolean; statusLabel: string }[];
};

type Sheet = { name: string; rows: Record<string, string | number>[] };

const baht = formatCurrency;
const PROJECT_STATUS_LABEL: Record<string, string> = { pending: "รอเริ่ม", in_progress: "กำลังทำ", done: "เสร็จแล้ว", delayed: "ล่าช้า" };

type Col = { label: string; cls?: string };
type TblRow = { key: string; cells: ReactNode[]; muted?: boolean };

/** ตารางอ่านอย่างเดียวของรายงาน — แถวเป็น grid ตาม `cols` · `minWidth` = กว้างขั้นต่ำก่อนเลื่อนแนวนอนในกล่อง */
function Tbl({ label, cols, head, rows, empty, minWidth }: {
  label: string; cols: string; head: Col[]; rows: TblRow[]; empty: string; minWidth: number;
}) {
  const grid = { "--c": cols, "--mw": `${minWidth}px` } as CSSProperties;
  return (
    <div className="nxrb-box" role="table" aria-label={label} tabIndex={0}>
      <div className="nxrb-r hd" role="row" style={grid}>
        {head.map((h) => <span key={h.label} className={h.cls} role="columnheader">{h.label}</span>)}
      </div>
      {rows.length > 0 ? rows.map((r) => (
        <div key={r.key} className={`nxrb-r${r.muted ? " un" : ""}`} role="row" style={grid}>
          {r.cells.map((v, i) => <span key={head[i].label} className={head[i].cls} role="cell">{v}</span>)}
        </div>
      )) : (
        <p className="nxbg-empty" style={{ padding: "18px 0" }}>{empty}</p>
      )}
    </div>
  );
}

/** แอปเลื่อนใน container ข้างใน — เลื่อนไปที่โซนเองเพื่อให้ได้ผลแน่นอน (scroll-margin-top อยู่ใน CSS) และคง href ไว้เป็นทางสำรอง */
function jump(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  e.preventDefault();
  el.scrollIntoView({ block: "start" });
  el.focus({ preventScroll: true });
}

export function NxBudgetReports({ data: d, boardSpec, financialSpec, sheets, fileBase }: {
  data: BudgetReportsData; boardSpec: ReportSpec; financialSpec: ReportSpec; sheets: Sheet[]; fileBase: string;
}) {
  const q = `?y=${d.year}`;
  const over = d.totals.usedPct > 100;
  const runs = (rs: Run[], est?: boolean) => rs.map((r) => (
    <i key={r.start} className={est ? "est" : undefined} style={{ left: `${(r.start / 48) * 100}%`, width: `${((r.end - r.start + 1) / 48) * 100}%` }} />
  ));

  function catRow(c: { id: number; name: string; plan: number; committed: number; paid: number; remaining: number; usedPct: number }, isSum?: boolean) {
    const b = usageBar(c.plan, c.committed, c.paid);
    const isOver = c.usedPct > 100;
    return (
      <div key={c.id} className={`nxbg-tr${isSum ? " sum" : ""}`} role="row">
        <span className="nm" role="cell">{c.name}</span>
        <span className="bar" role="cell">
          {!isSum && c.plan > 0 && (
            <span className="nxbg-rb" aria-hidden="true">
              <i className="nxbg-paid" style={{ width: `${b.paidW}%` }} /><i className="nxbg-hold" style={{ width: `${b.holdW}%` }} /><i className="nxbg-over" style={{ width: `${b.overW}%` }} />
            </span>
          )}
        </span>
        <span className="n" role="cell" data-l="งบอนุมัติ">{baht(c.plan)}</span>
        <span className="n dim" role="cell" data-l="จองแล้ว">{baht(c.committed)}</span>
        <span className="n dim" role="cell" data-l="จ่ายจริง">{baht(c.paid)}</span>
        <span className={`n${c.remaining < 0 ? " neg" : ""}`} role="cell" data-l="คงเหลือ">{baht(c.remaining)}</span>
        <span className={`n pc${isOver ? " neg" : " dim"}`} role="cell">{c.plan ? `${c.usedPct}%` : "—"}{isOver ? " เกินงบ" : ""}</span>
      </div>
    );
  }

  const showVendors = d.vendors.length > 0, showProjectTotals = d.cross.grandTotal > 0;

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter" key={d.year}>
          <div className="nxbg-crumb">
            <Link className="nxbg-more" href="/reports"><ArrowLeft aria-hidden /> กลับหน้าศูนย์รายงาน</Link>
            <div className="nxrb-jump" role="group" aria-label="ไปที่ส่วนของรายงาน">
              <a className="nxbg-chip" href="#z1" onClick={(e) => jump(e, "z1")}>สำหรับบอร์ด / ผู้บริหาร</a>
              <a className="nxbg-chip" href="#z2" onClick={(e) => jump(e, "z2")}>สำหรับบัญชี / จัดซื้อ</a>
              <a className="nxbg-chip" href="#z3" onClick={(e) => jump(e, "z3")}>สำหรับทีม IT</a>
            </div>
          </div>

          {/* ============ โซนบอร์ด / ผู้บริหาร ============ */}
          <section className="nx-card nxrb-zone" id="z1" tabIndex={-1}>
            <div className="nxrb-zh">
              <h2>สำหรับบอร์ด / ผู้บริหาร<small>สรุป 1 หน้า: ตัวเลขหลัก คำเตือน และกราฟ</small></h2>
              <NxBudgetPdf spec={boardSpec} name={`budget-board-${d.year}`} label="สรุปสำหรับบอร์ด (PDF)" />
            </div>
            <div className="nxpl-strip">
              <div className="nxbg-cell">
                <span>งบตามแผน</span><b>{baht(d.totals.plan)}</b>
                <small>ปีงบ {d.year} · สถานะแผน: {docStatusLabel(d.planStatus)}</small>
              </div>
              <div className="nxbg-cell">
                <span>{over && <i className="s-late" />}ใช้ไปแล้ว (จอง + จ่าย)</span><b>{d.totals.usedPct}%</b>
                <small>{baht(d.totals.obligated)}{over && <> · <span className="nxbg-tone crit">เกินงบ</span></>}</small>
              </div>
              <div className="nxbg-cell">
                <span>เทียบปีก่อน</span><b>{d.yoyPct === null ? "—" : `${d.yoyPct > 0 ? "+" : ""}${d.yoyPct}%`}</b>
                <small>{d.priorPlan ? `แผนปีก่อน ${baht(d.priorPlan)}` : "ปีก่อนไม่มีแผนงบ"}</small>
              </div>
              <div className="nxbg-cell">
                <span>{d.delayedProjects > 0 && <i className="s-late" />}โครงการ</span><b>{d.projectCount}</b>
                <small>{d.delayedProjects > 0 ? `${d.delayedProjects} ล่าช้า` : "ปีงบนี้"}</small>
              </div>
            </div>
            {d.timeline.length > 0 && (
              <>
                <div className="nxrb-sub">
                  ไทม์ไลน์โครงการ
                  <span className="nxrb-links">
                    <Link className="nxbg-more" href={`/budget/projects${q}`}>รายชื่อโครงการ (PDF) <ArrowRight aria-hidden /></Link>
                    <Link className="nxbg-more" href={`/budget/projects/gantt${q}`}>Gantt รวม (PDF) <ArrowRight aria-hidden /></Link>
                  </span>
                </div>
                <div>
                  {d.timeline.map((p) => (
                    <Link key={p.id} className="nxbg-pr" href={`/budget/projects/${p.id}${q}`}>
                      <span className="nxbg-pn"><b>{p.name}</b><small>{PROJECT_STATUS_LABEL[p.status] ?? p.status}</small></span>
                      <span className="nxbg-gw">
                        <span className="nxbg-gt" role="img" aria-label={`ทำจริง ${p.resultPct}% แผน ${p.planPct}%`}>
                          <span className="nxbg-gr p">{runs(p.planRuns)}</span>
                          <span className="nxbg-gr a">{runs(p.actualRuns, p.usesManual)}</span>
                          {d.nowSlot !== null && <i className="nxbg-td" style={{ left: `${((d.nowSlot + 0.5) / 48) * 100}%` }} aria-hidden="true" />}
                        </span>
                        <span className="nxbg-qx" aria-hidden="true"><span>ม.ค.</span><span>เม.ย.</span><span>ก.ค.</span><span>ต.ค.</span></span>
                      </span>
                      <span className="nxbg-pv"><b>{p.resultPct}%</b><small>แผน {p.planPct}%</small></span>
                    </Link>
                  ))}
                </div>
                {d.projectCount > d.timeline.length && (
                  <Link className="nxbg-more" href={`/budget/projects${q}`}>ดูทั้งหมด {d.projectCount} โครงการ <ArrowRight aria-hidden /></Link>
                )}
              </>
            )}
          </section>

          {/* ============ โซนบัญชี / จัดซื้อ ============ */}
          <section className="nx-card nxrb-zone" id="z2" tabIndex={-1}>
            <div className="nxrb-zh">
              <h2>สำหรับบัญชี / จัดซื้อ<small>ตัวเลขรายหมวด ผู้ขาย และไฟล์สำหรับนำไปใช้ต่อ</small></h2>
              <NxBudgetPdf spec={financialSpec} name={`budget-financial-${d.year}`} label="รายงานฉบับเต็ม (PDF)" />
            </div>
            <BudgetExport fileBase={fileBase} sheets={sheets} />
            <div className="nxbg-tbl" role="table" aria-label="สรุปการใช้งบตามหมวด">
              <div className="nxbg-tr hd" role="row">
                <span role="columnheader">หมวด</span><span role="columnheader">ใช้ไปเทียบงบ</span>
                <span className="n" role="columnheader">งบอนุมัติ</span><span className="n" role="columnheader">จองแล้ว</span>
                <span className="n" role="columnheader">จ่ายจริง</span><span className="n" role="columnheader">คงเหลือ</span>
                <span className="n" role="columnheader">% ใช้</span>
              </div>
              {d.categories.map((c) => catRow(c))}
              {catRow({ id: 0, name: "รวม", plan: d.totals.plan, committed: d.totals.committed, paid: d.totals.paid, remaining: d.totals.remaining, usedPct: d.totals.usedPct }, true)}
            </div>

            {(showVendors || showProjectTotals) && (
              <div className="nxrb-two">
                {showVendors && (
                  <div>
                    <div className="nxrb-sub">ยอดจ่ายตามผู้ขาย <small>{d.vendors.length} ราย · รวมทั้งจองและจ่าย</small></div>
                    <Tbl label="ยอดจ่ายตามผู้ขาย" cols="minmax(0,1fr) 80px 130px" minWidth={380} empty=""
                      head={[{ label: "ผู้ขาย" }, { label: "จำนวนใบ", cls: "n" }, { label: "ยอดสุทธิ", cls: "n" }]}
                      rows={d.vendors.map((v) => ({ key: v.name, cells: [v.name, `${v.count} ใบ`, baht(v.total)] }))} />
                  </div>
                )}
                {/* หมวดงบ x โครงการ (R7, wayfinder ticket #44) — สรุปย่อที่นี่ (อันดับต้น + ยอดไม่ผูกโครงการ) รายละเอียดเต็มอยู่ที่โซนทีม IT ด้านล่าง */}
                {showProjectTotals && (
                  <div>
                    <div className="nxrb-sub">ยอดตามโครงการ <small>8 อันดับแรก</small></div>
                    <p className="nxrb-line" style={{ margin: "8px 0" }}>
                      <span>ผูกโครงการ <b>{baht(d.cross.linked)}</b></span>
                      <span>ไม่ผูกโครงการ (งานประจำ) <b>{baht(d.cross.unlinked)}</b> ({d.cross.unlinkedPct}%)</span>
                    </p>
                    {d.projectTotals.length > 0 && (
                      <Tbl label="ยอดตามโครงการ" cols="minmax(0,1fr) 130px" minWidth={300} empty=""
                        head={[{ label: "โครงการ" }, { label: "ยอดสุทธิ", cls: "n" }]}
                        rows={d.projectTotals.map((p, i) => ({ key: `${i}-${p.name}`, cells: [p.name, baht(p.total)] }))} />
                    )}
                    {d.projectTotalsCount > d.projectTotals.length && (
                      <p className="nx-note">
                        แสดง {d.projectTotals.length} จาก {d.projectTotalsCount} โครงการ — ดูรายละเอียดเต็มทุกโครงการ×หมวด ที่โซน &quot;สำหรับทีม IT เอง&quot; ด้านล่าง หรือดาวน์โหลด Excel
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ============ โซนทีม IT เอง ============ */}
          <section className="nx-card nxrb-zone" id="z3" tabIndex={-1}>
            <div className="nxrb-zh"><h2>สำหรับทีม IT เอง<small>ดูในระบบตรง ๆ ไม่ต้องส่งออก</small></h2></div>
            <div className="nxrb-two">
              <div>
                <div className="nxrb-sub" style={{ borderTop: 0, paddingTop: 0 }}>แผนงบรายการ <small>{d.planLines.length} รายการ</small></div>
                <Tbl label="แผนงบรายการ" cols="minmax(0,1fr) 110px 76px 130px" minWidth={520} empty="ยังไม่มีแผนงบ"
                  head={[{ label: "รายการ" }, { label: "หมวด", cls: "dim" }, { label: "ประเภท", cls: "mono" }, { label: "รวมทั้งปี", cls: "n" }]}
                  rows={d.planLines.map((l, i) => ({ key: String(i), cells: [l.name, l.category, l.capex, baht(l.total)] }))} />
              </div>
              <div>
                <div className="nxrb-sub" style={{ borderTop: 0, paddingTop: 0 }}>เบิกจ่าย <small>{d.expenses.length} ใบ · เรียงตามวันที่</small></div>
                <Tbl label="เบิกจ่าย" cols="104px 96px minmax(0,1fr) 120px 96px" minWidth={650} empty="ยังไม่มีเบิกจ่าย"
                  head={[{ label: "เลขที่", cls: "mono" }, { label: "วันที่", cls: "dim" }, { label: "รายการ" }, { label: "สุทธิ", cls: "n" }, { label: "สถานะ" }]}
                  rows={d.expenses.map((e, i) => ({
                    key: String(i),
                    cells: [e.docNo, e.date, e.title, baht(e.net), <span key="s" className={`nxbg-tone ${e.paid ? "ok" : "warn"}`}>{e.statusLabel}</span>],
                  }))} />
              </div>
            </div>

            {/* หมวดงบ x โครงการ (R7, wayfinder #44) — รายละเอียดเต็ม ไม่ตัดจำนวนแถว ตรงข้ามกับโซนบัญชีด้านบน
                (ยืนยันกับผู้ใช้: "สรุปย่อในบัญชี + รายละเอียดเต็มในทีม IT") */}
            {d.cross.grandTotal > 0 && (
              <>
                <div className="nxrb-sub">หมวดงบ × โครงการ <small>รายละเอียดเต็ม</small></div>
                <div className="nxrb-two">
                  <div>
                    <p className="nxrb-line" style={{ marginBottom: 6 }}>โครงการนี้กินงบหมวดไหนบ้าง</p>
                    <Tbl label="โครงการนี้กินงบหมวดไหนบ้าง" cols="minmax(0,1fr) 110px 130px" minWidth={430} empty="ยังไม่มีค่าใช้จ่ายที่ผูกโครงการในปีนี้"
                      head={[{ label: "โครงการ" }, { label: "หมวด", cls: "dim" }, { label: "ยอดสุทธิ", cls: "n" }]}
                      rows={d.cross.byProject.map((r, i) => ({ key: String(i), cells: [r.primary, r.secondary, baht(r.amount)] }))} />
                  </div>
                  <div>
                    <p className="nxrb-line" style={{ marginBottom: 6 }}>หมวดนี้ไหลไปโครงการไหนบ้าง (เทียบกับที่ไม่ผูกโครงการ)</p>
                    <Tbl label="หมวดนี้ไหลไปโครงการไหนบ้าง" cols="110px minmax(0,1fr) 130px" minWidth={430} empty="ไม่มีข้อมูล"
                      head={[{ label: "หมวด" }, { label: "โครงการ", cls: "dim" }, { label: "ยอดสุทธิ", cls: "n" }]}
                      rows={[
                        ...d.cross.byCategory.map((r, i) => ({ key: `c${i}`, cells: [r.primary, r.secondary, baht(r.amount)] })),
                        ...d.cross.unlinkedRows.map((r, i) => ({ key: `u${i}`, cells: [r.category, "(ไม่ผูกโครงการ)", baht(r.amount)], muted: true })),
                      ]} />
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
