import { notFound } from "next/navigation";
import {
  Cpu, LayoutGrid, History, PackageCheck, ShieldCheck,
  Zap, RefreshCw, UserCircle,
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
import { CHANGE_KIND_LABEL, SEVERITY_LABEL, SEVERITY_BADGE_VARIANT } from "@/lib/agent-computers/labels";
import { gb, GenuineBadge } from "@/components/agent-computers/agent-device-badges";
import { AgentHardwarePanel } from "@/components/agent-computers/agent-hardware-panel";
import { AgentSecurityPanel } from "@/components/agent-computers/agent-security-panel";
import { DeviceSoftwareTab } from "@/components/agent-computers/device-software-tab";
import { DeviceAssetLink } from "@/components/agent-computers/device-asset-link";
import { DeleteDeviceButton } from "@/components/agent-computers/delete-device-button";
import { ResetDeviceSecretButton } from "@/components/agent-computers/reset-device-secret-button";
import { RequestFullScanButton } from "@/components/agent-computers/request-full-scan-button";
import { getLinkSuggestions } from "@/lib/agent-computers/asset-link";
import { prisma } from "@/lib/prisma";

export default async function AgentDeviceDetailPage({ params }: { params: Promise<{ deviceId: string }> }) {
  const { deviceId } = await params;
  const id = Number(deviceId);
  if (!Number.isInteger(id)) notFound();

  // hasCap ไม่ขึ้นกับผล getAgentDevice เลย (เช็คสิทธิ์ผู้ใช้ปัจจุบัน ไม่เกี่ยวกับเครื่องที่ดู) แต่เดิม
  // รอ getAgentDevice (query หนักสุดของหน้านี้ — ดึง disk/gpu/monitor/software/patch ทั้งหมด) ให้เสร็จก่อน
  // ยิงคู่ขนานกับ requireCap แทน
  const [, device, canWrite] = await Promise.all([
    requireCap("agent:view"),
    getAgentDevice(id),
    hasCap("agent:update"),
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <BackButton fallback="/agent-computers/devices" label="กลับไปรายการเครื่อง" />
          {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <RequestFullScanButton deviceId={device.id} />
              <ResetDeviceSecretButton deviceId={device.id} hostname={device.hostname} />
              <DeleteDeviceButton deviceId={device.id} hostname={device.hostname} />
            </div>
          )}
        </div>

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
          <TabsContent value="hardware">
            <AgentHardwarePanel device={device} canWrite={canWrite} />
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
          <TabsContent value="security">
            <AgentSecurityPanel device={device} />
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
