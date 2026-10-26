import type { Prisma } from "@prisma/client";

/**
 * กติกา "IP ห้ามชนกับเครื่องอื่นในทะเบียน" จุดเดียว — ใช้ทั้งฟอร์มอุปกรณ์ (updateNetworkDetail) และปุ่มผูกเครื่อง
 * ของหน้าสแกน IP (bindScanHost) · ต้องเรียกใน transaction แบบ Serializable คู่กับการเขียน ไม่งั้นสองคนบันทึก IP
 * เดียวกันพร้อมกันผ่านการตรวจทั้งคู่ (TOCTOU — เคยเป็นสาเหตุ network outage จริง) · ไม่มี unique ระดับฐานข้อมูล
 * ช่องว่าง/null ข้าม (ไม่ใช่ IP จริง ไม่มีอะไรให้ชน)
 */
export async function assertIpFreeForAsset(tx: Prisma.TransactionClient, ipAddress: string | null | undefined, assetId: number): Promise<void> {
  if (!ipAddress) return;
  const conflict = await tx.assetNetworkDetail.findFirst({
    where: { ipAddress, assetId: { not: assetId } },
    include: { asset: { select: { assetId: true, deviceName: true } } },
  });
  if (conflict) {
    throw new Error(`IP ${ipAddress} ถูกใช้อยู่แล้วโดย ${conflict.asset.assetId}${conflict.asset.deviceName ? ` (${conflict.asset.deviceName})` : ""}`);
  }
}
