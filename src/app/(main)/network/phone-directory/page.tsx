export const dynamic = "force-dynamic";

import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PhoneDirectoryTable, type PhoneEntry } from "./phone-directory-table";
import { SimSection, type SimRow } from "./sim-section";
import { listUnlinkedSimAssets } from "@/lib/actions/sim";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

/** เบอร์ตั้งโต๊ะ/เบอร์ลอยอื่นๆ — ไม่รวมมือถือ/ซิมเราเตอร์อีกต่อไป (ย้ายไปโมเดล Sim แล้ว ดู sim-section.tsx) */
async function getOtherPhoneEntries(): Promise<PhoneEntry[]> {
  const [assets, standalone] = await Promise.all([
    prisma.asset.findMany({
      where: { phoneDetails: { phoneNumber: { not: null } } },
      include: { phoneDetails: true, department: true, category: true, site: true },
      orderBy: { assetId: "asc" },
    }),
    prisma.phoneDirectoryEntry.findMany({
      where: { deletedAt: null },
      include: { department: true, site: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const entries: PhoneEntry[] = [];
  for (const asset of assets) {
    if (!asset.phoneDetails?.phoneNumber) continue;
    entries.push({
      source: "asset", assetId: asset.id, assetCode: asset.assetId, deviceName: asset.deviceName,
      category: asset.category.nameTh, department: asset.department?.name ?? null, site: asset.site?.name ?? null,
      number: asset.phoneDetails.phoneNumber, kind: "โทรตั้งโต๊ะ",
    });
  }
  for (const e of standalone) {
    entries.push({
      source: "standalone", id: e.id, assetId: null, assetCode: null, deviceName: e.label,
      category: "เบอร์ลอย (ไม่ผูกอุปกรณ์)", department: e.department?.name ?? null, site: e.site?.name ?? null,
      number: e.number, kind: e.kind as PhoneEntry["kind"], note: e.note, departmentId: e.departmentId, siteId: e.siteId,
    });
  }
  return entries;
}

function toSimRow(s: {
  id: number; phoneNumber: string; imei: string | null; carrier: string | null; simType: string | null;
  packageName: string | null; monthlyPrice: unknown; billingCycle: string | null; expiryDate: Date | null;
  companyOwned: boolean; status: string; notes: string | null;
  holderEmployee: { id: number; fullName: string } | null;
  asset: { id: number; assetId: string; deviceName: string | null; category: { nameTh: string } } | null;
}): SimRow {
  return {
    id: s.id, phoneNumber: s.phoneNumber, imei: s.imei, carrier: s.carrier, simType: s.simType,
    packageName: s.packageName, monthlyPrice: s.monthlyPrice != null ? Number(s.monthlyPrice) : null,
    billingCycle: s.billingCycle, expiryDate: s.expiryDate ? s.expiryDate.toISOString().slice(0, 10) : null,
    companyOwned: s.companyOwned, status: s.status, notes: s.notes,
    holderEmployee: s.holderEmployee,
    asset: s.asset ? { id: s.asset.id, assetId: s.asset.assetId, deviceName: s.asset.deviceName, categoryName: s.asset.category.nameTh } : null,
  };
}

// ครอบ query หนักที่ไม่ผูกกับผู้ใช้คนใดคนหนึ่ง — **ไม่รวม** listUnlinkedSimAssets() ตรงๆ เพราะข้างใน
// เรียก requireCap() ซึ่งอ่าน cookies() (dynamic API ที่ unstable_cache ห้ามใช้ข้างในเด็ดขาด — จะ throw
// runtime error) เรียกแยกนอกฟังก์ชัน cache แล้วรวมด้วย Promise.all แทน (แพทเทิร์นเดียวกับ getOperator()
// ของ /repairs/requests) revalidate 60 วิ + updateTag(PAGE_CACHE_TAGS.phoneDirectory) ที่ actions/sim.ts
const getCachedPhoneDirectoryData = unstable_cache(
  async () => {
    const in30 = new Date(); in30.setDate(in30.getDate() + 30);

    const [entries, departments, sites, simRowsRaw, expiringCount] = await Promise.all([
      getOtherPhoneEntries(),
      prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
      prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.sim.findMany({
        where: { deletedAt: null },
        include: { holderEmployee: { select: { id: true, fullName: true } }, asset: { select: { id: true, assetId: true, deviceName: true, category: { select: { nameTh: true } } } } },
        orderBy: { phoneNumber: "asc" },
      }),
      prisma.sim.count({ where: { deletedAt: null, expiryDate: { not: null, lte: in30 } } }),
    ]);

    return { entries, departments, sites, simRows: simRowsRaw.map(toSimRow), expiringCount };
  },
  ["phone-directory-page"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.phoneDirectory] }
);

export default async function PhoneDirectoryPage() {
  // เดิม sim query แบ่งหน้า/ค้นหาฝั่งเซิร์ฟเวอร์เอง (simPage/simQ ผ่าน URL) เพราะตารางเขียนมือไม่มี
  // ค้นหา/แบ่งหน้าในตัว — ย้ายมาใช้ <DataTable> แล้ว (2569-08-28 ผู้ใช้แจ้งว่าเลือกคอลัมน์เองไม่ได้)
  // ได้ค้นหา/แบ่งหน้า/เลือกคอลัมน์ฝั่ง client มาแทน เลยโหลดทั้งหมดมาครั้งเดียวเหมือนตารางเบอร์ตั้งโต๊ะ
  const [{ entries, departments, sites, simRows, expiringCount }, simAssetOptionsRaw] = await Promise.all([
    getCachedPhoneDirectoryData(),
    listUnlinkedSimAssets(),
  ]);

  const simAssetOptions = simAssetOptionsRaw.map((a) => ({
    id: a.id, assetId: a.assetId,
    deviceName: [a.deviceName, a.brand, a.series].filter(Boolean).join(" ") || null,
    brand: a.brand, categoryName: a.category.nameTh,
    // สถานที่ · แผนก — แยกเครื่องรุ่นเดียวกันในรายการเลือกได้
    where: [a.location?.trim(), a.department?.name].filter(Boolean).join(" · ") || null,
  }));

  return (
    <PageShell
      title="ทะเบียนเบอร์โทรภายในองค์กร"
      subtitle="ซิม (มือถือ/แท็บเล็ต/เราเตอร์) และเบอร์โต๊ะ/เบอร์ลอยอื่นๆ — สลับดูได้ที่แท็บด้านล่าง"
    >
      <Tabs defaultValue="sim">
        <TabsList>
          <TabsTrigger value="sim">เบอร์ซิมโทรศัพท์</TabsTrigger>
          <TabsTrigger value="desk">เบอร์โต๊ะ</TabsTrigger>
        </TabsList>
        <TabsContent value="sim">
          <SimSection sims={simRows} expiringCount={expiringCount} assetOptions={simAssetOptions} />
        </TabsContent>
        <TabsContent value="desk">
          <PhoneDirectoryTable entries={entries} departments={departments} sites={sites} />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
