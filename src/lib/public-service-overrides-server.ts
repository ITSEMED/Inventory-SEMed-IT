import { prisma } from "@/lib/prisma";
import { PUBLIC_SERVICE_HUB_OVERRIDES_KEY, parseServiceHubOverrides, type ServiceHubOverrideMap } from "./public-service-overrides";

/** อ่าน override ข้อความการ์ดบริการที่แอดมินตั้งไว้ — ไม่เคยตั้ง/ว่าง = {} (ใช้ค่าเริ่มต้นทั้งหมด)
 *  เรียกได้จากหน้าสาธารณะ (/service) โดยไม่ต้องล็อกอิน — เป็นแค่ข้อความที่จะแสดงต่อสาธารณะอยู่แล้ว */
export async function getServiceHubOverrides(): Promise<ServiceHubOverrideMap> {
  const row = await prisma.appSetting.findUnique({ where: { key: PUBLIC_SERVICE_HUB_OVERRIDES_KEY } });
  return parseServiceHubOverrides(row?.value ?? null);
}
