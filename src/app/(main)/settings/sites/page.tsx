export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { SiteCoordsForm } from "./site-coords-form";

export default async function SettingsSitesPage() {
  await requireCap("network:view");
  const sites = await prisma.site.findMany({ orderBy: { code: "asc" } });

  return (
    <div className="flex flex-col">
      <TopBar title="จัดการสาขา/อาคาร" subtitle="แก้ไขประเภท ชื่อ และพิกัดที่ตั้งสำหรับแผนที่" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <SiteCoordsForm
          sites={sites.map((s) => ({
            id: s.id,
            code: s.code,
            name: s.name,
            kind: s.kind,
            latitude: s.latitude,
            longitude: s.longitude,
          }))}
        />
      </div>
    </div>
  );
}
