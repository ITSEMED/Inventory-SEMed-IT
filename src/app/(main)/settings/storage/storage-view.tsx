"use client";

import { useState } from "react";
import type { StorageUsage } from "@/lib/storage-usage";
import type { DbUsage } from "@/lib/db-usage";
import { DataPage, Tag, formatBytes } from "@/components/settings/nx-data-parts";

const TOP_FILES = 8;

/** มาตรวัดโควตา — ใช้ร่วมกันทั้งฝั่งไฟล์และฝั่งฐานข้อมูล ให้สองก้อนอ่านด้วยสายตาชุดเดียว */
function Gauge({ title, used, quota, foot }: { title: string; used: number; quota: number; foot: string }) {
  const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;
  const near = pct >= 80;
  const [num, unit] = formatBytes(used).split(" ");
  return (
    <section className="nx-card nx-still nxdm-tile">
      <h3>{title}</h3>
      <strong>{num}<span>{unit} จาก {formatBytes(quota)}</span></strong>
      <div className={`nxdm-meter${near ? " warn" : ""}`} role="img" aria-label={`ใช้ไป ${pct.toFixed(1)}% ของโควตา`}>
        <i style={{ ["--p" as string]: `${pct}%` }} />
      </div>
      <small>
        <Tag tone={near ? "warn" : "ok"}>{near ? "ใกล้เต็ม ควรเก็บกวาดหรือลดไฟล์" : "ยังเหลือมาก"} · ใช้ไป {pct.toFixed(1)}%</Tag>
        <br />{foot}
      </small>
    </section>
  );
}

/**
 * พื้นที่จัดเก็บ (แบบ A): มาตรวัดสองโควตาเคียงกัน แล้วรายการเรียงจากใหญ่ไปเล็ก
 * ไฟล์แสดง 8 หมวดใหญ่ก่อน (กดดูครบได้) · ฐานข้อมูลแสดงตารางใหญ่สุดตามที่ getDbUsage ส่งมา
 */
export function StorageUsageView({ usage, db }: { usage: StorageUsage; db: DbUsage }) {
  const [all, setAll] = useState(false);
  const files = all ? usage.rows : usage.rows.slice(0, TOP_FILES);
  const topBytes = usage.rows[0]?.bytes ?? 0;
  const topShare = usage.totalBytes > 0 ? (usage.rows.slice(0, TOP_FILES).reduce((n, r) => n + r.bytes, 0) / usage.totalBytes) * 100 : 0;
  const th = (n: number) => n.toLocaleString("th-TH");

  return (
    <DataPage title="พื้นที่จัดเก็บ" sub="การใช้พื้นที่ไฟล์และฐานข้อมูล เทียบกับโควตาของแผน Supabase">
      <div className="nxdm-tiles" style={{ ["--n" as string]: 2 }}>
        <Gauge title="ไฟล์ (Storage)" used={usage.totalBytes} quota={usage.quotaBytes}
          foot={`${th(usage.totalFiles)} ไฟล์ · เหลือ ${formatBytes(Math.max(0, usage.quotaBytes - usage.totalBytes))}`} />
        <Gauge title="ฐานข้อมูล (PostgreSQL)" used={db.totalBytes} quota={db.quotaBytes}
          foot={`${th(db.tableCount)} ตาราง · เหลือ ${formatBytes(Math.max(0, db.quotaBytes - db.totalBytes))}`} />
      </div>

      <div className="nxdm-two">
        <div className="nxdm-sec">
          <h2><span>ไฟล์ แยกตามหมวด · {usage.rows.length} หมวด</span></h2>
          <section className="nx-card nx-still nxdm-card">
            {usage.rows.length === 0 ? (
              <div className="nxdm-empty"><b>ยังไม่มีไฟล์</b>เมื่อมีการอัปโหลดรูปหรือเอกสาร หมวดจะขึ้นตรงนี้</div>
            ) : files.map((r) => (
              <div key={r.key} className="nxdm-row">
                <div className="nxdm-main">
                  <b>{r.label}</b>
                  <div className="nxdm-bar"><i style={{ ["--p" as string]: `${topBytes > 0 ? (r.bytes / topBytes) * 100 : 0}%` }} /></div>
                </div>
                <div className="nxdm-size">
                  {formatBytes(r.bytes)}
                  <small>{th(r.files)} ไฟล์ · {usage.totalBytes > 0 ? ((r.bytes / usage.totalBytes) * 100).toFixed(1) : "0.0"}%</small>
                </div>
              </div>
            ))}
            {usage.rows.length > TOP_FILES && (
              <div className="nxdm-pager">
                <span>{all ? `แสดงครบ ${usage.rows.length} หมวด` : `${TOP_FILES} หมวดที่ใหญ่สุด รวม ${topShare.toFixed(0)}% ของพื้นที่ไฟล์`}</span>
                <div><button type="button" className="nxr-btn" onClick={() => setAll((v) => !v)}>{all ? "ย่อ" : `ดูครบ ${usage.rows.length} หมวด`}</button></div>
              </div>
            )}
          </section>
        </div>

        <div className="nxdm-sec">
          <h2><span>ฐานข้อมูล · {db.tables.length} ตารางที่ใหญ่สุด</span></h2>
          <section className="nx-card nx-still nxdm-card">
            {db.tables.map((t) => (
              <div key={t.name} className="nxdm-row">
                <div className="nxdm-main">
                  <b className="mono">{t.name}</b>
                  {/* เทียบกับตารางใหญ่สุด ไม่ใช่กับขนาดฐานข้อมูลทั้งก้อน — ตารางของแอปเป็นแค่ส่วนหนึ่งของ pg_database_size
                      (มี system catalog / schema auth / storage ปนอยู่) หารด้วยยอดรวมแล้วแถบจะสั้นจนเทียบกันไม่ออก */}
                  <div className="nxdm-bar"><i style={{ ["--p" as string]: `${db.tables[0]?.bytes ? (t.bytes / db.tables[0].bytes) * 100 : 0}%` }} /></div>
                </div>
                <div className="nxdm-size">
                  {formatBytes(t.bytes)}
                  <small>≈{th(t.rows)} แถว</small>
                </div>
              </div>
            ))}
            <p className="nxdm-note" style={{ padding: "12px 0 14px", borderTop: "1px solid var(--nx-line)" }}>ขนาดรวม index · แถบเทียบกับตารางที่ใหญ่สุด</p>
          </section>
        </div>
      </div>

      <p className="nxdm-note">
        โควตาอ้างอิงแผน Supabase Free (ไฟล์ 1 GB · ฐานข้อมูล 500 MB) · ถ้าอัปเกรดแผน ให้ตั้งค่า <code>SUPABASE_STORAGE_QUOTA_MB</code> และ <code>SUPABASE_DB_QUOTA_MB</code> บน Vercel
        · รูปถูกบีบอัดเป็น WebP อัตโนมัติ · ระบบเก็บกวาดไฟล์ที่ไม่มีใครอ้างถึงและไฟล์สำรองเก่าทุกสัปดาห์
      </p>
    </DataPage>
  );
}
