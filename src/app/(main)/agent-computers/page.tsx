export const dynamic = "force-dynamic";
import { unstable_cache } from "next/cache";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { AgentOverviewNxView } from "@/components/agent-computers/agent-overview-nx-view";
import { requireCap } from "@/lib/actions/_session";
import { getAgentOverviewData, ONLINE_THRESHOLD_MINUTES } from "@/lib/agent-computers-query";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

// ครอบ query ของหน้าภาพรวม (ไม่ผูกผู้ใช้ ทุกคนเห็นชุดเดียวกัน) — requireCap อยู่นอกฟังก์ชันนี้
// เสมอ (อ่าน cookies() ซึ่ง unstable_cache ห้ามใช้ข้างใน) revalidate 60 วิ — **ไม่มี updateTag**
// ที่จุดรับ heartbeat (api/agent/heartbeat) เพราะยิงถี่มากจากหลายร้อยเครื่องพร้อมกัน จะทำให้แทบไม่เคย
// cache hit เลย ปล่อยให้ตัวเลขคลาดได้ถึง 60 วิ (heartbeat ทุก ~20 นาทีอยู่แล้ว ไม่กระทบการใช้งานจริง)
// full-scan (api/agent/full-scan) เขียน updateTag ให้ เพราะเกิดไม่บ่อยและมักตามด้วยคนเปิดหน้าดูทันที
// ⚠️ unstable_cache เก็บผลลัพธ์ด้วย JSON.stringify/parse — getAgentOverviewData คืน JSON ล้วน
// (เวลาทุกตัวเป็นจำนวนนาที/วัน/มิลลิวินาที) ห้ามเพิ่ม Date/Set/Map ลงในค่าที่คืน
const getCachedAgentOverviewData = unstable_cache(
  () => getAgentOverviewData(),
  ["agent-computers-overview-nx"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.agentComputers] }
);

export default async function AgentComputersOverviewPage() {
  await requireCap("agent:view");
  const data = await getCachedAgentOverviewData();

  return (
    <PageShell subnav={<AgentSubnav />} title="ตัวเก็บข้อมูลเครื่อง (Agent)"
      subtitle={`เครื่องคอมพิวเตอร์ที่รายงานตัวเข้าระบบเอง · ออนไลน์ = มี heartbeat ภายใน ${ONLINE_THRESHOLD_MINUTES} นาที`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AgentOverviewNxView data={data} />
        </div>
      </div>
    </PageShell>
  );
}
