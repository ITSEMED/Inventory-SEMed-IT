import { KeyRound, ShieldCheck, ShieldAlert, Lock, Users } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { GenuineBadge, TriStateBadge } from "@/components/agent-computers/agent-device-badges";
import { formatDateTime } from "@/lib/utils";
import { FLAG_KIND_LABEL } from "@/lib/agent-computers/labels";
import type { AgentDeviceDetail } from "@/lib/agent-computers-query";

/** เนื้อหาแท็บ "ความปลอดภัย" — ใช้ร่วมกันระหว่างหน้า /agent-computers/[deviceId] และแท็บ "ข้อมูลจาก Agent"
 * บนหน้าทะเบียนอุปกรณ์ ห้ามแก้แยกสองที่ */
export function AgentSecurityPanel({ device }: { device: AgentDeviceDetail }) {
  // Windows Security Center เห็น AV/EDR ตัวหนึ่งลงทะเบียนอยู่ แต่ไม่ตรงกับ keyword ที่ตั้งไว้ใน
  // ตาราง EdrProductName เลยสักตัว — เคยเกิดจริงกับ "Athena EPP Agent" ที่ไม่มี keyword ให้จับ
  // (แก้ข้อมูลแล้วที่ /agent-computers/settings แต่เก็บสัญญาณเตือนนี้ไว้กันเคสถัดไปที่ยังไม่มีใครมาแก้)
  const showEdrMismatchWarning = !device.edrInstalled && !!device.securityCenterAvNames;

  return (
    <div className="space-y-4">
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
        <CardContent className="space-y-2 text-sm">
          <p>{device.securityCenterAvNames ?? "ไม่พบสินค้า AV/EDR ที่ลงทะเบียนกับ Windows Security Center"}</p>
          <p className="text-2xs text-muted-foreground">ถามตรงจาก root\SecurityCenter2 — เชื่อถือได้กว่าการเทียบชื่อซอฟต์แวร์กับ blacklist keyword เพียงอย่างเดียว</p>
          {showEdrMismatchWarning && (
            <div className="rounded-lg border border-warm/30 bg-warm/10 px-3 py-2 text-xs text-warm">
              Windows เห็นโปรแกรมนี้ลงทะเบียนเป็น AV/EDR แต่ยังไม่ตรงกับรายชื่อ EDR ที่ระบบรู้จักสักตัว —
              อาจต้องเพิ่ม keyword ที่ /agent-computers/settings ไม่งั้นเครื่องนี้จะติดแจ้งเตือน &ldquo;ไม่มี EDR&rdquo;
              ทั้งที่ติดตั้งจริง
            </div>
          )}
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
    </div>
  );
}
