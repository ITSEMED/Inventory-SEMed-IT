"use client";

import { useMemo, useState } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { TH_TIME_ZONE } from "@/lib/utils";
import {
  MONITOR_CHECK_TYPE_LABEL, MONITOR_TIMEOUT_MS, MONITOR_WINDOW, MONITOR_WINDOW_LABEL,
  fmtBaht, fmtMs, fmtPct, type ExpiryItem,
} from "@/lib/monitor/monitor.pure";
import type { MonitorDomainRow, MonitorPageData, MonitorServiceRow } from "@/lib/monitor/load";
import {
  createMonitorDomain, createMonitorService, deleteMonitorDomain, deleteMonitorService, pauseMonitorService, resumeMonitorService,
  updateMonitorDomain, updateMonitorService, type MonitorDomainInput, type MonitorServiceInput,
} from "@/lib/actions/monitor";
import { MonitorDomainDialog, MonitorPauseDialog, MonitorServiceDialog } from "./monitor-dialogs";
import "@/styles/nx-theme.css";
import "./nx-monitor.css";
import { usePolicy } from "@/components/policy-provider";

/**
 * เฝ้าระวังบริการ + วันหมดอายุโดเมน/ใบรับรอง แบบ A "แผงสถานะ + เส้นนับถอยหลัง"
 * (docs/mockups/service-monitor-a.src.html — ผู้ใช้เลือก 2569-11-12) · ตรรกะล้วน lib/monitor/monitor.pure.ts
 */
export type MonitorCaps = { create: boolean; update: boolean; remove: boolean };
type Filter = "all" | "attn" | "in" | "out";

const STATUS_LABEL: Record<MonitorServiceRow["status"], string> = { up: "ปกติ", slow: "ช้า", down: "ล่ม", unknown: "รอผลตรวจ", paused: "หยุดตรวจ" };
const fmtWhen = (iso: string) => new Date(iso).toLocaleString("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { timeZone: TH_TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const fmtDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const sameThDay = (a: string, b: number) => new Date(a).toLocaleDateString("en-CA", { timeZone: TH_TIME_ZONE }) === new Date(b).toLocaleDateString("en-CA", { timeZone: TH_TIME_ZONE });
const whenShort = (iso: string, nowMs: number) => (sameThDay(iso, nowMs) ? `${fmtTime(iso)} น.` : fmtWhen(iso));
const minutesText = (m: number) => (m >= 120 ? `${Math.floor(m / 60)} ชม. ${m % 60} นาที` : `${m} นาที`);
// ป้ายทุก 4 ชม. (00:00–24:00) — จอแคบซ่อนป้ายคู่ใน nx-monitor.css
const AXIS = Array.from({ length: (MONITOR_WINDOW.endHour - MONITOR_WINDOW.startHour) / 4 + 1 }, (_, i) => `${String(MONITOR_WINDOW.startHour + i * 4).padStart(2, "0")}:00`);
const dayColor = (i: ExpiryItem, AUTO_CERT_ALERT_DAYS: number) => (i.auto && i.days >= AUTO_CERT_ALERT_DAYS ? "var(--nx-soft)" : i.days <= 7 ? "var(--nx-crit)" : i.days <= 30 ? "var(--nx-warn)" : "var(--nx-info)");

export function NxMonitor({ data, can }: { data: MonitorPageData; can: MonitorCaps }) {
  // เกณฑ์เตือนโดเมน/SSL และวันส่งสรุปซ้ำ — /settings/policies (เดียวกับศูนย์แจ้งเตือน)
  const { alertWindows: { domain: EXPIRY_ALERT_DAYS, cert: AUTO_CERT_ALERT_DAYS }, escalationDays } = usePolicy();
  const router = useRouter();
  const { services, domains, expiry, nowMs } = data;
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<number | null>(() => services.find((s) => s.status === "down")?.id ?? null);
  const [svcDlg, setSvcDlg] = useState<{ open: boolean; row: MonitorServiceRow | null }>({ open: false, row: null });
  const [domDlg, setDomDlg] = useState<{ open: boolean; row: MonitorDomainRow | null }>({ open: false, row: null });
  const [pauseFor, setPauseFor] = useState<MonitorServiceRow | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  // เปลี่ยนทุกครั้งที่เปิดหน้าต่าง → ฟอร์มเริ่มค่าใหม่ (monitor-dialogs.tsx ไม่ reset ใน effect)
  const [dlgKey, setDlgKey] = useState(0);
  const openSvc = (row: MonitorServiceRow | null) => { setDlgKey((k) => k + 1); setSvcDlg({ open: true, row }); };
  const openDom = (row: MonitorDomainRow | null) => { setDlgKey((k) => k + 1); setDomDlg({ open: true, row }); };
  const openPause = (row: MonitorServiceRow) => { setDlgKey((k) => k + 1); setPauseFor(row); };

  const counts = useMemo(() => ({
    all: services.length,
    attn: services.filter((s) => s.status === "down" || s.status === "slow").length,
    in: services.filter((s) => s.internal).length,
    out: services.filter((s) => !s.internal).length,
  }), [services]);
  const visible = services.filter((s) => filter === "all" || (filter === "attn" ? s.status === "down" || s.status === "slow" : filter === "in" ? s.internal : !s.internal));
  const down = services.filter((s) => s.status === "down").length;
  const slow = services.filter((s) => s.status === "slow").length;
  const soon = expiry.filter((e) => e.days <= EXPIRY_ALERT_DAYS && (e.kind !== "ssl" || e.alert || !e.auto)).length;
  const alerting = expiry.filter((e) => e.alert).length;
  const domainById = useMemo(() => new Map(domains.map((d) => [d.id, d])), [domains]);
  const nextOrder = services.reduce((m, s) => Math.max(m, s.sortOrder), 0) + 10;

  const done = (msg: string) => { toast.success(msg); router.refresh(); };
  async function saveService(input: MonitorServiceInput): Promise<string | null> {
    const row = svcDlg.row;
    const r = row ? await updateMonitorService(row.id, input) : await createMonitorService(input);
    if (!r.ok) return r.error ?? "บันทึกไม่สำเร็จ";
    setSvcDlg({ open: false, row: null });
    done(row ? "บันทึกแล้ว" : "เพิ่มบริการแล้ว — ผลตรวจรอบแรกเข้าภายใน 5 นาที");
    return null;
  }
  async function removeService() {
    const row = svcDlg.row;
    if (!row) return;
    const r = await deleteMonitorService(row.id);
    if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
    setSvcDlg({ open: false, row: null });
    done(`ลบ ${row.name} แล้ว`);
  }
  async function saveDomain(input: MonitorDomainInput): Promise<string | null> {
    const row = domDlg.row;
    const r = row ? await updateMonitorDomain(row.id, input) : await createMonitorDomain(input);
    if (!r.ok) return r.error ?? "บันทึกไม่สำเร็จ";
    setDomDlg({ open: false, row: null });
    done(row ? "บันทึกโดเมนแล้ว" : "เพิ่มโดเมนแล้ว");
    return null;
  }
  async function removeDomain() {
    const row = domDlg.row;
    if (!row) return;
    const r = await deleteMonitorDomain(row.id);
    if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
    setDomDlg({ open: false, row: null });
    done(`ลบโดเมน ${row.name} แล้ว`);
  }
  async function pause(untilIso: string, reason: string): Promise<string | null> {
    if (!pauseFor) return null;
    const r = await pauseMonitorService(pauseFor.id, untilIso, reason);
    if (!r.ok) return r.error ?? "บันทึกไม่สำเร็จ";
    setPauseFor(null);
    done("หยุดตรวจชั่วคราวแล้ว");
    return null;
  }
  async function resume(s: MonitorServiceRow) {
    setBusy(s.id);
    const r = await resumeMonitorService(s.id);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
    done(`กลับมาตรวจ ${s.name} แล้ว`);
  }

  const probe = data.probe;
  const probeLine = !probe
    ? <span className="off">ยังไม่ได้ตั้งเครื่องสแกนของโรงพยาบาล — ตั้งได้ที่หน้าสแกน IP เครือข่าย</span>
    : probe.outdated
      ? <span className="off">ตรวจจาก {probe.hostname} · รอเครื่องอัปเดต Agent เป็นรุ่น 1.10.0 (ตอนนี้ {probe.agentVersion ?? "ไม่ทราบรุ่น"} — อัปเดตเองในรอบ heartbeat ถัดไป)</span>
      : probe.stale
      ? <span className="off">ตรวจจาก {probe.hostname} · {probe.lastReportAt ? `ไม่ส่งผลมาตั้งแต่ ${fmtWhen(probe.lastReportAt)} (เครื่องปิดอยู่หรือหลุดเครือข่าย)` : "ยังไม่มีผลตรวจรอบแรก — รอไม่เกิน 5 นาที"}</span>
      : <span className="on">ตรวจจาก {probe.hostname}{probe.lastReportAt ? ` · ล่าสุด ${whenShort(probe.lastReportAt, nowMs)}` : " · ยังไม่มีผลตรวจ"}</span>;

  return (
    <div className="nxmt">
      <div className="nxmt-head">
        <div>
          <h1>
            <b>{services.length} บริการ</b> · ล่ม <b className={down ? "c" : ""}>{down}</b> · ช้า <b className={slow ? "w" : ""}>{slow}</b> · หมดอายุใน {EXPIRY_ALERT_DAYS} วัน <b className={alerting ? "w" : ""}>{soon}</b>
          </h1>
          <p className="nxmt-probe">{probeLine}<span>{MONITOR_WINDOW_LABEL}</span></p>
        </div>
        <div className="nxmt-tools">
          <div className="nxmt-tools" role="group" aria-label="กรองบริการ">
            {([["all", "ทั้งหมด"], ["attn", "ล่มหรือช้า"], ["in", "ภายใน"], ["out", "ภายนอก"]] as [Filter, string][]).map(([k, l]) => (
              <button key={k} type="button" className="nxmt-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} <i>{counts[k]}</i></button>
            ))}
          </div>
          {can.create && <button type="button" className="nxmt-add" onClick={() => openSvc(null)}><Plus className="size-4" aria-hidden />เพิ่มบริการ</button>}
        </div>
      </div>

      <section className="nxmt-card" aria-labelledby="h-svc">
        <div className="nxmt-ch">
          <h2 id="h-svc">วันนี้ · {data.todayLabel}{probe?.lastReportAt && <span className="nxmt-upd"> · ข้อมูลล่าสุด {whenShort(probe.lastReportAt, nowMs)}</span>}</h2>
          <div className="nxmt-legend" aria-hidden="true">
            <span style={{ ["--c" as string]: "color-mix(in srgb, var(--nx-ok) 70%, transparent)" }}>ปกติ</span>
            <span style={{ ["--c" as string]: "var(--nx-warn)" }}>ช้า</span>
            <span style={{ ["--c" as string]: "var(--nx-crit)" }}>ล่ม</span>
            <span style={{ ["--c" as string]: "rgb(var(--nx-w) / .22)" }}>ไม่ได้ตรวจ</span>
            <span style={{ ["--c" as string]: "rgb(var(--nx-w) / .07)" }}>ยังไม่ถึงเวลา</span>
          </div>
        </div>
        {probe?.stale && <div className="nxmt-note" role="status">ช่วงที่เครื่องตรวจไม่ส่งผลแสดงเป็น &quot;ไม่ได้ตรวจ&quot; ไม่นับเป็นล่ม — สถานะด้านล่างคือผลล่าสุดที่ได้รับ</div>}
        {services.length === 0 ? (
          <div className="nxmt-empty">
            <p style={{ margin: 0 }}>ยังไม่มีบริการที่เฝ้าดู — เพิ่ม URL ของระบบที่ใช้งาน (HIS, CRM, เว็บไซต์) หรือเครื่องในองค์กรแบบ host:port แล้วเครื่องสแกนของโรงพยาบาลจะตรวจให้ทุก 5 นาทีตลอด 24 ชม.</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="nxmt-empty"><p style={{ margin: 0 }}>ไม่มีบริการในตัวกรองนี้</p><button type="button" className="nxmt-ghost" onClick={() => setFilter("all")}>ดูทั้งหมด</button></div>
        ) : (
          <div className="nxmt-list" role="list">
            {visible.map((s) => {
              const isOpen = open === s.id;
              const msBad = s.lastMs != null && s.lastMs > s.slowMs;
              return (
                <div key={s.id} role="listitem" style={{ display: "contents" }}>
                  <button type="button" className={`nxmt-row ${s.status}`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}>
                    <div className="nxmt-who">
                      <b><span className="n">{s.name}</span>{s.ssl && (s.ssl.error || (!s.ssl.auto && s.ssl.days <= 30) || s.ssl.days < AUTO_CERT_ALERT_DAYS) && <span className={`nxmt-tag ${s.ssl.error || s.ssl.days <= 7 ? "c" : "w"}`}>{s.ssl.error ? "ใบรับรองมีปัญหา" : `SSL ${s.ssl.days} วัน`}</span>}</b>
                      <em>{s.target}</em>
                    </div>
                    <div className="nxmt-strip">
                      {s.status === "paused" ? (
                        <div className="nxmt-rib off">หยุดตรวจถึง {s.pausedUntil ? fmtWhen(s.pausedUntil) : "—"}{s.pauseReason ? ` · ${s.pauseReason}` : ""}</div>
                      ) : (
                        <div className="nxmt-rib" role="img" aria-label={`${s.name} วันนี้: ${STATUS_LABEL[s.status]}`}>
                          {s.strip.map((c, i) => <i key={i} className={c} />)}
                        </div>
                      )}
                      <div className="nxmt-axis" aria-hidden="true">{AXIS.map((a) => <span key={a}>{a}</span>)}</div>
                    </div>
                    <div className="nxmt-num">
                      <div>
                        {s.status === "down" ? <b className="c">ไม่ตอบ</b> : s.status === "paused" || s.lastMs == null ? <b className="z">—</b> : <b className={msBad ? "w" : ""}>{fmtMs(s.lastMs)}</b>}
                        <span>{STATUS_LABEL[s.status]} · {s.lastCheckedAt ? <time dateTime={s.lastCheckedAt} title={`ตรวจล่าสุด ${fmtWhen(s.lastCheckedAt)}`}>{whenShort(s.lastCheckedAt, nowMs)}</time> : "ยังไม่ตรวจ"}</span>
                      </div>
                      <div><b className="z">{fmtPct(s.uptime7)}</b><span>ใช้ได้ 7 วัน</span></div>
                    </div>
                  </button>
                  {isOpen && <Drawer s={s} nowMs={nowMs} can={can} busy={busy === s.id}
                    onEdit={() => openSvc(s)} onPause={() => openPause(s)} onResume={() => resume(s)} />}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="nxmt-card" aria-labelledby="h-exp">
        <div className="nxmt-ch">
          <h2 id="h-exp">วันหมดอายุ · โดเมน ใบรับรอง และโฮสติ้ง</h2>
          <div className="nxmt-ch-r">
            <div className="nxmt-legend" aria-hidden="true">
              <span className="pin-ssl">ใบรับรอง SSL (อ่านจากการตรวจจริง)</span>
              <span className="pin-dom">โดเมน (ทะเบียนโดเมน/สัญญา)</span>
              <span className="pin-host">โฮสติ้ง/VPS (ทะเบียนสัญญา)</span>
            </div>
            {can.create && <button type="button" className="nxmt-ghost" onClick={() => openDom(null)}><Plus className="size-4" aria-hidden />เพิ่มโดเมน</button>}
          </div>
        </div>
        {expiry.length === 0 ? (
          <div className="nxmt-empty"><p style={{ margin: 0 }}>ยังไม่มีวันหมดอายุให้แสดง — เพิ่มโดเมนที่องค์กรจดไว้ ส่วนใบรับรอง SSL ระบบอ่านเองจากบริการแบบ https:// ที่เฝ้าดู</p></div>
        ) : (
          <>
            <div className="nxmt-line" role="img" aria-label={`เส้นนับถอยหลัง 0 ถึง 90 วัน มี ${expiry.filter((e) => e.days >= 0 && e.days <= 90).length} รายการ`}>
              <div className="nxmt-track" />
              {([[0, "t0", "วันนี้"], [7, "t7", "7"], [14, "t14", "14"], [30, "t30", "30 วัน"], [60, "t60", "60"], [90, "t90", "90 วัน"]] as [number, string, string][]).map(([d, c, l]) => (
                <span key={c} className={`nxmt-tick ${c}`} style={{ left: `${(d / 90) * 100}%` }}>{l}</span>
              ))}
              {expiry.filter((e) => e.days <= 90).map((e) => (
                <span key={e.key} className={`nxmt-pin ${e.kind}`} title={`${e.name} · ${e.days} วัน`}
                  style={{ left: `${(Math.max(0, e.days) / 90) * 100}%`, ["--c" as string]: e.kind === "ssl" ? dayColor(e, AUTO_CERT_ALERT_DAYS) : "var(--nx-soft)" }} />
              ))}
            </div>
            <div className="nxmt-xl">
              {expiry.map((e) => {
                const dom = e.kind === "domain" ? domainById.get(e.refId) : undefined;
                const body = (
                  <>
                    <div className="nxmt-days" style={{ ["--c" as string]: e.kind === "host" ? "var(--nx-soft)" : dayColor(e, AUTO_CERT_ALERT_DAYS) }}>
                      <b>{e.days < 0 ? `−${-e.days}` : e.days}</b><span>{e.days < 0 ? "วัน (เลยแล้ว)" : "วัน"}</span>
                    </div>
                    <div className="nxmt-what">
                      <b>{e.name}</b>
                      <span>
                        <span className="nxmt-tag">{e.kind === "domain" ? "โดเมน" : e.kind === "ssl" ? "SSL" : "โฮสติ้ง/VPS"}</span>
                        {e.alert && <span className={`nxmt-tag ${e.days <= 7 ? "c" : "w"}`}>อยู่ในแจ้งเตือน</span>}
                      </span>
                    </div>
                    <div className="nxmt-src">{e.source}{e.sub && <small className={e.kind === "ssl" && e.sub.includes("ไม่") && !e.auto ? "w" : undefined}>{e.sub}</small>}{dom?.nameservers && <small>NS: {dom.nameservers}</small>}</div>
                    <div className="nxmt-when">หมด {fmtDay(e.date)}</div>
                  </>
                );
                if (dom && can.update) return <button key={e.key} type="button" className="nxmt-x" onClick={() => openDom(dom)} aria-label={`แก้ไขโดเมน ${e.name}`}>{body}</button>;
                if (e.href) return <Link key={e.key} href={e.href} className="nxmt-x">{body}</Link>;
                return <div key={e.key} className="nxmt-x">{body}</div>;
              })}
            </div>
          </>
        )}
        <div className="nxmt-foot">
          แจ้งเตือนเมื่อเหลือ {escalationDays.join(" · ")} วัน (เกณฑ์เดียวกับประกันและสัญญา) · ใบรับรองรอบ 90 วันที่ต่ออายุเองเตือนเฉพาะเมื่อเหลือไม่ถึง {AUTO_CERT_ALERT_DAYS} วัน (แปลว่าต่ออายุเองล้มเหลว) · โฮสติ้ง/VPS และโดเมนที่ผูกสัญญาเตือนผ่านทะเบียนสัญญา (ไม่เตือนซ้ำ)
          {data.yearlyCost > 0 && <> · ค่าใช้จ่ายต่อปีที่บันทึกไว้ (โดเมน + สัญญาที่ผูก) ราว {fmtBaht(data.yearlyCost)}</>}
          {" · "}กดแถวโดเมนเพื่อแก้ข้อมูล — โดเมนที่ผูกสัญญาต่ออายุที่หน้าสัญญา
        </div>
      </section>

      <MonitorServiceDialog key={`s${dlgKey}`} open={svcDlg.open} onOpenChange={(v) => setSvcDlg((d) => ({ ...d, open: v }))} service={svcDlg.row} nextOrder={nextOrder}
        contracts={data.contracts} domains={domains} canDelete={can.remove} onSubmit={saveService} onDelete={removeService} />
      <MonitorDomainDialog key={`d${dlgKey}`} open={domDlg.open} onOpenChange={(v) => setDomDlg((d) => ({ ...d, open: v }))} domain={domDlg.row} vendors={data.vendors} contracts={data.contracts}
        canDelete={can.remove} onSubmit={saveDomain} onDelete={removeDomain} />
      <MonitorPauseDialog key={`p${dlgKey}`} open={!!pauseFor} onOpenChange={(v) => { if (!v) setPauseFor(null); }} service={pauseFor} onSubmit={pause} />
    </div>
  );
}

function Drawer({ s, nowMs, can, busy, onEdit, onPause, onResume }: {
  s: MonitorServiceRow; nowMs: number; can: MonitorCaps; busy: boolean; onEdit: () => void; onPause: () => void; onResume: () => void;
}) {
  return (
    <div className="nxmt-drawer">
      <div>
        <h3>เหตุการณ์ 7 วันล่าสุด</h3>
        <div className="nxmt-ev">
          {s.incidents.length === 0 ? (
            <div><span className="m">{s.checks7 ? `ไม่มีช่วงล่มหรือช้าใน 7 วัน (ตรวจ ${s.checks7.toLocaleString("th-TH")} รอบ)` : "ยังไม่มีผลตรวจ"}</span></div>
          ) : s.incidents.map((i) => {
            const end = i.endedAt ? new Date(i.endedAt).getTime() : nowMs;
            const mins = Math.max(1, Math.round((end - new Date(i.startedAt).getTime()) / 60_000));
            const ongoing = !i.endedAt;
            return (
              <div key={i.id}>
                <span className="t">{fmtWhen(i.startedAt)}{i.endedAt ? `–${fmtTime(i.endedAt)}` : " –"}</span>
                <span className="m">{i.kind === "down" ? "ล่ม" : "ตอบช้า"}{i.detail ? ` · ${i.detail}` : ""}</span>
                <span className="k" style={{ ["--c" as string]: i.kind === "down" ? "var(--nx-crit)" : "var(--nx-warn)" }}>{ongoing ? `ยัง${i.kind === "down" ? "ล่ม" : "ช้า"} · ${minutesText(mins)}` : minutesText(mins)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div>
        <h3>วิธีตรวจ</h3>
        <dl className="nxmt-dl">
          <dt>ตรวจอย่างไร</dt>
          <dd>{MONITOR_CHECK_TYPE_LABEL[s.checkType as keyof typeof MONITOR_CHECK_TYPE_LABEL] ?? s.checkType} · {s.checkType === "http" ? "ต้องได้สถานะ 200–399" : "ต้องเปิดพอร์ตได้"} ภายใน {MONITOR_TIMEOUT_MS / 1000} วินาที · ช้าเมื่อเกิน {fmtMs(s.slowMs)}</dd>
          <dt>ผลล่าสุด</dt>
          <dd className={s.status === "down" ? "c" : undefined}>
            {s.lastCheckedAt ? `${fmtWhen(s.lastCheckedAt)} · ${s.lastError ?? (s.lastHttpStatus ? `HTTP ${s.lastHttpStatus}` : "ผ่าน")}${s.lastMs != null ? ` · ${fmtMs(s.lastMs)}` : ""}` : "ยังไม่มีผลตรวจ"}
          </dd>
          <dt>เฉลี่ย 7 วัน</dt><dd>{s.avgMs7 != null ? `ตอบ ${fmtMs(s.avgMs7)} · ใช้ได้ ${fmtPct(s.uptime7)}` : "—"}</dd>
          <dt>แจ้งเตือน</dt><dd>ล่มติดกัน 2 รอบ (10 นาที) → Discord ทันที + เลขแดงบนกระดิ่ง · กลับมาแล้วแจ้งอีกครั้ง · ช้าไม่แจ้ง</dd>
          <dt>ใบรับรอง</dt>
          <dd className={s.ssl?.error ? "c" : s.ssl && !s.ssl.auto && s.ssl.days <= 30 ? "w" : undefined}>
            {s.ssl ? `หมด ${fmtWhen(s.ssl.notAfter)} (${s.ssl.days} วัน)${s.ssl.issuer ? ` · ผู้ออก ${s.ssl.issuer}` : ""}${s.ssl.subject ? ` · ออกให้ ${s.ssl.subject}` : ""}${s.ssl.auto ? " · ต่ออายุเอง" : ""}${s.ssl.error ? ` · ${s.ssl.error}` : ""}` : s.target.startsWith("https://") ? "รออ่านจากการตรวจรอบแรก" : "ไม่มี (ไม่ใช่ https)"}
          </dd>
          {(s.domain || s.contract) && <><dt>อยู่ที่</dt><dd>
            {s.domain && <>โดเมน {s.domain.name}</>}{s.domain && s.contract && " · "}
            {s.contract && <Link href={`/contracts/${s.contract.contractNo}`}>สัญญา {s.contract.contractNo} (หมด {fmtDay(s.contract.endDate)})</Link>}
          </dd></>}
          {s.note && <><dt>หมายเหตุ</dt><dd>{s.note}</dd></>}
        </dl>
      </div>
      {(can.update || s.status === "down") && (
        <div className="nxmt-dact">
          {can.update && <button type="button" className="nxmt-ghost" onClick={onEdit}>แก้ไข</button>}
          {can.update && (s.status === "paused"
            ? <button type="button" className="nxmt-ghost" onClick={onResume} disabled={busy}>ตรวจต่อตอนนี้</button>
            : <button type="button" className="nxmt-ghost" onClick={onPause}>หยุดตรวจชั่วคราว</button>)}
          {s.status === "down" && <Link className="nxmt-ghost" href="/incidents">บันทึกเหตุขัดข้อง</Link>}
        </div>
      )}
    </div>
  );
}
