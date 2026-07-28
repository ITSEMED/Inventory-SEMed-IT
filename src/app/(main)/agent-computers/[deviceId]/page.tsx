import { notFound } from "next/navigation";
import { Cpu, HardDrive, MemoryStick, ShieldAlert, KeyRound } from "lucide-react";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireAuth } from "@/lib/actions/_session";
import { getAgentDevice } from "@/lib/agent-computers-query";
import { formatDateTime } from "@/lib/utils";

const FLAG_LABEL: Record<string, string> = {
  blacklisted_software: "พบซอฟต์แวร์ต้องสงสัย",
  edr_missing: "ไม่มี EDR ติดตั้ง",
};

export default async function AgentDeviceDetailPage({ params }: { params: Promise<{ deviceId: string }> }) {
  await requireAuth();
  const { deviceId } = await params;
  const id = Number(deviceId);
  if (!Number.isInteger(id)) notFound();

  const device = await getAgentDevice(id);
  if (!device) notFound();

  return (
    <div className="flex flex-col">
      <TopBar title={device.hostname} subtitle={device.deviceUid} />
      <div className="flex-1 space-y-4 p-6">
        <BackButton fallback="/agent-computers" label="กลับไปรายการเครื่อง" />

        <div className="flex flex-wrap items-center gap-2">
          {device.online ? <Badge variant="active">ออนไลน์</Badge> : <Badge variant="retired">ออฟไลน์</Badge>}
          <Badge variant="secondary">Heartbeat ล่าสุด: {formatDateTime(device.lastHeartbeatAt)}</Badge>
          <Badge variant="secondary">สแกนล่าสุด: {formatDateTime(device.lastFullScanAt)}</Badge>
          {device.ipAddress && <Badge variant="outline">{device.ipAddress}</Badge>}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm"><Cpu className="h-4 w-4" /> ฮาร์ดแวร์</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">CPU</span><span>{device.cpuModel ?? "-"}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">RAM รวม</span><span>{device.ramTotalMb ? `${(device.ramTotalMb / 1024).toFixed(1)} GB` : "-"}</span></div>

              {device.ramModules.length > 0 && (
                <div className="pt-2">
                  <p className="mb-1 flex items-center gap-1 text-xs text-muted-foreground"><MemoryStick className="h-3.5 w-3.5" /> RAM แต่ละ slot</p>
                  <div className="space-y-1">
                    {device.ramModules.map((r) => (
                      <div key={r.id} className="flex justify-between rounded-lg bg-muted/40 px-2 py-1 text-xs">
                        <span>{r.slot ?? "-"} · {r.manufacturer ?? "-"}</span>
                        <span>{r.capacityMb ? `${(r.capacityMb / 1024).toFixed(0)} GB` : "-"} @ {r.speedMhz ?? "-"} MHz</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {device.disks.length > 0 && (
                <div className="pt-2">
                  <p className="mb-1 flex items-center gap-1 text-xs text-muted-foreground"><HardDrive className="h-3.5 w-3.5" /> Disk</p>
                  <div className="space-y-1">
                    {device.disks.map((d) => (
                      <div key={d.id} className="flex justify-between rounded-lg bg-muted/40 px-2 py-1 text-xs">
                        <span>{d.model ?? "-"}</span>
                        <span>{d.sizeGb ? `${d.sizeGb} GB` : "-"} · {d.mediaType ?? "-"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm"><KeyRound className="h-4 w-4" /> OS / License / EDR</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">OS</span><span>{device.osName ?? "-"} {device.osBuild ? `(build ${device.osBuild})` : ""}</span></div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Genuine</span>
                {device.osGenuine === true && <Badge variant="active">แท้</Badge>}
                {device.osGenuine === false && <Badge variant="destructive">ไม่แท้</Badge>}
                {device.osGenuine == null && <span>-</span>}
              </div>
              <div className="flex justify-between"><span className="text-muted-foreground">License Channel</span><span>{device.osLicenseChannel ?? "-"}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Partial Key</span><span className="font-mono">{device.osPartialKey ?? "-"}</span></div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">EDR</span>
                {device.edrInstalled ? <Badge variant="active">{device.edrProductName ?? "ติดตั้งแล้ว"}</Badge> : <Badge variant="destructive">ไม่มี</Badge>}
              </div>
            </CardContent>
          </Card>
        </div>

        {device.flags.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm text-destructive"><ShieldAlert className="h-4 w-4" /> ข้อควรระวัง ({device.flags.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {device.flags.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm">
                  <span>{FLAG_LABEL[f.kind] ?? f.kind}{f.detail ? ` — ${f.detail}` : ""}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(f.createdAt)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">ซอฟต์แวร์ที่ติดตั้ง ({device.software.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-[28rem] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                  <tr className="text-left">
                    <th className="py-1.5 pr-2">ชื่อ</th>
                    <th className="py-1.5 pr-2">เวอร์ชัน</th>
                    <th className="py-1.5 pr-2">ผู้พัฒนา</th>
                    <th className="py-1.5">วันที่ติดตั้ง</th>
                  </tr>
                </thead>
                <tbody>
                  {device.software.map((s) => (
                    <tr key={s.id} className={s.isBlacklisted ? "bg-destructive/5" : ""}>
                      <td className="py-1.5 pr-2">
                        <span title={s.isBlacklisted ? `ตรงกับคำต้องสงสัย: ${s.matchedTerm}` : undefined}>{s.name}</span>
                        {s.isBlacklisted && <Badge variant="destructive" className="ml-1.5">ต้องสงสัย</Badge>}
                      </td>
                      <td className="py-1.5 pr-2 text-muted-foreground">{s.version ?? "-"}</td>
                      <td className="py-1.5 pr-2 text-muted-foreground">{s.publisher ?? "-"}</td>
                      <td className="py-1.5 text-muted-foreground">{s.installDate ?? "-"}</td>
                    </tr>
                  ))}
                  {device.software.length === 0 && (
                    <tr><td colSpan={4} className="py-4 text-center text-muted-foreground">ยังไม่มีข้อมูลซอฟต์แวร์ — รอ full scan ครั้งแรก</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
