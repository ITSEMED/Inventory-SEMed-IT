import { Wifi, Network, Camera, ShieldCheck, Phone, Cpu } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PlaceAsset, PlacementDTO } from "./page";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { CAT_SWATCH, cssVar } from "@/lib/room-palette";

// สไตล์หมุดตามหมวดอุปกรณ์ (ใช้ร่วมกันระหว่างมุมมอง 2D และ 3D)
// สีมาจาก src/lib/room-palette.ts (ตามธีมสว่าง/มืดของแอปผ่าน --rk-cat-*)
export type CatStyle = { label: string; color: string; Icon: LucideIcon };
export const CAT: Record<string, CatStyle> = {
  "11": { label: "Access Point", color: cssVar(CAT_SWATCH.ap), Icon: Wifi },
  "13": { label: "Switch / Network", color: cssVar(CAT_SWATCH.switch), Icon: Network },
  "12": { label: "กล้องวงจรปิด", color: cssVar(CAT_SWATCH.cctv), Icon: Camera },
  "10": { label: "Access Control", color: cssVar(CAT_SWATCH.rack), Icon: ShieldCheck },
  "06": { label: "IP Phone", color: cssVar(CAT_SWATCH.ipphone), Icon: Phone },
};
export const FALLBACK: CatStyle = { label: "อุปกรณ์", color: cssVar(CAT_SWATCH.fallback), Icon: Cpu };
export const styleOf = (code: string) => CAT[code] ?? FALLBACK;

export const STATUS_TH: Record<string, string> = ASSET_STATUS_LABEL;

// ป้ายหลักบนหมุด — โทรศัพท์เน้นเบอร์, Access Control เน้น label
export function nameOf(p: PlacementDTO): string {
  const a = p.asset;
  if (p.label) return p.label;
  if (a.categoryCode === "06") return a.deviceName || a.phone || a.assetId;
  if (a.categoryCode === "10") return a.netLabel || a.deviceName || a.assetId;
  return a.deviceName || a.assetId;
}
// บรรทัดรอง — เบอร์โทร (06) · สถานที่+label (10) · IP (อื่นๆ)
export function subOf(a: PlaceAsset): string | null {
  if (a.categoryCode === "06" && a.phone) return `☎ ${a.phone}`;
  if (a.categoryCode === "10") {
    const t = [a.location, a.netLabel].filter(Boolean).join(" · ");
    if (t) return t;
  }
  return a.ip;
}
