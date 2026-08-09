import type { BuildingDTO } from "@/app/(main)/network/floorplan/page";
import { nameOf, subOf } from "@/app/(main)/network/floorplan/floor-shared";
import { BUILDING, OUTLINE, ROOM_ACCENT_SWATCH, roomsForFloor } from "@/app/(main)/network/floorplan/floor-config";
import { hexFor } from "@/lib/room-palette";
import { footFor } from "./building-presets";

/**
 * ⚠️ ฉาก 3 มิติ (campus-scene.ts) มืดคงที่โดยตั้งใจ (ดูคอมเมนต์ที่ campus-3d-map.tsx) — จึงดึงสี
 * accent เป็น hex ตรง ๆ จากค่าฝั่งมืดเสมอ (hexFor(swatch, true)) ไม่ใช่ ROOM_ACCENT (ตัวที่ห้องแบบ
 * 2D/HUD ใช้ ซึ่งเป็นสตริง hsl(var(--rk-cat-x)) — three.js parse ไม่ได้ ต้องไม่เอามาปนกัน)
 */
const roomAccentHex = (a?: string) =>
  a && a in ROOM_ACCENT_SWATCH ? `#${hexFor(ROOM_ACCENT_SWATCH[a as keyof typeof ROOM_ACCENT_SWATCH], true).toString(16).padStart(6, "0")}` : undefined;

// ── device types (สี/ป้าย) — อิงจากไฟล์ต้นฉบับ ──
export type DeviceType = "ap" | "switch" | "router" | "firewall" | "server" | "cctv" | "rack" | "nvr" | "ipphone";
// สีตามชนิด (ตามที่ผู้ใช้กำหนด): AP=ฟ้า · CCTV=น้ำเงิน · IP Phone=ม่วง · Switch=เขียว · Access=เหลือง
export const TYPES: Record<DeviceType, { label: string; short: string; color: string }> = {
  ap: { label: "Access Point", short: "AP", color: "#38bdf8" },
  switch: { label: "Switch", short: "SWITCH", color: "#22c55e" },
  router: { label: "Router", short: "ROUTER", color: "#a855f7" },
  firewall: { label: "Firewall", short: "FIREWALL", color: "#f97316" },
  server: { label: "Server", short: "SERVER", color: "#34d399" },
  cctv: { label: "CCTV", short: "CCTV", color: "#3b82f6" },
  rack: { label: "Access Control / Rack", short: "RACK", color: "#eab308" },
  nvr: { label: "NVR", short: "NVR", color: "#f472b6" },
  ipphone: { label: "IP Phone", short: "IP PHONE", color: "#a855f7" },
};

export type DeviceStatus = "online" | "warning" | "offline";
export type SceneDevice = {
  id: string; type: DeviceType; status: DeviceStatus;
  ip: string; mac: string; name: string; brand: string; model: string;
  floor: number; nx: number; nz: number; uplink: string | null;
  assetIdStr: string; siteId: number;
};
export type FootPart = { x: number; z: number; w: number; d: number };
// ห้อง normalize 0..1 (สำหรับวาดผังบนพื้นชั้น 3D)
export type NormRoom = { x: number; y: number; w: number; h: number; label: string; kind?: string; accent?: string };
export type SceneBuilding = {
  id: string;        // = String(siteId)
  siteId: number;
  code: string; name: string; short: string; sub: string;
  floors: number;
  pos: [number, number, number];
  foot: FootPart[];
  devices: SceneDevice[];
  floorRooms: NormRoom[][];      // index = floor index (fi); ว่างถ้าไม่มี geometry
  outline: [number, number][];   // เส้นรอบอาคาร normalize 0..1 (ถ้ามี)
};

// เลย์เอาต์อาคาร (footprint/ตำแหน่ง) ต่อ code — จากไฟล์ต้นฉบับ (คงค่าไว้)
const LAYOUT: Record<string, { pos: [number, number, number]; foot: FootPart[]; sub: string; defFloors: number }> = {
  "111": { pos: [-24, 0, -8], sub: "10.11", defFloors: 6, foot: [{ w: 30, d: 8, x: 0, z: 0 }, { w: 8, d: 14, x: -11, z: 11 }, { w: 8, d: 14, x: 11, z: 11 }] },
  "115": { pos: [16, 0, -18], sub: "10.15", defFloors: 5, foot: [{ w: 24, d: 10, x: 0, z: 0 }, { w: 10, d: 12, x: 0, z: 11 }] },
  "123": { pos: [28, 0, 16], sub: "10.23", defFloors: 5, foot: [{ w: 18, d: 13, x: 0, z: 0 }] },
};

const CAT_TO_TYPE: Record<string, DeviceType> = { "11": "ap", "13": "switch", "12": "cctv", "10": "rack", "06": "ipphone" };
function statusOf(assetStatus: string): DeviceStatus {
  if (assetStatus === "active") return "online";
  if (assetStatus === "repair" || assetStatus === "spare") return "warning";
  return "offline"; // lost / retired
}

/** แปลง BuildingDTO จริง → รูปแบบฉาก 3D (หมุด = DevicePlacement จริงเท่านั้น) */
export function toSceneBuildings(buildings: BuildingDTO[]): SceneBuilding[] {
  let fallbackX = -24;
  return buildings.map((b) => {
    const lay = LAYOUT[b.code];
    const pos: [number, number, number] =
      b.campusX != null && b.campusZ != null
        ? [b.campusX, 0, b.campusZ]
        : lay?.pos ?? ([(fallbackX += 26) - 26, 0, 0] as [number, number, number]);
    // ถ้าเลือกโมเดลตึกเอง (shape) → ใช้ preset เสมอ (มีผลกับกว้าง/ลึกจริง); ไม่งั้น fallback LAYOUT เดิม
    const foot = b.shape ? footFor(b.shape, b.buildingW, b.buildingH) : (lay?.foot ?? footFor(null, b.buildingW, b.buildingH));
    const sub = lay?.sub ?? "10.0";
    // ให้จำนวนแปลนจริง (floorPlans) ชนะ defaultFloors เสมอ → 3D ตรงกับมุมมอง 2D
    const floors = b.floors.length || b.defaultFloors || lay?.defFloors || 4;

    // ผังห้องต่อชั้น — ใช้ห้องที่วาดเอง (DB) ถ้ามี ไม่งั้น fallback ผัง hardcode ของ 115
    const floorRooms: NormRoom[][] = b.floors.map((f) => {
      if (f.rooms.length > 0) {
        return f.rooms.map((r) => ({
          x: r.x / BUILDING.w, y: r.y / BUILDING.h, w: r.w / BUILDING.w, h: r.h / BUILDING.h,
          label: r.label, kind: r.kind, accent: roomAccentHex(r.accent),
        }));
      }
      if (b.code === "115") {
        return roomsForFloor(f.floorNo).map((r) => ({
          x: r.x / BUILDING.w, y: r.y / BUILDING.h, w: r.w / BUILDING.w, h: r.h / BUILDING.h,
          label: r.label, kind: r.kind, accent: roomAccentHex(r.accent),
        }));
      }
      return [];
    });
    const anyGeo = floorRooms.some((fr) => fr.length > 0);
    const outline: [number, number][] = anyGeo
      ? (b.code === "115"
          ? OUTLINE.map(([x, y]) => [x / BUILDING.w, y / BUILDING.h])
          : ([[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][]))
      : [];

    const devices: SceneDevice[] = [];
    b.floors.forEach((f, fi) => {
      f.placements.forEach((p) => {
        const type = CAT_TO_TYPE[p.asset.categoryCode] ?? "rack";
        devices.push({
          id: `p${p.id}`,
          type,
          status: statusOf(p.asset.status),
          ip: p.asset.ip ?? subOf(p.asset) ?? "",
          mac: p.asset.mac ?? "",
          name: nameOf(p),
          brand: p.asset.brand ?? "",
          model: p.asset.itemType ?? "",
          floor: fi,
          nx: p.x,
          nz: p.y,
          uplink: null,
          assetIdStr: p.asset.assetId,
          siteId: b.siteId,
        });
      });
    });

    return { id: String(b.siteId), siteId: b.siteId, code: b.code, name: b.name, short: b.name, sub, floors, pos, foot, devices, floorRooms, outline };
  });
}

export const STATUS_COLOR: Record<DeviceStatus, string> = { online: "#34d399", warning: "#fbbf24", offline: "#f43f5e" };
