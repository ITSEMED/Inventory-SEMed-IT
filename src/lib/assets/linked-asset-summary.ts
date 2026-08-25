import type { AssetRow } from "@/components/assets/asset-list-table";

/**
 * ชุดฟิลด์ที่การ์ด "อุปกรณ์ที่ผูกกัน" ต้องใช้ — ใช้ตัวเดียวกันทั้งฝั่งพ่อ (`parentAsset`)
 * และฝั่งลูก (`linkedChildren`) หน้ารายละเอียดจึงประกอบชื่อ/ข้อมูลเหมือนกันทั้งสองทาง
 * (เดิมพ่อใช้ `deviceName ?? brand` ลูกใช้ `brand+series || deviceName` — คนละสูตร)
 *
 * ไม่ดึงฟิลด์ sensitive ที่เข้ารหัสไว้ (product key / รหัสผ่าน AnyDesk-Ubuntu-OM / loginPassEnc)
 * การ์ดนี้เป็นข้อมูลสรุปสำหรับให้เห็นว่าของที่ผูกอยู่คืออะไร ไม่ใช่หน้าแก้ไข
 *
 * หมายเหตุต้นทุน: Prisma ยิง 1 query ต่อ 1 relation (ดู src/lib/assets-query.ts) — ที่นี่ gate
 * ตารางรายละเอียดตามหมวดแบบ assets-query ไม่ได้ เพราะยังไม่รู้ code ของลูกก่อน query
 * แต่จำนวน query คงที่ ไม่ขึ้นกับจำนวนลูก และวิ่งขนานอยู่ใน findUnique เดิม
 */
export const LINKED_ASSET_SELECT = {
  id: true, assetId: true, itemType: true, deviceName: true, brand: true, series: true,
  serialNo: true, location: true, status: true, warrantyEnd: true, screenSize: true, dateAdded: true,
  category: { select: { code: true, nameTh: true } },
  department: { select: { name: true } },
  assignedEmployee: { select: { fullName: true, nickname: true } },
  site: { select: { name: true } },
  floorRoom: { select: { label: true, floorPlan: { select: { name: true } } } },
  computerSpecs: { select: { deviceType: true, cpu: true, ram: true, osLicenseType: true, edrInstalled: true } },
  upsDetails: { select: { nextBatteryChangeDate: true } },
  mobileDetails: { select: { phoneNumber: true, imei: true, simPackage: true, numberLabel: true } },
  networkDetails: { select: { ipAddress: true, port: true, deviceNumber: true, label: true } },
  phoneDetails: { select: { phoneNumber: true } },
} as const;

/** ทรงที่ `LINKED_ASSET_SELECT` คืนมา — เขียนมือแทน Prisma generic เพื่อให้ import ได้จากทุกฝั่ง */
export type LinkedAssetRaw = {
  id: number;
  assetId: string;
  itemType: string | null;
  deviceName: string | null;
  brand: string | null;
  series: string | null;
  serialNo: string | null;
  location: string | null;
  status: string;
  warrantyEnd: Date | null;
  screenSize: string | null;
  dateAdded: Date | null;
  category: { code: string; nameTh: string };
  department: { name: string } | null;
  assignedEmployee: { fullName: string; nickname: string | null } | null;
  site: { name: string } | null;
  floorRoom: { label: string | null; floorPlan: { name: string } } | null;
  computerSpecs: { deviceType: string | null; cpu: string | null; ram: string | null; osLicenseType: string | null; edrInstalled: boolean | null } | null;
  upsDetails: { nextBatteryChangeDate: Date | null } | null;
  mobileDetails: { phoneNumber: string | null; imei: string | null; simPackage: string | null; numberLabel: string | null } | null;
  networkDetails: { ipAddress: string | null; port: number | null; deviceNumber: number | null; label: string | null } | null;
  phoneDetails: { phoneNumber: string | null } | null;
};

/**
 * รูปทรงที่การ์ดใช้ — เป็น `AssetRow` (ทรงเดียวกับตาราง/มุมมองแถว) บวกข้อมูลหมวดกับสถานที่
 * ที่ `AssetRow` ไม่มี — เพราะ `ROW_CONFIG[variant].chips()` กินแต่ `AssetRow`
 */
export type LinkedAssetSummary = AssetRow & {
  categoryCode: string;
  categoryName: string;
  /** "อาคาร 115 · ชั้น 3 ห้อง IT" — ประกอบจาก site / floorRoom / location ตามที่มี */
  placeText: string | null;
};

function placeOf(a: LinkedAssetRaw): string | null {
  const room = a.floorRoom
    ? [a.floorRoom.floorPlan?.name, a.floorRoom.label].filter(Boolean).join(" ")
    : null;
  const parts = [a.site?.name, room, a.location].filter((p): p is string => !!p && p.trim() !== "");
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** แกะ relation ตามหมวดด้วยสูตรเดียวกับ src/lib/assets-query.ts เพื่อให้ชิปออกมาเหมือนตาราง */
export function toLinkedAssetSummary(a: LinkedAssetRaw): LinkedAssetSummary {
  return {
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
    assignedDate: null,
    dateAdded: a.dateAdded,
    purchasePrice: null,
    remark: null,
    screenSize: a.screenSize,
    assignedEmployee: a.assignedEmployee,
    department: a.department,
    upsNextBattery: a.upsDetails?.nextBatteryChangeDate ?? null,
    cpu: a.computerSpecs?.cpu ?? null,
    ram: a.computerSpecs?.ram ?? null,
    deviceType: a.computerSpecs?.deviceType ?? null,
    osLicenseType: a.computerSpecs?.osLicenseType ?? null,
    edrInstalled: a.computerSpecs?.edrInstalled ?? null,
    phoneNumber: a.mobileDetails?.phoneNumber ?? null,
    imei: a.mobileDetails?.imei ?? null,
    numberLabel: a.mobileDetails?.numberLabel ?? null,
    simPackage: a.mobileDetails?.simPackage ?? null,
    deskPhoneNumber: a.phoneDetails?.phoneNumber ?? null,
    ipAddress: a.networkDetails?.ipAddress ?? null,
    port: a.networkDetails?.port ?? null,
    deviceNumber: a.networkDetails?.deviceNumber ?? null,
    label: a.networkDetails?.label ?? null,
    categoryCode: a.category.code,
    categoryName: a.category.nameTh,
    placeText: placeOf(a),
  };
}
