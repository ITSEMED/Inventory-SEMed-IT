export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { SoftwareSubnav } from "@/components/layout/module-subnavs";
import { getSignedUrls } from "@/lib/media";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import { SamTable } from "./sam-table";
import type { SamLicenseRow } from "./sam-table";

export default async function SoftwarePage() {
  const [licenses, departments, computers, consumersFor] = await Promise.all([
    prisma.softwareLicense.findMany({
      where: { deletedAt: null },
      include: {
        department: true,
        keys: { include: { asset: { select: { assetId: true, deviceName: true } } }, orderBy: { id: "asc" } },
      },
      orderBy: { softwareName: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // เครื่องคอมพิวเตอร์ (หมวด 01) สำหรับผูกคีย์
    prisma.asset.findMany({
      where: { category: { code: "01" } },
      select: { id: true, assetId: true, deviceName: true },
      orderBy: { assetId: "asc" },
    }),
    // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว — หน้ารายละเอียดใช้ตัวเดียวกัน
    loadSeatConsumers(),
  ]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const DAY = 1000 * 60 * 60 * 24;

  // sign logo URLs in batch
  const logoPaths = licenses.map((l) => l.logoUrl).filter((v): v is string => !!v);
  const signed = await getSignedUrls(logoPaths);

  const computerById = new Map(computers.map((c) => [c.id, c]));

  const rows: SamLicenseRow[] = licenses.map((lic) => {
    const seatConsumers = consumersFor(lic.id, lic.seatSource);
    const assignedAssetInfo = lic.assignedAsset != null ? computerById.get(lic.assignedAsset) ?? null : null;
    // consumersFor รวม LicenseManualSeat (mailbox ส่วนกลาง ฯลฯ) มาให้แล้วทุก seatSource รวมทั้ง null
    // (เดิมบวก LicenseInstallation.length ด้วย แต่ตารางนั้นถูกถอดทิ้งแล้ว — ไม่เคยมีที่เขียนเลยตั้งแต่
    // ต้น ใช้ LicenseManualSeat แทนมานานแล้ว ดู B(กลุ่มC) ใน vectorized-marinating-thimble.md)
    const usedSeats = seatConsumers.length;

    let daysToExpiry: number | null = null;
    if (lic.expiryDate) {
      const exp = new Date(lic.expiryDate);
      exp.setHours(0, 0, 0, 0);
      daysToExpiry = Math.ceil((exp.getTime() - today.getTime()) / DAY);
    }
    let daysSincePurchase: number | null = null;
    if (lic.purchaseDate) {
      const p = new Date(lic.purchaseDate);
      p.setHours(0, 0, 0, 0);
      daysSincePurchase = Math.max(0, Math.floor((today.getTime() - p.getTime()) / DAY));
    }

    return {
      id: lic.id,
      assetId: lic.assetId,
      softwareName: lic.softwareName,
      licenseType: lic.licenseType,
      // ไม่ส่งค่าจริงไป client เลย (เข้ารหัสอยู่ก็จริง แต่ก็ไม่ควรอยู่ใน page props โดยไม่จำเป็น) —
      // แค่บอกว่ามีคีย์ตั้งไว้แล้วหรือไม่ ดูค่าจริงต้องผ่าน revealSoftwareLicenseKey (secret:reveal)
      hasLicenseKey: !!lic.licenseKey,
      totalSeats: lic.totalSeats,
      publisher: lic.publisher,
      version: lic.version,
      logoUrl: lic.logoUrl ? signed[lic.logoUrl] ?? null : null,
      vendorName: lic.vendorName,
      vendorContact: lic.vendorContact,
      expiryDate: lic.expiryDate ? lic.expiryDate.toISOString() : null,
      purchaseDate: lic.purchaseDate ? lic.purchaseDate.toISOString() : null,
      purchasePrice: lic.purchasePrice != null ? Number(lic.purchasePrice) : null,
      pricePerSeat: lic.pricePerSeat != null ? Number(lic.pricePerSeat) : null,
      seatSource: lic.seatSource,
      parentLicenseId: lic.parentLicenseId,
      billingCycle: lic.billingCycle,
      cancelledAt: lic.cancelledAt ? lic.cancelledAt.toISOString() : null,
      notes: lic.notes,
      departmentId: lic.departmentId,
      department: lic.department ? { id: lic.department.id, name: lic.department.name } : null,
      assignedAsset: lic.assignedAsset,
      assignedAssetLabel: assignedAssetInfo
        ? `${assignedAssetInfo.assetId}${assignedAssetInfo.deviceName ? ` — ${assignedAssetInfo.deviceName}` : ""}`
        : null,
      usedSeats,
      daysToExpiry,
      daysSincePurchase,
      seatConsumers,
      keys: lic.keys.map((k) => ({
        id: k.id,
        masked: k.keyMasked ?? "•••••",
        status: k.status as "available" | "assigned",
        assetId: k.asset?.assetId ?? null,
        deviceName: k.asset?.deviceName ?? null,
      })),
    };
  });

  // ค่าประเภทลิขสิทธิ์ที่มีอยู่ (สำหรับ dropdown + พิมพ์เพิ่มใหม่ได้)
  const licenseTypes = Array.from(new Set(licenses.map((l) => l.licenseType).filter((v): v is string => !!v))).sort();

  const expiringSoon = rows.filter((r) => r.cancelledAt == null && r.daysToExpiry !== null && r.daysToExpiry >= 0 && r.daysToExpiry <= 90).length;
  const subtitle =
    expiringSoon > 0
      ? `ทั้งหมด ${rows.length} รายการ · ใกล้หมดอายุ (90 วัน) ${expiringSoon} รายการ`
      : `บริหารจัดการลิขสิทธิ์ซอฟต์แวร์ · ทั้งหมด ${rows.length} รายการ`;

  return (
    <div className="flex flex-col">
      <TopBar title="Software Asset Management" subtitle={subtitle} />
      {/* หน้านี้ยังไม่ได้ย้ายมาใช้ <PageShell> (SamTable คุม padding เอง) — จัดระยะให้ตรงกับ p-4/md:p-6 ของ PageShell */}
      <div className="px-4 pt-4 md:px-6"><SoftwareSubnav /></div>
      <SamTable licenses={rows} departments={departments} computers={computers} licenseTypes={licenseTypes} />
    </div>
  );
}
