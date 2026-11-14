"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { X } from "lucide-react";
import { TableTools, Th, useTableTools, type SortCol } from "./stock-report-table-tools";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-stock-report.css";

/**
 * รายงานการเบิกใช้ในองค์กร รายแผนก / รายคน /stock/report/by-department (ธีม nx) — แบบ A docs/mockups/stock-report-nx-minimal.html
 * ตัวกรองแผนก/ผู้เบิกอยู่ใน query ของ URL (แชร์ลิงก์ได้ และ PDF ตรงกับที่เห็น) — แถวของอันดับจึงเป็นลิงก์ ไม่ใช่ state ในหน้า
 * ตัวเลขทั้งหมดคิดที่ฝั่ง server ไฟล์นี้แบ่งหน้าอย่างเดียว
 */
export type DeptRankRow = { name: string; times: number; qty: number; value: number; href?: string; active?: boolean };
export type DeptIssueRow = { id: number; date: string; /** ลำดับเวลา — มาก = ใหม่กว่า */ order: number; person: string; department: string; itemId: number; itemName: string; quantity: number; unit: string; value: number; refs: { label: string; href: string }[] };

const PER_PAGE = 25;
const ISSUE_COLS: SortCol<DeptIssueRow>[] = [
  { key: "date", label: "วันที่", value: (r) => r.order, numeric: true },
  { key: "person", label: "ผู้เบิก", value: (r) => r.person },
  { key: "department", label: "แผนก", value: (r) => r.department },
  { key: "item", label: "รายการ", value: (r) => r.itemName },
  { key: "quantity", label: "จำนวน", value: (r) => r.quantity, numeric: true },
  { key: "value", label: "มูลค่า", value: (r) => r.value, numeric: true },
];
const RANK_LIMIT = 8;
const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number) => n.toLocaleString("en-US");

function Rank({ title, note, rows }: { title: string; note: string; rows: DeptRankRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value || r.qty));
  return (
    <section className="nx-card nxsr-card">
      <h2>{title}<span>{note}</span></h2>
      {rows.length === 0 ? <div className="nxsr-none"><b>ไม่มีการเบิกในช่วงนี้</b></div> : (
        <>
          <ul className="nxsr-rank">
            {rows.slice(0, RANK_LIMIT).map((r) => {
              const inner = (
                <>
                  <span className="n" title={r.name}>{r.name}</span>
                  <span className="q">{num(r.times)} ครั้ง · {num(r.qty)} หน่วย</span>
                  <b>{r.value ? baht(r.value) : "—"}</b>
                  <em style={{ "--p": `${((r.value || r.qty) / max) * 100}%` } as CSSProperties} />
                </>
              );
              return <li key={r.name}>{r.href ? <Link href={r.href} aria-current={r.active ? "true" : undefined} scroll={false}>{inner}</Link> : <div>{inner}</div>}</li>;
            })}
          </ul>
          {rows.length > RANK_LIMIT && <span className="nxsr-mu" style={{ fontSize: 13 }}>และอีก {rows.length - RANK_LIMIT} รายการ — ดูครบในไฟล์ PDF</span>}
        </>
      )}
    </section>
  );
}

export function StockDeptReportNxView({ toolbar, periodLabel, rangeLabel, generatedAt, totals, chips, clearHref, byDepartment, byPerson, byItem, rows, filtered }: {
  toolbar: ReactNode;
  periodLabel: string; rangeLabel: string; generatedAt: string;
  totals: { times: number; qty: number; value: number };
  chips: { label: string; value: string; href: string }[];
  clearHref: string;
  byDepartment: DeptRankRow[]; byPerson: DeptRankRow[]; byItem: DeptRankRow[];
  /** เรียงใหม่สุดก่อนมาแล้ว */
  rows: DeptIssueRow[];
  filtered: boolean;
}) {
  const [page, setPage] = useState(1);
  const tools = useTableTools(rows, ISSUE_COLS, { defaultKey: "date", searchText: (r) => [r.person, r.department, r.itemName, r.date, ...r.refs.map((x) => x.label)].join(" ") });
  const list = tools.shown;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const current = Math.min(page, pages);

  return (
    <div className="nxr nxsr">
      <div className="nxr-wrap nx-enter">
        {toolbar}
        <div className="nxsr-head">
          <p>ช่วง <b>{periodLabel}</b> · {rangeLabel}<br />ข้อมูล ณ {generatedAt}</p>
        </div>

        <dl className="nx-card nxsr-nums nx-still">
          <div><dt>ครั้งที่เบิก</dt><dd>{num(totals.times)}</dd></div>
          <div><dt>จำนวนรวม (หน่วย)</dt><dd>{num(totals.qty)}</dd></div>
          <div><dt>มูลค่ารวม</dt><dd>{baht(totals.value)}</dd></div>
          <div><dt>แผนก</dt><dd>{num(byDepartment.length)}</dd></div>
          <div><dt>ผู้เบิก</dt><dd>{num(byPerson.length)}</dd></div>
        </dl>
        <p className="nxsr-cap">นับเฉพาะการจ่าย “ใช้ในองค์กร” ที่ยังมีผล (ไม่รวมที่ให้ลูกค้าและรายการที่ยกเลิกแล้ว) · มูลค่าคิดจากราคาที่บันทึกไว้กับรายการ ถ้าไม่มีใช้ราคาต่อหน่วยปัจจุบัน</p>

        {chips.length > 0 && (
          <div className="nxsr-chips">
            <span className="nxsr-mu">กำลังกรอง</span>
            {chips.map((c) => (
              <Link key={c.label} href={c.href} aria-label={`เลิกกรอง${c.label} ${c.value}`} scroll={false}><span>{c.label}</span>{c.value}<X aria-hidden="true" /></Link>
            ))}
            {chips.length > 1 && <Link href={clearHref} className="clr" scroll={false}>ล้างตัวกรองทั้งหมด</Link>}
          </div>
        )}

        <div className="nxsr-trio">
          <Rank title="รายแผนก" note={`${num(byDepartment.length)} แผนก · กดเพื่อกรอง`} rows={byDepartment} />
          <Rank title="รายคน" note={`${num(byPerson.length)} คน · กดเพื่อกรอง`} rows={byPerson} />
          <Rank title="รายการที่ถูกเบิกมากสุด" note={`${num(byItem.length)} รายการ`} rows={byItem} />
        </div>

        <div className="nxsr-box nx-still">
          <div className="nxsr-bh">
            <h2>{filtered ? "รายการที่เบิก (ตามตัวกรอง)" : "รายการที่เบิกทั้งหมด"}<span>{num(list.length)} บรรทัด</span></h2>
            <TableTools tools={tools} cols={ISSUE_COLS} placeholder="ค้นหาผู้เบิก รายการ เลขที่อ้างอิง" exportName="stock-issue-txns"
              exportRows={(rs) => rs.map((r) => ({ "วันที่": r.date, "ผู้เบิก": r.person, "แผนก": r.department, "รายการ": r.itemName, "จำนวน": r.quantity, "หน่วย": r.unit, "มูลค่า": r.value, "อ้างอิง": r.refs.map((x) => x.label).join(", ") }))} />
          </div>
          {list.length === 0 ? (
            <div className="nxsr-none"><b>{tools.query.trim() ? "ไม่พบรายการที่ตรงกับคำค้น" : "ไม่มีการเบิกใช้ในองค์กรในช่วงนี้"}</b>{tools.query.trim() ? "ลองพิมพ์คำอื่น" : "ลองเลือกช่วงเวลาที่กว้างขึ้น เช่น ปีนี้"}</div>
          ) : (
            <>
              <table className="nxsr-tbl">
                <thead><tr><Th tools={tools} k="date" label="วันที่" /><Th tools={tools} k="person" label="ผู้เบิก · แผนก" /><Th tools={tools} k="item" label="รายการ" /><Th tools={tools} k="quantity" label="จำนวน" className="num" /><Th tools={tools} k="value" label="มูลค่า" className="num" /><th>อ้างอิง</th></tr></thead>
                <tbody>
                  {list.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((r) => (
                    <tr key={r.id}>
                      <td className="dt">{r.date}</td>
                      <td className="what" style={{ width: "28%" }} title={`${r.person} · ${r.department}`}>{r.person} <span className="sub">· {r.department}</span></td>
                      <td className="nm" style={{ width: "30%" }}><Link href={`/stock/${r.itemId}`}><span title={r.itemName}>{r.itemName}</span></Link></td>
                      <td className="num out" data-l="จำนวน">{num(r.quantity)}<span className="u">{r.unit}</span></td>
                      <td className="num sub" data-l="มูลค่า">{r.value ? baht(r.value) : ""}</td>
                      <td className="ref">{r.refs.map((x) => <Link key={x.href} href={x.href} className="nxsr-id" translate="no">{x.label}</Link>)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="nm full" colSpan={3}>รวม {num(list.length)} บรรทัด</td>
                    <td className="num" data-l="จำนวน">{num(list.reduce((s, r) => s + r.quantity, 0))}</td>
                    <td className="num" data-l="มูลค่า">{baht(list.reduce((s, r) => s + r.value, 0))}</td>
                    <td className="ref" />
                  </tr>
                </tfoot>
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
        <p className="nxsr-foot">รายงานนี้นับเฉพาะของสิ้นเปลืองที่จ่ายจากคลัง · อุปกรณ์ที่ขึ้นทะเบียนเป็นทรัพย์สินโดยตรง (เช่น คอมพิวเตอร์ที่จ่ายให้พนักงาน) ไม่ผ่านคลัง ดูได้ที่ประวัติเบิก-จ่าย</p>
      </div>
    </div>
  );
}
