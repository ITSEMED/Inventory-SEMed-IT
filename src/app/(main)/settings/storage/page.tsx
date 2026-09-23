export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { requireAdmin } from "@/lib/actions/_session";
import { getStorageUsage } from "@/lib/storage-usage";
import { getDbUsage } from "@/lib/db-usage";
import { StorageUsageView } from "./storage-view";

export default async function SettingsStoragePage() {
  await requireAdmin(); // admin เท่านั้น
  // คนละแหล่งข้อมูลกันคนละโควตา (Storage API vs PostgreSQL) — ยิงคู่ขนาน ไม่ต้องรอกันเป็นทอด ๆ
  const [usage, db] = await Promise.all([getStorageUsage(), getDbUsage()]);

  return (
    <div className="flex flex-col">
      <TopBar title="พื้นที่จัดเก็บ" subtitle="การใช้พื้นที่ไฟล์ + ฐานข้อมูล เทียบโควตาของแผน Supabase" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <StorageUsageView usage={usage} db={db} />
      </div>
    </div>
  );
}
