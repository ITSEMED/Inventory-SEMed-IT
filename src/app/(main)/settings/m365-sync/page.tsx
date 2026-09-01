export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { requireAdmin } from "@/lib/actions/_session";
import { loadM365Dashboard } from "@/lib/m365-sync";
import { M365SyncClient } from "./m365-sync-client";

export default async function M365SyncSettingsPage() {
  await requireAdmin();
  const data = await loadM365Dashboard();

  return (
    <PageShell
      title="เชื่อม Microsoft 365"
      subtitle="ดึงสถานะ license ของพนักงานจาก M365 มาแสดงในระบบ แทนการกรอกมือทีละคน"
    >
      <M365SyncClient data={data} />
    </PageShell>
  );
}
