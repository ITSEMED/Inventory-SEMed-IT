"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import "@/styles/nx-theme.css";
import "./nx-stock.css";

/**
 * สมุดรับ-จ่ายของรายการเดียว (บัตรคุมสต็อก) ในธีม nx — แบบ C (docs/mockups/stock-nx-minimal-c.html)
 * คอลัมน์ รับ | จ่าย | คงเหลือ ทีละบรรทัด ใหม่สุดอยู่บน · คงเหลือคือ balanceAfter ที่บันทึกไว้กับรายการ ไม่ได้ไล่คำนวณเอง
 * ข้อความของแต่ละบรรทัดจัดรูปมาจากฝั่ง server (วันที่ตามเวลาไทย) ไฟล์นี้กรองและแบ่งหน้าอย่างเดียว
 */
export type StockLedgerRow = {
  id: number;
  /** issue_cancelled = รายการเบิกที่ถูกยกเลิกแล้ว (คงแถวและคงเหลือที่บันทึกไว้) · cancel = บรรทัดยกเลิกที่คืนยอดเข้าคลัง */
  type: "receive" | "issue" | "return" | "adjust" | "issue_cancelled" | "cancel";
  quantity: number;
  balanceAfter: number;
  date: string;
  /** ผู้รับ ร้าน หรือปลายทาง — บรรทัดหลักใต้ชนิดรายการ */
  detail: string | null;
  /** ลิงก์ของ detail (อุปกรณ์ที่ขึ้นทะเบียน หรือใบซ่อม) */
  href: string | null;
  /** ทิศทางของ "ปรับยอด" เทียบกับคงเหลือของบรรทัดก่อนหน้า — null = ไม่รู้ (เป็นบรรทัดแรกสุดที่โหลดมา) · ชนิดอื่นไม่ใช้ */
  adjustSign: 1 | -1 | 0 | null;
  /** เลขที่เอกสาร ราคา ประกัน หมายเหตุ ผู้บันทึก */
  extra: string | null;
  /** S/N รายชิ้นที่จ่ายแบบของสิ้นเปลือง/ส่งมอบให้ลูกค้า — ว่าง = ไม่ได้กรอก (StockTransaction.serialNos) */
  serialNos?: string[];
};

const TYPE_LABEL: Record<StockLedgerRow["type"], string> = { receive: "รับเข้า", issue: "จ่ายออก", return: "คืนเข้าคลัง", adjust: "ปรับยอด", issue_cancelled: "จ่ายออก (ยกเลิกแล้ว)", cancel: "ยกเลิกรายการเบิก" };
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
                // ปรับยอดเก็บขนาดของส่วนต่างโดยไม่มีทิศทาง — ใช้ทิศที่คิดจากคงเหลือของบรรทัดก่อนหน้า ถ้าไม่รู้ไม่ใส่ในคอลัมน์รับ/จ่าย
                const adjust = r.type === "adjust";
                const plus = adjust ? r.adjustSign === 1 : r.type === "receive" || r.type === "return" || r.type === "cancel";
                const minus = adjust ? r.adjustSign === -1 : r.type === "issue" || r.type === "issue_cancelled";
                const n = Math.abs(r.quantity).toLocaleString();
                return (
                  <tr key={r.id}>
                    <td className="c2 mu">{r.date}</td>
                    <td className="c2">
                      {adjust ? `ปรับยอดเป็น ${r.balanceAfter.toLocaleString()}` : TYPE_LABEL[r.type]}
                      {r.detail && <div className="mu">{r.href ? <Link href={r.href} style={{ color: "inherit", textUnderlineOffset: 3 }}>{r.detail}</Link> : r.detail}</div>}
                      {r.extra && <div className="mu">{r.extra}</div>}
                      {r.serialNos && r.serialNos.length > 0 && (
                        <ul className="nxsk-sn" aria-label="S/N ที่จ่าย">{r.serialNos.map((s) => <li key={s} translate="no">{s}</li>)}</ul>
                      )}
                    </td>
                    <td className="num in" data-l="รับ">{plus ? `+${n}` : ""}</td>
                    <td className="num out" data-l="จ่าย" style={r.type === "issue_cancelled" ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{minus ? `−${n}` : ""}</td>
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
