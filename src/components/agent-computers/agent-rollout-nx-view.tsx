"use client";

import { useMemo, useState } from "react";
import Link from "@/components/ui/link";
import { ChevronRight, Download } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import { formatSilence } from "@/lib/agent-computers/overview-view.pure";
import { coverageGroups } from "@/lib/agent-computers/tabs-view.pure";
import "@/styles/nx-theme.css";
import "./nx-agent.css";
import { AGENT_HEARTBEAT_MINUTES } from "@/lib/agent-computers/thresholds.pure";

/**
 * แท็บ "ความคืบหน้าติดตั้ง" ในธีม nx (docs/mockups/agent-tabs-nx-minimal.html)
 * งานของแท็บนี้คือไล่ติดตั้งให้ครบทะเบียน: รายการจึงเปิดมาที่ "ยังไม่ติดตั้ง" และไฟล์ติดตั้งอยู่ที่นี่ (ย้ายมาจากแท็บรายการเครื่อง)
 */

/** แถวที่ส่งข้ามมาฝั่ง client — เวลาแปลงเป็นจำนวนนาทีฝั่ง server แล้ว */
export type RolloutNxRow = {
  id: number;
  assetId: string;
  deviceName: string | null;
  serialNo: string | null;
  departmentName: string | null;
  siteName: string | null;
  assignedEmployeeName: string | null;
  status: string;
  installed: boolean;
  deviceId: number | null;
  online: boolean | null;
  silentMinutes: number | null;
};

type InstallFilter = "missing" | "installed" | "all";
const PAGE_SIZE = 25;
const STATUS_NOTE: Record<string, string> = { spare: "เครื่องสำรอง", repair: "ส่งซ่อมอยู่" };
const Chev = () => <ChevronRight className="nxag-ic" aria-hidden="true" />;

export function AgentRolloutNxView({ rows, currentAgentVersion, canWrite }: { rows: RolloutNxRow[]; currentAgentVersion: string; canWrite: boolean }) {
  const total = rows.length;
  const installed = rows.filter((r) => r.installed).length;
  const percent = total > 0 ? (installed / total) * 100 : 0;

  const [groupBy, setGroupBy] = useState<"dept" | "site">("dept");
  const [group, setGroup] = useState<string | null>(null);
  const [filter, setFilter] = useState<InstallFilter>(installed < total ? "missing" : "all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const nameOf = (r: RolloutNxRow) => (groupBy === "dept" ? r.departmentName : r.siteName)?.trim() || "ไม่ระบุ";
  const groups = useMemo(() => coverageGroups(rows, (r) => (groupBy === "dept" ? r.departmentName : r.siteName)), [rows, groupBy]);

  const inGroup = group ? rows.filter((r) => nameOf(r) === group) : rows;
  const counts: Record<InstallFilter, number> = {
    missing: inGroup.filter((r) => !r.installed).length,
    installed: inGroup.filter((r) => r.installed).length,
    all: inGroup.length,
  };
  const q = query.trim().toLowerCase();
  const list = inGroup
    .filter((r) => (filter === "all" ? true : filter === "missing" ? !r.installed : r.installed))
    .filter((r) => !q || `${r.assetId} ${r.deviceName ?? ""} ${r.serialNo ?? ""} ${r.assignedEmployeeName ?? ""} ${r.departmentName ?? ""}`.toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const shown = list.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE);
  const reset = () => setPage(0);

  const exportCsv = () =>
    downloadCsv(
      "agent-rollout-coverage",
      ["รหัสทรัพย์สิน", "ชื่อเครื่อง", "Serial", "แผนก", "สาขา", "ผู้ใช้งาน", "สถานะทรัพย์สิน", "Agent", "รายงานตัวล่าสุด"],
      list.map((r) => [
        r.assetId, r.deviceName, r.serialNo, r.departmentName, r.siteName, r.assignedEmployeeName, r.status,
        r.installed ? "ติดตั้งแล้ว" : "ยังไม่ติดตั้ง", !r.installed ? "" : r.online ? "ออนไลน์" : `เงียบ ${formatSilence(r.silentMinutes)}`,
      ]),
    );

  return (
    <div className="nxag">
      <div className="nxag-wrap nx-enter">
        <div className="nxag-roh">
          <section className="nx-hero" aria-label="ความคืบหน้า">
            <p className="nx-k">ติดตั้ง Agent แล้ว</p>
            <p className="nx-num"><b>{installed}</b><span>จาก {total} เครื่อง</span></p>
            <span className="nxag-meter" role="progressbar" aria-label="ความคืบหน้าการติดตั้ง Agent" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${percent}%` }} />
            </span>
            <p className="nx-sub">
              {installed < total
                ? <span>ยังขาด <b>{total - installed}</b> เครื่อง · {Math.round(percent)}% ของทะเบียน</span>
                : <span>ครบทุกเครื่องในทะเบียนแล้ว</span>}
            </p>
          </section>
          <section className="nx-card">
            <div className="nxag-ch"><h2>ติดตั้งเครื่องถัดไป</h2><span>Agent รุ่นล่าสุด {currentAgentVersion}</span></div>
            <ol className="nxag-steps">
              <li><span>เพิ่มข้อยกเว้นใน Sangfor ให้ไฟล์ติดตั้งก่อน ไม่เช่นนั้น EDR อาจกักไฟล์</span></li>
              <li><span>แตกไฟล์ .zip แล้วดับเบิลคลิก <code>install.bat</code> ระบบจะขอสิทธิ์ผู้ดูแลเครื่องแล้วติดตั้งเอง</span></li>
              <li><span>เครื่องจะขึ้นในแท็บ &quot;รายการเครื่อง&quot; ภายใน ~{AGENT_HEARTBEAT_MINUTES} นาที และอัปเดตรุ่นเองหลังจากนั้น (ดูบันทึกได้ที่ <code>C:\ProgramData\AgentComputers\agent.log</code>)</span></li>
            </ol>
            <div className="nxag-acts">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- ลิงก์โหลดไฟล์จาก route handler ต้องเป็น <a> จริงให้เบราว์เซอร์เปิดกล่องบันทึกไฟล์ */}
              <a className="nxag-btn pri" href="/agent-computers/download"><Download className="nxag-ic" aria-hidden="true" />ดาวน์โหลดไฟล์ติดตั้ง (.zip)</a>
              {canWrite && (
                // eslint-disable-next-line @next/next/no-html-link-for-pages -- เหมือนปุ่มดาวน์โหลด .zip
                <a className="nxag-btn" href="/agent-computers/download-remote-push" title="ติดตั้งหลายเครื่องพร้อมกันผ่าน PowerShell Remoting — ขั้นตอนเตรียมเครื่องอยู่ใน docs/agent-computers-remote-push-runbook.md">
                  <Download className="nxag-ic" aria-hidden="true" />สคริปต์ติดตั้งหลายเครื่อง (.ps1)
                </a>
              )}
            </div>
          </section>
        </div>

        <section className="nx-card">
          <div className="nxag-ch">
            <h2>ยังขาดที่ไหน</h2>
            <div className="nx-seg" role="group" aria-label="แบ่งตาม">
              <button type="button" aria-pressed={groupBy === "dept"} onClick={() => { setGroupBy("dept"); setGroup(null); reset(); }}>ตามแผนก</button>
              <button type="button" aria-pressed={groupBy === "site"} onClick={() => { setGroupBy("site"); setGroup(null); reset(); }}>ตามสาขา</button>
            </div>
          </div>
          <div className="nxag-grp" style={{ marginTop: 12 }}>
            {groups.map((g) => (
              <button key={g.name} type="button" className="nxag-gr" aria-pressed={group === g.name} onClick={() => { setGroup(group === g.name ? null : g.name); reset(); }}>
                <span className="l">{g.name}</span>
                <span className="nxag-meter" role="img" aria-label={`ติดตั้งแล้ว ${g.installed} จาก ${g.total}`}>
                  <i style={{ width: `${(g.installed / g.total) * 100}%`, minWidth: g.installed ? undefined : 0 }} />
                </span>
                <span className="n">{g.installed} / {g.total}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="nxag-tools" role="group" aria-label="กรองรายการ">
          {([["missing", "ยังไม่ติดตั้ง"], ["installed", "ติดตั้งแล้ว"], ["all", "ทั้งหมด"]] as const).map(([k, label]) => (
            <button key={k} type="button" className="nxag-fc" aria-pressed={filter === k} onClick={() => { setFilter(k); reset(); }}>{label}<i>{counts[k]}</i></button>
          ))}
          {group && <button type="button" className="nxag-fc" aria-pressed="true" onClick={() => { setGroup(null); reset(); }} aria-label={`เลิกกรอง ${group}`}>{group} ✕</button>}
          <input className="nxag-in nxag-search" type="search" placeholder="ค้นหารหัส / ชื่อเครื่อง / ผู้ใช้งาน" aria-label="ค้นหาเครื่องในทะเบียน" value={query} onChange={(e) => { setQuery(e.target.value); reset(); }} />
          <span className="sp" />
          <button type="button" className="nxag-btn" onClick={exportCsv} disabled={list.length === 0}>ส่งออก CSV</button>
        </div>

        <section className="nx-card nxag-tbl nxag-rot" aria-label="เครื่องในทะเบียน">
          <div className="nxag-th" aria-hidden="true"><span>รหัส</span><span>ชื่อเครื่อง</span><span>แผนก · สาขา</span><span>ผู้ใช้งาน</span><span>Agent</span><span /></div>
          {shown.map((r) => (
            <Link key={r.id} href={r.installed && r.deviceId ? `/agent-computers/${r.deviceId}` : `/assets/item/${r.assetId}`} className="nxag-tr" aria-label={`เปิด ${r.assetId}`}>
              <span className="h"><b>{r.assetId}</b></span>
              <span className="st">
                {!r.installed
                  ? <span className="nxag-tag crit">ยังไม่ติดตั้ง</span>
                  : r.online
                    ? <span className="nxag-st on">ออนไลน์</span>
                    : <span className="nxag-st">{r.silentMinutes == null ? "ไม่เคยรายงานตัว" : `เงียบ ${formatSilence(r.silentMinutes)}`}</span>}
              </span>
              <span className="t"><span className="lb">ชื่อเครื่อง</span>{r.deviceName ?? "ไม่ระบุ"}{STATUS_NOTE[r.status] && <small className="s">{STATUS_NOTE[r.status]}</small>}</span>
              <span className="t"><span className="lb">แผนก · สาขา</span>{r.departmentName ?? "ไม่ระบุแผนก"}<small className="s">{r.siteName ?? "ไม่ระบุสาขา"}</small></span>
              <span className="t"><span className="lb">ผู้ใช้งาน</span>{r.assignedEmployeeName ?? "ไม่ระบุ"}</span>
              <Chev />
            </Link>
          ))}
          {list.length === 0 && <p className="nxag-none">{total === 0 ? "ยังไม่มีเครื่องคอมพิวเตอร์ในทะเบียน" : "ไม่มีเครื่องที่ตรงกับตัวกรองนี้"}</p>}
          <div className="nxag-foot">
            <span>{list.length === 0 ? "0 เครื่อง" : `แสดง ${cur * PAGE_SIZE + 1}–${cur * PAGE_SIZE + shown.length} จาก ${list.length} เครื่อง`}</span>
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
