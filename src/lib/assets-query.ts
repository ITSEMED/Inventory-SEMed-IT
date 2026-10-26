import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getAssetRepairAggregates } from "@/lib/queries/asset-repair-cost";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import type { AssetRow } from "@/components/assets/asset-list-table";

/** แถวอย่างที่เก็บลง cache — เก็บ "path" ของรูปไว้เฉย ๆ ยังไม่เซ็นเป็น signed URL (ดู getCategoryAssets) */
type CachedAssetRow = Omit<AssetRow, "photoUrl"> & { photoPath: string | null };

// Prisma ไม่ JOIN relation ที่ซ้อนกัน แต่ยิงเป็น query แยก "หนึ่งอันต่อหนึ่ง relation" แล้วเย็บใน JS
// → ทุก relation ที่ใส่มา = อีก 1 round-trip + payload ที่ส่งต่อไป client
// ตารางรายละเอียดพวกนี้ผูกกับหมวดแบบ 1:1 อยู่แล้ว (คอมพิวเตอร์ไม่มีวันมี mobileDetails) การดึงมา
// ทุกหมวดจึงได้ null เปล่าๆ ทุกแถว — ดึงเฉพาะหมวดที่ใช้จริง ลดทั้งเวลา query และขนาดข้อมูลที่ส่ง
const NEEDS: Record<string, readonly string[]> = {
  computerSpecs:  ["01"],
  agentDevice:    ["01"],
  upsDetails:     ["05"],
  mobileDetails:  ["07", "09"],
  // ชุดเดียวกับ CATEGORY_RELATIONS.networkDetails (หมวดที่ฟอร์มให้กรอก IP) — ไม่งั้นคอลัมน์ IP ไม่ขึ้นในหมวดเหล่านั้น
  networkDetails: ["01", "06", "07", "09", "10", "11", "12", "13", "14"],
  phoneDetails:   ["06"],
  // ที่ตั้งของทีวีอยู่ในตารางย่อย (AssetTvDetail.locationDesc) ไม่ใช่ Asset.location — ดูกฎข้อ 2 ใน CLAUDE.md
  tvDetails:      ["08"],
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
 *
 * ⚠️ ห้ามเซ็น signed URL ของรูป (getSignedUrls) ไว้ข้างในนี้เด็ดขาด — ดูเหตุผลเต็มที่ getCategoryAssets
 * ด้านล่าง (คืนแค่ photoPath ออกไป แล้วเซ็นข้างนอกทุกคำขอ)
 */
const getCachedCategoryAssets = unstable_cache(
  async (code: string): Promise<{
    rows: CachedAssetRow[];
    departments: { id: number; name: string }[];
    stats: { total: number; active: number; spare: number; repair: number; retired: number };
  }> => {
  const [assets, departments] = await Promise.all([
    prisma.asset.findMany({
      where: { category: { code } },
      select: {
        // เฉพาะคอลัมน์ที่ตารางใช้จริง (เดิม include ดึงทุกคอลัมน์ของ Asset)
        id: true, assetId: true, previousAssetIds: true, itemType: true, deviceName: true, brand: true, series: true,
        serialNo: true, location: true, status: true, warrantyEnd: true, assignedDate: true,
        purchasePrice: true, remark: true, screenSize: true, dateAdded: true, imageUrl: true,
        department: { select: { name: true } },
        assignedEmployee: { select: { fullName: true, nickname: true } },
        site: { select: { name: true, code: true } },
        vendor: { select: { name: true } },
        ...(needs("agentDevice", code) && { agentDevice: { select: { lastHeartbeatAt: true } } }),
        ...(needs("upsDetails", code) && { upsDetails: { select: { nextBatteryChangeDate: true } } }),
        ...(needs("computerSpecs", code) && { computerSpecs: { select: { deviceType: true, cpu: true, ram: true, osLicenseType: true, edrInstalled: true } } }),
        ...(needs("mobileDetails", code) && { mobileDetails: { select: { phoneNumber: true, imei: true, simPackage: true, simPackagePrice: true, simBillingCycle: true, numberLabel: true } } }),
        ...(needs("networkDetails", code) && { networkDetails: { select: { ipAddress: true, port: true, deviceNumber: true, label: true } } }),
        ...(needs("phoneDetails", code) && { phoneDetails: { select: { phoneNumber: true } } }),
        ...(needs("tvDetails", code) && { tvDetails: { select: { locationDesc: true } } }),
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
        // รายการ เบิก/โอน/คืน ล่าสุดที่ยังไม่ถูกยกเลิก — ใช้หาชื่อผู้เบิกที่พิมพ์เอง (ไม่ได้ผูกพนักงาน)
        movements: {
          where: { voidedAt: null, movementType: { in: ["assign", "transfer", "return"] } },
          orderBy: [{ movementDate: "desc" }, { id: "desc" }],
          take: 1,
          select: { movementType: true, recipientName: true },
        },
      },
      orderBy: { assetId: "asc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  // "ซ่อม N ครั้ง · ฿X" — คำนวณครั้งเดียวทั้งหมวด แหล่งเดียวกับหน้ารายละเอียดอุปกรณ์ (getAssetRepairAggregates)
  const repairAggs = await getAssetRepairAggregates(assets.map((a) => a.id));

  // relation ที่ไม่เกี่ยวกับหมวดนี้ไม่ได้ถูก select มา (ดู NEEDS ด้านบน) — อ่านผ่านตัวช่วยที่ยอมให้ field หายไป
  // ผลลัพธ์เท่าเดิมทุกประการ เพราะถ้าดึงมาก็เป็น null/[] อยู่ดี
  type Rel = Partial<{
    upsDetails: { nextBatteryChangeDate: Date | null } | null;
    computerSpecs: { deviceType: string | null; cpu: string | null; ram: string | null; osLicenseType: string | null; edrInstalled: boolean | null } | null;
    mobileDetails: { phoneNumber: string | null; imei: string | null; simPackage: string | null; simPackagePrice: unknown; simBillingCycle: string | null; numberLabel: string | null } | null;
    networkDetails: { ipAddress: string | null; port: number | null; deviceNumber: number | null; label: string | null } | null;
    phoneDetails: { phoneNumber: string | null } | null;
    tvDetails: { locationDesc: string | null } | null;
    agentDevice: { lastHeartbeatAt: Date | null } | null;
    linkedChildren: { assetId: string; brand: string | null; series: string | null; screenSize: string | null }[];
  }>;

  const rows: CachedAssetRow[] = (assets as (typeof assets[number] & Rel)[]).map((a) => ({
    id: a.id,
    assetId: a.assetId,
    previousAssetIds: a.previousAssetIds,
    itemType: a.itemType,
    deviceName: a.deviceName,
    brand: a.brand,
    series: a.series,
    serialNo: a.serialNo,
    location: a.location ?? a.tvDetails?.locationDesc ?? null,
    status: a.status,
    warrantyEnd: a.warrantyEnd,
    assignedDate: a.assignedDate,
    purchasePrice: a.purchasePrice ? Number(a.purchasePrice) : null,
    remark: a.remark,
    screenSize: a.screenSize,
    assignedEmployee: a.assignedEmployee,
    // ถือโดยคนที่พิมพ์ชื่อเอง: ใช้งานอยู่ ไม่ผูกพนักงาน และรายการล่าสุดในกลุ่ม เบิก/โอน/คืน คือเบิกหรือโอนที่มีชื่อ
    recipientName: a.status === "active" && !a.assignedEmployee && a.movements[0] && a.movements[0].movementType !== "return"
      ? a.movements[0].recipientName?.trim() || null : null,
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
    // ISO string (ไม่ใช่ Date) — แถวนี้ผ่าน unstable_cache ซึ่งแปลง Date เป็น string ตอน cache hit
    agentLastSeen: a.agentDevice?.lastHeartbeatAt?.toISOString() ?? null,
    // ผูก Agent แล้วหรือยัง (แยกจาก agentLastSeen เพราะผูกแล้วแต่ยังไม่เคยรายงานก็ได้) — undefined = หมวดที่ไม่มี Agent
    hasAgent: needs("agentDevice", code) ? a.agentDevice != null : undefined,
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
    photoPath: a.imageUrl,
    repairCount: repairAggs.get(a.id)?.repairCount ?? 0,
    repairCost: repairAggs.get(a.id)?.repairCost ?? 0,
    // "กำลังซ่อม" มาจากใบซ่อมที่เปิดอยู่ ไม่ใช่ a.status — ดู getAssetRepairAggregates
    openRepair: repairAggs.get(a.id)?.openTicket ?? null,
  }));

  const stats = {
    // เครื่องที่โอนออกนอกองค์กรยังอยู่ในรายการ (กรองดูได้) แต่ไม่นับเป็นทรัพย์สินขององค์กร
    total: rows.filter((r) => r.status !== "transferred").length,
    active: rows.filter((r) => r.status === "active").length,
    spare: rows.filter((r) => r.status === "spare").length,
    repair: rows.filter((r) => r.openRepair != null).length,
    retired: rows.filter((r) => r.status === "retired").length,
  };

    return { rows, departments, stats };
  },
  ["category-assets"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.assets] }
);

/**
 * เวอร์ชันที่หน้าเว็บเรียกจริง — เซ็น signed URL ของรูปอุปกรณ์ "นอก cache" ทุกคำขอเสมอ
 *
 * ⚠️ signed URL มีอายุแค่ 1 ชม. (TTL ใน lib/media.ts) แต่ unstable_cache เก็บค่าที่เซ็นไว้ข้ามคำขอ/
 * ข้าม deployment และเป็น stale-while-revalidate — ถ้าเซ็นไว้ข้างใน พอหมวดไหนไม่มีคนเปิดนานเกิน 1 ชม.
 * คำขอแรกที่กลับมาเปิดจะได้ของเก่าที่โทเคนหมดอายุแล้ว เบราว์เซอร์โหลดรูปไม่ได้ = รูปหายเฉย ๆ โดยไม่มี
 * error ให้เห็น (บั๊กจริงที่เจอบนหน้า /vendors 2569-09-17 — จุดนี้เป็นแบบเดียวกัน)
 * การเซ็นเป็น batch ครั้งเดียวต่อคำขอ ไม่ได้แพงกว่าเดิม (query หนักยัง cache อยู่เหมือนเดิม)
 */
export async function getCategoryAssets(code: string): Promise<{
  rows: AssetRow[];
  departments: { id: number; name: string }[];
  stats: { total: number; active: number; spare: number; repair: number; retired: number };
}> {
  const { rows: cachedRows, departments, stats } = await getCachedCategoryAssets(code);
  // หน้ารายการธีม nx (asset-list-nx.tsx) ไม่แสดงรูปเลย — เดิมเซ็น signed URL รูปของทุกแถวทุกคำขอ (ยิง Storage
  // ฟรี ๆ ทุกครั้งที่เปิดหมวด) จึงไม่เซ็นแล้ว · ถ้ากลับมาแสดงรูปอีก ให้เซ็นตรงนี้ (นอก cache) ไม่ใช่ข้างใน
  const rows: AssetRow[] = cachedRows.map(({ photoPath: _photoPath, ...r }) => ({ ...r, photoUrl: null }));
  return { rows, departments, stats };
}

/**
 * จำนวนอุปกรณ์ต่อหมวด (คีย์ = AssetCategory.code) — ใช้กับตัวเลขบนชิปหมวดของหน้ารายการในธีม nx
 *
 * นับสดจากฐานข้อมูล (ชิปหมวดของธีมเดิมไม่มีตัวเลข เพราะเคยเป็นเลขตายตัวจาก CLAUDE.md ที่ไม่ตรงของจริง)
 * คืน object ธรรมดา ไม่มี Date/Map — ผ่าน unstable_cache ได้
 */
export const getAssetCategoryCounts = unstable_cache(
  async (): Promise<Record<string, number>> => {
    const [cats, groups] = await Promise.all([
      prisma.assetCategory.findMany({ select: { id: true, code: true } }),
      // ไม่นับเครื่องที่โอนออกนอกองค์กร — ตัวเลขบนแท็บหมวดต้องตรงกับยอดรวมหัวหน้า
      prisma.asset.groupBy({ by: ["categoryId"], where: { status: { not: "transferred" } }, _count: { _all: true } }),
    ]);
    const byId = new Map(groups.map((g) => [g.categoryId, g._count._all]));
    return Object.fromEntries(cats.map((c) => [c.code, byId.get(c.id) ?? 0]));
  },
  ["asset-category-counts"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.assets] }
);
