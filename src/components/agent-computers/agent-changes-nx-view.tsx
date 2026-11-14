"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState } from "react";
import Link from "@/components/ui/link";
import type { AgentChangeKind, AgentChangeSeverity } from "@prisma/client";
import { formatDateTime } from "@/lib/utils";
import { CHANGE_KIND_LABEL, SEVERITY_LABEL } from "@/lib/agent-computers/labels";
import { formatSilence } from "@/lib/agent-computers/overview-view.pure";
import { changesPerDay, mergeRepeatedChanges } from "@/lib/agent-computers/tabs-view.pure";
import "@/styles/nx-theme.css";
import "./nx-agent.css";

/**
 * แท็บ "การเปลี่ยนแปลงล่าสุด" ในธีม nx (docs/mockups/agent-tabs-nx-minimal.html)
 * รายการที่ซ้ำกัน (เครื่อง + ประเภท + รายละเอียดเดียวกัน) รวมเป็นแถวเดียวเป็นค่าเริ่มต้น — Agent รายงานเรื่องเดิมซ้ำทุกรอบสแกน
 */
export type ChangeNxRow = {
  id: number;
  deviceId: number;
  hostname: string;
  kind: AgentChangeKind;
  severity: AgentChangeSeverity;
  detail: string | null;
  /** ISO — ส่งเป็นข้อความข้ามมาฝั่ง client */
  createdAt: string;
};

const PAGE_SIZE = 50;
const SEV_TONE: Record<AgentChangeSeverity, string> = { critical: "crit", warning: "warn", info: "mute" };
const SEVS: ("all" | AgentChangeSeverity)[] = ["all", "critical", "warning", "info"];

export function AgentChangesNxView({ rows, days, nowMs, truncated }: { rows: ChangeNxRow[]; days: number; nowMs: number; /** โหลดมาถึงเพดานแล้ว อาจมีรายการเก่ากว่านี้ที่ไม่ได้แสดง */ truncated: boolean }) {
  const [sev, setSev] = useState<"all" | AgentChangeSeverity>("all");
  const [kind, setKind] = useState<"all" | AgentChangeKind>("all");
  const [query, setQuery] = useState("");
  const [merge, setMerge] = useState(true);
  const [page, setPage] = useState(0);

  const perDay = useMemo(() => changesPerDay(rows, nowMs, days), [rows, nowMs, days]);
  const peak = Math.max(1, ...perDay);
  const kinds = useMemo(() => Array.from(new Set(rows.map((r) => r.kind))).sort((a, b) => (CHANGE_KIND_LABEL[a] ?? a).localeCompare(CHANGE_KIND_LABEL[b] ?? b)), [rows]);

  const q = query.trim().toLowerCase();
  const byKind = rows.filter((r) => kind === "all" || r.kind === kind).filter((r) => !q || `${r.hostname} ${CHANGE_KIND_LABEL[r.kind] ?? r.kind} ${r.detail ?? ""}`.toLowerCase().includes(q));
  const sevCount = (s: "all" | AgentChangeSeverity) => (s === "all" ? byKind.length : byKind.filter((r) => r.severity === s).length);
  const filtered = byKind.filter((r) => sev === "all" || r.severity === sev);
  const list = useMemo(
    () => (merge ? mergeRepeatedChanges(filtered) : filtered.map((r) => ({ latest: r, count: 1, firstMs: new Date(r.createdAt).getTime() }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filtered สร้างใหม่ทุก render ใช้ตัวกรองที่กำหนดมันเป็น dependency แทน
    [rows, sev, kind, q, merge],
  );
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const shown = list.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE);
  const reset = () => setPage(0);
  const ago = (ms: number) => `${formatSilence(Math.max(0, Math.floor((nowMs - ms) / 60000)))}ที่แล้ว`;

  return (
    <div className="nxag">
      <div className="nxag-wrap nx-enter">
        <section className="nx-card">
          <div className="nxag-ch">
            <h2>{days} วันล่าสุด · {rows.length.toLocaleString("en-US")} รายการ{truncated ? " (ล่าสุด)" : ""}</h2>
            <span>1 แท่ง = 1 วัน · แท่งขวาสุดคือวันนี้ ({perDay[perDay.length - 1]} รายการ)</span>
          </div>
          <div className="nxag-days" role="img" aria-label={`จำนวนการเปลี่ยนแปลงรายวัน ${days} วันล่าสุด สูงสุด ${peak} รายการต่อวัน`}>
            {perDay.map((v, i) => <i key={i} className={v ? "" : "z"} style={{ height: `${Math.max(2, (v / peak) * 100)}%` }} />)}
          </div>
          <div className="nxag-dax" aria-hidden="true"><span>{days} วันก่อน</span><span>สูงสุด {peak} รายการต่อวัน</span><span>วันนี้</span></div>
        </section>

        <div className="nxag-tools" role="group" aria-label="กรองการเปลี่ยนแปลง">
          {SEVS.map((s) => (
            <button key={s} type="button" className={`nxag-fc${s === "critical" && sevCount(s) ? " bad" : ""}`} aria-pressed={sev === s} onClick={() => { setSev(s); reset(); }}>
              {s === "all" ? "ทั้งหมด" : SEVERITY_LABEL[s]}<i>{sevCount(s)}</i>
            </button>
          ))}
          <Select className="nxag-sel" aria-label="กรองตามประเภทการเปลี่ยนแปลง" value={kind} onChange={(e) => { setKind(e.target.value as "all" | AgentChangeKind); reset(); }}>
            <option value="all">ทุกประเภท</option>
            {kinds.map((k) => <option key={k} value={k}>{CHANGE_KIND_LABEL[k] ?? k}</option>)}
          </Select>
          <input className="nxag-in nxag-search" type="search" placeholder="ค้นหาเครื่อง / รายละเอียด" aria-label="ค้นหาการเปลี่ยนแปลง" value={query} onChange={(e) => { setQuery(e.target.value); reset(); }} />
          <span className="sp" />
          <button type="button" className="nxag-fc" aria-pressed={merge} onClick={() => { setMerge(!merge); reset(); }}>รวมรายการที่ซ้ำกัน</button>
        </div>

        <section className="nx-card nxag-tbl nxag-cgt" aria-label="การเปลี่ยนแปลง">
          <div className="nxag-th" aria-hidden="true"><span>เครื่อง</span><span>ระดับ</span><span>ล่าสุด</span><span>ประเภท</span><span>รายละเอียด</span><span style={{ textAlign: "right" }}>เกิดซ้ำ</span></div>
          {shown.map(({ latest: r, count, firstMs }) => (
            <Link key={r.id} href={`/agent-computers/${r.deviceId}`} className="nxag-tr" aria-label={`เปิดเครื่อง ${r.hostname}`}>
              <span className="h"><b>{r.hostname}</b></span>
              <span className="st"><span className={`nxag-tag ${SEV_TONE[r.severity]}`}>{SEVERITY_LABEL[r.severity]}</span></span>
              <span className="t" title={formatDateTime(r.createdAt)}><span className="lb">ล่าสุด</span>{ago(new Date(r.createdAt).getTime())}</span>
              <span className="t"><span className="lb">ประเภท</span>{CHANGE_KIND_LABEL[r.kind] ?? r.kind}</span>
              <span className="t">{r.detail ?? "ไม่มีรายละเอียด"}</span>
              <span className="nxag-rep">{count > 1 ? `× ${count} · เริ่ม ${ago(firstMs).replace("ที่แล้ว", "ก่อน")}` : merge ? "ครั้งเดียว" : formatDateTime(r.createdAt)}</span>
            </Link>
          ))}
          {list.length === 0 && <p className="nxag-none">{rows.length === 0 ? "ยังไม่มีการเปลี่ยนแปลงที่บันทึกไว้" : "ไม่มีรายการที่ตรงกับตัวกรองนี้"}</p>}
          <div className="nxag-foot">
            <span>
              {list.length === 0 ? "0 แถว" : `แสดง ${cur * PAGE_SIZE + 1}–${cur * PAGE_SIZE + shown.length} จาก ${list.length.toLocaleString("en-US")} แถว`}
              {merge && list.length !== filtered.length && ` (รวมจาก ${filtered.length.toLocaleString("en-US")} รายการ)`}
            </span>
            {pages > 1 && (
              <div>
                <button type="button" className="nxag-btn" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
                <button type="button" className="nxag-btn" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
