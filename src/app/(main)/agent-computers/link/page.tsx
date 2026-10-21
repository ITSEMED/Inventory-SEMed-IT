export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { getBulkLinkSuggestions } from "@/lib/agent-computers/asset-link";
import { offlineTierOf, silentMinutesOf } from "@/lib/agent-computers-query";
import { APPROVED_AGENT } from "@/lib/agent-computers/enrollment";
import { BulkDeviceLink, type UnlinkedDeviceRow } from "@/components/agent-computers/bulk-device-link";
import { viewGate } from "@/components/layout/require-view";

export default async function AgentBulkLinkPage() {
  const denied = await viewGate("agent:view");
  if (denied) return denied;
  await requireCap("agent:update");

  const unlinked = await prisma.agentDevice.findMany({
    where: { assetId: null, ...APPROVED_AGENT },
    select: { id: true, hostname: true, ipAddress: true, serialNo: true, baseboardSerial: true, loggedOnUser: true, lastHeartbeatAt: true },
    orderBy: { hostname: "asc" },
  });

  // ให้คะแนนทุกเครื่องในทีเดียว (candidates ดึงจาก DB ครั้งเดียว) แทนที่จะเรียก getLinkSuggestions
  // ในลูป — เดิม query asset candidates (สูงสุด 500 แถว) ซ้ำเท่าจำนวนเครื่องที่ยังไม่ได้ผูกทั้งหมด
  const suggestionsPerDevice = await getBulkLinkSuggestions(
    prisma,
    unlinked.map((d) => ({ hostname: d.hostname, serialNo: d.serialNo, baseboardSerial: d.baseboardSerial, loggedOnUser: d.loggedOnUser }))
  );
  const devices: UnlinkedDeviceRow[] = unlinked.map((d, i) => ({
    id: d.id, hostname: d.hostname, ipAddress: d.ipAddress,
    silentMinutes: silentMinutesOf(d.lastHeartbeatAt),
    online: offlineTierOf(d.lastHeartbeatAt) === "online",
    topSuggestion: suggestionsPerDevice[i][0] ?? null,
  }));

  return (
    <PageShell subnav={<AgentSubnav />} title="ผูกเครื่อง" subtitle={`เครื่องที่รายงานตัวแล้วแต่ยังไม่ได้ผูกกับเครื่องในทะเบียน — ${devices.length} เครื่อง`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <BulkDeviceLink devices={devices} />
        </div>
      </div>
    </PageShell>
  );
}
