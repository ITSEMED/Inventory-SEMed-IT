export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { getRolloutCoverage, silentMinutesOf } from "@/lib/agent-computers-query";
import { AgentRolloutNxView } from "@/components/agent-computers/agent-rollout-nx-view";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";

export default async function AgentRolloutPage() {
  const [, { rows }, canWrite] = await Promise.all([requireCap("agent:view"), getRolloutCoverage(), hasCap("agent:update")]);

  return (
    <PageShell subnav={<AgentSubnav />} title="ความคืบหน้าติดตั้ง" subtitle="เครื่องคอมพิวเตอร์ในทะเบียนที่ลง Agent แล้ว เทียบกับทั้งหมด">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AgentRolloutNxView
            // เวลาแปลงเป็นจำนวนนาทีตรงนี้ — ฝั่ง client ไม่ต้องรู้ว่า "ตอนนี้" คือเมื่อไร (กัน hydration ไม่ตรง)
            rows={rows.map(({ lastHeartbeatAt, ...r }) => ({
              ...r,
              silentMinutes: silentMinutesOf(lastHeartbeatAt),
            }))}
            currentAgentVersion={AGENT_CURRENT_VERSION}
            canWrite={canWrite}
          />
        </div>
      </div>
    </PageShell>
  );
}
