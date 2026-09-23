import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { VendorSubnav } from "@/components/layout/module-subnavs";
import { VendorListView, type VendorListRow, type ExpiringContract } from "@/components/vendors/vendor-list-view";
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
//
// 2569-09-23 — สัญญาที่ไม่ได้ผูกผู้ขายเดิมโผล่เป็นการ์ดเตือนแยกต่างหากในหน้านี้ (query
// prisma.contract.findMany({vendorId:null}) เพิ่มขึ้นมาอีกก้อน) ย้ายไปเป็นชิปกรอง "ยังไม่ผูกผู้ขาย"
// ใน /contracts แทนแล้ว (ทะเบียนสัญญาแยกออกมาเป็นหน้าของตัวเอง) หน้านี้จึงตัด query/การ์ดนั้นทิ้ง
// เหลือแค่ข้อมูลของผู้ให้บริการล้วน ๆ
const getCachedVendorsData = unstable_cache(
  async () => {
  const vendors = await prisma.vendor.findMany({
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
    });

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

  return { rows, stats, expiring };
  },
  ["vendors-page"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.vendors] }
);

export default async function VendorsPage() {
  const { rows: cachedRows, stats, expiring } = await getCachedVendorsData();

  // เซ็น signed URL ตรงนี้ "ทุกคำขอ" — นอก unstable_cache เสมอ (ดูเหตุผลเต็มที่คำเตือนด้านบน)
  const signed = await getSignedUrls(cachedRows.map((r) => r.logoPath).filter((p): p is string => !!p));
  const rows: VendorListRow[] = cachedRows.map(({ logoPath, ...r }) => ({
    ...r,
    logoUrl: logoPath ? signed[logoPath] ?? null : null,
  }));

  return (
    <PageShell title="ผู้ให้บริการ" subtitle="ทะเบียนผู้ให้บริการภายนอก" subnav={<VendorSubnav />}>
      <VendorListView vendors={rows} stats={stats} expiring={expiring} />
    </PageShell>
  );
}
