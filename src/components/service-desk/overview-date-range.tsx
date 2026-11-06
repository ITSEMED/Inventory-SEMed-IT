"use client";

import { useState } from "react";
import { DatePicker } from "@/components/ui/date-picker";

/**
 * ช่อง "จากวันที่ / ถึงวันที่" ของแบบฟอร์มช่วงกำหนดเองบน /service-desk-overview
 * หน้านั้นเป็น server component + <Form> แบบ GET จึงห่อ DatePicker (ฝั่ง client) ไว้ที่นี่ แล้วส่งค่าออกทาง input ซ่อน
 * (ชื่อ from/to เดิม) — ปุ่มส่งปิดไว้จนกว่าจะเลือกครบสองวันและวันเริ่มไม่เกินวันสิ้นสุด (แทน required ของ input ดิบ)
 */
export function OverviewDateRange({ from, to }: { from: string; to: string }) {
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);
  const bad = !f || !t || f > t;
  return (
    <>
      <input type="hidden" name="from" value={f} />
      <input type="hidden" name="to" value={t} />
      <div className="nxsd-fld"><span id="sdo-from-l">จากวันที่</span>
        <DatePicker className="nxsd-dt" aria-label="จากวันที่" value={f} max={t || undefined} quick="from" clearable={false} onChange={setF} />
      </div>
      <div className="nxsd-fld"><span id="sdo-to-l">ถึงวันที่</span>
        <DatePicker className="nxsd-dt" aria-label="ถึงวันที่" value={t} min={f || undefined} quick="to" clearable={false} onChange={setT} />
      </div>
      {f && t && f > t && <p role="alert" className="nxsd-err">วันเริ่มต้องไม่เกินวันสิ้นสุด</p>}
      <button type="submit" disabled={bad}>ใช้ช่วงนี้</button>
    </>
  );
}
