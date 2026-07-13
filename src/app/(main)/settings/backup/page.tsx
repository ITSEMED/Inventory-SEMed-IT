import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { listBackups, getCategoryBreakdown } from "@/lib/backup";
import { BackupManager } from "./backup-manager";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  const [backups, categoryBreakdown] = await Promise.all([
    listBackups(),
    getCategoryBreakdown(),
  ]);

  return (
    <div className="flex flex-col">
      <TopBar title="สำรองข้อมูล (Backup)" subtitle="สำรองข้อมูลทั้งระบบด้วยตนเอง หรือดูประวัติ backup อัตโนมัติรายวัน" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <BackupManager initialBackups={backups} categoryBreakdown={categoryBreakdown} />
      </div>
    </div>
  );
}
