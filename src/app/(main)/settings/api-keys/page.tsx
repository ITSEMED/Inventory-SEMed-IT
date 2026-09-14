export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { requireAdmin } from "@/lib/actions/_session";
import { listExternalApiKeys } from "@/lib/actions/external-api-keys";
import { ExternalApiKeysCard } from "@/components/settings/external-api-keys-card";

export default async function ExternalApiKeysPage() {
  await requireAdmin();
  const keys = await listExternalApiKeys();

  return (
    <PageShell
      title="API Key สำหรับระบบภายนอก"
      subtitle="ออก/เพิกถอน key ให้ระบบอื่นดึงข้อมูลอ่านอย่างเดียว (พนักงาน/แผนก/สาขา) ผ่าน /api/external/v1/*"
    >
      <BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" />
      <ExternalApiKeysCard initialKeys={keys} />
    </PageShell>
  );
}
