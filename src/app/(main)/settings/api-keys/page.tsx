export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { requireAdmin } from "@/lib/actions/_session";
import { listExternalApiKeys } from "@/lib/actions/external-api-keys";
import { ExternalApiKeysCard } from "@/components/settings/external-api-keys-card";
import { ExternalApiEndpointsCard } from "@/components/settings/external-api-endpoints-card";
import { getNameMap } from "@/lib/user-names.server";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { ExternalApiUsageCard, type UsageDay } from "@/components/settings/external-api-usage-card";

export default async function ExternalApiKeysPage() {
  await requireAdmin();
  const keys = await listExternalApiKeys();
  const nameMap = await getNameMap(keys.map((k) => k.createdByEmail));
  // การใช้งาน 14 วันล่าสุดตามเวลาไทย (Vercel รัน UTC — ตัดวันด้วย AT TIME ZONE) + การเรียกล่าสุด 200 รายการ
  const [dayRows, calls] = await Promise.all([
    prisma.$queryRaw<{ day: string; key_id: number | null; ok: bigint; err: bigint }[]>`
      SELECT to_char((created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM-DD') AS day,
             key_id,
             COUNT(*) FILTER (WHERE status < 400) AS ok,
             COUNT(*) FILTER (WHERE status >= 400) AS err
      FROM external_api_calls
      WHERE created_at >= now() - interval '15 days'
      GROUP BY 1, 2`,
    prisma.externalApiCall.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
  ]);
  // bigint ส่งข้าม server→client ไม่ได้ — แปลงเป็น number ก่อนเสมอ
  const days: UsageDay[] = dayRows.map((r) => ({ day: r.day, keyId: r.key_id, ok: Number(r.ok), error: Number(r.err) }));
  const keyNames = Object.fromEntries(keys.map((k) => [k.id, k.name]));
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
      <ExternalApiUsageCard days={days} calls={calls} keyNames={keyNames} />
    </PageShell>
  );
}
