export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { loadM365Dashboard } from "@/lib/m365-sync";
import { prisma } from "@/lib/prisma";
import { M365SyncClient } from "./m365-sync-client";

export default async function M365SyncSettingsPage() {
  await requireAdmin();
  const [data, departments, positions] = await Promise.all([
    loadM365Dashboard(),
    // ตัวเลือกของหน้าต่าง "สร้างโปรไฟล์พนักงาน" — ชุดเดียวกับฟอร์มเพิ่มพนักงานที่ /settings
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.position.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <PageShell
      title="เชื่อม Microsoft 365"
      subtitle="ดึงสถานะ license ของพนักงานจาก M365 มาแสดงในระบบ แทนการกรอกมือทีละคน"
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <M365SyncClient data={data} departments={departments} jobTitles={positions.map((p) => p.name)} />
        </div>
      </div>
    </PageShell>
  );
}
