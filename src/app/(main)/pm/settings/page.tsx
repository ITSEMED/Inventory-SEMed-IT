import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { SectionCard } from "@/components/ui/section-card";
import { requireCap } from "@/lib/actions/_session";
import { PmFormLayoutEditor } from "@/components/settings/pm-form-layout-editor";

export const dynamic = "force-dynamic";

/** ตั้งค่าแม่แบบใบบันทึกผล PM — มิเรอร์ /kpi/settings (KpiFormLayoutEditor) ใบเดียวใช้ได้ทุกประเภทงาน PM
 *  ยังไม่มีแม่แบบจริงตอนสร้างโมดูลนี้ (2569-09-08) — ผู้ใช้อัปโหลดเองทีหลังผ่านหน้านี้เมื่อมีไฟล์ ISO อนุมัติ */
export default async function PmSettingsPage() {
  await requireCap("pm:update");

  return (
    <PageShell title="ตั้งค่าแม่แบบใบบันทึกผล PM" subtitle="อัปโหลดไฟล์ PDF ต้นฉบับ + ลากวางตำแหน่งช่องข้อมูล">
      <BackLink href="/pm" label="กลับหน้า PM" className="no-print w-fit" />
      <SectionCard title="แม่แบบใบบันทึกผล PM">
        <PmFormLayoutEditor />
      </SectionCard>
    </PageShell>
  );
}
