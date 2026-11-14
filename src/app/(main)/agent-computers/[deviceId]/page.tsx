import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { getAgentDevice, silentMinutesOf } from "@/lib/agent-computers-query";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { AGENT_HEALTH_THRESHOLDS_KEY, formatMbAsGb, parseAgentHealthThresholds } from "@/lib/agent-computers/health-thresholds";
import { isStalePatch } from "@/lib/agent-computers/change-detection";
import { RESOLVED_DEVICE_TYPE_LABEL, resolveDeviceType } from "@/lib/agent-computers/device-type";
import { CHANGE_KIND_LABEL, SEVERITY_LABEL } from "@/lib/agent-computers/labels";
import { formatSilence } from "@/lib/agent-computers/overview-view.pure";
import { mergeRepeatedChanges } from "@/lib/agent-computers/tabs-view.pure";
import { VOLUME_FULL_PERCENT, deviceTodo } from "@/lib/agent-computers/device-view.pure";
import { osSupportStatus } from "@/lib/os-support";
import { formatDate, formatDateTime } from "@/lib/utils";
import { AgentHardwarePanel } from "@/components/agent-computers/agent-hardware-panel";
import { AgentSecurityPanel } from "@/components/agent-computers/agent-security-panel";
import { DeviceSoftwareTab } from "@/components/agent-computers/device-software-tab";
import { DeviceAssetLink, DeviceUnlinkButton } from "@/components/agent-computers/device-asset-link";
import { DeleteDeviceButton } from "@/components/agent-computers/delete-device-button";
import { ResetDeviceSecretButton } from "@/components/agent-computers/reset-device-secret-button";
import { RequestFullScanButton } from "@/components/agent-computers/request-full-scan-button";
import { getLinkSuggestions } from "@/lib/agent-computers/asset-link";
import { prisma } from "@/lib/prisma";
import "@/styles/nx-theme.css";
import "@/components/agent-computers/nx-agent.css";

/**
 * หน้ารายละเอียดเครื่องในธีม nx — แบบ A "แฟ้มเครื่อง" (docs/mockups/agent-device-nx-minimal.html)
 * หัวหน้า + ชีพจรอยู่ทุกแท็บ · แท็บอยู่ใน URL (?tab=) เรนเดอร์ฝั่ง server เฉพาะแท็บที่เปิด
 * ข้อที่ต้องจัดการของเครื่องรวมที่เดียวด้วย deviceTodo() (lib/agent-computers/device-view.pure.ts)
 */
const TABS = ["overview", "hardware", "software", "security", "changes"] as const;
type Tab = (typeof TABS)[number];
const SEV_TONE = { critical: "crit", warning: "warn", info: "" } as const;
const days = (minutes: number | null) => (minutes == null ? null : Math.floor(minutes / 1440));
const ago = (minutes: number | null) => (minutes == null ? "ไม่ทราบ" : `${formatSilence(minutes)}ที่แล้ว`);

function Row({ k, children, mono }: { k: string; children: React.ReactNode; mono?: boolean }) {
  return <div className="nxag-kr"><span>{k}</span><span className={mono ? "m" : undefined}>{children}</span></div>;
}

function Gauge({ label, value, unit, percent, note, tone, mark }: { label: string; value: string; unit: string; percent: number | null; note: string; tone?: "crit"; mark?: number }) {
  return (
    <div>
      <small>{label}</small>
      <b>{value}<em>{unit}</em></b>
      {percent != null && (
        <span className={`nxag-meter${tone ? " bad" : ""}`} role="img" aria-label={`${label} ${Math.round(percent)}%${mark != null ? ` เกณฑ์ ${mark}%` : ""}`}>
          <i style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
          {mark != null && <u style={{ left: `${mark}%` }} />}
        </span>
      )}
      <span style={tone ? ({ "--c": "var(--nx-crit)" } as React.CSSProperties) : undefined}>{note}</span>
    </div>
  );
}

export default async function AgentDeviceDetailPage({ params, searchParams }: { params: Promise<{ deviceId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [{ deviceId }, { tab: tabParam }] = await Promise.all([params, searchParams]);
  const id = Number(deviceId);
  if (!Number.isInteger(id)) notFound();
  const tab: Tab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "overview";

  // hasCap ไม่ขึ้นกับผล getAgentDevice เลย (เช็คสิทธิ์ผู้ใช้ปัจจุบัน ไม่เกี่ยวกับเครื่องที่ดู) ยิงคู่ขนานกับ requireCap
  const [, device, canWrite, healthSetting] = await Promise.all([
    requireCap("agent:view"),
    getAgentDevice(id),
    hasCap("agent:update"),
    prisma.appSetting.findUnique({ where: { key: AGENT_HEALTH_THRESHOLDS_KEY }, select: { value: true } }),
  ]);
  if (!device) notFound();
  const linkSuggestions = !device.asset && canWrite
    ? await getLinkSuggestions(prisma, {
        hostname: device.hostname,
        serialNo: device.serialNo,
        baseboardSerial: device.baseboardSerial,
        loggedOnUser: device.loggedOnUser,
      })
    : [];

  const thresholds = parseAgentHealthThresholds(healthSetting?.value ?? null);
  const silent = silentMinutesOf(device.lastHeartbeatAt);
  const scanAgo = silentMinutesOf(device.lastFullScanAt);
  const uptimeDays = days(silentMinutesOf(device.lastBootAt));
  const patchDays = days(silentMinutesOf(device.lastPatchAt));
  const firstSeenDays = days(silentMinutesOf(device.firstSeenAt));
  const osLabel = device.osName ? `${device.osName.replace(/^Microsoft\s+/i, "")}${device.osRelease ? ` ${device.osRelease}` : ""}` : null;
  const eos = osSupportStatus(device.osName, device.osRelease) === "eos";
  const blacklistedCount = device.software.filter((s) => s.isBlacklisted).length;
  const totalDiskGb = device.disks.reduce((sum, d) => sum + (d.sizeGb ?? 0), 0);
  const volumes = device.volumes.map((v) => {
    const used = v.sizeGb && v.freeGb != null ? v.sizeGb - v.freeGb : null;
    return { ...v, used, usedPercent: v.sizeGb && used != null ? Math.min(100, Math.round((used / v.sizeGb) * 100)) : null };
  });
  const sysVol = volumes.find((v) => v.driveLetter?.toUpperCase().startsWith("C")) ?? volumes[0] ?? null;
  const deviceType = resolveDeviceType(null, device.chassisType);
  const agentOutdated = device.agentVersion != null && device.agentVersion !== AGENT_CURRENT_VERSION;

  const { todo, passed } = deviceTodo({
    linked: !!device.asset, edrInstalled: device.edrInstalled, securityCenterAvNames: device.securityCenterAvNames, osLabel, eos,
    osGenuine: device.osGenuine, officeGenuine: device.officeGenuine, officeName: device.officeName,
    stalePatch: isStalePatch(device.lastPatchAt), patchDays, blacklistedCount,
    agentVersion: device.agentVersion, currentAgentVersion: AGENT_CURRENT_VERSION,
    pendingReboot: device.pendingReboot === true, uptimeDays,
    ramMb: device.ramTotalMb, ramMinMb: thresholds.ramMinMb,
    batteryPresent: device.batteryPresent === true, batteryHealth: device.batteryHealthPercent, batteryMinPercent: thresholds.batteryHealthMinPercent,
    volumes: volumes.map((v) => ({ driveLetter: v.driveLetter, usedPercent: v.usedPercent })),
    disks: device.disks.map((d) => ({ model: d.model, healthStatus: d.healthStatus })),
  });

  const ramLow = device.ramTotalMb != null && device.ramTotalMb < thresholds.ramMinMb;
  const batteryLow = device.batteryHealthPercent != null && device.batteryHealthPercent < thresholds.batteryHealthMinPercent;
  const base = `/agent-computers/${device.id}`;
  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "overview", label: "ภาพรวม" },
    { key: "hardware", label: "ฮาร์ดแวร์" },
    { key: "software", label: "ซอฟต์แวร์", count: device.software.length },
    { key: "security", label: "ความปลอดภัย" },
    { key: "changes", label: "การเปลี่ยนแปลง", count: device.changes.length },
  ];

  // การเปลี่ยนแปลง: รวมรายการที่ซ้ำ แล้วจัดกลุ่มตามวัน (เวลาไทย)
  const mergedChanges = tab === "changes" ? mergeRepeatedChanges(device.changes) : [];
  const changeDays: { label: string; rows: typeof mergedChanges }[] = [];
  for (const g of mergedChanges) {
    const label = formatDate(g.latest.createdAt);
    const last = changeDays[changeDays.length - 1];
    if (last && last.label === label) last.rows.push(g);
    else changeDays.push({ label, rows: [g] });
  }

  return (
    <PageShell title="รายละเอียดเครื่อง" subtitle={`Agent · ${device.deviceUid}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <div className="nxag">
            <div className="nxag-wrap nx-enter">
              <Link href="/agent-computers/devices" className="nxag-back nx-still"><ChevronRight className="nxag-ic" aria-hidden="true" />รายการเครื่อง</Link>

              <header className="nxag-id">
                <div className="who">
                  <h2>
                    {device.hostname}
                    {device.online
                      ? <span className="nxag-st on">ออนไลน์</span>
                      : <span className="nxag-st">{silent == null ? "ไม่เคยรายงานตัว" : `เงียบ ${formatSilence(silent)}`}</span>}
                  </h2>
                  <p>
                    {[[device.manufacturer, device.model].filter(Boolean).join(" ") || null, deviceType !== "unknown" ? RESOLVED_DEVICE_TYPE_LABEL[deviceType] : null, device.ipAddress].filter(Boolean).join(" · ") || "ยังไม่มีข้อมูลตัวเครื่อง"}
                    {device.asset && (
                      <>
                        {" · ผูกกับทะเบียน "}
                        <Link href={`/assets/item/${device.asset.assetId}`}>{device.asset.assetId}{device.asset.deviceName ? ` ${device.asset.deviceName}` : ""}</Link>
                        {` (${device.assetLinkedVia === "auto_serial" ? "จับคู่อัตโนมัติจาก serial" : "ยืนยันโดยคน"})`}
                        {canWrite && <>{" "}<DeviceUnlinkButton deviceId={device.id} /></>}
                      </>
                    )}
                  </p>
                </div>
                {canWrite && (
                  <div className="nxag-acts">
                    <RequestFullScanButton deviceId={device.id} />
                    <ResetDeviceSecretButton deviceId={device.id} hostname={device.hostname} />
                    <DeleteDeviceButton deviceId={device.id} hostname={device.hostname} />
                  </div>
                )}
              </header>

              {!device.asset && (canWrite
                ? <DeviceAssetLink deviceId={device.id} suggestions={linkSuggestions} />
                : <p className="nxag-banner" role="status"><span>เครื่องนี้ยังไม่ได้ผูกกับเครื่องในทะเบียนอุปกรณ์</span></p>)}

              <section className="nxag-vit" aria-label="ชีพจรของเครื่อง">
                <div><small>รายงานตัวล่าสุด</small><b>{device.online ? "เมื่อครู่" : ago(silent)}</b><span>{device.lastHeartbeatAt ? formatDateTime(device.lastHeartbeatAt) : "ยังไม่เคยรายงานตัว"}</span></div>
                <div><small>สแกนเต็มล่าสุด</small><b>{scanAgo == null ? "ยังไม่เคยสแกน" : ago(scanAgo)}</b><span>{device.lastFullScanAt ? formatDateTime(device.lastFullScanAt) : "รอสแกนเต็มครั้งแรก"}</span></div>
                <div>
                  <small>เปิดเครื่องต่อเนื่อง</small>
                  <b>{uptimeDays == null ? "ไม่ทราบ" : uptimeDays === 0 ? "ไม่ถึง 1 วัน" : `${uptimeDays} วัน`}</b>
                  <span style={device.pendingReboot ? ({ "--c": "var(--nx-warn)" } as React.CSSProperties) : undefined}>
                    {device.pendingReboot ? "ค้างรีสตาร์ตหลังอัปเดต" : device.lastBootAt ? `บูตเมื่อ ${formatDateTime(device.lastBootAt)}` : "ไม่มีข้อมูลการบูต"}
                  </span>
                </div>
                <div>
                  <small>รุ่น Agent</small>
                  <b>{device.agentVersion ?? "ไม่ทราบ"}</b>
                  <span style={agentOutdated ? ({ "--c": "var(--nx-warn)" } as React.CSSProperties) : undefined}>
                    {agentOutdated ? `เก่า · ล่าสุด ${AGENT_CURRENT_VERSION}` : device.agentVersion ? "รุ่นล่าสุด" : ""}
                    {firstSeenDays != null ? `${device.agentVersion ? " · " : ""}เห็นครั้งแรก ${firstSeenDays} วันก่อน` : ""}
                  </span>
                </div>
                <div>
                  <small>ผู้ใช้ที่ล็อกอิน</small>
                  <b>{device.loggedOnUser ?? "ไม่มีผู้ใช้ล็อกอิน"}</b>
                  <span>{device.domain ? `${device.domain}${device.partOfDomain === false ? " · ไม่ได้ join โดเมน" : ""}` : "ไม่ได้ join โดเมน"}</span>
                </div>
              </section>

              <nav className="nxag-tabs" aria-label="ส่วนของหน้า">
                {tabs.map((t) => (
                  <Link key={t.key} href={t.key === "overview" ? base : `${base}?tab=${t.key}`} scroll={false} className="nxag-fc" aria-current={tab === t.key ? "page" : undefined} aria-pressed={tab === t.key}>
                    {t.label}{t.count != null && <i>{t.count}</i>}
                  </Link>
                ))}
              </nav>

              {tab === "overview" && (
                <>
                  <div className="nxag-dtop">
                    <section className="nx-card">
                      <div className="nxag-ch"><h2>ต้องจัดการกับเครื่องนี้</h2><span>{todo.length > 0 ? `${todo.length} ข้อ` : ""}</span></div>
                      {todo.map((t) => (
                        <div key={t.key} className={`nxag-ir${t.tone === "warn" ? " warn" : ""}`}>
                          <i aria-hidden="true" />
                          <b>{t.title}</b>
                          <span>{t.detail}</span>
                        </div>
                      ))}
                      {todo.length === 0 && <p className="nxag-okline" style={{ marginTop: 8 }}>ไม่มีข้อที่ต้องจัดการกับเครื่องนี้</p>}
                      {passed.length > 0 && (
                        <p className="nxag-okline" style={{ marginTop: 8, paddingTop: 12, borderTop: todo.length ? "1px solid var(--nx-line)" : undefined }}>ผ่าน: {passed.join(" · ")}</p>
                      )}
                    </section>

                    <section className="nx-card">
                      <div className="nxag-ch"><h2>ตอนสแกนล่าสุด</h2><span>{scanAgo == null ? "ยังไม่เคยสแกนเต็ม" : ago(scanAgo)}</span></div>
                      <div className="nxag-gz">
                        <Gauge
                          label="CPU ที่ใช้" value={device.cpuUsedPercent != null ? String(device.cpuUsedPercent) : "?"} unit="%" percent={device.cpuUsedPercent}
                          note={[device.cpuModel?.replace(/\s+with .*/i, "").replace(/\(R\)|\(TM\)/g, "").trim(), device.cpuCores ? `${device.cpuCores} คอร์` : null].filter(Boolean).join(" · ") || "ไม่มีข้อมูล CPU"}
                        />
                        <Gauge
                          label="RAM ที่ใช้" value={device.ramUsedPercent != null ? String(device.ramUsedPercent) : "?"}
                          unit={device.ramTotalMb != null ? `% ของ ${formatMbAsGb(device.ramTotalMb)}` : "%"} percent={device.ramUsedPercent}
                          tone={ramLow ? "crit" : undefined}
                          note={ramLow ? `RAM ต่ำกว่าเกณฑ์ ${formatMbAsGb(thresholds.ramMinMb)}` : device.ramSlotsTotal ? `ใช้ ${device.ramSlotsUsed ?? device.ramModules.length} จาก ${device.ramSlotsTotal} ช่อง` : "ไม่ทราบจำนวนช่อง"}
                        />
                        <Gauge
                          label={sysVol ? `ดิสก์ ${sysVol.driveLetter} ที่ใช้` : "ดิสก์"} value={sysVol?.used != null ? sysVol.used.toLocaleString("en-US") : "?"}
                          unit={sysVol?.sizeGb ? `จาก ${sysVol.sizeGb.toLocaleString("en-US")} GB` : "GB"} percent={sysVol?.usedPercent ?? null}
                          tone={sysVol?.usedPercent != null && sysVol.usedPercent >= VOLUME_FULL_PERCENT ? "crit" : undefined}
                          note={sysVol?.freeGb != null ? `ว่าง ${sysVol.freeGb.toLocaleString("en-US")} GB${sysVol.usedPercent != null && sysVol.usedPercent >= VOLUME_FULL_PERCENT ? " · ใกล้เต็ม" : ""}` : "ไม่มีข้อมูลพาร์ทิชัน"}
                        />
                        {device.batteryPresent ? (
                          <Gauge
                            label="สุขภาพแบตเตอรี่" value={device.batteryHealthPercent != null ? String(device.batteryHealthPercent) : "?"} unit="%" percent={device.batteryHealthPercent}
                            mark={thresholds.batteryHealthMinPercent} tone={batteryLow ? "crit" : undefined}
                            note={device.batteryHealthPercent == null ? "เฟิร์มแวร์ไม่รายงานค่า" : `${batteryLow ? `ต่ำกว่าเกณฑ์ ${thresholds.batteryHealthMinPercent}%` : "อยู่ในเกณฑ์"}${device.batteryCycleCount != null ? ` · ชาร์จแล้ว ${device.batteryCycleCount} รอบ` : ""}`}
                          />
                        ) : (
                          <Gauge label="แบตเตอรี่" value="ไม่มี" unit="" percent={null} note="เครื่องนี้ไม่มีแบต" />
                        )}
                      </div>
                    </section>
                  </div>

                  <div className="nxag-secs">
                    <section className="nx-card">
                      <div className="nxag-ch"><h2>สเปกโดยย่อ</h2><span>รายละเอียดอยู่ในแท็บฮาร์ดแวร์</span></div>
                      <Row k="CPU">{device.cpuModel ?? "ไม่มีข้อมูล"}</Row>
                      <Row k="RAM">{device.ramTotalMb != null ? formatMbAsGb(device.ramTotalMb) : "ไม่มีข้อมูล"}{device.ramSlotsTotal ? ` · ใช้ ${device.ramSlotsUsed ?? device.ramModules.length} จาก ${device.ramSlotsTotal} ช่อง` : ""}</Row>
                      <Row k="ที่เก็บข้อมูล">{totalDiskGb > 0 ? `${totalDiskGb.toLocaleString("en-US")} GB · ${device.disks.length} ลูก` : "ไม่มีข้อมูล"}{device.disks[0]?.model ? <small>{device.disks.map((d) => d.model).filter(Boolean).join(" · ")}</small> : null}</Row>
                      <Row k="การ์ดจอ">{device.gpus[0]?.name ?? device.gpuName ?? "ไม่มีข้อมูล"}</Row>
                      <Row k="Serial" mono={!!device.serialNo}>{device.serialNo ?? "BIOS ไม่ได้ตั้งค่าไว้"}</Row>
                    </section>
                    <section className="nx-card">
                      <div className="nxag-ch"><h2>ระบบและเครือข่าย</h2><span /></div>
                      <Row k="Windows">
                        {osLabel ?? "ยังไม่มีข้อมูล"}
                        <small>{[device.osBuild ? `build ${device.osBuild}${device.osUbr ? `.${device.osUbr}` : ""}` : null, eos ? "หมดการสนับสนุน" : null].filter(Boolean).join(" · ")}</small>
                      </Row>
                      <Row k="แพตช์ล่าสุด">
                        {device.lastPatchKb ?? "ไม่มีข้อมูล"}
                        <small>{[device.lastPatchAt ? formatDate(device.lastPatchAt) : null, `ติดตั้งแล้ว ${device.patches.length} รายการ`].filter(Boolean).join(" · ")}</small>
                      </Row>
                      <Row k="IP" mono={!!device.ipAddress}>{device.ipAddress ? `${device.ipAddress}${device.dhcpEnabled == null ? "" : device.dhcpEnabled ? " · DHCP" : " · Static"}` : "ไม่ทราบ"}</Row>
                      <Row k="MAC" mono={!!device.macAddress}>{device.macAddress ?? "ไม่ทราบ"}</Row>
                      <Row k="ความเร็วลิงก์">{device.netSpeedMbps ? `${device.netSpeedMbps.toLocaleString("en-US")} Mbps` : "ไม่ทราบ"}</Row>
                    </section>
                  </div>
                </>
              )}

              {tab === "hardware" && <AgentHardwarePanel device={device} canWrite={canWrite} batteryMinPercent={thresholds.batteryHealthMinPercent} />}

              {tab === "software" && (
                <DeviceSoftwareTab
                  software={device.software.map((s) => ({ id: s.id, name: s.name, version: s.version, publisher: s.publisher, installDate: s.installDate, isBlacklisted: s.isBlacklisted, matchedTerm: s.matchedTerm }))}
                  patches={device.patches.map((p) => ({ id: p.id, kb: p.kb, description: p.description, installedOnLabel: p.installedOn ? formatDate(p.installedOn) : "ไม่ทราบ" }))}
                  autostarts={device.autostarts.map((a) => ({ id: a.id, name: a.name, command: a.command, location: a.location }))}
                />
              )}

              {tab === "security" && <AgentSecurityPanel device={device} showFlags={false} />}

              {tab === "changes" && (
                <section className="nx-card">
                  <div className="nxag-ch">
                    <h2>การเปลี่ยนแปลงของเครื่องนี้ · 90 วันล่าสุด</h2>
                    <span>{device.changes.length} รายการ{device.changes.length >= 100 ? " ล่าสุด" : ""}{mergedChanges.length !== device.changes.length ? ` · รวมรายการซ้ำเหลือ ${mergedChanges.length}` : ""}</span>
                  </div>
                  {changeDays.map((d) => (
                    <div key={d.label}>
                      <p className="nxag-day"><b>{d.label}</b>{d.rows.length} รายการ</p>
                      {d.rows.map(({ latest: c, count }) => (
                        <div key={c.id} className="nxag-evr">
                          <i className={SEV_TONE[c.severity]} aria-hidden="true" />
                          <span className="t">
                            {c.detail ?? CHANGE_KIND_LABEL[c.kind] ?? c.kind}
                            <small>{SEVERITY_LABEL[c.severity]} · {CHANGE_KIND_LABEL[c.kind] ?? c.kind}{count > 1 ? ` · เกิดซ้ำ ${count} ครั้ง` : ""}</small>
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                  {device.changes.length === 0 && <p className="nxag-none" style={{ paddingInline: 0 }}>ยังไม่มีการเปลี่ยนแปลงที่บันทึกไว้</p>}
                </section>
              )}
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
