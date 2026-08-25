import { notFound } from "next/navigation";
import {
  Cpu, HardDrive, MemoryStick, ShieldAlert, ShieldCheck, KeyRound, MonitorPlay,
  CircuitBoard, LayoutGrid, History, Save, PackageCheck,
  Monitor, BatteryMedium, Wifi, Lock, Users, Zap, RefreshCw, UserCircle, Usb, Printer, Camera,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { getAgentDevice } from "@/lib/agent-computers-query";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { formatDateTime } from "@/lib/utils";
import { FLAG_KIND_LABEL, CHANGE_KIND_LABEL, SEVERITY_LABEL, SEVERITY_BADGE_VARIANT } from "@/lib/agent-computers/labels";
import { DeviceSerialForm } from "@/components/agent-computers/device-serial-form";
import { DeviceSoftwareTab } from "@/components/agent-computers/device-software-tab";
import { DeviceAssetLink } from "@/components/agent-computers/device-asset-link";
import { getLinkSuggestions } from "@/lib/agent-computers/asset-link";
import { prisma } from "@/lib/prisma";

function gb(mb: number | null | undefined): string {
  if (mb == null) return "-";
  return `${(mb / 1024).toFixed(1)} GB`;
}

/** เครื่องประกอบเอง/บอร์ดขายปลีกจำนวนมากไม่มี serial จาก BIOS มาแต่ต้น - บอกให้ชัดกว่าเขียนแค่ "-" */
function SerialValue({ value }: { value: string | null }) {
  if (value) return <span className="font-mono">{value}</span>;
  return <span className="text-2xs text-muted-foreground">ไม่มี (BIOS ไม่ได้ตั้งค่าไว้)</span>;
}

function GenuineBadge({ genuine }: { genuine: boolean | null }) {
  if (genuine === true) return <Badge variant="active">แท้</Badge>;
  if (genuine === false) return <Badge variant="destructive">ไม่แท้</Badge>;
  return <span className="text-muted-foreground">-</span>;
}

/** true/false/null (อ่านไม่ได้ เช่น legacy BIOS ไม่มี Secure Boot, Windows Home ไม่มี BitLocker module) */
function TriStateBadge({ value, onLabel, offLabel }: { value: boolean | null; onLabel: string; offLabel: string }) {
  if (value === true) return <Badge variant="active">{onLabel}</Badge>;
  if (value === false) return <Badge variant="destructive">{offLabel}</Badge>;
  return <span className="text-xs text-muted-foreground">ไม่มีข้อมูล</span>;
}

export default async function AgentDeviceDetailPage({ params }: { params: Promise<{ deviceId: string }> }) {
  const { deviceId } = await params;
  const id = Number(deviceId);
  if (!Number.isInteger(id)) notFound();

  // hasCap ไม่ขึ้นกับผล getAgentDevice เลย (เช็คสิทธิ์ผู้ใช้ปัจจุบัน ไม่เกี่ยวกับเครื่องที่ดู) แต่เดิม
  // รอ getAgentDevice (query หนักสุดของหน้านี้ — ดึง disk/gpu/monitor/software/patch ทั้งหมด) ให้เสร็จก่อน
  // ยิงคู่ขนานกับ requireCap แทน
  const [, device, canWrite] = await Promise.all([
    requireCap("agent:read"),
    getAgentDevice(id),
    hasCap("agent:write"),
  ]);
  if (!device) notFound();
  const linkSuggestions = !device.asset
    ? await getLinkSuggestions(prisma, {
        hostname: device.hostname,
        serialNo: device.serialNo,
        baseboardSerial: device.baseboardSerial,
        loggedOnUser: device.loggedOnUser,
      })
    : [];

  const totalDiskGb = device.disks.reduce((sum, d) => sum + (d.sizeGb ?? 0), 0);
  const blacklistedCount = device.software.filter((s) => s.isBlacklisted).length;

  return (
    <PageShell title={device.hostname} subtitle={device.deviceUid}>
        <BackButton fallback="/agent-computers/devices" label="กลับไปรายการเครื่อง" />

        <div className="flex flex-wrap items-center gap-2">
          {device.online ? <Badge variant="active">ออนไลน์</Badge> : <Badge variant="retired">ออฟไลน์</Badge>}
          <Badge variant="secondary">Heartbeat ล่าสุด: {formatDateTime(device.lastHeartbeatAt)}</Badge>
          <Badge variant="secondary">สแกนล่าสุด: {formatDateTime(device.lastFullScanAt)}</Badge>
          {device.ipAddress && <Badge variant="outline">{device.ipAddress}</Badge>}
          {device.agentVersion && (
            device.agentVersion === AGENT_CURRENT_VERSION
              ? <Badge variant="outline">agent {device.agentVersion}</Badge>
              : <Badge variant="repair">agent {device.agentVersion} (เก่า)</Badge>
          )}
          {device.chassisType && <Badge variant="outline">{device.chassisType}</Badge>}
          {device.pendingReboot && <Badge variant="repair"><RefreshCw className="mr-1 h-3 w-3" /> ค้าง reboot</Badge>}
          {device.flags.length > 0 && <Badge variant="destructive">ข้อควรระวัง {device.flags.length}</Badge>}
        </div>

        <Tabs defaultValue="overview">
          <TabsList className="flex-wrap">
            <TabsTrigger value="overview"><LayoutGrid className="h-3.5 w-3.5" /> ภาพรวม</TabsTrigger>
            <TabsTrigger value="hardware"><Cpu className="h-3.5 w-3.5" /> ฮาร์ดแวร์</TabsTrigger>
            <TabsTrigger value="software"><PackageCheck className="h-3.5 w-3.5" /> ซอฟต์แวร์ ({device.software.length})</TabsTrigger>
            <TabsTrigger value="security">
              <ShieldCheck className="h-3.5 w-3.5" /> ความปลอดภัย
              {device.flags.length > 0 && <span className="ml-1 rounded-full bg-destructive/90 px-1.5 text-2xs text-destructive-foreground">{device.flags.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="changes"><History className="h-3.5 w-3.5" /> การเปลี่ยนแปลง</TabsTrigger>
          </TabsList>

          {/* ── ภาพรวม ── */}
          <TabsContent value="overview" className="space-y-4">
            {/* relative z-20 — `.surface` (Card) มี backdrop-filter ซึ่งสร้าง stacking context ใหม่ให้ตัวเอง
                โดยไม่ตั้งใจ การ์ดถัดไปด้านล่าง (grid ข้อมูลเครื่อง) ที่ position:static เหมือนกันเลยวาดทับ
                มันทั้งก้อนตามลำดับ DOM รวมถึง dropdown เลือกอุปกรณ์ (absolute z-50) ที่อยู่ข้างในด้วย —
                ให้การ์ดนี้ "ตำแหน่งจริง" (relative) + z สูงกว่า เพื่อให้ลอยทับการ์ดที่ตามมาได้ */}
            <Card className="relative z-20">
              <CardHeader><CardTitle className="text-sm">ผูกกับทะเบียนอุปกรณ์ (Asset)</CardTitle></CardHeader>
              <CardContent>
                {canWrite ? (
                  <DeviceAssetLink
                    deviceId={device.id}
                    linkedAsset={device.asset ? { id: device.asset.id, assetId: device.asset.assetId, deviceName: device.asset.deviceName } : null}
                    linkedVia={device.assetLinkedVia}
                    suggestions={linkSuggestions}
                  />
                ) : device.asset ? (
                  <a href={`/assets/item/${device.asset.assetId}`} className="text-sm font-medium text-primary hover:underline">
                    {device.asset.assetId} {device.asset.deviceName ?? ""}
                  </a>
                ) : (
                  <p className="text-sm text-muted-foreground">ยังไม่ได้ผูกกับ Asset ในทะเบียน</p>
                )}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card>
                <CardContent className="space-y-2 p-4 text-sm">
                  <p className="text-xs text-muted-foreground">เครื่อง</p>
                  <p className="font-medium">{device.manufacturer ?? "-"} {device.model ?? ""}</p>
                  <p className="text-xs text-muted-foreground">Serial: <span className="font-mono">{device.serialNo ?? "-"}</span></p>
                  <p className="text-xs text-muted-foreground">
                    บูตล่าสุด: {formatDateTime(device.lastBootAt)}
                    {device.batteryPresent && device.batteryHealthPercent != null ? ` · แบต ${device.batteryHealthPercent}%` : ""}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-2 p-4 text-sm">
                  <p className="text-xs text-muted-foreground">CPU / RAM</p>
                  <p className="font-medium">{device.cpuModel ?? "-"}</p>
                  <p className="text-xs text-muted-foreground">{gb(device.ramTotalMb)} · {device.ramSlotsUsed ?? device.ramModules.length} slot</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-2 p-4 text-sm">
                  <p className="text-xs text-muted-foreground">Disk รวม</p>
                  <p className="font-medium">{totalDiskGb > 0 ? `${totalDiskGb} GB` : "-"} ({device.disks.length} ลูก)</p>
                  <p className="text-xs text-muted-foreground">{device.volumes.length} พาร์ทิชัน</p>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card>
                <CardContent className="space-y-2 p-4 text-sm">
                  <p className="flex items-center gap-1 text-xs text-muted-foreground"><UserCircle className="h-3.5 w-3.5" /> ผู้ใช้ที่ล็อกอินอยู่</p>
                  <p className="font-medium">{device.loggedOnUser ?? "-"}</p>
                  <p className="text-xs text-muted-foreground">{device.domain ? `โดเมน: ${device.domain}${device.partOfDomain === false ? " (ไม่ได้ join)" : ""}` : "ไม่ได้ join โดเมน"}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-2 p-4 text-sm">
                  <p className="text-xs text-muted-foreground">OS</p>
                  <p className="font-medium">{device.osName ?? "-"} {device.osRelease ? `(${device.osRelease})` : ""}</p>
                  <div className="flex items-center gap-1.5"><GenuineBadge genuine={device.osGenuine} /> <span className="text-xs text-muted-foreground">build {device.osBuild ?? "-"}{device.osUbr ? `.${device.osUbr}` : ""}</span></div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-2 p-4 text-sm">
                  <p className="text-xs text-muted-foreground">แพตช์ล่าสุด</p>
                  <p className="font-medium">{device.lastPatchKb ?? "-"}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(device.lastPatchAt)} · {device.patches.length} KB ทั้งหมด</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-2 p-4 text-sm">
                  <p className="text-xs text-muted-foreground">EDR / ซอฟต์แวร์ต้องสงสัย</p>
                  <div className="flex items-center gap-1.5">
                    {device.edrInstalled ? <Badge variant="active">{device.edrProductName ?? "ติดตั้งแล้ว"}</Badge> : <Badge variant="destructive">ไม่มี EDR</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{blacklistedCount > 0 ? `พบ ${blacklistedCount} รายการ` : "ไม่พบ"}</p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── ฮาร์ดแวร์ ── */}
          <TabsContent value="hardware" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><CircuitBoard className="h-4 w-4" /> เครื่อง / Mainboard / BIOS</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">ผู้ผลิต</span><span>{device.manufacturer ?? "-"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">รุ่น</span><span>{device.model ?? "-"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Serial เครื่อง</span><SerialValue value={device.serialNo} /></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Mainboard</span><span>{device.mainboardManufacturer ? `${device.mainboardManufacturer} ` : ""}{device.baseboard ?? "-"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Serial Mainboard</span><SerialValue value={device.baseboardSerial} /></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">BIOS</span><span>{device.biosManufacturer ? `${device.biosManufacturer} ` : ""}{device.biosVersion ?? "-"} {device.biosDate ? `(${formatDateTime(device.biosDate)})` : ""}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">ประเภทเครื่อง</span><span>{device.chassisType ?? "-"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Serial ตัวเคส</span><SerialValue value={device.chassisSerial} /></div>
                  {device.batteryPresent && (
                    <div className="flex justify-between"><span className="flex items-center gap-1 text-muted-foreground"><BatteryMedium className="h-3.5 w-3.5" /> สุขภาพแบตเตอรี่</span><span>{device.batteryHealthPercent != null ? `${device.batteryHealthPercent}%` : "ไม่มีข้อมูล"}</span></div>
                  )}
                  {canWrite && (
                    <DeviceSerialForm deviceId={device.id} serialNo={device.serialNo} baseboardSerial={device.baseboardSerial} />
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Wifi className="h-4 w-4" /> เครือข่าย ({device.networkAdapters.length} adapter)</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {device.networkAdapters.length > 0 ? device.networkAdapters.map((n) => (
                    <div key={n.id} className="space-y-0.5 border-b border-border/50 pb-1.5 last:border-0 last:pb-0">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{n.name ?? "-"} {n.isPrimary && <Badge variant="active" className="ml-1">หลัก</Badge>}</span>
                        <span className="text-xs text-muted-foreground">{n.adapterType ?? "-"}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{n.macAddress ?? "-"}</span> · {n.ipAddress ?? "-"} · {n.linkSpeedMbps ? `${n.linkSpeedMbps} Mbps` : "-"} · {n.dhcpEnabled == null ? "-" : n.dhcpEnabled ? "DHCP" : "Static IP"}
                      </p>
                    </div>
                  )) : (
                    <>
                      <div className="flex justify-between"><span className="text-muted-foreground">IP</span><span>{device.ipAddress ?? "-"}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">MAC</span><span className="font-mono">{device.macAddress ?? "-"}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">ความเร็ว</span><span>{device.netSpeedMbps ? `${device.netSpeedMbps} Mbps` : "-"}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">DHCP</span><span>{device.dhcpEnabled == null ? "-" : device.dhcpEnabled ? "เปิด" : "Static IP"}</span></div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Cpu className="h-4 w-4" /> CPU / GPU</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">CPU</span><span>{device.cpuModel ?? "-"}</span></div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">คอร์ / เธรด</span>
                    <span>
                      {device.cpuCores ?? "-"} / {device.cpuThreads ?? "-"}
                      <span className="ml-1 text-2xs text-muted-foreground" title="จำนวนคอร์อาจนับต่ำกว่าจริงบน CPU ที่มี P-core/E-core (Intel รุ่น 12 ขึ้นไป) เพราะข้อจำกัดของ Windows — จำนวนเธรดถูกต้องเสมอ">
                        (คอร์อาจคลาดเคลื่อนบน CPU รุ่นใหม่)
                      </span>
                    </span>
                  </div>
                  <div className="flex justify-between"><span className="text-muted-foreground">สัญญาณนาฬิกา</span><span>{device.cpuClockMhz ? `${device.cpuClockMhz} MHz` : "-"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Socket</span><span>{device.cpuSocket ?? "-"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">แคช L3</span><span>{device.cpuL3CacheKb ? `${(device.cpuL3CacheKb / 1024).toFixed(1)} MB` : "-"}</span></div>
                  <div className="pt-1">
                    <p className="mb-1 flex items-center gap-1 text-muted-foreground"><MonitorPlay className="h-3.5 w-3.5" /> การ์ดจอ ({device.gpus.length})</p>
                    {device.gpus.length > 0 ? device.gpus.map((g) => (
                      <div key={g.id} className="mb-1 rounded-lg bg-muted/40 px-2 py-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-sm">{g.brand ? `${g.brand} · ` : ""}{g.name ?? "-"} {g.isPrimary && <Badge variant="active" className="ml-1">ใช้งาน</Badge>}</span>
                        </div>
                        <p className="text-muted-foreground">
                          {g.vramMb ? `VRAM ${(g.vramMb / 1024).toFixed(1)} GB` : "VRAM ไม่ทราบ"}
                          {g.driverVersion ? ` · driver ${g.driverVersion}` : ""}
                        </p>
                      </div>
                    )) : <p className="text-xs">{device.gpuBrand ? `${device.gpuBrand} · ` : ""}{device.gpuName ?? "-"}</p>}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Monitor className="h-4 w-4" /> จอมอนิเตอร์ ({device.monitors.length})</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {device.monitors.map((m) => (
                    <div key={m.id} className="flex justify-between border-b border-border/50 pb-1 last:border-0 last:pb-0">
                      <span>{m.manufacturer ?? "-"} {m.model ?? ""}</span>
                      <span className="font-mono text-xs text-muted-foreground">{m.serialNo ?? "-"}</span>
                    </div>
                  ))}
                  {device.monitors.length === 0 && <p className="text-muted-foreground">ไม่มีข้อมูล (อาจไม่รองรับ DDC/CI หรือใช้จอโน้ตบุ๊กในตัว)</p>}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><MemoryStick className="h-4 w-4" /> RAM ({gb(device.ramTotalMb)})</CardTitle></CardHeader>
              <CardContent>
                {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr className="text-left">
                        <th className="py-1.5 pr-2">Slot</th><th className="py-1.5 pr-2">ขนาด</th><th className="py-1.5 pr-2">ความเร็ว</th>
                        <th className="py-1.5 pr-2">ยี่ห้อ</th><th className="py-1.5 pr-2">Part No.</th><th className="py-1.5">Serial</th>
                      </tr>
                    </thead>
                    <tbody>
                      {device.ramModules.map((r) => (
                        <tr key={r.id}>
                          <td className="py-1.5 pr-2">{r.slot ?? "-"}</td>
                          <td className="py-1.5 pr-2">{gb(r.capacityMb)}</td>
                          <td className="py-1.5 pr-2 text-muted-foreground">{r.speedMhz ? `${r.speedMhz} MHz` : "-"}</td>
                          <td className="py-1.5 pr-2 text-muted-foreground">{r.manufacturer ?? "-"}</td>
                          <td className="py-1.5 pr-2 text-muted-foreground">{r.partNumber ?? "-"}</td>
                          <td className="py-1.5 font-mono text-muted-foreground">{r.serialNo ?? "-"}</td>
                        </tr>
                      ))}
                      {device.ramModules.length === 0 && <tr><td colSpan={6} className="py-4 text-center text-muted-foreground">ไม่มีข้อมูล</td></tr>}
                    </tbody>
                  </table>
                </div>
                {/* การ์ด (<sm) */}
                <div className="space-y-2 sm:hidden">
                  {device.ramModules.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">ไม่มีข้อมูล</p>
                  ) : (
                    device.ramModules.map((r) => (
                      <div key={r.id} className="space-y-1 rounded-xl border border-border p-3 text-sm">
                        <div className="flex items-center justify-between"><span className="font-medium">Slot {r.slot ?? "-"}</span><span className="tabular-nums">{gb(r.capacityMb)}</span></div>
                        <p className="text-xs text-muted-foreground">{r.manufacturer ?? "-"} {r.speedMhz ? `· ${r.speedMhz} MHz` : ""}</p>
                        <p className="text-xs text-muted-foreground">{r.partNumber ?? "-"}</p>
                        <p className="font-mono text-xs text-muted-foreground">{r.serialNo ?? "-"}</p>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><HardDrive className="h-4 w-4" /> Disk ({device.disks.length} ลูก, {totalDiskGb} GB)</CardTitle></CardHeader>
              <CardContent>
                {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr className="text-left">
                        <th className="py-1.5 pr-2">รุ่น</th><th className="py-1.5 pr-2">ชนิด</th><th className="py-1.5 pr-2">อินเทอร์เฟซ</th>
                        <th className="py-1.5 pr-2">ขนาด</th><th className="py-1.5 pr-2">Firmware</th><th className="py-1.5 pr-2">สุขภาพ</th>
                        <th className="py-1.5 pr-2">GPT/MBR</th><th className="py-1.5 pr-2">อุณหภูมิ</th><th className="py-1.5 pr-2">ชั่วโมงใช้งาน</th><th className="py-1.5">Serial</th>
                      </tr>
                    </thead>
                    <tbody>
                      {device.disks.map((d) => (
                        <tr key={d.id}>
                          <td className="py-1.5 pr-2">{d.model ?? "-"}</td>
                          <td className="py-1.5 pr-2 text-muted-foreground">{d.mediaType ?? "-"}</td>
                          <td className="py-1.5 pr-2"><Badge variant="outline">{d.interfaceType ?? "-"}</Badge></td>
                          <td className="py-1.5 pr-2">{d.sizeGb ? `${d.sizeGb} GB` : "-"}</td>
                          <td className="py-1.5 pr-2 text-muted-foreground">{d.firmware ?? "-"}</td>
                          <td className="py-1.5 pr-2">
                            {d.healthStatus === "Healthy" && <Badge variant="active">ปกติ</Badge>}
                            {d.healthStatus === "Warning" && <Badge variant="repair">เฝ้าระวัง</Badge>}
                            {d.healthStatus === "Unhealthy" && <Badge variant="destructive">ผิดปกติ</Badge>}
                            {(!d.healthStatus || d.healthStatus === "Unknown") && <span className="text-muted-foreground">-</span>}
                          </td>
                          <td className="py-1.5 pr-2 text-muted-foreground">{d.partitionStyle ?? "-"}</td>
                          <td className="py-1.5 pr-2 text-muted-foreground">{d.temperatureC != null ? `${d.temperatureC}°C` : "-"}</td>
                          <td className="py-1.5 pr-2 text-muted-foreground">{d.powerOnHours != null ? `${d.powerOnHours.toLocaleString()} ชม.` : "-"}</td>
                          <td className="py-1.5 font-mono text-muted-foreground">{d.serialNo ?? "-"}</td>
                        </tr>
                      ))}
                      {device.disks.length === 0 && <tr><td colSpan={10} className="py-4 text-center text-muted-foreground">ไม่มีข้อมูล</td></tr>}
                    </tbody>
                  </table>
                </div>
                {/* การ์ด (<sm) */}
                <div className="space-y-2 sm:hidden">
                  {device.disks.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">ไม่มีข้อมูล</p>
                  ) : (
                    device.disks.map((d) => (
                      <div key={d.id} className="space-y-1.5 rounded-xl border border-border p-3 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium">{d.model ?? "-"}</span>
                          {d.healthStatus === "Healthy" && <Badge variant="active">ปกติ</Badge>}
                          {d.healthStatus === "Warning" && <Badge variant="repair">เฝ้าระวัง</Badge>}
                          {d.healthStatus === "Unhealthy" && <Badge variant="destructive">ผิดปกติ</Badge>}
                        </div>
                        <p className="text-xs text-muted-foreground">{d.mediaType ?? "-"} · <Badge variant="outline">{d.interfaceType ?? "-"}</Badge> · {d.sizeGb ? `${d.sizeGb} GB` : "-"}</p>
                        <p className="text-xs text-muted-foreground">Firmware {d.firmware ?? "-"} · {d.partitionStyle ?? "-"}</p>
                        <p className="text-xs text-muted-foreground">{d.temperatureC != null ? `${d.temperatureC}°C` : "-"} · {d.powerOnHours != null ? `${d.powerOnHours.toLocaleString()} ชม.` : "-"}</p>
                        <p className="font-mono text-xs text-muted-foreground">{d.serialNo ?? "-"}</p>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Save className="h-4 w-4" /> พาร์ทิชัน</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {device.volumes.map((v) => {
                  const used = v.sizeGb && v.freeGb != null ? v.sizeGb - v.freeGb : null;
                  const pct = v.sizeGb && used != null ? Math.min(100, Math.round((used / v.sizeGb) * 100)) : 0;
                  const critical = pct >= 90;
                  return (
                    <div key={v.id} className="text-sm">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-medium">{v.driveLetter}</span>
                        <span className="text-xs text-muted-foreground">{used ?? "-"} / {v.sizeGb ?? "-"} GB · เหลือ {v.freeGb ?? "-"} GB · {v.fileSystem ?? "-"}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={critical ? "h-full rounded-full bg-destructive" : "h-full rounded-full bg-gradient-to-r from-primary to-violet"}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {device.volumes.length === 0 && <p className="text-sm text-muted-foreground">ไม่มีข้อมูล</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Usb className="h-4 w-4" /> อุปกรณ์ต่อพ่วง ({device.peripherals.length})</CardTitle></CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                {device.peripherals.map((p) => (
                  <div key={p.id} className="flex items-center justify-between border-b border-border/50 pb-1 last:border-0 last:pb-0">
                    <span className="flex items-center gap-1.5">
                      {p.kind === "printer" ? <Printer className="h-3.5 w-3.5 text-muted-foreground" /> : p.kind === "webcam" ? <Camera className="h-3.5 w-3.5 text-muted-foreground" /> : <Usb className="h-3.5 w-3.5 text-muted-foreground" />}
                      {p.name ?? "-"}
                    </span>
                    <span className="text-xs text-muted-foreground">{p.hardwareId ?? "-"}</span>
                  </div>
                ))}
                {device.peripherals.length === 0 && <p className="text-muted-foreground">ไม่มีข้อมูล</p>}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── ซอฟต์แวร์ ── */}
          <TabsContent value="software" className="space-y-4">
            <DeviceSoftwareTab software={device.software} patches={device.patches} />

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Zap className="h-4 w-4" /> โปรแกรม Auto-start ({device.autostarts.length})</CardTitle></CardHeader>
              <CardContent>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                      <tr className="text-left"><th className="py-1.5 pr-2">ชื่อ</th><th className="py-1.5 pr-2">คำสั่ง</th><th className="py-1.5">ตำแหน่ง</th></tr>
                    </thead>
                    <tbody>
                      {device.autostarts.map((a) => (
                        <tr key={a.id}>
                          <td className="py-1.5 pr-2 font-medium">{a.name ?? "-"}</td>
                          <td className="max-w-xs truncate py-1.5 pr-2 text-muted-foreground" title={a.command ?? undefined}>{a.command ?? "-"}</td>
                          <td className="py-1.5 text-muted-foreground">{a.location ?? "-"}</td>
                        </tr>
                      ))}
                      {device.autostarts.length === 0 && <tr><td colSpan={3} className="py-4 text-center text-muted-foreground">ไม่มีข้อมูล</td></tr>}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── ความปลอดภัย ── */}
          <TabsContent value="security" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><KeyRound className="h-4 w-4" /> License Windows</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex items-center justify-between"><span className="text-muted-foreground">สถานะ</span><GenuineBadge genuine={device.osGenuine} /></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Channel</span><span>{device.osLicenseChannel ?? "-"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Partial Key</span><span className="font-mono">{device.osPartialKey ?? "-"}</span></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><KeyRound className="h-4 w-4" /> License Office</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">รุ่น</span><span>{device.officeName ?? "-"}</span></div>
                  <div className="flex items-center justify-between"><span className="text-muted-foreground">สถานะ</span><GenuineBadge genuine={device.officeGenuine} /></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Channel</span><span>{device.officeChannel ?? "-"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Partial Key</span><span className="font-mono">{device.officePartialKey ?? "-"}</span></div>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Lock className="h-4 w-4" /> TPM / Secure Boot / BitLocker</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex items-center justify-between"><span className="text-muted-foreground">TPM</span><TriStateBadge value={device.tpmPresent} onLabel={device.tpmVersion ? `มี (${device.tpmVersion})` : "มี"} offLabel="ไม่มี" /></div>
                  <div className="flex items-center justify-between"><span className="text-muted-foreground">Secure Boot</span><TriStateBadge value={device.secureBootEnabled} onLabel="เปิด" offLabel="ปิด" /></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">BitLocker</span><span>{device.bitlockerStatus ?? "ไม่มีข้อมูล"}</span></div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><ShieldCheck className="h-4 w-4" /> Windows Defender / Firewall</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex items-center justify-between"><span className="text-muted-foreground">Defender</span><TriStateBadge value={device.defenderEnabled} onLabel="เปิด" offLabel="ปิด" /></div>
                  <div className="flex items-center justify-between"><span className="text-muted-foreground">Firewall</span><TriStateBadge value={device.firewallEnabled} onLabel="เปิด" offLabel="ปิด" /></div>
                  <p className="text-2xs text-muted-foreground">แสดงเป็นข้อมูลอย่างเดียว — เครื่องที่ใช้ EDR หลัก (Sangfor) มักปิด Defender เองโดยตั้งใจ ไม่ถือเป็นปัญหา</p>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><ShieldCheck className="h-4 w-4" /> Windows Security Center เห็น AV/EDR ตัวไหนบ้าง</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p>{device.securityCenterAvNames ?? "ไม่พบสินค้า AV/EDR ที่ลงทะเบียนกับ Windows Security Center"}</p>
                <p className="text-2xs text-muted-foreground">ถามตรงจาก root\SecurityCenter2 — เชื่อถือได้กว่าการเทียบชื่อซอฟต์แวร์กับ blacklist keyword เพียงอย่างเดียว</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Users className="h-4 w-4" /> Local Administrators ({device.localAdmins.length})</CardTitle></CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                {device.localAdmins.map((a) => (
                  <div key={a.id} className="flex justify-between">
                    <span>{a.name}</span>
                    <span className="text-xs text-muted-foreground">{a.source ?? "-"}</span>
                  </div>
                ))}
                {device.localAdmins.length === 0 && <p className="text-muted-foreground">ไม่มีข้อมูล</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-sm text-destructive"><ShieldAlert className="h-4 w-4" /> ข้อควรระวัง ({device.flags.length})</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {device.flags.map((f) => (
                  <div key={f.id} className="flex items-center justify-between rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm">
                    <span>{FLAG_KIND_LABEL[f.kind] ?? f.kind}{f.detail ? ` — ${f.detail}` : ""}</span>
                    <span className="text-xs text-muted-foreground">{formatDateTime(f.createdAt)}</span>
                  </div>
                ))}
                {device.flags.length === 0 && <p className="text-sm text-muted-foreground">ไม่พบข้อควรระวัง</p>}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── การเปลี่ยนแปลง ── */}
          <TabsContent value="changes">
            <Card>
              <CardHeader><CardTitle className="text-sm">ประวัติการเปลี่ยนแปลง (90 วันล่าสุด)</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {device.changes.map((c) => (
                  <div key={c.id} className="flex items-start justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                    <div className="flex items-start gap-2">
                      <Badge variant={SEVERITY_BADGE_VARIANT[c.severity]}>{SEVERITY_LABEL[c.severity]}</Badge>
                      <div>
                        <p className="font-medium">{CHANGE_KIND_LABEL[c.kind] ?? c.kind}</p>
                        <p className="text-xs text-muted-foreground">{c.detail}</p>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</span>
                  </div>
                ))}
                {device.changes.length === 0 && <p className="text-sm text-muted-foreground">ยังไม่มีการเปลี่ยนแปลงที่บันทึกไว้</p>}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
    </PageShell>
  );
}
