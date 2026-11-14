import { DeviceSerialForm } from "@/components/agent-computers/device-serial-form";
import { formatDate } from "@/lib/utils";
import { isVirtualPeripheral } from "@/lib/agent-computers/device-view.pure";
import type { AgentDeviceDetail } from "@/lib/agent-computers-query";
import "@/styles/nx-theme.css";
import "./nx-agent.css";
import { CPU_TEMP_WARN_C, SSD_WEAR_WARN_PCT } from "@/lib/agent-computers/thresholds.pure";

/** ป้ายสถานะแบต (Win32_Battery.BatteryStatus ที่ decode เป็น key แล้วตั้งแต่ฝั่ง agent) */
const BATTERY_STATUS_LABEL: Record<string, string> = {
  charging: "กำลังชาร์จ",
  full: "ชาร์จเต็มแล้ว",
  discharging: "ใช้งานจากแบต",
  low: "แบตเหลือน้อย",
  critical: "แบตวิกฤต",
  unknown: "สถานะการชาร์จไม่ทราบ",
};
const PERIPHERAL_KIND_LABEL: Record<string, string> = { printer: "เครื่องพิมพ์", webcam: "กล้อง / สแกนเนอร์", usb_storage: "USB" };

const gb = (mb: number | null | undefined) => (mb == null ? null : `${Number.isInteger(mb / 1024) ? mb / 1024 : (mb / 1024).toFixed(1)} GB`);
const wh = (mwh: number | null | undefined) => (mwh != null ? (mwh / 1000).toFixed(1) : null);
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

function Row({ k, children, mono }: { k: string; children: React.ReactNode; mono?: boolean }) {
  return <div className="nxag-kr"><span>{k}</span><span className={mono ? "m" : undefined}>{children}</span></div>;
}
/** ค่าที่ Agent อ่านไม่ได้ — บอกเป็นคำ ไม่ใช้ขีด */
const Unknown = ({ text = "ไม่มีข้อมูล" }: { text?: string }) => <span style={{ color: "var(--nx-muted)" }}>{text}</span>;

/** เนื้อหาแท็บ "ฮาร์ดแวร์" — ใช้ร่วมกันระหว่างหน้า /agent-computers/[deviceId] และแท็บ "ข้อมูลจาก Agent"
 * บนหน้าทะเบียนอุปกรณ์ ห้ามแก้แยกสองที่ · ธีม nx (แบบ docs/mockups/agent-device-nx-minimal.html)
 * `batteryMinPercent` = เกณฑ์เดียวกับการ์ดสุขภาพฮาร์ดแวร์ของหน้าภาพรวม (ไม่ส่ง = ไม่ติดป้ายต่ำกว่าเกณฑ์) */
export function AgentHardwarePanel({ device, canWrite, batteryMinPercent }: { device: AgentDeviceDetail; canWrite: boolean; batteryMinPercent?: number }) {
  const totalDiskGb = device.disks.reduce((sum, d) => sum + (d.sizeGb ?? 0), 0);
  const slotsTotal = Math.max(device.ramSlotsTotal ?? 0, device.ramModules.length);
  const emptySlots = Math.max(0, slotsTotal - device.ramModules.length);
  const realPeripherals = device.peripherals.filter((p) => !isVirtualPeripheral(p));
  const virtualPeripherals = device.peripherals.filter(isVirtualPeripheral);
  const batteryLow = batteryMinPercent != null && device.batteryHealthPercent != null && device.batteryHealthPercent < batteryMinPercent;

  return (
    <div className="nxag">
      <div className="nxag-secs">
        <section className="nx-card">
          <div className="nxag-ch"><h2>ตัวเครื่อง</h2><span>{device.manufacturer ?? ""}</span></div>
          <Row k="รุ่น">{device.model ?? <Unknown />}</Row>
          <Row k="ประเภท">{device.chassisType ?? <Unknown />}</Row>
          <Row k="Serial เครื่อง" mono={!!device.serialNo}>{device.serialNo ?? <Unknown text="BIOS ไม่ได้ตั้งค่าไว้" />}</Row>
          <Row k="Mainboard">{join(device.mainboardManufacturer, device.baseboard) || <Unknown />}</Row>
          <Row k="Serial Mainboard" mono={!!device.baseboardSerial}>{device.baseboardSerial ?? <Unknown text="BIOS ไม่ได้ตั้งค่าไว้" />}</Row>
          <Row k="BIOS">
            {join(device.biosManufacturer, device.biosVersion) || <Unknown />}
            {device.biosDate && <small>{formatDate(device.biosDate)}</small>}
          </Row>
          {device.chassisSerial && device.chassisSerial !== device.serialNo && <Row k="Serial ตัวเคส" mono>{device.chassisSerial}</Row>}
          {canWrite && <DeviceSerialForm deviceId={device.id} serialNo={device.serialNo} baseboardSerial={device.baseboardSerial} />}
        </section>

        <section className="nx-card">
          <div className="nxag-ch"><h2>CPU และการ์ดจอ</h2><span /></div>
          <Row k="CPU">{device.cpuModel ?? <Unknown />}</Row>
          <Row k="คอร์ / เธรด">
            {device.cpuCores ?? "?"} / {device.cpuThreads ?? "?"}
            <small>จำนวนคอร์อาจนับต่ำกว่าจริงบน CPU ที่มี P-core/E-core</small>
          </Row>
          <Row k="สัญญาณนาฬิกา">
            {join(
              device.cpuClockMhz ? `${device.cpuClockMhz.toLocaleString("en-US")} MHz` : null,
              device.cpuSocket ? `Socket ${device.cpuSocket}` : null,
              device.cpuL3CacheKb ? `แคช L3 ${(device.cpuL3CacheKb / 1024).toFixed(0)} MB` : null,
            ) || <Unknown />}
          </Row>
          {/* อ่านจาก LibreHardwareMonitorLib ตอน fullscan เท่านั้น - null บ่อยบนเครื่องที่ Secure Boot/HVCI หรือ EDR บล็อก driver ไม่ใช่บั๊ก */}
          <Row k="อุณหภูมิ CPU">
            {device.cpuTempC != null
              ? <span className={`nxag-tag ${device.cpuTempC >= CPU_TEMP_WARN_C ? "crit" : ""}`}>{device.cpuTempC}°C{device.cpuTempC >= CPU_TEMP_WARN_C ? " สูงเกินไป" : ""}</span>
              : <Unknown text="อ่านไม่ได้บนเครื่องนี้" />}
          </Row>
          {device.gpus.length > 0 ? device.gpus.map((g) => (
            <Row key={g.id} k={g.isPrimary ? "การ์ดจอ (ใช้งาน)" : "การ์ดจอ"}>
              {join(g.brand, g.name) || <Unknown />}
              <small>{join(g.vramMb ? `VRAM ${(g.vramMb / 1024).toFixed(1)} GB` : "VRAM ไม่ทราบ", g.driverVersion ? `driver ${g.driverVersion}` : null)}</small>
            </Row>
          )) : (
            <Row k="การ์ดจอ">{join(device.gpuBrand, device.gpuName) || <Unknown />}</Row>
          )}
          {device.monitors.length > 0 ? device.monitors.map((m) => (
            <Row key={m.id} k="จอ">
              {join(m.manufacturer, m.model) || <Unknown />}
              {m.serialNo && m.serialNo !== "0" && <small className="nxag-mono">{m.serialNo}</small>}
            </Row>
          )) : (
            <Row k="จอ"><Unknown text="ไม่มีข้อมูล (จออาจไม่รองรับ DDC/CI)" /></Row>
          )}
        </section>

        <section className="nx-card wide">
          <div className="nxag-ch">
            <h2>RAM{device.ramTotalMb != null ? ` · ${gb(device.ramTotalMb)}` : ""}</h2>
            <span>
              {slotsTotal > 0 ? `ใช้ ${device.ramModules.length} จาก ${slotsTotal} ช่อง${emptySlots > 0 ? ` · เพิ่มได้อีก ${emptySlots} แถว` : ""}` : ""}
              {device.ramUsedPercent != null ? `${slotsTotal > 0 ? " · " : ""}ใช้อยู่ ${device.ramUsedPercent}% ตอนสแกนล่าสุด` : ""}
            </span>
          </div>
          {slotsTotal === 0 ? (
            <p className="nxag-none" style={{ paddingInline: 0 }}>ไม่มีข้อมูลแถว RAM</p>
          ) : (
            <div className="nxag-slots">
              {device.ramModules.map((r) => (
                <div key={r.id} className="nxag-slot">
                  <small>{r.slot ?? "ช่อง RAM"}</small>
                  <b>{gb(r.capacityMb) ?? "ไม่ทราบขนาด"}</b>
                  <span>{join(r.manufacturer, r.speedMhz ? `${r.speedMhz} MHz` : null) || "ไม่ทราบยี่ห้อ"}</span>
                  {r.partNumber && <span className="nxag-mono">{r.partNumber}</span>}
                  {r.serialNo && <span className="nxag-mono">S/N {r.serialNo}</span>}
                </div>
              ))}
              {Array.from({ length: emptySlots }, (_, i) => (
                <div key={`empty-${i}`} className="nxag-slot empty"><small>ช่องที่ {device.ramModules.length + i + 1}</small><b>ว่าง</b><span>ใส่เพิ่มได้</span></div>
              ))}
            </div>
          )}
        </section>

        <section className="nx-card">
          <div className="nxag-ch"><h2>ดิสก์ · {device.disks.length} ลูก{totalDiskGb > 0 ? ` ${totalDiskGb.toLocaleString("en-US")} GB` : ""}</h2><span /></div>
          {device.disks.map((d) => (
            <div key={d.id}>
              <Row k={d.sizeGb ? `${d.sizeGb.toLocaleString("en-US")} GB` : "ดิสก์"}>
                {d.model ?? <Unknown text="ไม่ทราบรุ่น" />}
                <small>{join(d.mediaType, d.interfaceType, d.partitionStyle, d.firmware ? `firmware ${d.firmware}` : null)}</small>
              </Row>
              <Row k="สุขภาพ">
                {d.healthStatus === "Healthy" && <span className="nxag-tag">ปกติ</span>}
                {d.healthStatus === "Warning" && <span className="nxag-tag warn">เฝ้าระวัง</span>}
                {d.healthStatus === "Unhealthy" && <span className="nxag-tag crit">ผิดปกติ</span>}
                {(!d.healthStatus || d.healthStatus === "Unknown") && <span className="nxag-tag mute">ไม่ทราบ</span>}
                <small>
                  {join(
                    d.temperatureC != null ? `${d.temperatureC}°C` : null,
                    d.powerOnHours != null ? `ใช้งาน ${d.powerOnHours.toLocaleString("en-US")} ชม.` : null,
                    // Wear = % อายุการเขียนของ SSD ที่ใช้ไปแล้ว (NVMe บางรุ่นเท่านั้น)
                    d.wearLevelPercent != null ? `สึกหรอ ${d.wearLevelPercent}%${d.wearLevelPercent >= SSD_WEAR_WARN_PCT ? " (สูง)" : ""}` : null,
                  ) || "อุณหภูมิและชั่วโมงใช้งานอ่านไม่ได้"}
                </small>
              </Row>
              {d.serialNo && <Row k="Serial" mono>{d.serialNo}</Row>}
            </div>
          ))}
          {device.disks.length === 0 && <p className="nxag-none" style={{ paddingInline: 0 }}>ไม่มีข้อมูลดิสก์</p>}
          {device.volumes.map((v) => {
            const used = v.sizeGb && v.freeGb != null ? v.sizeGb - v.freeGb : null;
            const pct = v.sizeGb && used != null ? Math.min(100, Math.round((used / v.sizeGb) * 100)) : 0;
            return (
              <div key={v.id} className="nxag-vol">
                <p>
                  <b style={{ fontWeight: 500 }}>{v.driveLetter}</b>
                  <span style={pct >= 90 ? { color: "var(--nx-crit)" } : undefined}>
                    {used != null ? `ใช้ ${used.toLocaleString("en-US")} จาก ${v.sizeGb?.toLocaleString("en-US")} GB · ว่าง ${v.freeGb?.toLocaleString("en-US")} GB` : "ไม่ทราบขนาด"}
                    {v.fileSystem ? ` · ${v.fileSystem}` : ""}{pct >= 90 ? " · ใกล้เต็ม" : ""}
                  </span>
                </p>
                <span className={`nxag-meter${pct >= 90 ? " bad" : ""}`} role="img" aria-label={`ใช้ไปแล้ว ${pct}%`}>
                  <i style={{ width: `${pct}%`, background: pct >= 90 ? "var(--nx-crit)" : undefined }} />
                </span>
              </div>
            );
          })}
        </section>

        {device.batteryPresent && (
          <section className="nx-card">
            <div className="nxag-ch"><h2>แบตเตอรี่</h2><span>{BATTERY_STATUS_LABEL[device.batteryStatus ?? "unknown"] ?? BATTERY_STATUS_LABEL.unknown}</span></div>
            <Row k="สุขภาพ">
              {device.batteryHealthPercent != null
                ? <span className={`nxag-tag ${batteryLow ? "crit" : ""}`}>{device.batteryHealthPercent}%{batteryLow ? ` ต่ำกว่าเกณฑ์ ${batteryMinPercent}%` : ""}</span>
                : <Unknown text="เฟิร์มแวร์ไม่รายงานค่า" />}
              <small>ความจุที่เก็บได้เทียบกับตอนออกจากโรงงาน ไม่ใช่ประจุที่เหลือ</small>
            </Row>
            <Row k="ประจุตอนสแกน">{device.batteryChargePercent != null ? `${device.batteryChargePercent}%` : <Unknown />}</Row>
            <Row k="ความจุ">
              {wh(device.batteryFullChargeCapacityMwh) && wh(device.batteryDesignCapacityMwh)
                ? `${wh(device.batteryFullChargeCapacityMwh)} จาก ${wh(device.batteryDesignCapacityMwh)} Wh ที่ออกแบบไว้`
                : <Unknown />}
            </Row>
            <Row k="รอบชาร์จ">{device.batteryCycleCount != null ? `${device.batteryCycleCount.toLocaleString("en-US")} รอบ` : <Unknown />}</Row>
            {device.batteryChemistry && device.batteryChemistry !== "Unknown" && <Row k="ชนิดแบต">{device.batteryChemistry}</Row>}
          </section>
        )}

        <section className="nx-card">
          <div className="nxag-ch"><h2>เครือข่าย{device.networkAdapters.length > 0 ? ` · ${device.networkAdapters.length} adapter` : ""}</h2><span /></div>
          {device.networkAdapters.length > 0 ? device.networkAdapters.map((n) => (
            <div key={n.id}>
              <Row k={n.adapterType ?? "Adapter"}>
                {n.name ?? <Unknown />}
                <small>
                  {join(n.isPrimary ? "ใช้งานหลัก" : null, n.linkSpeedMbps ? `${n.linkSpeedMbps.toLocaleString("en-US")} Mbps` : null, n.dhcpEnabled == null ? null : n.dhcpEnabled ? "DHCP" : "Static IP")}
                </small>
              </Row>
              <Row k="IP · MAC" mono>{join(n.ipAddress, n.macAddress) || <Unknown />}</Row>
            </div>
          )) : (
            <>
              <Row k="IP" mono={!!device.ipAddress}>{device.ipAddress ?? <Unknown />}</Row>
              <Row k="MAC" mono={!!device.macAddress}>{device.macAddress ?? <Unknown />}</Row>
              <Row k="การเชื่อมต่อ">{join(device.netSpeedMbps ? `${device.netSpeedMbps} Mbps` : null, device.dhcpEnabled == null ? null : device.dhcpEnabled ? "DHCP" : "Static IP") || <Unknown />}</Row>
            </>
          )}
        </section>

        <section className="nx-card">
          <div className="nxag-ch">
            <h2>อุปกรณ์ต่อพ่วง · {device.peripherals.length}</h2>
            <span>{virtualPeripherals.length > 0 ? `ต่ออยู่จริง ${realPeripherals.length} · เครื่องพิมพ์เสมือน ${virtualPeripherals.length}` : ""}</span>
          </div>
          {realPeripherals.map((p) => (
            <Row key={p.id} k={PERIPHERAL_KIND_LABEL[p.kind] ?? "อุปกรณ์"}>{p.name ?? <Unknown />}{p.hardwareId && <small className="nxag-mono">{p.hardwareId}</small>}</Row>
          ))}
          {device.peripherals.length === 0 && <p className="nxag-none" style={{ paddingInline: 0 }}>ไม่มีข้อมูลอุปกรณ์ต่อพ่วง</p>}
          {virtualPeripherals.length > 0 && (
            <details className="nxag-fold">
              <summary className="nxag-btn">เครื่องพิมพ์เสมือน {virtualPeripherals.length} รายการ</summary>
              {virtualPeripherals.map((p) => <Row key={p.id} k="เครื่องพิมพ์เสมือน">{p.name ?? <Unknown />}</Row>)}
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
