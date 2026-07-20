export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { requireAdmin } from "@/lib/actions/_session";
import { getStorageUsage } from "@/lib/storage-usage";
import { StorageUsageView } from "./storage-view";

export default async function SettingsStoragePage() {
  await requireAdmin(); // admin เท่านั้น
  const usage = await getStorageUsage();

  return (
    <div className="flex flex-col">
      <TopBar title="พื้นที่จัดเก็บไฟล์" subtitle="การใช้พื้นที่ media + backup เทียบโควตา 1 GB" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <StorageUsageView usage={usage} />
      </div>
    </div>
  );
}
