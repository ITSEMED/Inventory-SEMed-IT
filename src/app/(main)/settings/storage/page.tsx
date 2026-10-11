export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { getStorageUsage } from "@/lib/storage-usage";
import { getDbUsage } from "@/lib/db-usage";
import { StorageUsageView } from "./storage-view";

export default async function SettingsStoragePage() {
  await requireAdmin(); // admin เท่านั้น
  // คนละแหล่งข้อมูลกันคนละโควตา (Storage API vs PostgreSQL) — ยิงคู่ขนาน ไม่ต้องรอกันเป็นทอด ๆ
  const [usage, db] = await Promise.all([getStorageUsage(), getDbUsage()]);

  return (
    <PageShell title="พื้นที่จัดเก็บ" subtitle="การใช้พื้นที่ไฟล์ + ฐานข้อมูล เทียบโควตาของแผน Supabase">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <StorageUsageView usage={usage} db={db} />
        </div>
      </div>
    </PageShell>
  );
}
