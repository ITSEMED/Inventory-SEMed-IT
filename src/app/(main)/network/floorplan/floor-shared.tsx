import { Wifi, Network, Camera, ShieldCheck, Phone, Cpu } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PlaceAsset, PlacementDTO } from "./page";

// สไตล์หมุดตามหมวดอุปกรณ์ (ใช้ร่วมกันระหว่างมุมมอง 2D และ 3D)
export type CatStyle = { label: string; color: string; Icon: LucideIcon };
export const CAT: Record<string, CatStyle> = {
  "11": { label: "Access Point", color: "#22d3ee", Icon: Wifi },
  "13": { label: "Switch / Network", color: "#34d399", Icon: Network },
  "12": { label: "กล้องวงจรปิด", color: "#60a5fa", Icon: Camera },
  "10": { label: "Access Control", color: "#fbbf24", Icon: ShieldCheck },
  "06": { label: "IP Phone", color: "#a78bfa", Icon: Phone },
};
export const FALLBACK: CatStyle = { label: "อุปกรณ์", color: "#94a3b8", Icon: Cpu };
export const styleOf = (code: string) => CAT[code] ?? FALLBACK;

export const STATUS_TH: Record<string, string> = {
  active: "ใช้งาน", spare: "สำรอง", repair: "ซ่อม", retired: "ปลดระวาง", lost: "สูญหาย",
};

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
