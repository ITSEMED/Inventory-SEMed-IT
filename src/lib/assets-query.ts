import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { getAssetRepairAggregates } from "@/lib/queries/asset-repair-cost";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import type { AssetRow } from "@/components/assets/asset-list-table";

// Prisma ไม่ JOIN relation ที่ซ้อนกัน แต่ยิงเป็น query แยก "หนึ่งอันต่อหนึ่ง relation" แล้วเย็บใน JS
// → ทุก relation ที่ใส่มา = อีก 1 round-trip + payload ที่ส่งต่อไป client
// ตารางรายละเอียดพวกนี้ผูกกับหมวดแบบ 1:1 อยู่แล้ว (คอมพิวเตอร์ไม่มีวันมี mobileDetails) การดึงมา
// ทุกหมวดจึงได้ null เปล่าๆ ทุกแถว — ดึงเฉพาะหมวดที่ใช้จริง ลดทั้งเวลา query และขนาดข้อมูลที่ส่ง
const NEEDS: Record<string, readonly string[]> = {
  computerSpecs:  ["01"],
  upsDetails:     ["05"],
  mobileDetails:  ["07", "09"],
  networkDetails: ["10", "11", "13"],
  phoneDetails:   ["06"],
  // จอที่ผูกกับคอม — คอลัมน์นี้เป็นฟีเจอร์เฉพาะตารางคอมพิวเตอร์ (โชว์ "จอที่ผูก" ในแถวคอม)
  // ไม่ใช่การผูกอุปกรณ์ทั่วไป (นั่นคือ parentAsset ด้านล่าง ซึ่งผูกได้ทุกหมวดแล้ว) — อย่าขยายให้หมวดอื่น
  // ใช้ด้วยเข้าใจผิดว่าเป็นเรื่องเดียวกัน
  linkedChildren: ["01"],
};
const needs = (rel: keyof typeof NEEDS, code: string) => NEEDS[rel].includes(code);

/**
 * Fetch assets of a category, mapped to the client table row shape, + departments.
 *
 * ครอบด้วย unstable_cache แยกต่อ category code โดยอัตโนมัติ (Next ใช้ argument จริงตอนเรียกเป็นส่วนหนึ่ง
 * ของ cache key เสมอ ไม่ต้องใส่ code ซ้ำใน key parts array) — ใช้ร่วมกันทั้ง 17 หน้าหมวดอุปกรณ์ใต้
 * /assets/* (ไม่มีการกรองตามผู้ใช้ ทุกคนเห็นชุดเดียวกัน จึงแชร์ cache ข้าม request ได้ปลอดภัย)
 * revalidate สั้น (60 วิ) + updateTag(PAGE_CACHE_TAGS.assets) ที่ทุกจุดเขียน Asset ใน actions/assets.ts
 * กันตารางค้างเก่าหลังมีคนแก้ไข/เบิก/ปลดระวางอุปกรณ์
 */
export const getCategoryAssets = unstable_cache(
  async (code: string): Promise<{
    rows: AssetRow[];
    departments: { id: number; name: string }[];
    stats: { total: number; active: number; spare: number; repair: number; retired: number };
  }> => {
  const [assets, departments] = await Promise.all([
    prisma.asset.findMany({
      where: { category: { code } },
      select: {
        // เฉพาะคอลัมน์ที่ตารางใช้จริง (เดิม include ดึงทุกคอลัมน์ของ Asset)
        id: true, assetId: true, itemType: true, deviceName: true, brand: true, series: true,
        serialNo: true, location: true, status: true, warrantyEnd: true, assignedDate: true,
        purchasePrice: true, remark: true, screenSize: true, dateAdded: true, imageUrl: true,
        department: { select: { name: true } },
        assignedEmployee: { select: { fullName: true, nickname: true } },
        site: { select: { name: true, code: true } },
        vendor: { select: { name: true } },
        ...(needs("upsDetails", code) && { upsDetails: { select: { nextBatteryChangeDate: true } } }),
        ...(needs("computerSpecs", code) && { computerSpecs: { select: { deviceType: true, cpu: true, ram: true, osLicenseType: true, edrInstalled: true } } }),
        ...(needs("mobileDetails", code) && { mobileDetails: { select: { phoneNumber: true, imei: true, simPackage: true, simPackagePrice: true, simBillingCycle: true, numberLabel: true } } }),
        ...(needs("networkDetails", code) && { networkDetails: { select: { ipAddress: true, port: true, deviceNumber: true, label: true } } }),
        ...(needs("phoneDetails", code) && { phoneDetails: { select: { phoneNumber: true } } }),
        // อุปกรณ์หลักที่ผูกอยู่ — ผูกได้ทุกหมวดแล้ว (เดิมจำกัดแค่จอมอนิเตอร์) เลยดึงทุกหมวดเสมอ
        parentAsset: { select: { assetId: true, deviceName: true, category: { select: { nameTh: true } } } },
        // จอ/อุปกรณ์ที่ผูกกับเครื่องนี้ (แสดงในหน้าคอมพิวเตอร์) — เฉพาะจอมอนิเตอร์ (หมวด 02)
        ...(needs("linkedChildren", code) && {
          linkedChildren: {
            where: { category: { code: "02" } },
            select: { assetId: true, brand: true, series: true, screenSize: true },
            orderBy: { assetId: "asc" as const },
          },
        }),
        inspections: { select: { fiscalYear: true } },
      },
      orderBy: { assetId: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  // Batch-sign photo URLs (used by the card/grid view) so the list page
  // doesn't need one storage round-trip per asset.
  const photoPaths = assets.map((a) => a.imageUrl).filter((p): p is string => !!p);
  const [signedPhotos, repairAggs] = await Promise.all([
    getSignedUrls(photoPaths),
    // "ซ่อม N ครั้ง · ฿X" — คำนวณครั้งเดียวทั้งหมวด แหล่งเดียวกับหน้ารายละเอียดอุปกรณ์ (getAssetRepairAggregates)
    getAssetRepairAggregates(assets.map((a) => a.id)),
  ]);

  // relation ที่ไม่เกี่ยวกับหมวดนี้ไม่ได้ถูก select มา (ดู NEEDS ด้านบน) — อ่านผ่านตัวช่วยที่ยอมให้ field หายไป
  // ผลลัพธ์เท่าเดิมทุกประการ เพราะถ้าดึงมาก็เป็น null/[] อยู่ดี
  type Rel = Partial<{
    upsDetails: { nextBatteryChangeDate: Date | null } | null;
    computerSpecs: { deviceType: string | null; cpu: string | null; ram: string | null; osLicenseType: string | null; edrInstalled: boolean | null } | null;
    mobileDetails: { phoneNumber: string | null; imei: string | null; simPackage: string | null; simPackagePrice: unknown; simBillingCycle: string | null; numberLabel: string | null } | null;
    networkDetails: { ipAddress: string | null; port: number | null; deviceNumber: number | null; label: string | null } | null;
    phoneDetails: { phoneNumber: string | null } | null;
    linkedChildren: { assetId: string; brand: string | null; series: string | null; screenSize: string | null }[];
  }>;

  const rows: AssetRow[] = (assets as (typeof assets[number] & Rel)[]).map((a) => ({
    id: a.id,
    assetId: a.assetId,
    itemType: a.itemType,
    deviceName: a.deviceName,
    brand: a.brand,
    series: a.series,
    serialNo: a.serialNo,
    location: a.location,
    status: a.status,
    warrantyEnd: a.warrantyEnd,
    assignedDate: a.assignedDate,
    purchasePrice: a.purchasePrice ? Number(a.purchasePrice) : null,
    remark: a.remark,
    screenSize: a.screenSize,
    assignedEmployee: a.assignedEmployee,
    department: a.department,
    vendorName: a.vendor?.name ?? null,
    siteName: a.site?.name ?? null,
    dateAdded: a.dateAdded,
    upsNextBattery: a.upsDetails?.nextBatteryChangeDate ?? null,
    parentAsset: a.parentAsset ? { assetId: a.parentAsset.assetId, deviceName: a.parentAsset.deviceName, categoryName: a.parentAsset.category.nameTh } : null,
    linkedMonitors: (a.linkedChildren ?? []).map((m) => ({ assetId: m.assetId, brand: m.brand, series: m.series, screenSize: m.screenSize })),
    cpu: a.computerSpecs?.cpu ?? null,
    ram: a.computerSpecs?.ram ?? null,
    deviceType: a.computerSpecs?.deviceType ?? null,
    osLicenseType: a.computerSpecs?.osLicenseType ?? null,
    edrInstalled: a.computerSpecs?.edrInstalled ?? null,
    phoneNumber: a.mobileDetails?.phoneNumber ?? null,
    imei: a.mobileDetails?.imei ?? null,
    numberLabel: a.mobileDetails?.numberLabel ?? null,
    deskPhoneNumber: a.phoneDetails?.phoneNumber ?? null,
    simPackage: a.mobileDetails?.simPackage ?? null,
    simPackagePrice: a.mobileDetails?.simPackagePrice ? Number(a.mobileDetails.simPackagePrice) : null,
    simBillingCycle: a.mobileDetails?.simBillingCycle ?? null,
    ipAddress: a.networkDetails?.ipAddress ?? null,
    port: a.networkDetails?.port ?? null,
    deviceNumber: a.networkDetails?.deviceNumber ?? null,
    label: a.networkDetails?.label ?? null,
    inspectedYears: a.inspections.map((i) => i.fiscalYear),
    photoUrl: a.imageUrl ? signedPhotos[a.imageUrl] ?? null : null,
    repairCount: repairAggs.get(a.id)?.repairCount ?? 0,
    repairCost: repairAggs.get(a.id)?.repairCost ?? 0,
    // "กำลังซ่อม" มาจากใบซ่อมที่เปิดอยู่ ไม่ใช่ a.status — ดู getAssetRepairAggregates
    openRepair: repairAggs.get(a.id)?.openTicket ?? null,
  }));

  const stats = {
    total: rows.length,
    active: rows.filter((r) => r.status === "active").length,
    spare: rows.filter((r) => r.status === "spare").length,
    repair: rows.filter((r) => r.status === "repair").length,
    retired: rows.filter((r) => r.status === "retired").length,
  };

    return { rows, departments, stats };
  },
  ["category-assets"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.assets] }
);
