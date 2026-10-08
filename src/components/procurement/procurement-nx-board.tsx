"use client";

import { useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { TH_TIME_ZONE } from "@/lib/utils";
import { PROC_COLUMNS, PROC_CLOSED, procColumnOf, type ProcColumnKey } from "@/lib/procurement";
import type { ProcRow } from "@/lib/queries/procurement-request-row";

/**
 * บอร์ดคำขอเบิก 5 คอลัมน์ (ธีม nx) — แทน procurement-board.tsx ที่ใช้ <KanbanBoard> ของธีมเดิม
 * ลากการ์ดไปคอลัมน์ไหนก็ได้: ผู้เรียก (onDropCard) ตัดสินว่าเปลี่ยนสถานะใบได้เลย (รอพิจารณา ↔ ตรวจของชำรุด) หรือเปิดใบให้ตัดสินรายรายการ
 * การ์ดของใบที่ปิดแล้วลากไม่ได้ · กดการ์ด = เปิดหน้าเต็มของใบ · จอแคบแสดงทีละคอลัมน์ เลือกด้วยแท็บ
 */
const PRIORITY_TH: Record<string, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const COLUMN_COLOR: Record<ProcColumnKey, string> = { requested: "var(--nx-info)", verified: "var(--nx-warn)", awaiting: "var(--nxr-violet, #b9a2ff)", issued: "var(--nx-ok)", rejected: "var(--nx-crit)" };
const fmtDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE }) : "");

export function ProcurementNxBoard({ rows, busyIds, onDropCard }: {
  rows: ProcRow[];
  busyIds: ReadonlySet<number>;
  onDropCard: (id: number, col: ProcColumnKey) => void;
}) {
  const router = useRouter();
  const [mobileColumn, setMobileColumn] = useState<ProcColumnKey>("requested");
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<ProcColumnKey | null>(null);
  const byColumn = (key: ProcColumnKey) => rows.filter((r) => procColumnOf(r.status, r.items) === key);

  return (
    <>
      <div className="nxpq-ktabs" role="group" aria-label="คอลัมน์ที่แสดง">
        {PROC_COLUMNS.map((c) => (
          <button key={c.key} type="button" className="nxpq-chip" aria-pressed={mobileColumn === c.key} onClick={() => setMobileColumn(c.key)}>{c.label} <b>{byColumn(c.key).length}</b></button>
        ))}
      </div>
      <div className="nxpq-board">
        {PROC_COLUMNS.map((c) => {
          const mine = byColumn(c.key);
          return (
            <section key={c.key} aria-label={c.label}
              className={`nxpq-col${mobileColumn === c.key ? " on" : ""}${over === c.key ? " over" : ""}`}
              onDragOver={(e) => { if (dragId != null) { e.preventDefault(); setOver(c.key); } }}
              onDragLeave={() => setOver((o) => (o === c.key ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); if (dragId != null) onDropCard(dragId, c.key); setDragId(null); }}>
              <h3><span><span className="nxsk-st" style={{ "--c": COLUMN_COLOR[c.key] } as CSSProperties}>{c.label}</span></span><b>{mine.length}</b></h3>
              <small className="nxpq-mu" style={{ margin: "-4px 2px 2px", fontSize: 13 }}>{c.hint}</small>
              {mine.length === 0 ? <div className="nxpq-kempty">ไม่มีใบในคอลัมน์นี้</div> : mine.map((r) => {
                const canDrag = !PROC_CLOSED.includes(r.status);
                return (
                  <button key={r.id} type="button" className={busyIds.has(r.id) ? "nxpq-kcard busy" : "nxpq-kcard"} draggable={canDrag}
                    onDragStart={(e) => { setDragId(r.id); e.dataTransfer.effectAllowed = "move"; }}
                    onDragEnd={() => { setDragId(null); setOver(null); }}
                    onClick={() => router.push(`/procurement/${r.requestNo}`)} aria-label={`เปิดรายละเอียดคำขอ ${r.requestNo}`}>
                    <span className="top">
                      <span className="nxpq-id" translate="no">{r.requestNo}</span>
                      {r.priority === "high" ? <span className="nxpq-urg">เร่งด่วน</span> : <small>{PRIORITY_TH[r.priority] ?? r.priority}</small>}
                    </span>
                    {r.items.slice(0, 3).map((it) => <p key={it.id}>{it.itemDescription} <small>×{it.quantity}</small></p>)}
                    {r.items.length > 3 && <small>และอีก {r.items.length - 3} รายการ</small>}
                    <small><b style={{ fontWeight: 500, color: "var(--nx-text)" }}>{r.reporterName}</b>{r.departmentName ? ` · ${r.departmentName}` : ""}</small>
                    <small>ยื่น {fmtDay(r.createdAt)}{r.neededByDate ? ` · ต้องการ ${fmtDay(r.neededByDate)}` : ""}</small>
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>
      <p className="nxsk-pager" style={{ margin: "-8px 0 0", justifyContent: "flex-start" }}>ลากการ์ดระหว่าง “รอพิจารณา” กับ “ตรวจของชำรุด” ได้ · คอลัมน์อื่นเกิดจากการตัดสินรายรายการ ลากเข้าไปแล้วจะเปิดใบให้ตัดสิน</p>
    </>
  );
}
