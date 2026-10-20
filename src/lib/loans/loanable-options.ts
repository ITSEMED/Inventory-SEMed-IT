import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { getSignedUrls } from "@/lib/media";
import { loanDeviceIconKey, loanDeviceLabel } from "@/lib/utils/loan-device-label";
import type { LoanableAsset } from "@/app/loan-request/loan-device-picker";

/** เครื่องหนึ่งแถวในตารางจอง/ปฏิทินของหมวดยืม-คืน */
export type LoanDeviceRow = { id: number; assetId: string; name: string; sublabel: string };

/**
 * เครื่องที่เปิดให้ยืม ในสองรูป: ตัวเลือกของหน้าต่าง "สร้างรายการยืม" (แบบเดียวกับฟอร์มสาธารณะ /loan-request)
 * และแถวของตารางจอง — ใช้ร่วมกันทั้ง /loans และ /loans/calendar
 */
export async function getLoanableOptions(): Promise<{ loanableAssets: LoanableAsset[]; devices: LoanDeviceRow[] }> {
  const assets = await getLoanableAssetsWithBookings();
  const signed = await getSignedUrls(assets.map((a) => a.imagePath).filter((p): p is string => !!p));
  return {
    loanableAssets: assets.map((a) => ({
      id: a.id,
      assetId: a.assetId,
      label: loanDeviceLabel(a),
      deviceName: a.deviceName,
      sublabel: a.sublabel,
      iconKey: loanDeviceIconKey(a),
      imageUrl: a.imagePath ? (signed[a.imagePath] ?? null) : null,
      bookedUntil: a.bookedUntil,
      bookedPurpose: a.bookedPurpose,
    })),
    devices: assets.map((a) => ({
      id: a.id,
      assetId: a.assetId,
      name: a.deviceName ?? loanDeviceLabel(a),
      sublabel: [a.assetId, loanDeviceLabel(a), a.sublabel].filter(Boolean).join(" · "),
    })),
  };
}
