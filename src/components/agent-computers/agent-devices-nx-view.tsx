"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState } from "react";
import Link from "@/components/ui/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import { formatSilence, type OverviewDevice } from "@/lib/agent-computers/overview-view.pure";
import { DEVICE_FILTERS, deviceIssues, sortDevices, type DeviceFilterKey, type DeviceSortKey } from "@/lib/agent-computers/tabs-view.pure";
import { RequestFullScanAllButton } from "@/components/agent-computers/request-full-scan-all-button";
import "@/styles/nx-theme.css";
import "./nx-agent.css";

/**
 * แท็บ "รายการเครื่อง" ในธีม nx (docs/mockups/agent-tabs-nx-minimal.html)
 * ตัวกรองชุดเดียวกับ "ต้องจัดการ" ของหน้าภาพรวม เก็บใน URL (?f=) ให้หน้าภาพรวมลิงก์มาตรงกลุ่มได้ และกดเข้าเครื่องแล้วกลับมาไม่หาย
 */
const PAGE_SIZE = 25;
const Chev = () => <ChevronRight className="nxag-ic" aria-hidden="true" />;

export function AgentDevicesNxView({ devices, currentAgentVersion, canWrite }: { devices: OverviewDevice[]; currentAgentVersion: string; canWrite: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const fParam = params.get("f");
  const filter = DEVICE_FILTERS.find((x) => x.key === fParam) ?? DEVICE_FILTERS[0];
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<DeviceSortKey>("issue");
  const [page, setPage] = useState(0);

  const setFilter = (key: DeviceFilterKey) => {
    setPage(0);
    router.replace(key === "all" ? pathname : `${pathname}?f=${key}`, { scroll: false });
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = devices
      .filter(filter.match)
      .filter((d) => !q || `${d.hostname} ${d.ipAddress ?? ""} ${d.osName ?? ""} ${d.osRelease ?? ""}`.toLowerCase().includes(q));
    return sortDevices(list, sort, currentAgentVersion);
  }, [devices, filter, query, sort, currentAgentVersion]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const shown = rows.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE);

  const exportCsv = () =>
    downloadCsv(
      "agent-computers",
      ["ชื่อเครื่อง", "IP", "สถานะ", "Windows", "รุ่น Windows", "หมดการสนับสนุน", "EDR", "Windows แท้", "Office แท้", "วันตั้งแต่แพตช์ล่าสุด", "รุ่น Agent", "ผูกทะเบียน", "ข้อที่ต้องจัดการ"],
      rows.map((d) => [
        d.hostname, d.ipAddress, d.tier === "online" ? "ออนไลน์" : `เงียบ ${formatSilence(d.silentMinutes)}`, d.osName, d.osRelease, d.eos ? "ใช่" : "",
        d.edrInstalled ? "มี" : "ไม่มี", d.osGenuine == null ? "" : d.osGenuine ? "แท้" : "ไม่แท้", d.officeGenuine == null ? "" : d.officeGenuine ? "แท้" : "ไม่แท้",
        d.patchDays, d.agentVersion, d.linked ? "ผูกแล้ว" : "ยังไม่ผูก", deviceIssues(d, currentAgentVersion).map((i) => i.label).join(" · "),
      ]),
    );

  return (
    <div className="nxag">
      <div className="nxag-wrap nx-enter">
        <div className="nxag-tools" role="group" aria-label="กรองรายการเครื่อง">
          {DEVICE_FILTERS.map((x) => {
            const n = devices.filter(x.match).length;
            return (
              <button key={x.key} type="button" className={`nxag-fc${x.issue && n ? " bad" : ""}`} aria-pressed={filter.key === x.key} onClick={() => setFilter(x.key)}>
                {x.label}<i>{n}</i>
              </button>
            );
          })}
        </div>
        <div className="nxag-tools">
          <input
            className="nxag-in nxag-search" type="search" placeholder="ค้นหาชื่อเครื่อง / IP / Windows" aria-label="ค้นหาเครื่อง"
            value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }}
          />
          <Select className="nxag-sel" aria-label="เรียงตาม" value={sort} onChange={(e) => { setSort(e.target.value as DeviceSortKey); setPage(0); }}>
            <option value="issue">เรียง: ข้อที่ต้องจัดการมากสุด</option>
            <option value="silent">เรียง: เงียบนานสุด</option>
            <option value="name">เรียง: ชื่อเครื่อง</option>
          </Select>
          <span className="sp" />
          <button type="button" className="nxag-btn" onClick={exportCsv} disabled={rows.length === 0}>ส่งออก CSV</button>
          {canWrite && <RequestFullScanAllButton nx />}
        </div>

        <section className="nx-card nxag-tbl nxag-dvt" aria-label="รายการเครื่อง">
          <div className="nxag-th" aria-hidden="true"><span>เครื่อง</span><span>สถานะ</span><span>Windows</span><span>ผลตรวจ</span><span /></div>
          {shown.map((d) => {
            const issues = deviceIssues(d, currentAgentVersion);
            return (
              <Link key={d.id} href={`/agent-computers/${d.id}`} className="nxag-tr" aria-label={`เปิดเครื่อง ${d.hostname}`}>
                <span className="h"><b>{d.hostname}</b><small>{[d.ipAddress, d.linked ? null : "ยังไม่ผูกทะเบียน"].filter(Boolean).join(" · ") || "ไม่ทราบ IP"}</small></span>
                <span className="st">
                  {d.tier === "online"
                    ? <span className="nxag-st on">ออนไลน์</span>
                    : <span className="nxag-st">{d.silentMinutes == null ? "ไม่เคยรายงานตัว" : `เงียบ ${formatSilence(d.silentMinutes)}`}</span>}
                </span>
                <span className="t">
                  {d.osName ? `${d.osName.replace(/^Microsoft\s+/i, "")}${d.osRelease ? ` · ${d.osRelease}` : ""}` : "ยังไม่มีข้อมูล Windows"}
                  {d.eos && <small className="s" style={{ color: "var(--nx-crit)" }}>หมดการสนับสนุน</small>}
                </span>
                <span className="nxag-tags">
                  {issues.length
                    ? issues.map((i) => <span key={i.key} className={`nxag-tag ${i.tone}`}>{i.label}</span>)
                    : <span className="nxag-tag">ผ่านทุกข้อ</span>}
                </span>
                <Chev />
              </Link>
            );
          })}
          {rows.length === 0 && (
            <p className="nxag-none">
              {devices.length === 0 ? "ยังไม่มีเครื่องรายงานตัว — ดาวน์โหลดไฟล์ติดตั้งได้ที่แท็บ \"ความคืบหน้าติดตั้ง\"" : "ไม่มีเครื่องที่ตรงกับตัวกรองนี้"}
            </p>
          )}
          <div className="nxag-foot">
            <span>
              {rows.length === 0 ? "0 เครื่อง" : `แสดง ${cur * PAGE_SIZE + 1}–${cur * PAGE_SIZE + shown.length} จาก ${rows.length} เครื่อง`}
              {rows.length !== devices.length && ` (ทั้งหมด ${devices.length})`}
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
