"use client";

import { useMemo, useState } from "react";
import "@/styles/nx-theme.css";
import "./nx-agent.css";

/**
 * แท็บ "ซอฟต์แวร์" ของหน้ารายละเอียดเครื่อง ในธีม nx (docs/mockups/agent-device-nx-minimal.html)
 * 3 ตาราง: โปรแกรมที่ติดตั้ง · Windows Update · โปรแกรมที่เปิดเองตอนเริ่มเครื่อง — ค้นหาได้ทุกตาราง แบ่งหน้าละ 25
 * (รายการเปิดเองของบางเครื่องมี 500 แถว เดิมวาดทั้งหมดในกล่องเลื่อน)
 */
type SoftwareRow = { id: number; name: string; version: string | null; publisher: string | null; installDate: string | null; isBlacklisted: boolean; matchedTerm: string | null };
/** วันที่จัดรูปเป็นข้อความฝั่ง server แล้ว */
type PatchRow = { id: number; kb: string; description: string | null; installedOnLabel: string };
type AutostartRow = { id: number; name: string | null; command: string | null; location: string | null };

const PAGE_SIZE = 25;

/** "20260911" → "11 ก.ย. 2569" (ค่าจาก registry ของ Windows) — รูปแบบอื่นคืนค่าเดิม */
function installDateLabel(raw: string | null): string {
  if (!raw) return "ไม่ทราบ";
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  if (!m) return raw;
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const month = months[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${Number(m[1]) + 543}` : raw;
}

function usePaged<T>(rows: T[], match: (row: T, q: string) => boolean) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => match(r, q)) : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- match เป็นฟังก์ชันคงที่ของแต่ละตาราง
  }, [rows, query]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  return {
    query, setQuery: (v: string) => { setQuery(v); setPage(0); },
    filtered, shown: filtered.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE), cur, pages, setPage,
  };
}

function Foot({ total, all, cur, pages, shown, setPage, unit, note }: { total: number; all: number; cur: number; pages: number; shown: number; setPage: (n: number) => void; unit: string; note?: string }) {
  return (
    <div className="nxag-foot">
      <span>
        {total === 0 ? `0 ${unit}` : `แสดง ${cur * PAGE_SIZE + 1}–${cur * PAGE_SIZE + shown} จาก ${total.toLocaleString("en-US")} ${unit}`}
        {total !== all && ` (ทั้งหมด ${all.toLocaleString("en-US")})`}{note ? ` · ${note}` : ""}
      </span>
      {pages > 1 && (
        <div>
          <button type="button" className="nxag-btn" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
          <button type="button" className="nxag-btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</button>
        </div>
      )}
    </div>
  );
}

export function DeviceSoftwareTab({ software, patches, autostarts }: { software: SoftwareRow[]; patches: PatchRow[]; autostarts: AutostartRow[] }) {
  const sw = usePaged(software, (s, q) => s.name.toLowerCase().includes(q) || (s.publisher ?? "").toLowerCase().includes(q));
  const pt = usePaged(patches, (p, q) => p.kb.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q));
  const au = usePaged(autostarts, (a, q) => `${a.name ?? ""} ${a.command ?? ""} ${a.location ?? ""}`.toLowerCase().includes(q));
  const blacklisted = software.filter((s) => s.isBlacklisted).length;

  return (
    <div className="nxag">
      <div className="nxag-panel">
        <section className="nx-card nxag-tbl nxag-swt" aria-label="โปรแกรมที่ติดตั้ง">
          <div className="nxag-hd">
            <h2>โปรแกรมที่ติดตั้ง · {software.length}</h2>
            <input className="nxag-in nxag-search" type="search" placeholder="ค้นหาชื่อ / ผู้พัฒนา" aria-label="ค้นหาโปรแกรม" value={sw.query} onChange={(e) => sw.setQuery(e.target.value)} />
          </div>
          <div className="nxag-th" aria-hidden="true"><span>ชื่อ</span><span>เวอร์ชัน</span><span>ผู้พัฒนา</span><span>ติดตั้งเมื่อ</span></div>
          {sw.shown.map((s) => (
            <div key={s.id} className="nxag-tr">
              <span className="h">
                <b style={{ fontFamily: "inherit" }}>{s.name}</b>
                {s.isBlacklisted && <span className="nxag-tag crit">ต้องสงสัย{s.matchedTerm ? ` · ตรงกับคำว่า "${s.matchedTerm}"` : ""}</span>}
              </span>
              <span className="t m"><span className="lb">เวอร์ชัน</span>{s.version ?? "ไม่ทราบ"}</span>
              <span className="t"><span className="lb">ผู้พัฒนา</span>{s.publisher ?? "ไม่ทราบ"}</span>
              <span className="t"><span className="lb">ติดตั้งเมื่อ</span>{installDateLabel(s.installDate)}</span>
            </div>
          ))}
          {sw.filtered.length === 0 && <p className="nxag-none">{software.length === 0 ? "ยังไม่มีข้อมูลซอฟต์แวร์ รอสแกนเต็มครั้งแรก" : `ไม่พบโปรแกรมที่ตรงกับ "${sw.query}"`}</p>}
          <Foot total={sw.filtered.length} all={software.length} cur={sw.cur} pages={sw.pages} shown={sw.shown.length} setPage={sw.setPage} unit="โปรแกรม"
            note={software.length === 0 ? undefined : blacklisted > 0 ? `ตรงกับ Blacklist ${blacklisted} โปรแกรม` : "ไม่พบโปรแกรมที่ตรงกับ Blacklist"} />
        </section>

        <div className="nxag-secs">
          <section className="nx-card nxag-tbl nxag-ptt" aria-label="Windows Update">
            <div className="nxag-hd">
              <h2>Windows Update · {patches.length}</h2>
              <input className="nxag-in nxag-search" type="search" placeholder="ค้นหา KB / ประเภท" aria-label="ค้นหา KB" value={pt.query} onChange={(e) => pt.setQuery(e.target.value)} />
            </div>
            <div className="nxag-th" aria-hidden="true"><span>KB</span><span>ประเภท</span><span>ติดตั้งเมื่อ</span></div>
            {pt.shown.map((p) => (
              <div key={p.id} className="nxag-tr">
                <span className="h"><b>{p.kb}</b></span>
                <span className="t"><span className="lb">ประเภท</span>{p.description ?? "ไม่ระบุ"}</span>
                <span className="t"><span className="lb">ติดตั้งเมื่อ</span>{p.installedOnLabel}</span>
              </div>
            ))}
            {pt.filtered.length === 0 && <p className="nxag-none">{patches.length === 0 ? "ยังไม่มีข้อมูล Windows Update" : `ไม่พบรายการที่ตรงกับ "${pt.query}"`}</p>}
            <Foot total={pt.filtered.length} all={patches.length} cur={pt.cur} pages={pt.pages} shown={pt.shown.length} setPage={pt.setPage} unit="รายการ" />
          </section>

          <section className="nx-card nxag-tbl nxag-ast" aria-label="โปรแกรมที่เปิดเองตอนเริ่มเครื่อง">
            <div className="nxag-hd">
              <h2>เปิดเองตอนเริ่มเครื่อง · {autostarts.length}</h2>
              <input className="nxag-in nxag-search" type="search" placeholder="ค้นหาชื่อ / คำสั่ง" aria-label="ค้นหาโปรแกรมที่เปิดเอง" value={au.query} onChange={(e) => au.setQuery(e.target.value)} />
            </div>
            <div className="nxag-th" aria-hidden="true"><span>ชื่อ</span><span>คำสั่ง</span><span>ตำแหน่ง</span></div>
            {au.shown.map((a) => (
              <div key={a.id} className="nxag-tr">
                <span className="h"><b style={{ fontFamily: "inherit" }}>{a.name ?? "ไม่มีชื่อ"}</b></span>
                <span className="t m"><span className="lb">คำสั่ง</span>{a.command ?? "ไม่ทราบ"}</span>
                <span className="t"><span className="lb">ตำแหน่ง</span>{a.location ?? "ไม่ทราบ"}</span>
              </div>
            ))}
            {au.filtered.length === 0 && <p className="nxag-none">{autostarts.length === 0 ? "ไม่มีข้อมูล" : `ไม่พบรายการที่ตรงกับ "${au.query}"`}</p>}
            <Foot total={au.filtered.length} all={autostarts.length} cur={au.cur} pages={au.pages} shown={au.shown.length} setPage={au.setPage} unit="รายการ" />
          </section>
        </div>
      </div>
    </div>
  );
}
