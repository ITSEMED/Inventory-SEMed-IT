import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { VendorSubnav } from "@/components/layout/module-subnavs";
import { NxVendors } from "@/components/vendors/nx-vendors";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getSignedUrls } from "@/lib/media";
import { daysUntil, todayISOInThailand } from "@/lib/utils";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import type { VendorContract, VendorRow } from "@/lib/vendors/vendor-view.pure";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/**
 * แถวผู้ให้บริการอย่างที่เก็บลง cache — เก็บ "path" ของโลโก้ (ยังไม่เซ็น) และ "วันสิ้นสุด" ของสัญญา (ยังไม่นับวันคงเหลือ)
 * ทั้งสองอย่างผูกกับเวลาที่เปิดหน้า จึงเติมนอกฟังก์ชันแคชทุกคำขอ
 */
type CachedContract = Omit<VendorContract, "daysLeft"> & { endDate: string };
type CachedVendorRow = Omit<VendorRow, "logoUrl" | "contracts"> & { logoPath: string | null; contracts: CachedContract[] };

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
// ค่าที่คืนเป็น JSON ล้วน (วันที่เป็นข้อความ yyyy-mm-dd) · เปลี่ยนรูปร่างของค่าที่คืนเมื่อไรให้เปลี่ยนคีย์ของแคชด้วย
// (ค่าเก่าที่ค้างอยู่ไม่มีฟิลด์ใหม่ หน้าจะพังตอน cache hit)
const getCachedVendorsData = unstable_cache(
  async (): Promise<CachedVendorRow[]> => {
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
            _count: { select: { assets: true } },
          },
          orderBy: { endDate: "asc" },
        },
        // นับของที่ผูกอยู่ครบทุกความสัมพันธ์ — ใช้ทั้งโชว์ "เราใช้ร้านนี้ทำอะไร" และกันลบ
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

    return vendors.map((v) => {
      // ห้ามรวมผู้ติดต่อเข้ายอดของที่ผูกอยู่ — VendorContact ไม่ใช่หนึ่งใน VENDOR_RELATIONS
      // (ย้ายตามร้านตอนรวมได้เอง ไม่ต้องกันลบเพราะมันไป) รวมเข้าไปจะทำให้ตัวเลขกันลบพองเกินจริง
      const { contacts: contactCount, ...use } = v._count;
      return {
        id: v.id,
        name: v.name,
        logoPath: v.logoUrl,
        contact: v.contacts[0]?.name ?? null,
        phone: v.contacts[0]?.phone ?? null,
        contactCount,
        rating: v.rating,
        serviceType: v.serviceType,
        status: v.status,
        contracts: v.contracts.map((c) => ({
          id: c.id, contractNo: c.contractNo, title: c.title,
          value: c.value != null ? Number(c.value) : null,
          endDate: c.endDate.toISOString().slice(0, 10),
          assetCount: c._count.assets,
        })),
        use,
      };
    });
  },
  ["vendors-page-v2"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.vendors] }
);

/** ทะเบียนผู้ให้บริการ — หน้าจอ: components/vendors/nx-vendors.tsx · ตรรกะ: lib/vendors/vendor-view.pure.ts */
export default async function VendorsPage({ searchParams }: { searchParams: Promise<{ view?: string; v?: string }> }) {
  const denied = await viewGate("masterdata:view");
  if (denied) return denied;
  const [{ view, v }, cachedRows] = await Promise.all([searchParams, getCachedVendorsData()]);

  // เซ็น signed URL ตรงนี้ "ทุกคำขอ" — นอก unstable_cache เสมอ (ดูเหตุผลเต็มที่คำเตือนด้านบน)
  const signed = await getSignedUrls(cachedRows.map((r) => r.logoPath).filter((p): p is string => !!p));
  // วันคงเหลือของสัญญาคิดฝั่ง server ตามเวลาไทย แล้วส่งลง client (ไม่คิดซ้ำในเบราว์เซอร์)
  const rows: VendorRow[] = cachedRows.map(({ logoPath, contracts, ...r }) => ({
    ...r,
    logoUrl: logoPath ? signed[logoPath] ?? null : null,
    contracts: contracts.map(({ endDate, ...c }) => ({ ...c, daysLeft: daysUntil(endDate) ?? 0 })),
  }));

  const selected = Number(v);
  return (
    <PageShell title="ผู้ให้บริการ" subtitle="ร้านและบริษัทที่เราซื้อของ ส่งซ่อม หรือทำสัญญาด้วย" subnav={<VendorSubnav />}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxVendors vendors={rows} todayISO={todayISOInThailand()} initialView={view === "table" ? "table" : "book"}
            initialSelected={Number.isInteger(selected) && selected > 0 ? selected : null} />
        </div>
      </div>
    </PageShell>
  );
}
