import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { listBackups, getCategoryBreakdown } from "@/lib/backup";
import { requireCap } from "@/lib/actions/_session";
import { getNextRestoreDrillDue, getLastRestoreDrillSummary } from "@/lib/actions/backup";
import { RestoreDrillChip } from "@/components/settings/restore-drill-chip";
import { RestoreDrillIntegrityCard } from "@/components/settings/restore-drill-integrity-card";
import { BackupManager } from "./backup-manager";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  // ตรวจก่อนอ่านรายการไฟล์สำรอง — เดิมอาศัยว่า action ตัวหนึ่งใน Promise.all ด้านล่างจะโยน error ให้เอง
  await requireCap("backup:manage");
  // การ์ด Discord/Telegram/LINE ย้ายไปหน้า /settings/notify-channels แล้ว (2569-08-28)
  // ไม่เกี่ยวกับการสำรองข้อมูล — ปนอยู่ในหน้านี้เดิมเพราะประวัติศาสตร์ ไม่ใช่เพราะเป็นเรื่องเดียวกัน
  const [backups, categoryBreakdown, drillDue, drillResult] = await Promise.all([
    listBackups(),
    getCategoryBreakdown(),
    getNextRestoreDrillDue(),
    getLastRestoreDrillSummary(),
  ]);

  return (
    <div className="flex flex-col">
      <TopBar title="สำรองข้อมูล (Backup)" subtitle="สำรองข้อมูลทั้งระบบด้วยตนเอง หรือดูประวัติ backup อัตโนมัติรายวัน" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 space-y-5 p-6">
        <RestoreDrillChip dueDate={drillDue} />
        <RestoreDrillIntegrityCard result={drillResult} />
        <BackupManager initialBackups={backups} categoryBreakdown={categoryBreakdown} />
      </div>
    </div>
  );
}
