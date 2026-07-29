export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { BlacklistSettings } from "@/components/agent-computers/blacklist-settings";

export default async function AgentComputersSettingsPage() {
  await requireAuth();
  const canWrite = await hasCap("agent:write");

  if (!canWrite) {
    return (
      <div className="flex flex-col">
        <TopBar title="ตั้งค่า Agent Computers" subtitle="Blacklist ซอฟต์แวร์ / รายชื่อ EDR" />
        <div className="px-6 pt-4"><BackButton fallback="/agent-computers/devices" label="กลับ" /></div>
        <div className="flex-1 p-6"><p className="text-sm text-muted-foreground">ไม่มีสิทธิ์แก้ไขหน้านี้</p></div>
      </div>
    );
  }

  const [blacklist, edrNames] = await Promise.all([
    prisma.softwareBlacklistEntry.findMany({ orderBy: { keyword: "asc" } }),
    prisma.edrProductName.findMany({ orderBy: { keyword: "asc" } }),
  ]);

  return (
    <div className="flex flex-col">
      <TopBar title="ตั้งค่า Agent Computers" subtitle="Blacklist ซอฟต์แวร์ / รายชื่อ EDR" />
      <div className="px-6 pt-4"><BackButton fallback="/agent-computers/devices" label="กลับ" /></div>
      <div className="flex-1 p-6">
        <BlacklistSettings blacklist={blacklist} edrNames={edrNames} />
      </div>
    </div>
  );
}
