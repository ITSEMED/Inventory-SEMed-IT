export const dynamic = "force-dynamic";
import { Download } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { getAgentDevices } from "@/lib/agent-computers-query";
import { AgentDeviceListTable } from "@/components/agent-computers/agent-device-list-table";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { RequestFullScanAllButton } from "@/components/agent-computers/request-full-scan-all-button";

export default async function AgentComputersDevicesPage() {
  const [, rows, canWrite] = await Promise.all([
    requireCap("agent:view"),
    getAgentDevices(),
    hasCap("agent:update"),
  ]);
  const online = rows.filter((r) => r.online).length;

  return (
    <PageShell subnav={<AgentSubnav />} title="รายการเครื่อง" subtitle={`Agent Computers · ทั้งหมด ${rows.length} เครื่อง · ออนไลน์ ${online} เครื่อง`}>
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>
          Agent เวอร์ชันล่าสุด: <code className="rounded bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">{AGENT_CURRENT_VERSION}</code> —
          แตกไฟล์ .zip ที่ดาวน์โหลดแล้วดับเบิลคลิก <code className="rounded bg-muted px-1">install.bat</code> —
          จะขอสิทธิ์ Administrator (UAC) แล้วติดตั้งให้อัตโนมัติ. ก่อนรันต้องเพิ่ม Sangfor AV exclusion
          ให้ไฟล์ทั้งสองก่อน (WMI query + สร้าง Scheduled Task + ยิง HTTPS ออก อาจถูก EDR ดักจับพฤติกรรม)
          <br />เครื่องที่ลงแล้วจะอัปเดตตัวเองอัตโนมัติทุก heartbeat ไม่ต้องดาวน์โหลดใหม่ — เช็คเวอร์ชันที่ลงอยู่จริง
          ได้จากหน้ารายละเอียดเครื่องแต่ละเครื่อง หรือเปิดไฟล์ <code className="rounded bg-muted px-1">C:\ProgramData\AgentComputers\version.txt</code> บนเครื่องนั้นโดยตรง
        </p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- นี่คือลิงก์ไปโหลดไฟล์ .zip
            จาก route handler ไม่ใช่หน้าเว็บ ต้องเป็น <a> จริงให้เบราว์เซอร์เปิดกล่อง "บันทึกเป็น" ปกติ
            ถ้าเปลี่ยนเป็น <Link> จะกลายเป็น client-side navigation ไปหน้าที่ไม่มีจริงแทน */}
        <a
          href="/agent-computers/download"
          // py-2 (~39px) ขาดเกณฑ์ 44px มือถือ — บังคับขั้นต่ำเฉพาะจอแคบ
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-primary/30 bg-gradient-to-r from-primary/20 to-violet/10 px-3 py-2 text-xs font-medium text-primary transition-all hover:from-primary/30 sm:min-h-0"
        >
          <Download className="h-3.5 w-3.5" /> ดาวน์โหลด Agent Installer (.zip)
        </a>
      </div>
      {canWrite && (
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            ติดตั้งทีละหลายเครื่องพร้อมกันผ่าน PowerShell Remoting — ไม่ต้องมี Active Directory
            (ใช้ credential local admin เดียวกันทุกเครื่องในเครือข่าย) ดูขั้นตอนเตรียมเครื่อง (WinRM/TrustedHosts)
            ที่ <code className="rounded bg-muted px-1">docs/agent-computers-remote-push-runbook.md</code>
          </p>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- เหมือนปุ่มดาวน์โหลด .zip ด้านบน */}
          <a
            href="/agent-computers/download-remote-push"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-primary/30 bg-gradient-to-r from-primary/20 to-violet/10 px-3 py-2 text-xs font-medium text-primary transition-all hover:from-primary/30 sm:min-h-0"
          >
            <Download className="h-3.5 w-3.5" /> ดาวน์โหลดสคริปต์ Push ระยะไกล (.ps1)
          </a>
        </div>
      )}
      {canWrite && (
        <div className="flex justify-end">
          <RequestFullScanAllButton />
        </div>
      )}
      <AgentDeviceListTable data={rows} />
    </PageShell>
  );
}
