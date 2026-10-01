export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { requireAdmin } from "@/lib/actions/_session";
import { listExternalApiKeys } from "@/lib/actions/external-api-keys";
import { ExternalApiKeysCard } from "@/components/settings/external-api-keys-card";
import { ExternalApiEndpointsCard } from "@/components/settings/external-api-endpoints-card";
import { getNameMap } from "@/lib/user-names.server";
import { headers } from "next/headers";

export default async function ExternalApiKeysPage() {
  await requireAdmin();
  const keys = await listExternalApiKeys();
  const nameMap = await getNameMap(keys.map((k) => k.createdByEmail));
  // Base URL จริงของเว็บ — ใช้ตัวแปรแวดล้อมก่อน ไม่มีค่อยอ่านจากหัว request (เครื่อง dev)
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || `${proto}://${host}`).replace(/\/$/, "");

  return (
    <PageShell
      title="API Key สำหรับระบบภายนอก"
      subtitle="ออก/เพิกถอน key ให้ระบบอื่นดึงข้อมูลอ่านอย่างเดียว (พนักงาน/แผนก/สาขา) ผ่าน /api/external/v1/*"
    >
      <BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" />
      <ExternalApiKeysCard initialKeys={keys} nameMap={nameMap} />
      <ExternalApiEndpointsCard baseUrl={baseUrl} />
    </PageShell>
  );
}
