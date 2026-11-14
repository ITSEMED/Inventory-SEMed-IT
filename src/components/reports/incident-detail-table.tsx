"use client";

import { useState } from "react";
import Link from "@/components/ui/link";

/** แถวของตาราง "รายครั้ง" — จัดรูปค่าทุกช่องมาจาก server แล้ว (วันที่ตามเวลาไทย · ระยะเวลาผ่าน fmtMinutes) */
export type IncidentDetailRow = {
  id: number;
  detectedAt: string;
  category: string;
  title: string;
  responsibility: string;
  /** สาเหตุยังสรุปไม่ได้ — แสดงเป็นสีจาง */
  undetermined: boolean;
  vendor: string;
  response: string;
  impact: string;
  wait: string;
};

const PAGE_SIZE = 25;

/**
 * ตารางรายครั้งของ /reports/incidents (ธีม nx, nxrt-/nxic-) — ต้องอยู่ใต้ <ReportPage className="nxic">
 * แบ่งหน้า 25 แถว · แถวนอกหน้ายังอยู่ใน DOM (ซ่อนเฉพาะบนจอด้วย .nxic-off) เพื่อให้สั่งพิมพ์จากเบราว์เซอร์ได้ครบ
 */
export function IncidentDetailTable({ rows }: { rows: IncidentDetailRow[] }) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;

  if (rows.length === 0) return <div className="nxdm-empty nxic-empty">ยังไม่มีเหตุขัดข้องในช่วงที่เลือก</div>;

  return (
    <>
      <table className="nxrt-tbl">
        <thead>
          <tr>
            <th>รู้เหตุเมื่อ</th><th>ระบบ</th><th>เรื่อง</th><th>สาเหตุอยู่ที่</th>
            <th>ผู้ให้บริการ</th><th className="r">เริ่มลงมือใน</th><th className="r">ผู้ใช้เดือดร้อน</th><th className="r">รอผู้ให้บริการ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} className={i >= start && i < start + PAGE_SIZE ? undefined : "nxic-off"}>
              <td className="nw">{r.detectedAt}</td>
              <td data-l="ระบบ">{r.category}</td>
              <td className="nxic-title" data-l="เรื่อง"><Link href={`/incidents/${r.id}`} className="nxic-lnk">{r.title}</Link></td>
              <td className={r.undetermined ? "nxrt-muted" : undefined} data-l="สาเหตุอยู่ที่">{r.responsibility}</td>
              <td data-l="ผู้ให้บริการ">{r.vendor}</td>
              <td className="r" data-l="เริ่มลงมือใน">{r.response}</td>
              <td className="r" data-l="ผู้ใช้เดือดร้อน">{r.impact}</td>
              <td className="r nxrt-muted" data-l="รอผู้ให้บริการ">{r.wait}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pageCount > 1 && (
        <div className="nxrt-pg">
          <span>{start + 1}–{Math.min(start + PAGE_SIZE, rows.length)} จาก {rows.length.toLocaleString("th-TH")}</span>
          <div>
            <button type="button" className="nxr-btn" disabled={current <= 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
            <span>{current} / {pageCount}</span>
            <button type="button" className="nxr-btn" disabled={current >= pageCount} onClick={() => setPage(current + 1)}>ถัดไป</button>
          </div>
        </div>
      )}
    </>
  );
}
