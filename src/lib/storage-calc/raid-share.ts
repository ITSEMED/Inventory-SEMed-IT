/**
 * ชุดที่จัดไว้ในเครื่องคำนวณ RAID ↔ query string ของลิงก์ — pure (ใช้ทั้งฝั่ง server ตอนเปิดหน้า และ client ตอนคัดลอกลิงก์)
 * ลิงก์มีแต่ตัวเลขของการคำนวณ ไม่มีข้อมูลในระบบ · ค่าที่อ่านไม่ออกหรือเกินช่วงถูกทิ้งทีละช่อง (ลิงก์เสียครึ่งเดียวยังเปิดได้)
 */
import { FS_OVERHEAD, RAID_LEVELS, type RaidLevel } from "./raid";
import { BAY_OPTIONS, DRIVE_SIZES_TB } from "./backup";

export const MAX_SPARES = 2;
const MAX_PRICE = 9_999_999;
const MAX_NEED_TB = 100_000;

export type RaidShareState = {
  bayCount: number;
  /** ขนาดดิสก์ต่อช่อง (TB) ยาวเท่า bayCount — null = ว่าง */
  sizes: (number | null)[];
  level: RaidLevel;
  fsKey: string;
  spares: number;
  needTb: number | null;
  /** ราคาต่อลูก (บาท) แยกตามขนาดดิสก์ */
  prices: Record<number, number>;
};

const isDriveSize = (n: number) => (DRIVE_SIZES_TB as readonly number[]).includes(n);

export function buildRaidShareQuery(s: RaidShareState): string {
  const q = new URLSearchParams();
  q.set("b", String(s.bayCount));
  q.set("d", s.sizes.slice(0, s.bayCount).map((x) => x ?? 0).join("."));
  q.set("l", s.level);
  q.set("fs", s.fsKey);
  if (s.spares > 0) q.set("sp", String(s.spares));
  if (s.needTb != null && s.needTb > 0) q.set("need", String(Math.round(s.needTb * 100) / 100));
  const prices = Object.entries(s.prices).filter(([, p]) => p > 0);
  if (prices.length > 0) q.set("p", prices.map(([size, p]) => `${size}-${p}`).join("."));
  return q.toString();
}

export function parseRaidShareQuery(params: Record<string, string | string[] | undefined>): Partial<RaidShareState> {
  const get = (k: string) => {
    const v = params[k];
    return typeof v === "string" ? v : undefined;
  };
  const out: Partial<RaidShareState> = {};

  const b = Number(get("b"));
  if ((BAY_OPTIONS as readonly number[]).includes(b)) out.bayCount = b;

  const d = get("d");
  if (d != null && out.bayCount != null) {
    const raw = d.split(".").map(Number);
    out.sizes = Array.from({ length: out.bayCount }, (_, i) => (isDriveSize(raw[i]) ? raw[i] : null));
  }

  const l = get("l");
  if (RAID_LEVELS.some((x) => x.key === l)) out.level = l as RaidLevel;
  const fs = get("fs");
  if (FS_OVERHEAD.some((x) => x.key === fs)) out.fsKey = fs;

  const sp = Number(get("sp"));
  if (Number.isInteger(sp) && sp >= 0 && sp <= MAX_SPARES) out.spares = sp;

  const need = Number(get("need"));
  if (Number.isFinite(need) && need > 0 && need <= MAX_NEED_TB) out.needTb = need;

  const p = get("p");
  if (p != null) {
    const prices: Record<number, number> = {};
    for (const part of p.split(".")) {
      const [size, price] = part.split("-").map(Number);
      if (isDriveSize(size) && Number.isInteger(price) && price > 0 && price <= MAX_PRICE) prices[size] = price;
    }
    if (Object.keys(prices).length > 0) out.prices = prices;
  }
  return out;
}
