import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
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
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <ServiceHubManager initial={services} />
        </div>
      </div>
    </PageShell>
  );
}
