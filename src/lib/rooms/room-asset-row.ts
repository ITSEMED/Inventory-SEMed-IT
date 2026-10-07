import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { employeeDisplayName } from "@/lib/utils";
import { placeAsset, type PlanIndex } from "@/lib/rooms/room-view.pure";
import type { RoomAssetRow } from "@/components/rooms/rooms-sub-nx-view";

/** คอลัมน์ที่แถวของหน้า /rooms/unassigned และ /rooms/[roomId] ใช้ — ใช้คู่กับ toRoomAssetRow */
export const ROOM_ASSET_SELECT = {
  id: true, assetId: true, deviceName: true, brand: true, series: true, serialNo: true, location: true, status: true, siteId: true,
  category: { select: { nameTh: true } },
  department: { select: { name: true } },
  assignedEmployee: { select: { fullName: true, nickname: true } },
} as const;

type AssetForRow = {
  id: number; assetId: string; deviceName: string | null; brand: string | null; series: string | null; serialNo: string | null;
  location: string | null; status: keyof typeof ASSET_STATUS_LABEL; siteId: number | null;
  category: { nameTh: string };
  department: { name: string } | null;
  assignedEmployee: { fullName: string; nickname: string | null } | null;
};

export function toRoomAssetRow(a: AssetForRow, index: PlanIndex): RoomAssetRow {
  const place = placeAsset(a, index);
  return {
    id: a.id,
    assetId: a.assetId,
    deviceName: a.deviceName,
    model: [a.brand, a.series].filter((v) => v && v.trim() !== "-").join(" "),
    category: a.category.nameTh,
    serialNo: a.serialNo,
    department: a.department?.name ?? null,
    owner: a.assignedEmployee ? employeeDisplayName(a.assignedEmployee.fullName, a.assignedEmployee.nickname) : null,
    location: a.location,
    tag: a.status === "active" ? null : ASSET_STATUS_LABEL[a.status],
    kind: place.kind,
    floorId: place.kind === "floor" ? place.floorId : null,
    building: place.kind === "floor" || place.kind === "building" ? place.building : null,
  };
}
