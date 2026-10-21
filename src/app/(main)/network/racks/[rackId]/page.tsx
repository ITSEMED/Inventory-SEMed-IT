import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { NxRackDetail } from "@/components/network/nx-rack-detail";
import { getRackSites, getRackView } from "@/lib/racks/rack-data";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const positiveInt = (v: string | string[] | undefined) => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

/**
 * หน้าในตู้ Rack — หน้าจอ: components/network/nx-rack-detail.tsx · ข้อมูล: lib/racks/rack-data.ts
 * ?device=<Asset.id>&port=<เลขพอร์ต> เปิดอุปกรณ์และพอร์ตนั้นไว้ให้ (ลิงก์จาก "ตามสาย" ในหน้ารายการตู้)
 */
export default async function RackDetailPage({
  params, searchParams,
}: {
  params: Promise<{ rackId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const [{ rackId }, sp] = await Promise.all([params, searchParams]);
  const id = Number(rackId);
  if (!Number.isInteger(id)) notFound();

  const [rack, sites] = await Promise.all([getRackView(id), getRackSites()]);
  if (!rack) notFound();

  return (
    <PageShell title={rack.name} subtitle={`${rack.siteName}${rack.location ? ` · ${rack.location}` : ""} · ${rack.totalU}U`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxRackDetail rack={rack} sites={sites} initialDevice={positiveInt(sp.device)} initialPort={positiveInt(sp.port)} />
        </div>
      </div>
    </PageShell>
  );
}
