import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { listBackups, getCategoryBreakdown } from "@/lib/backup";
import { getNotifyStatus, getRecentNotifyLog } from "@/lib/actions/notify";
import { NotifyChannelsCard } from "@/components/settings/notify-channels-card";
import { BackupManager } from "./backup-manager";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  const [backups, categoryBreakdown, notifyStatus, notifyLog] = await Promise.all([
    listBackups(),
    getCategoryBreakdown(),
    getNotifyStatus(),
    getRecentNotifyLog(),
  ]);

  return (
    <div className="flex flex-col">
      <TopBar title="สำรองข้อมูล (Backup)" subtitle="สำรองข้อมูลทั้งระบบด้วยตนเอง หรือดูประวัติ backup อัตโนมัติรายวัน" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 space-y-5 p-6">
        <NotifyChannelsCard status={notifyStatus} log={notifyLog} />
        <BackupManager initialBackups={backups} categoryBreakdown={categoryBreakdown} />
      </div>
    </div>
  );
}
