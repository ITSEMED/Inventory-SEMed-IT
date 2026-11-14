import Link from "@/components/ui/link";
import type { AgentDeviceDetail } from "@/lib/agent-computers-query";
import { FLAG_KIND_LABEL } from "@/lib/agent-computers/labels";
import { formatDateTime } from "@/lib/utils";
import "@/styles/nx-theme.css";
import "./nx-agent.css";

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="nxag-kr"><span>{k}</span><span>{children}</span></div>;
}

/** true/false/null (อ่านไม่ได้ เช่น legacy BIOS ไม่มี Secure Boot, Windows Home ไม่มี BitLocker module) */
function Tri({ value, on, off }: { value: boolean | null; on: string; off: string }) {
  if (value === true) return <span className="nxag-tag">{on}</span>;
  if (value === false) return <span className="nxag-tag crit">{off}</span>;
  return <span className="nxag-tag mute">ไม่มีข้อมูล</span>;
}

/** เนื้อหาแท็บ "ความปลอดภัย" — ใช้ร่วมกันระหว่างหน้า /agent-computers/[deviceId] และแท็บ "ข้อมูลจาก Agent"
 * บนหน้าทะเบียนอุปกรณ์ ห้ามแก้แยกสองที่ · ธีม nx (แบบ docs/mockups/agent-device-nx-minimal.html)
 * `showFlags`: หน้ารายละเอียดเครื่องรวมข้อที่ต้องจัดการไว้บนสุดด้วย deviceTodo แล้วจึงส่ง false · หน้าทะเบียนอุปกรณ์ยังแสดงการ์ด "ข้อควรระวัง" ที่นี่ */
export function AgentSecurityPanel({ device, showFlags = true }: { device: AgentDeviceDetail; showFlags?: boolean }) {
  // Windows Security Center เห็น AV/EDR ตัวหนึ่งลงทะเบียนอยู่ แต่ไม่ตรงกับ keyword ที่ตั้งไว้ใน
  // ตาราง EdrProductName เลยสักตัว — เคยเกิดจริงกับ "Athena EPP Agent" ที่ไม่มี keyword ให้จับ
  // (แก้ข้อมูลแล้วที่ /agent-computers/settings แต่เก็บสัญญาณเตือนนี้ไว้กันเคสถัดไปที่ยังไม่มี keyword)
  const showEdrMismatchWarning = !device.edrInstalled && !!device.securityCenterAvNames;

  return (
    <div className="nxag">
      <div className="nxag-secs">
        <section className="nx-card">
          <div className="nxag-ch"><h2>โปรแกรมป้องกัน</h2><span /></div>
          <Row k="EDR ที่ระบบรู้จัก">
            {device.edrInstalled ? <span className="nxag-tag">{device.edrProductName ?? "ติดตั้งแล้ว"}</span> : <span className="nxag-tag crit">ไม่พบ</span>}
          </Row>
          <Row k="Windows Security Center เห็น">
            {device.securityCenterAvNames ?? "ไม่พบ AV/EDR ที่ลงทะเบียนไว้"}
            <small>ถามตรงจาก Windows เชื่อถือได้กว่าการเทียบชื่อโปรแกรม</small>
          </Row>
          <Row k="Windows Defender">
            <Tri value={device.defenderEnabled} on={device.defenderUpToDate === false ? "เปิด · ฐานข้อมูลไม่ล่าสุด" : "เปิด"} off="ปิด" />
          </Row>
          <Row k="Firewall"><Tri value={device.firewallEnabled} on="เปิด" off="ปิด" /></Row>
          {device.edrInstalled && (device.defenderEnabled === false || device.firewallEnabled === false) && (
            <p className="nx-note">เครื่องที่ใช้ EDR หลักมักปิด Defender เอง ไม่ใช่ความผิดปกติ</p>
          )}
          {showEdrMismatchWarning && (
            <p className="nxag-banner" role="status">
              <span>
                Windows เห็นโปรแกรมนี้ลงทะเบียนเป็น AV/EDR แต่ยังไม่ตรงกับรายชื่อ EDR ที่ระบบรู้จัก ถ้าตัวนี้คือ EDR ขององค์กร ให้เพิ่มชื่อที่{" "}
                <Link href="/agent-computers/settings" style={{ textDecoration: "underline" }}>แท็บตั้งค่า</Link> ไม่เช่นนั้นเครื่องนี้จะถูกนับว่าไม่มี EDR ทั้งที่ติดตั้งจริง
              </span>
            </p>
          )}
        </section>

        <section className="nx-card">
          <div className="nxag-ch"><h2>ลิขสิทธิ์</h2><span /></div>
          <Row k="Windows">
            <Tri value={device.osGenuine} on="แท้" off="ไม่แท้" />
            <small>{[device.osLicenseChannel, device.osPartialKey ? `คีย์ลงท้าย ${device.osPartialKey}` : null].filter(Boolean).join(" · ") || "ไม่มีข้อมูลช่องทางและคีย์"}</small>
          </Row>
          <Row k="Office">
            <Tri value={device.officeGenuine} on="แท้" off="ไม่แท้" />
            <small>{[device.officeName, device.officeChannel, device.officePartialKey ? `คีย์ลงท้าย ${device.officePartialKey}` : null].filter(Boolean).join(" · ") || "ไม่พบ Office หรืออ่านสถานะไม่ได้"}</small>
          </Row>
        </section>

        <section className="nx-card">
          <div className="nxag-ch"><h2>การป้องกันระดับเครื่อง</h2><span /></div>
          <Row k="TPM"><Tri value={device.tpmPresent} on={device.tpmVersion ? `มี · รุ่น ${device.tpmVersion.split(",")[0]}` : "มี"} off="ไม่มี" /></Row>
          <Row k="Secure Boot"><Tri value={device.secureBootEnabled} on="เปิด" off="ปิด" /></Row>
          <Row k="BitLocker">{device.bitlockerStatus ?? <span className="nxag-tag mute">ไม่มีข้อมูล</span>}</Row>
        </section>

        <section className="nx-card">
          <div className="nxag-ch"><h2>ผู้ดูแลเครื่อง (Local Administrators) · {device.localAdmins.length}</h2><span /></div>
          {device.localAdmins.map((a) => <Row key={a.id} k={a.source ?? "บัญชี"}>{a.name}</Row>)}
          {device.localAdmins.length === 0 && <p className="nxag-none" style={{ paddingInline: 0 }}>ไม่มีข้อมูล</p>}
        </section>

        {showFlags && device.flags.length > 0 && (
          <section className="nx-card wide">
            <div className="nxag-ch"><h2>ข้อควรระวัง · {device.flags.length}</h2><span /></div>
            {device.flags.map((f) => (
              <div key={f.id} className="nxag-ir">
                <i />
                <b>{FLAG_KIND_LABEL[f.kind] ?? f.kind}</b>
                <span>{f.detail ? `${f.detail} · ` : ""}พบเมื่อ {formatDateTime(f.createdAt)}</span>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
