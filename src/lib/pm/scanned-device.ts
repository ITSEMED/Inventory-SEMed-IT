import { prisma } from "@/lib/prisma";
import { PM_PUBLIC_TOKEN_RE, scannedDeviceLabel } from "@/lib/pm/pm-public-view.pure";

/**
 * เครื่องที่ผู้แจ้งสแกนสติ๊กเกอร์มา (ปุ่ม "แจ้งปัญหาของเครื่องนี้" ของ /pm/[token] → /report-issue?asset=<รหัสสติ๊กเกอร์>)
 * รับเฉพาะรหัสของสติ๊กเกอร์ ไม่รับรหัสเครื่องตรง ๆ — ฟอร์มแจ้งซ่อมเป็นหน้าสาธารณะ ถ้ารับรหัสเครื่องได้
 * ใครก็ไล่เดารหัสเพื่อดูชื่อเครื่องทั้งทะเบียนได้ · คืนเฉพาะรหัสกับข้อความที่จะแนบในคำร้อง ไม่คืนข้อมูลอื่น
 * ฝั่งรับคำร้อง (api/report-issue) เรียกตัวนี้ซ้ำเอง ไม่เชื่อข้อความที่เบราว์เซอร์ส่งมา
 */
export async function resolveScannedDevice(token: string | null | undefined): Promise<{ token: string; assetId: string; label: string } | null> {
  if (!token || !PM_PUBLIC_TOKEN_RE.test(token)) return null;
  const asset = await prisma.asset.findUnique({
    where: { pmPublicToken: token },
    select: { assetId: true, deviceName: true, brand: true, series: true },
  });
  return asset ? { token, assetId: asset.assetId, label: scannedDeviceLabel(asset) } : null;
}

/** คีย์และป้ายของรายการที่แนบใน RepairRequest.extraData — หน้ารายละเอียดคำร้องและ Discord โชว์เป็นแถว "ป้าย: ค่า" เอง */
export const SCANNED_DEVICE_EXTRA_KEY = "scannedDevice";
export const SCANNED_DEVICE_EXTRA_LABEL = "เครื่องที่แจ้ง (สแกนจากสติ๊กเกอร์)";
