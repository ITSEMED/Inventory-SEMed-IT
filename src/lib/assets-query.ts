import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { getAssetRepairAggregates } from "@/lib/queries/asset-repair-cost";
import type { AssetRow } from "@/components/assets/asset-list-table";

/** Fetch assets of a category, mapped to the client table row shape, + departments. */
export async function getCategoryAssets(code: string): Promise<{
  rows: AssetRow[];
  departments: { id: number; name: string }[];
  stats: { total: number; active: number; spare: number; repair: number; retired: number };
}> {
  const [assets, departments] = await Promise.all([
    prisma.asset.findMany({
      where: { category: { code } },
      select: {
        // เฉพาะคอลัมน์ที่ตารางใช้จริง (เดิม include ดึงทุกคอลัมน์ของ Asset)
        id: true, assetId: true, itemType: true, deviceName: true, brand: true, series: true,
        serialNo: true, location: true, status: true, warrantyEnd: true, assignedDate: true,
        purchasePrice: true, remark: true, screenSize: true, dateAdded: true, imageUrl: true,
        department: { select: { name: true } },
        assignedEmployee: { select: { fullName: true } },
        site: { select: { name: true, code: true } },
        vendor: { select: { name: true } },
        upsDetails: { select: { nextBatteryChangeDate: true } },
        computerSpecs: { select: { deviceType: true, cpu: true, ram: true, osLicenseType: true, edrInstalled: true } },
        mobileDetails: { select: { phoneNumber: true, imei: true, simPackage: true, simPackagePrice: true, simBillingCycle: true, numberLabel: true } },
        networkDetails: { select: { ipAddress: true, port: true, deviceNumber: true, label: true } },
        phoneDetails: { select: { phoneNumber: true } },
        parentAsset: { select: { assetId: true, deviceName: true } },
        // จอ/อุปกรณ์ที่ผูกกับเครื่องนี้ (แสดงในหน้าคอมพิวเตอร์) — เฉพาะจอมอนิเตอร์ (หมวด 02)
        linkedChildren: {
          where: { category: { code: "02" } },
          select: { assetId: true, brand: true, series: true, screenSize: true },
          orderBy: { assetId: "asc" },
        },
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

  const rows: AssetRow[] = assets.map((a) => ({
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
    parentComputer: a.parentAsset ? { assetId: a.parentAsset.assetId, deviceName: a.parentAsset.deviceName } : null,
    linkedMonitors: a.linkedChildren.map((m) => ({ assetId: m.assetId, brand: m.brand, series: m.series, screenSize: m.screenSize })),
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
  }));

  const stats = {
    total: rows.length,
    active: rows.filter((r) => r.status === "active").length,
    spare: rows.filter((r) => r.status === "spare").length,
    repair: rows.filter((r) => r.status === "repair").length,
    retired: rows.filter((r) => r.status === "retired").length,
  };

  return { rows, departments, stats };
}
