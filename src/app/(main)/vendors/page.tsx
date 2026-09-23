import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { AlertTriangle } from "lucide-react";
import { VendorListView, type VendorListRow, type ExpiringContract } from "@/components/vendors/vendor-list-view";
import { ContractDialog, type ContractDetail } from "@/components/contracts/contract-dialog";
import { getSignedUrls } from "@/lib/media";
import { CONTRACT_EXPIRY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

export const dynamic = "force-dynamic";

function daysTo(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d.getTime() - today.getTime()) / 86400000);
}

/** แถวผู้ให้บริการอย่างที่เก็บลง cache — เก็บ "path" ของโลโก้ไว้เฉย ๆ ยังไม่เซ็นเป็น signed URL */
type CachedVendorRow = Omit<VendorListRow, "logoUrl"> & { logoPath: string | null };
/** สัญญากำพร้าอย่างที่เก็บลง cache — ไฟล์แนบยังเป็น path ยังไม่เซ็นเช่นกัน */
type CachedOrphanContract = Omit<ContractDetail, "attachments"> & {
  attachments: { id: number; fileName: string | null; contentType: string | null; filePath: string }[];
};

// ครอบเฉพาะ query หนัก — ไม่ผูกกับผู้ใช้คนใดคนหนึ่ง ทุกคนเห็นชุดเดียวกัน จึงแชร์ cache ข้าม request ได้ปลอดภัย
//
// ⚠️ ห้ามเซ็น signed URL (getSignedUrl/getSignedUrls) ไว้ข้างในฟังก์ชันที่ unstable_cache ครอบเด็ดขาด
// signed URL มีอายุแค่ 1 ชม. (TTL ใน lib/media.ts) แต่ unstable_cache เก็บค่าที่เซ็นไว้ข้ามคำขอ/ข้าม
// deployment และเป็น stale-while-revalidate — พอหน้านี้ไม่มีคนเปิดนานเกิน 1 ชม. คำขอแรกที่กลับมาเปิด
// จะได้ "ค่าเก่า" ที่โทเคนหมดอายุไปแล้วเสิร์ฟกลับไปก่อน (แล้วค่อยรีเฟรชเบื้องหลัง) เบราว์เซอร์โหลดรูปไม่ได้
// = โลโก้หายไปเฉย ๆ โดยไม่มี error ให้เห็นในหน้า (บั๊กจริงที่เจอบนหน้านี้ 2569-09-17)
// → cache แค่ "path" ของไฟล์ แล้วเซ็นทีหลังนอก cache ทุกคำขอเสมอ (ยิง Storage ครั้งเดียวแบบ batch)
// revalidate 60 วิ + updateTag(PAGE_CACHE_TAGS.vendors) ที่ revalidateVendors()/revalidateAll() ใน
// actions/vendor.ts และ actions/contracts.ts (จุดเขียน Vendor/Contract หลัก — ตารางลูกอื่นที่โยง
// เข้ามานับ (repairs/assets/stock ฯลฯ) ปล่อยให้ตัวเลขคลาดได้ถึง 60 วิ เหมือนหน้า /assets, /stock)
const getCachedVendorsData = unstable_cache(
  async () => {
  // vendors/orphanContracts/allAssets/sites เป็นอิสระต่อกัน — ยิงพร้อมกันกัน request waterfall
  const [vendors, orphanContractsRaw, allAssets, sites, vendorOptions] = await Promise.all([
    prisma.vendor.findMany({
      include: {
        // ผู้ติดต่อหลัก (VendorContact) — Vendor.contact/phone เดิม deprecated แล้ว ต้อง orderBy+take(1)
        // เสมอ ห้าม where:{isPrimary:true} เพราะ isPrimary ไม่มี unique constraint และบางร้านอาจไม่มี
        // แถวไหนตั้ง primary ไว้เลย (เช่นหลังรวมร้าน) — orderBy แบบนี้เลือก "ที่ใกล้เคียงหลักที่สุด" เสมอ
        contacts: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { name: true, phone: true } },
        contracts: {
          where: { deletedAt: null },
          select: {
            id: true, contractNo: true, title: true, endDate: true, value: true,
            // "ทรัพย์สินที่ดูแล" ต้องนับจากเครื่องที่ผูกกับสัญญาบริการ (ContractAsset) ไม่ใช่ Asset.vendorId ("ผู้ขาย")
            assets: { select: { assetId: true } },
          },
        },
        // นับของที่ผูกอยู่ครบทุกความสัมพันธ์ — ใช้ทั้งโชว์ป้าย "ผูกอยู่ N รายการ" และกันลบ
        // ต้องครบทุกทาง ไม่งั้นรวม/ลบแล้วของที่ไม่ได้นับจะกลายเป็นกำพร้า (ดู VENDOR_RELATIONS)
        // systemIncidents เพิ่ม 2569-09-23 — เดิมไม่นับ ทำให้ลบร้านที่ผูกเหตุขัดข้องอยู่ผ่านไปได้เงียบๆ
        _count: {
          select: {
            assets: true, repairTickets: true, assetComponents: true, upsBatteryReplacements: true,
            printerTonerReplacements: true, budgetExpenses: true, stockTransactions: true,
            contracts: true, maintenanceVisits: true, procurementRequests: true, systemIncidents: true,
            contacts: true,
          },
        },
      },
      orderBy: { name: "asc" },
    }),
    // สัญญาที่ไม่ได้ผูกผู้ขาย (vendorId: null) เดิมไม่โผล่ที่ไหนในระบบเลย เพราะหน้านี้ query จาก
    // Vendor.findMany เท่านั้น — พนักงานพิมพ์ชื่อผู้ขายผิดตัวอักษรเดียว (Combobox allowCreate ไม่บังคับ
    // ให้ตรงกับ vendor ที่มีอยู่) สัญญาจะ "หาย" แบบเงียบๆ ทั้งที่ alert (เตือนใกล้หมดอายุ) ยังจับได้อยู่
    // แต่ลิงก์ปลายทางพาไปหน้าที่ไม่มีทางแสดงสัญญานั้น — แสดงเป็นการ์ดแยกต่างหากกันไม่ให้หายไปจริง
    prisma.contract.findMany({
      where: { vendorId: null, deletedAt: null },
      include: {
        assets: { include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true, status: true, warrantyEnd: true } } } },
        attachments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { endDate: "asc" },
    }),
    prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const orphanContracts: CachedOrphanContract[] = orphanContractsRaw.map((c) => ({
    id: c.id, contractNo: c.contractNo, title: c.title, kind: c.kind,
    vendorId: c.vendorId, vendorName: c.vendorName, siteId: c.siteId,
    slaTerms: c.slaTerms, contactName: c.contactName, contactPhone: c.contactPhone, contactEmail: c.contactEmail, contactNote: c.contactNote,
    value: c.value != null ? Number(c.value) : null, billingCycle: c.billingCycle,
    startDate: c.startDate.toISOString(), endDate: c.endDate.toISOString(), autoRenew: c.autoRenew, notes: c.notes,
    assetIds: c.assets.map((ca) => ca.asset.id),
    attachments: c.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, filePath: a.filePath })),
  }));

  const expiring: ExpiringContract[] = [];
  const rows: CachedVendorRow[] = vendors.map((v) => {
    let expiringCount = 0;
    let expiredCount = 0;
    let totalValue = 0;
    const assetIds = new Set<number>();
    for (const c of v.contracts) {
      const value = c.value != null ? Number(c.value) : null;
      if (value != null) totalValue += value;
      const daysLeft = daysTo(c.endDate);
      if (daysLeft < 0) {
        expiredCount++;
      } else if (daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS) {
        expiringCount++;
        expiring.push({ id: c.id, contractNo: c.contractNo, title: c.title, vendorId: v.id, vendorLabel: v.name, value, daysLeft });
      }
      for (const ca of c.assets) assetIds.add(ca.assetId);
    }
    return {
      id: v.id,
      name: v.name,
      logoPath: v.logoUrl,
      contact: v.contacts[0]?.name ?? null,
      phone: v.contacts[0]?.phone ?? null,
      contactCount: v._count.contacts,
      rating: v.rating,
      serviceType: v.serviceType,
      status: v.status,
      contractCount: v.contracts.length,
      expiringCount,
      expiredCount,
      assetCount: assetIds.size,
      totalValue,
      // ห้ามรวม v._count.contacts เข้ายอดนี้ — VendorContact ไม่ใช่หนึ่งใน VENDOR_RELATIONS
      // (ย้ายตามร้านตอนรวมได้เอง ไม่ต้องกันลบเพราะมันไป) รวมเข้าไปจะทำให้ป้าย "ผูกอยู่ N รายการ"
      // และตัวเลขกันลบพองเกินจริงทันทีที่ร้านมีผู้ติดต่อ
      usage: Object.entries(v._count).filter(([k]) => k !== "contacts").reduce((s, [, n]) => s + n, 0),
    };
  });
  expiring.sort((a, b) => a.daysLeft - b.daysLeft);

  // "ใช้งานอยู่" ต้องไม่นับสัญญาที่วันหมดอายุผ่านไปแล้ว (deletedAt: null แค่แปลว่ายังไม่ถูกลบ ไม่ได้แปลว่ายังไม่หมดอายุ)
  const stats = {
    activeVendorCount: rows.filter((r) => r.contractCount - r.expiredCount > 0).length,
    activeContractCount: rows.reduce((sum, r) => sum + (r.contractCount - r.expiredCount), 0),
    expiringSoonCount: rows.reduce((sum, r) => sum + r.expiringCount, 0),
    totalContractValue: rows.reduce((sum, r) => sum + r.totalValue, 0),
  };

  const assetOptions = allAssets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }));

  return { orphanContracts, rows, stats, expiring, assetOptions, sites, vendorOptions };
  },
  ["vendors-page"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.vendors] }
);

export default async function ContractsPage() {
  const { orphanContracts: cachedOrphans, rows: cachedRows, stats, expiring, assetOptions, sites, vendorOptions } =
    await getCachedVendorsData();

  // เซ็น signed URL ตรงนี้ "ทุกคำขอ" — นอก unstable_cache เสมอ (ดูเหตุผลเต็มที่คำเตือนด้านบน)
  // ยิง Storage ครั้งเดียวแบบ batch ทั้งโลโก้และไฟล์แนบ จึงไม่ได้แพงกว่าเดิม
  const signed = await getSignedUrls([
    ...cachedRows.map((r) => r.logoPath).filter((p): p is string => !!p),
    ...cachedOrphans.flatMap((c) => c.attachments.map((a) => a.filePath)),
  ]);
  const rows: VendorListRow[] = cachedRows.map(({ logoPath, ...r }) => ({
    ...r,
    logoUrl: logoPath ? signed[logoPath] ?? null : null,
  }));
  const orphanContracts: ContractDetail[] = cachedOrphans.map((c) => ({
    ...c,
    attachments: c.attachments.map((a) => ({
      id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null,
    })),
  }));

  return (
    <PageShell title="สัญญาบริการ / SLA" subtitle="ภาพรวมผู้ให้บริการภายนอกและสัญญาบริการ">
      <div className="space-y-5">
        {orphanContracts.length > 0 && (
          <Card className="rounded-xl border border-warm/30 bg-warm/[0.06]">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-sm text-warm">
                <AlertTriangle className="h-4 w-4" /> สัญญาที่ยังไม่ได้ผูกผู้ขาย
              </CardTitle>
              <span className="rounded-full border border-warm/30 bg-warm/10 px-2.5 py-0.5 text-2xs font-semibold tabular-nums text-warm">
                {orphanContracts.length} ฉบับ
              </span>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <p className="text-xs text-muted-foreground">
                สัญญาเหล่านี้ไม่ปรากฏในตารางผู้ให้บริการด้านล่าง (เพราะไม่มีผู้ขายผูกอยู่) กด &quot;แก้ไข&quot; เพื่อเลือกผู้ขายที่ถูกต้อง
              </p>
              {orphanContracts.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warm/20 bg-background/40 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{c.title} <span className="font-mono text-2xs text-muted-foreground">{c.contractNo}</span></p>
                    <p className="text-2xs text-muted-foreground">{c.vendorName || "ไม่ระบุชื่อผู้ขาย"}</p>
                  </div>
                  <ContractDialog assets={assetOptions} vendors={vendorOptions} sites={sites} contract={c} triggerLabel="แก้ไข" triggerVariant="outline" />
                </div>
              ))}
            </CardContent>
          </Card>
        )}
        <VendorListView vendors={rows} stats={stats} expiring={expiring} />
      </div>
    </PageShell>
  );
}
