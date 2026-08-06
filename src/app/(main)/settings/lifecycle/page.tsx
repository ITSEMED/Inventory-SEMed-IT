export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { requireAdmin } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/actions/app-settings";
import { parseUsefulLifeConfig, DEFAULT_USEFUL_LIFE } from "@/lib/lifecycle/config";
import { USEFUL_LIFE_KEY } from "@/lib/lifecycle/report";
import { LifecycleConfigForm, type CategoryLife } from "./lifecycle-config-form";

export default async function LifecycleSettingsPage() {
  await requireAdmin();
  const [categories, settings] = await Promise.all([
    prisma.assetCategory.findMany({ orderBy: { code: "asc" }, select: { code: true, nameTh: true } }),
    getAppSettings([USEFUL_LIFE_KEY]),
  ]);
  const config = parseUsefulLifeConfig(settings[USEFUL_LIFE_KEY]);

  const rows: CategoryLife[] = categories.map((c) => {
    const has = config[c.code] != null;
    return { code: c.code, nameTh: c.nameTh, current: has ? config[c.code] : (DEFAULT_USEFUL_LIFE[c.code] ?? 5), isDefault: !has };
  });

  return (
    <PageShell title="อายุใช้งานอุปกรณ์" subtitle="กำหนดอายุใช้งานมาตรฐาน (ปี) ต่อหมวด สำหรับคำนวณค่าเสื่อมและแผนเปลี่ยนเครื่อง"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-5 p-4 md:p-6">
      <p className="text-sm text-muted-foreground">ช่องที่ไม่กรอก/ลบออก จะใช้ค่าเริ่มต้นของหมวดนั้น</p>
      <LifecycleConfigForm categories={rows} />
    </PageShell>
  );
}
