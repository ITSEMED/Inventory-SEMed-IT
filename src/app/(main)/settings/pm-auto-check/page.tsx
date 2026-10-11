export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { getPmAutoCheckConfig } from "@/lib/actions/pm-auto-check";
import { PmAutoCheckForm } from "./pm-auto-check-form";

// เฉพาะ computer/server เท่านั้นที่มี Agent จริง (ผูกกับ Asset หมวด 01) หมวดอื่น (ups/tv/printer/...)
// ไม่มี rule ให้ตั้งเลย checklist ของมัน manual ล้วนตลอดไป
const AUTO_CHECK_DEVICE_TYPES = ["computer", "server"] as const;

export default async function PmAutoCheckSettingsPage() {
  await requireAdmin();
  const config = await getPmAutoCheckConfig();

  return (
    <PageShell
      title="เกณฑ์ auto-check งาน PM"
      subtitle="ให้ Agent ติ๊กเช็คลิสต์ PM ให้อัตโนมัติเมื่อเครื่องมีข้อมูลสดตรงเกณฑ์ที่ตั้งไว้ — ช่างยกเลิกติ๊กได้เสมอ"
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <PmAutoCheckForm deviceTypes={[...AUTO_CHECK_DEVICE_TYPES]} config={config} />
        </div>
      </div>
    </PageShell>
  );
}
