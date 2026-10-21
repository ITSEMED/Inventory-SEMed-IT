import { daysUntil } from "@/lib/utils";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { VendorSubnav } from "@/components/layout/module-subnavs";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { ContractsListView, type ContractListRow } from "./contracts-list-view";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

function daysTo(d: Date): number {
  return daysUntil(d) ?? 0;
}

// ครอบเฉพาะ query หนัก — ไม่ผูกกับผู้ใช้คนใดคนหนึ่ง ทุกคนเห็นชุดเดียวกัน จึงแชร์ cache ข้าม request ได้
// ปลอดภัย (แพตเทิร์นเดียวกับ getCachedVendorsData ใน /vendors) — Contract ไม่มีโลโก้/รูปที่ต้องเซ็น
// signed URL แต่ยังต้องระวังชนิดข้อมูลที่หลุดออกจากฟังก์ชันนี้: unstable_cache เก็บผลด้วย
// JSON.stringify/parse ล้วนๆ (ดู CLAUDE.md บั๊กที่เคยพัง /reports/mttr, /agent-computers) —
// Contract.value เป็น Decimal และ startDate/endDate เป็น Date ต้องแปลงเป็น Number/ISO string
// ก่อน return ออกจากฟังก์ชันนี้เสมอ ห้ามปล่อยเป็น Decimal/Date object ดิบๆ
const getCachedContractsData = unstable_cache(
  async () => {
    const [contracts, vendorOptions, assetOptions, sites] = await Promise.all([
      prisma.contract.findMany({
        where: { deletedAt: null },
        select: {
          id: true, contractNo: true, title: true, kind: true, value: true, billingCycle: true,
          startDate: true, endDate: true, autoRenew: true, vendorId: true, vendorName: true, siteId: true,
          slaTerms: true, contactName: true, contactPhone: true, contactEmail: true, contactNote: true, notes: true,
          vendor: { select: { name: true } },
          site: { select: { name: true } },
          assets: { select: { assetId: true } },
          attachments: { select: { id: true } },
        },
        orderBy: { endDate: "asc" },
      }),
      prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
      prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);

    const rows: ContractListRow[] = contracts.map((c) => {
      const daysLeft = daysTo(c.endDate);
      return {
        id: c.id, contractNo: c.contractNo, title: c.title, kind: c.kind,
        value: c.value != null ? Number(c.value) : null, billingCycle: c.billingCycle,
        startDate: c.startDate.toISOString(), endDate: c.endDate.toISOString(), autoRenew: c.autoRenew,
        vendorId: c.vendorId, vendorLabel: c.vendor?.name ?? c.vendorName,
        siteId: c.siteId, siteLabel: c.site?.name ?? null,
        slaTerms: c.slaTerms, contactName: c.contactName, contactPhone: c.contactPhone,
        contactEmail: c.contactEmail, contactNote: c.contactNote, notes: c.notes,
        assetIds: c.assets.map((a) => a.assetId), assetCount: c.assets.length,
        attachmentCount: c.attachments.length,
        daysLeft,
      };
    });

    const assetOpts = assetOptions.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }));
    return { rows, vendorOptions, assetOptions: assetOpts, sites };
  },
  ["contracts-page"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.contracts] }
);

export default async function ContractsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const denied = await viewGate("contract:view");
  if (denied) return denied;
  const [{ rows, vendorOptions, assetOptions, sites }, sp] = await Promise.all([getCachedContractsData(), searchParams]);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const totalValue = rows.reduce((s, r) => s + (r.value ?? 0), 0);

  return (
    <PageShell title="ทะเบียนสัญญา" subtitle="สัญญาบริการ/MA/เช่า/ISP ทั้งองค์กร" subnav={<VendorSubnav />}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          {/* contracts.s / contracts.q = ชื่อพารามิเตอร์ของตารางเดิม — ลิงก์จากหน้าผู้ให้บริการยังใช้ชื่อนี้ */}
          <ContractsListView
            rows={rows}
            totalValue={totalValue}
            vendorOptions={vendorOptions}
            assetOptions={assetOptions}
            sites={sites}
            initialStatus={one(sp["contracts.s"])}
            initialQuery={one(sp["contracts.q"])}
          />
        </div>
      </div>
    </PageShell>
  );
}
