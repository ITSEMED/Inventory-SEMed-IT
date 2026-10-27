import { PageShell } from "@/components/layout/page-shell";
import { viewGate } from "@/components/layout/require-view";
import { NxFx } from "@/components/nx/nx-fx";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";
import { NxSignage } from "@/components/signage/nx-signage";
import { hasCap } from "@/lib/actions/_session";
import { loadSignagePage } from "@/lib/signage/signage-load";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

/** จอประชาสัมพันธ์ แบบ C "ผังออกอากาศ + ผนังจอ" (docs/mockups/signage-nx-minimal-c.src.html)
 *  หน้าจอ: components/signage/nx-signage.tsx · ข้อมูล: lib/signage/signage-load.ts · action: lib/actions/signage.ts */
export default async function SignagePage() {
  const denied = await viewGate("signage:view");
  if (denied) return denied;
  const [data, create, update, remove] = await Promise.all([
    loadSignagePage(),
    hasCap("signage:create"),
    hasCap("signage:update"),
    hasCap("signage:delete"),
  ]);
  const media = data.media.filter((m) => m.endsOn === null || m.endsOn >= data.todayISO).length;
  return (
    <PageShell title="จอประชาสัมพันธ์" subtitle={`ทีวี ${data.screens.length} จอ · สื่อที่ยังไม่หมดอายุ ${media} รายการ`}>
      <RealtimeRefresh topics={["signage"]} />
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxSignage data={data} can={{ create, update, remove }} />
        </div>
      </div>
    </PageShell>
  );
}
