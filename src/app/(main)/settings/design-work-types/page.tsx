import { Palette } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { BackLink } from "@/components/ui/back-link";
import { requireCap } from "@/lib/actions/_session";
import { getDesignWorkTypes } from "@/lib/design/work-types-server";
import { DesignWorkTypeManager } from "./work-type-manager";

export const dynamic = "force-dynamic";

export default async function DesignWorkTypesSettingsPage() {
  await requireCap("masterdata:update");
  const workTypes = await getDesignWorkTypes();

  return (
    <PageShell
      title="ลักษณะงานกราฟิก"
      subtitle="ตัวเลือกในช่อง “ลักษณะงาน” ของฟอร์มขอผลิตงานกราฟิก (/design-request)"
    >
      <BackLink href="/settings?tab=system" label="กลับหน้าตั้งค่า" className="w-fit" />

      <SectionCard title="ใช้ที่ไหนบ้าง" icon={<Palette className="h-4 w-4" />}>
        <p className="text-sm text-muted-foreground">
          รายการนี้เป็นตัวเลือกใน dropdown ของฟอร์มสาธารณะ{" "}
          <a href="/design-request" className="underline underline-offset-2">
            แจ้งงานสั่งทำกราฟิก
          </a>{" "}
          — แก้แล้วมีผลกับคำร้องใบใหม่ทันทีโดยไม่ต้อง deploy
          <br />
          <span className="text-xs">
            คำร้องเก่าเก็บลักษณะงานเป็นข้อความติดใบไว้แล้ว การลบ/แก้ตัวเลือกที่นี่จึงไม่ย้อนไปแก้ใบเก่า
            และไม่กระทบตัวเลข KPI ของฝ่ายกราฟิก (G1/G3 นับจากวันส่งงาน ไม่ได้แยกตามลักษณะงาน)
          </span>
        </p>
      </SectionCard>

      <DesignWorkTypeManager initial={workTypes} />
    </PageShell>
  );
}
