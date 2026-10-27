import "server-only";
import { prisma } from "@/lib/prisma";
import { todayISOInThailand } from "@/lib/utils";
import {
  LOGIN_DEVICE_CATEGORY_CODES, deviceGroup, isPassiveItem, isWifiSecurity, monthsBetween, siteShortName,
  type DeviceGroup, type WifiSecurity,
} from "./wifi.pure";

/**
 * ข้อมูลของหน้า WiFi และรหัสอุปกรณ์ (/network/wifi) — ไม่มีรหัสผ่านสักตัวในนี้ (บอกแค่ "มี/ไม่มี")
 * รหัสจริงดึงทีละรายการผ่าน revealWifiPassword / revealNetworkLogin ซึ่งลง audit ทุกครั้ง
 */

export type WifiSiteOption = { id: number; code: string; name: string; short: string };
export type WifiRow = {
  id: number; siteId: number; ssid: string; security: WifiSecurity; hasPassword: boolean;
  hidden: boolean; isGuest: boolean; note: string | null;
  /** yyyy-mm-dd หรือ null ถ้าไม่รู้ */
  changedAt: string | null; ageMonths: number | null;
};
export type LoginDeviceRow = {
  id: number; code: string; siteId: number | null; group: DeviceGroup; type: string;
  brand: string | null; model: string | null; name: string | null; location: string | null;
  ip: string | null; loginUser: string | null; hasPassword: boolean;
};
export type WifiPageData = { today: string; sites: WifiSiteOption[]; networks: WifiRow[]; devices: LoginDeviceRow[] };

export async function getWifiPageData(): Promise<WifiPageData> {
  const today = todayISOInThailand();
  const [sites, nets, assets] = await Promise.all([
    prisma.site.findMany({ where: { kind: "branch" }, select: { id: true, code: true, name: true }, orderBy: { id: "asc" } }),
    prisma.wifiNetwork.findMany({
      select: { id: true, siteId: true, ssid: true, security: true, passwordEnc: true, hidden: true, isGuest: true, note: true, passwordChangedAt: true },
      orderBy: [{ siteId: "asc" }, { isGuest: "asc" }, { ssid: "asc" }],
    }),
    prisma.asset.findMany({
      where: { category: { code: { in: [...LOGIN_DEVICE_CATEGORY_CODES] } }, status: { in: ["active", "spare", "repair"] } },
      select: {
        id: true, assetId: true, siteId: true, itemType: true, brand: true, series: true, deviceName: true, location: true,
        category: { select: { code: true, nameTh: true } },
        networkDetails: { select: { ipAddress: true, label: true, loginUser: true, loginPassEnc: true } },
      },
      orderBy: { assetId: "asc" },
    }),
  ]);
  // เรียงตาม id ของสาขา (ลำดับที่สร้างไว้ในระบบ)
  const siteOpts = sites.map((s) => ({ ...s, short: siteShortName(s.name) }));

  const networks: WifiRow[] = nets.map((n) => {
    const changedAt = n.passwordChangedAt ? n.passwordChangedAt.toISOString().slice(0, 10) : null;
    return {
      id: n.id, siteId: n.siteId, ssid: n.ssid, security: isWifiSecurity(n.security) ? n.security : "WPA2",
      hasPassword: !!n.passwordEnc, hidden: n.hidden, isGuest: n.isGuest, note: n.note,
      changedAt, ageMonths: changedAt ? monthsBetween(changedAt, today) : null,
    };
  });

  const devices: LoginDeviceRow[] = assets
    .filter((a) => !isPassiveItem(a.itemType))
    .map((a) => ({
      id: a.id, code: a.assetId, siteId: a.siteId, group: deviceGroup(a.category.code, a.itemType),
      type: a.itemType?.trim() || a.category.nameTh, brand: a.brand, model: a.series,
      name: a.deviceName ?? a.networkDetails?.label ?? null, location: a.location?.trim() || null,
      ip: a.networkDetails?.ipAddress ?? null, loginUser: a.networkDetails?.loginUser ?? null,
      hasPassword: !!a.networkDetails?.loginPassEnc,
    }));

  return { today, sites: siteOpts, networks, devices };
}
