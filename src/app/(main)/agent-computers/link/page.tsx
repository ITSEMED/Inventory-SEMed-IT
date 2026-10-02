export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { requireCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { getBulkLinkSuggestions } from "@/lib/agent-computers/asset-link";
import { BulkDeviceLink, type UnlinkedDeviceRow } from "@/components/agent-computers/bulk-device-link";

export default async function AgentBulkLinkPage() {
  await requireCap("agent:update");

  const unlinked = await prisma.agentDevice.findMany({
    where: { assetId: null },
    select: { id: true, hostname: true, ipAddress: true, serialNo: true, baseboardSerial: true, loggedOnUser: true },
    orderBy: { hostname: "asc" },
  });

  // ให้คะแนนทุกเครื่องในทีเดียว (candidates ดึงจาก DB ครั้งเดียว) แทนที่จะเรียก getLinkSuggestions
  // ในลูป — เดิม query asset candidates (สูงสุด 500 แถว) ซ้ำเท่าจำนวนเครื่องที่ยังไม่ได้ผูกทั้งหมด
  const suggestionsPerDevice = await getBulkLinkSuggestions(
    prisma,
    unlinked.map((d) => ({ hostname: d.hostname, serialNo: d.serialNo, baseboardSerial: d.baseboardSerial, loggedOnUser: d.loggedOnUser }))
  );
  const devices: UnlinkedDeviceRow[] = unlinked.map((d, i) => ({
    id: d.id, hostname: d.hostname, ipAddress: d.ipAddress, topSuggestion: suggestionsPerDevice[i][0] ?? null,
  }));

  return (
    <PageShell subnav={<AgentSubnav />} title="ผูกเครื่อง" subtitle={`เครื่องที่ยังไม่ได้ผูกกับ Asset ในทะเบียน — ${devices.length} เครื่อง`}>
      <BulkDeviceLink devices={devices} />
    </PageShell>
  );
}
