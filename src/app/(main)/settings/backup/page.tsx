import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { listBackups, getCategoryBreakdown } from "@/lib/backup";
import { requireCap } from "@/lib/actions/_session";
import { getNextRestoreDrillDue, getLastRestoreDrillSummary, listRestoreDrills } from "@/lib/actions/backup";
import { BackupManager } from "./backup-manager";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  // ตรวจก่อนอ่านรายการไฟล์สำรอง — เดิมอาศัยว่า action ตัวหนึ่งใน Promise.all ด้านล่างจะโยน error ให้เอง
  await requireCap("backup:manage");
  // การ์ด Discord/Telegram/LINE ย้ายไปหน้า /settings/notify-channels แล้ว (2569-08-28)
  const [backups, categoryBreakdown, drillDue, drillResult, drills] = await Promise.all([
    listBackups(),
    getCategoryBreakdown(),
    getNextRestoreDrillDue(),
    getLastRestoreDrillSummary(),
    listRestoreDrills(),
  ]);

  return (
    <PageShell title="สำรองข้อมูล (Backup)" subtitle="สำรองข้อมูลทั้งระบบด้วยตนเอง หรือดูประวัติ backup อัตโนมัติรายวัน">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <BackupManager initialBackups={backups} categoryBreakdown={categoryBreakdown} drillDue={drillDue} drillResult={drillResult} drills={drills} nowMs={Date.now()} />
        </div>
      </div>
    </PageShell>
  );
}
