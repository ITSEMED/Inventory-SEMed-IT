import {
  Cpu, HardDrive, MemoryStick, MonitorPlay, CircuitBoard,
  Monitor, BatteryMedium, Wifi, Save, Usb, Printer, Camera,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { gb, SerialValue } from "@/components/agent-computers/agent-device-badges";
import { DeviceSerialForm } from "@/components/agent-computers/device-serial-form";
import { formatDateTime } from "@/lib/utils";
import type { AgentDeviceDetail } from "@/lib/agent-computers-query";

/** หลอด % ใช้ร่วมกันทั้งไฟล์ (RAM/CPU/แบตเตอรี่/พาร์ทิชัน) — เกณฑ์ "วิกฤต" กลับทิศกันได้ตามชนิดค่า
 *  (ใช้เยอะ = แย่ สำหรับ RAM/CPU/ดิสก์ · ใช้เยอะ = ปกติ สำหรับสุขภาพแบตเตอรี่ที่ยิ่งต่ำยิ่งแย่ ·
 *  "never" = ไม่มีเกณฑ์วิกฤต ใช้กับ % ชาร์จปัจจุบันที่เหลือน้อยเป็นเรื่องปกติของการใช้งานจริง
 *  ไม่ใช่สัญญาณว่าแบตเสื่อม — สถานะ "วิกฤต"/"เหลือน้อย" มีป้าย badge แยกบอกอยู่แล้วในการ์ดแบตเตอรี่) */
function UsageBar({ pct, criticalWhen = "high" }: { pct: number; criticalWhen?: "high" | "low" | "never" }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const critical = criticalWhen === "high" ? clamped >= 90 : criticalWhen === "low" ? clamped <= 50 : false;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={critical ? "h-full rounded-full bg-destructive" : "h-full rounded-full bg-gradient-to-r from-primary to-violet"}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

/** ป้ายสถานะแบต (Win32_Battery.BatteryStatus ที่ decode เป็น key แล้วตั้งแต่ฝั่ง agent) */
const BATTERY_STATUS_META: Record<string, { label: string; variant: "active" | "secondary" | "repair" | "destructive" | "outline" }> = {
  charging: { label: "กำลังชาร์จ", variant: "active" },
  full: { label: "ชาร์จเต็มแล้ว", variant: "active" },
  discharging: { label: "ใช้งานจากแบต", variant: "secondary" },
  low: { label: "แบตเหลือน้อย", variant: "repair" },
  critical: { label: "แบตวิกฤต", variant: "destructive" },
  unknown: { label: "ไม่ทราบสถานะ", variant: "outline" },
};

function mwhToWh(mwh: number | null | undefined): string | null {
  return mwh != null ? (mwh / 1000).toFixed(1) : null;
}

/** เนื้อหาแท็บ "ฮาร์ดแวร์" — ใช้ร่วมกันระหว่างหน้า /agent-computers/[deviceId] และแท็บ "ข้อมูลจาก Agent"
 * บนหน้าทะเบียนอุปกรณ์ ห้ามแก้แยกสองที่ */
export function AgentHardwarePanel({ device, canWrite }: { device: AgentDeviceDetail; canWrite: boolean }) {
  const totalDiskGb = device.disks.reduce((sum, d) => sum + (d.sizeGb ?? 0), 0);

  return (
    <div className="space-y-4">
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

      {device.batteryPresent && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2"><BatteryMedium className="h-4 w-4" /> แบตเตอรี่</span>
              {device.batteryStatus && (
                <Badge variant={(BATTERY_STATUS_META[device.batteryStatus] ?? BATTERY_STATUS_META.unknown).variant}>
                  {(BATTERY_STATUS_META[device.batteryStatus] ?? BATTERY_STATUS_META.unknown).label}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="flex justify-between"><span className="text-muted-foreground">สุขภาพแบตเตอรี่</span><span>{device.batteryHealthPercent != null ? `${device.batteryHealthPercent}%` : "ไม่มีข้อมูล"}</span></div>
                {device.batteryHealthPercent != null && <UsageBar pct={device.batteryHealthPercent} criticalWhen="low" />}
              </div>
              <div className="space-y-1">
                <div className="flex justify-between"><span className="text-muted-foreground">ระดับแบตปัจจุบัน</span><span>{device.batteryChargePercent != null ? `${device.batteryChargePercent}%` : "ไม่มีข้อมูล"}</span></div>
                {device.batteryChargePercent != null && <UsageBar pct={device.batteryChargePercent} criticalWhen="never" />}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border/50 pt-3 sm:grid-cols-4">
              <div><p className="text-xs text-muted-foreground">รอบชาร์จ (Cycle Count)</p><p>{device.batteryCycleCount ?? "-"}</p></div>
              <div><p className="text-xs text-muted-foreground">ความจุออกแบบ</p><p>{mwhToWh(device.batteryDesignCapacityMwh) ? `${mwhToWh(device.batteryDesignCapacityMwh)} Wh` : "-"}</p></div>
              <div><p className="text-xs text-muted-foreground">ความจุปัจจุบัน (เต็ม)</p><p>{mwhToWh(device.batteryFullChargeCapacityMwh) ? `${mwhToWh(device.batteryFullChargeCapacityMwh)} Wh` : "-"}</p></div>
              <div><p className="text-xs text-muted-foreground">ชนิดแบต</p><p>{device.batteryChemistry ?? "-"}</p></div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Cpu className="h-4 w-4" /> CPU / GPU</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">CPU</span><span>{device.cpuModel ?? "-"}</span></div>
            {/* อ่านจาก LibreHardwareMonitorLib ตอน fullscan เท่านั้น - null บ่อยบนเครื่องที่ Secure
                Boot/HVCI บล็อก kernel driver หรือ EDR บล็อกการโหลด driver ไม่ใช่บั๊ก */}
            {device.cpuTempC != null && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">อุณหภูมิ CPU</span>
                <span className={device.cpuTempC >= 85 ? "text-destructive" : ""}>{device.cpuTempC}°C</span>
              </div>
            )}
            {device.cpuUsedPercent != null && (
              <div className="space-y-1">
                <div className="flex justify-between"><span className="text-muted-foreground">กำลังใช้งานตอนนี้</span><span className="tabular-nums">{device.cpuUsedPercent}%</span></div>
                <UsageBar pct={device.cpuUsedPercent} />
              </div>
            )}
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
        <CardContent className="space-y-4">
          {device.ramUsedPercent != null && (
            <div className="space-y-1">
              <div className="flex justify-between text-sm"><span className="text-muted-foreground">กำลังใช้งานตอนนี้</span><span className="tabular-nums">{device.ramUsedPercent}%</span></div>
              <UsageBar pct={device.ramUsedPercent} />
            </div>
          )}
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
                      <div className="flex flex-wrap items-center gap-1">
                        {d.healthStatus === "Healthy" && <Badge variant="active">ปกติ</Badge>}
                        {d.healthStatus === "Warning" && <Badge variant="repair">เฝ้าระวัง</Badge>}
                        {d.healthStatus === "Unhealthy" && <Badge variant="destructive">ผิดปกติ</Badge>}
                        {(!d.healthStatus || d.healthStatus === "Unknown") && <span className="text-muted-foreground">-</span>}
                        {/* Wear = % อายุการเขียนของ SSD ที่ใช้ไปแล้ว (NVMe บางรุ่นเท่านั้น) - ไม่มีตัวเลข % แบบนี้
                            สำหรับ HDD จานหมุน เพราะ Windows ไม่มี metric มาตรฐานที่คำนวณเป็น % ให้ */}
                        {d.wearLevelPercent != null && (
                          <span className={d.wearLevelPercent >= 80 ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                            สึกหรอ {d.wearLevelPercent}%
                          </span>
                        )}
                      </div>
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
                    {d.wearLevelPercent != null && (
                      <span className={d.wearLevelPercent >= 80 ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                        สึกหรอ {d.wearLevelPercent}%
                      </span>
                    )}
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
    </div>
  );
}
