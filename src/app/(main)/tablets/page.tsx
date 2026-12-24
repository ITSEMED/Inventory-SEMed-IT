import { PageShell } from "@/components/layout/page-shell";
import { viewGate } from "@/components/layout/require-view";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";
import { hasCap, getOperator } from "@/lib/actions/_session";
import { isFcmConfigured } from "@/lib/tablet/fcm";
import { isTabletVisionConfigured } from "@/lib/tablet/vision";
import { loadTabletCards, loadTabletCheckouts, serverNowMs } from "@/lib/tablet/queries";
import { todayISOInThailand } from "@/lib/utils";
import { TabletsView } from "@/components/tablets/tablets-view";

export const dynamic = "force-dynamic";
/** อ่านรูปด้วย AI ใช้เวลาหลายวินาที — ขยายเพดานเวลา server action ของหน้านี้ */
export const maxDuration = 60;

export default async function TabletsPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const [cards, checkouts, canWrite, canCreate, operator] = await Promise.all([
    loadTabletCards(), loadTabletCheckouts(), hasCap("asset:update"), hasCap("asset:create"), getOperator(),
  ]);
  return (
    <PageShell title="เบิก-คืนและควบคุม Tablet" subtitle="สถานะเครื่อง เบิก คืน ประวัติ และคำสั่งควบคุมระยะไกล">
      {/* ปลุกเมื่อเครื่องส่ง check-in ตอบคำสั่งที่เพิ่งสั่ง — ไม่มี polling */}
      <RealtimeRefresh topics={["tablets"]} />
      <TabletsView
        cards={cards} checkouts={checkouts} today={todayISOInThailand()} nowMs={serverNowMs()}
        canWrite={canWrite} canCreate={canCreate} isAdmin={operator.isSystemAdmin} fcmReady={isFcmConfigured()} visionReady={isTabletVisionConfigured()}
      />
    </PageShell>
  );
}
