import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap } from "@/lib/actions/_session";
import { PmFormLayoutEditor } from "@/components/settings/pm-form-layout-editor";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** ตั้งค่าแม่แบบใบบันทึกผล PM — ใบเดียวใช้ได้ทุกประเภทงาน PM · ผู้ใช้อัปโหลดไฟล์ PDF ที่อนุมัติแล้วเองผ่านหน้านี้
 *  หน้าจอและหัวเรื่องอยู่ใน components/settings/pm-form-layout-editor.tsx (โหลดข้อมูลฝั่ง client) */
export default async function PmSettingsPage() {
  const denied = await viewGate("pm:view");
  if (denied) return denied;
  await requireCap("pm:update");

  return (
    <PageShell title="ตั้งค่าแม่แบบใบบันทึกผล PM" subtitle="อัปโหลดไฟล์ PDF ต้นฉบับ แล้ววางตำแหน่งช่องข้อมูล">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <PmFormLayoutEditor />
        </div>
      </div>
    </PageShell>
  );
}
