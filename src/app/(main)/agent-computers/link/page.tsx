export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { requireCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { getLinkSuggestions } from "@/lib/agent-computers/asset-link";
import { BulkDeviceLink, type UnlinkedDeviceRow } from "@/components/agent-computers/bulk-device-link";

export default async function AgentBulkLinkPage() {
  await requireCap("agent:write");

  const unlinked = await prisma.agentDevice.findMany({
    where: { assetId: null },
    select: { id: true, hostname: true, ipAddress: true, serialNo: true, baseboardSerial: true, loggedOnUser: true },
    orderBy: { hostname: "asc" },
  });

  const devices: UnlinkedDeviceRow[] = await Promise.all(
    unlinked.map(async (d) => {
      const suggestions = await getLinkSuggestions(prisma, {
        hostname: d.hostname,
        serialNo: d.serialNo,
        baseboardSerial: d.baseboardSerial,
        loggedOnUser: d.loggedOnUser,
      });
      return { id: d.id, hostname: d.hostname, ipAddress: d.ipAddress, topSuggestion: suggestions[0] ?? null };
    })
  );

  return (
    <PageShell subnav={<AgentSubnav />} title="ผูกเครื่อง" subtitle={`เครื่องที่ยังไม่ได้ผูกกับ Asset ในทะเบียน — ${devices.length} เครื่อง`}>
      <BulkDeviceLink devices={devices} />
    </PageShell>
  );
}
