import { LayoutGrid } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { BackLink } from "@/components/ui/back-link";
import { requireCap } from "@/lib/actions/_session";
import { PUBLIC_SERVICES, SERVICE_ORDER } from "@/lib/public-services";
import { getServiceHubOverrides } from "@/lib/public-service-overrides-server";
import { ServiceHubManager } from "./service-hub-manager";

export const dynamic = "force-dynamic";

export default async function ServiceHubSettingsPage() {
  await requireCap("masterdata:update");
  const overrides = await getServiceHubOverrides();

  const services = SERVICE_ORDER.map((key) => ({
    key,
    defaultTitle: PUBLIC_SERVICES[key].hubTitle,
    defaultDesc: PUBLIC_SERVICES[key].hubDesc,
    hubTitle: overrides[key]?.hubTitle ?? "",
    hubDesc: overrides[key]?.hubDesc ?? "",
  }));

  return (
    <PageShell
      title="ข้อความหน้ารวมบริการ"
      subtitle="แก้ชื่อ/คำอธิบายที่แสดงบนการ์ดหน้า /service ของแต่ละบริการเอง"
    >
      <BackLink href="/settings?tab=system" label="กลับหน้าตั้งค่า" className="w-fit" />

      <SectionCard title="ใช้ที่ไหนบ้าง" icon={<LayoutGrid className="h-4 w-4" />}>
        <p className="text-sm text-muted-foreground">
          ข้อความในนี้คือชื่อ/คำอธิบายที่แสดงบนการ์ดของหน้า{" "}
          <a href="/service" className="underline underline-offset-2">
            หน้ารวมบริการสาธารณะ (/service)
          </a>{" "}
          — หน้าที่พนักงานสแกน QR เข้ามา แก้แล้วมีผลทันทีโดยไม่ต้อง deploy โค้ด
          <br />
          <span className="text-xs">
            ปล่อยช่องไหนว่าง = ใช้ &ldquo;ค่าเริ่มต้น&rdquo; ที่โชว์เป็น placeholder ในช่องนั้น
            ไม่กระทบสี/ไอคอน/ลิงก์ปลายทางของการ์ด — แก้ได้แค่ตัวข้อความเท่านั้น
          </span>
        </p>
      </SectionCard>

      <ServiceHubManager initial={services} />
    </PageShell>
  );
}
