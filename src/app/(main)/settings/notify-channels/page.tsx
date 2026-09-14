export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { requireAdmin } from "@/lib/actions/_session";
import { getNotifyStatus, getRecentNotifyLog, getDiscordChannelStatus } from "@/lib/actions/notify";
import { getPushTemplateRows } from "@/lib/actions/push-template";
import { NotifyChannelsCard } from "@/components/settings/notify-channels-card";
import { PushTemplatesCard } from "@/components/settings/push-templates-card";

// แยกออกมาจาก /settings/backup (2569-08-28) — เดิมฝังการ์ด Discord/Telegram/LINE ไว้ในหน้า backup
// ทั้งที่ไม่เกี่ยวกับการสำรองข้อมูลเลย (LINE ใช้ส่งการ์ดอนุมัติสิทธิ์ใช้งานระบบ, Discord/Telegram
// ใช้ส่งสรุปแจ้งเตือนประจำวัน) คนละ workflow กับ backup โดยสิ้นเชิง — ดูรีวิว UX ที่ทำให้แยกหน้านี้
export default async function NotifyChannelsPage() {
  await requireAdmin();
  const [notifyStatus, notifyLog, discordChannels, pushTemplateRows] = await Promise.all([
    getNotifyStatus(),
    getRecentNotifyLog(),
    getDiscordChannelStatus(),
    getPushTemplateRows(),
  ]);

  return (
    <PageShell title="การแจ้งเตือนและเชื่อมต่อ" subtitle="Discord / Telegram / LINE / Web Push — ช่องทางส่งแจ้งเตือนและอนุมัติสิทธิ์ใช้งานระบบ">
      <BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" />
      <NotifyChannelsCard status={notifyStatus} log={notifyLog} discordChannels={discordChannels} />
      <PushTemplatesCard rows={pushTemplateRows} />
    </PageShell>
  );
}
