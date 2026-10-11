export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { getNotifyStatus, getRecentNotifyLog, getDiscordChannelStatus, getNotifyOverview } from "@/lib/actions/notify";
import { getPushTemplateRows } from "@/lib/actions/push-template";
import { NotifyChannelsView } from "@/components/settings/notify-channels-view";

// แยกออกมาจาก /settings/backup (2569-08-28) — เดิมฝังการ์ด Discord/Telegram/LINE ไว้ในหน้า backup
// ทั้งที่ไม่เกี่ยวกับการสำรองข้อมูลเลย (LINE ใช้ส่งการ์ดอนุมัติสิทธิ์ใช้งานระบบ, Discord/Telegram
// ใช้ส่งสรุปแจ้งเตือนประจำวัน) คนละ workflow กับ backup โดยสิ้นเชิง — ดูรีวิว UX ที่ทำให้แยกหน้านี้
export default async function NotifyChannelsPage() {
  await requireAdmin();
  const [notifyStatus, notifyLog, discordChannels, pushTemplateRows, overview] = await Promise.all([
    getNotifyStatus(),
    getRecentNotifyLog(),
    getDiscordChannelStatus(),
    getPushTemplateRows(),
    getNotifyOverview(),
  ]);
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");

  return (
    <PageShell title="การแจ้งเตือนและเชื่อมต่อ" subtitle="Discord / Telegram / LINE / Web Push — ช่องทางส่งแจ้งเตือนและอนุมัติสิทธิ์ใช้งานระบบ">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NotifyChannelsView
            status={notifyStatus} stats={overview.stats} statDays={overview.days} pushConfigured={overview.pushConfigured}
            log={notifyLog} discordChannels={discordChannels} pushRows={pushTemplateRows}
            lineWebhookUrl={site ? `${site}/api/line-webhook` : ""}
          />
        </div>
      </div>
    </PageShell>
  );
}
