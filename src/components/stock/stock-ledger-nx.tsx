"use client";

import { useState } from "react";
import Link from "next/link";
import "@/styles/nx-theme.css";
import "./nx-stock.css";

/**
 * สมุดรับ-จ่ายของรายการเดียว (บัตรคุมสต็อก) ในธีม nx — แบบ C (docs/mockups/stock-nx-minimal-c.html)
 * คอลัมน์ รับ | จ่าย | คงเหลือ ทีละบรรทัด ใหม่สุดอยู่บน · คงเหลือคือ balanceAfter ที่บันทึกไว้กับรายการ ไม่ได้ไล่คำนวณเอง
 * ข้อความของแต่ละบรรทัดจัดรูปมาจากฝั่ง server (วันที่ตามเวลาไทย) ไฟล์นี้กรองและแบ่งหน้าอย่างเดียว
 */
export type StockLedgerRow = {
  id: number;
  type: "receive" | "issue" | "return" | "adjust";
  quantity: number;
  balanceAfter: number;
  date: string;
  /** ผู้รับ ร้าน หรือปลายทาง — บรรทัดหลักใต้ชนิดรายการ */
  detail: string | null;
  /** ลิงก์ของ detail (อุปกรณ์ที่ขึ้นทะเบียน หรือใบซ่อม) */
  href: string | null;
  /** เลขที่เอกสาร ราคา ประกัน หมายเหตุ ผู้บันทึก */
  extra: string | null;
};

const TYPE_LABEL: Record<StockLedgerRow["type"], string> = { receive: "รับเข้า", issue: "จ่ายออก", return: "คืนเข้าคลัง", adjust: "ปรับยอด" };
const PER_PAGE = 20;
type Filter = "all" | "out" | "in";

export function StockLedgerNx({ rows }: { rows: StockLedgerRow[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const outCount = rows.filter((r) => r.type === "issue").length;
  const inCount = rows.filter((r) => r.type === "receive" || r.type === "return").length;
  const shown = rows.filter((r) => (filter === "all" ? true : filter === "out" ? r.type === "issue" : r.type === "receive" || r.type === "return"));
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const current = Math.min(page, pages);
  const pick = (f: Filter) => { setFilter(f); setPage(1); };

  return (
    <section className="nx-card nxsk-ledger">
      <div className="nxsk-oh">
        <h2>สมุดรับ-จ่าย</h2>
        <div className="nx-seg nxsk-lseg" role="group" aria-label="ชนิดรายการ">
          <button type="button" aria-pressed={filter === "all"} onClick={() => pick("all")}>ทั้งหมด<i>{rows.length.toLocaleString()}</i></button>
          <button type="button" aria-pressed={filter === "out"} onClick={() => pick("out")}>จ่าย<i>{outCount.toLocaleString()}</i></button>
          <button type="button" aria-pressed={filter === "in"} onClick={() => pick("in")}>รับ<i>{inCount.toLocaleString()}</i></button>
        </div>
      </div>
      {shown.length === 0 ? (
        <div style={{ padding: "0 18px 16px" }}>
          <div className="nxsk-empty">
            <b>{rows.length === 0 ? "ยังไม่มีการรับหรือจ่าย" : "ไม่มีรายการชนิดนี้"}</b>
            {rows.length === 0 ? "รับของเข้าครั้งแรกแล้วบรรทัดจะขึ้นที่นี่" : "ลองดูทั้งหมด"}
          </div>
        </div>
      ) : (
        <>
          <table className="nxsk-tbl">
            <thead><tr><th>วันที่</th><th>รายการ</th><th className="num">รับ</th><th className="num">จ่าย</th><th className="num">คงเหลือ</th></tr></thead>
            <tbody>
              {shown.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((r) => {
                const plus = r.type === "receive" || r.type === "return" || (r.type === "adjust" && r.quantity > 0);
                const n = Math.abs(r.quantity).toLocaleString();
                return (
                  <tr key={r.id}>
                    <td className="c2 mu">{r.date}</td>
                    <td className="c2">
                      {TYPE_LABEL[r.type]}
                      {r.detail && <div className="mu">{r.href ? <Link href={r.href} style={{ color: "inherit", textUnderlineOffset: 3 }}>{r.detail}</Link> : r.detail}</div>}
                      {r.extra && <div className="mu">{r.extra}</div>}
                    </td>
                    <td className="num in" data-l="รับ">{plus ? `+${n}` : ""}</td>
                    <td className="num out" data-l="จ่าย">{plus ? "" : `−${n}`}</td>
                    <td className="num bal" data-l="คงเหลือ">{r.balanceAfter.toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {pages > 1 && (
            <div className="nxsk-pager" style={{ padding: "12px 18px" }}>
              <span>{((current - 1) * PER_PAGE + 1).toLocaleString()}–{Math.min(current * PER_PAGE, shown.length).toLocaleString()} จาก {shown.length.toLocaleString()}</span>
              <div>
                <button type="button" className="nxsk-btn sm" disabled={current === 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
                <button type="button" className="nxsk-btn sm" disabled={current === pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
