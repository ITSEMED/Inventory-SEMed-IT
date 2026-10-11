export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/actions/app-settings";
import { parseUsefulLifeConfig, DEFAULT_USEFUL_LIFE } from "@/lib/lifecycle/config";
import { USEFUL_LIFE_KEY } from "@/lib/lifecycle/report";
import { LifecycleConfigForm, type CategoryLife } from "./lifecycle-config-form";

export default async function LifecycleSettingsPage() {
  await requireAdmin();
  const [categories, settings] = await Promise.all([
    prisma.assetCategory.findMany({ orderBy: { code: "asc" }, select: { code: true, nameTh: true, _count: { select: { assets: true } } } }),
    getAppSettings([USEFUL_LIFE_KEY]),
  ]);
  const config = parseUsefulLifeConfig(settings[USEFUL_LIFE_KEY]);

  const rows: CategoryLife[] = categories.map((c) => {
    const def = DEFAULT_USEFUL_LIFE[c.code] ?? 5;
    return { code: c.code, nameTh: c.nameTh, current: config[c.code] ?? def, def, count: c._count.assets };
  });

  return (
    <PageShell title="อายุใช้งานอุปกรณ์" subtitle="กำหนดอายุใช้งานมาตรฐาน (ปี) ต่อหมวด สำหรับคำนวณค่าเสื่อมและแผนเปลี่ยนเครื่อง">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LifecycleConfigForm categories={rows} />
        </div>
      </div>
    </PageShell>
  );
}
