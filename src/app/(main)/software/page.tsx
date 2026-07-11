export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getSignedUrls } from "@/lib/media";
import { SamTable } from "./sam-table";
import type { SamLicenseRow } from "./sam-table";

export default async function SoftwarePage() {
  const [licenses, departments, computers] = await Promise.all([
    prisma.softwareLicense.findMany({
      where: { deletedAt: null },
      include: {
        department: true,
        installations: { include: { asset: true } },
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
  ]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // sign logo URLs in batch
  const logoPaths = licenses.map((l) => l.logoUrl).filter((v): v is string => !!v);
  const signed = await getSignedUrls(logoPaths);

  const rows: SamLicenseRow[] = licenses.map((lic) => {
    const usedSeats = lic.installations.length;

    let daysToExpiry: number | null = null;
    if (lic.expiryDate) {
      const exp = new Date(lic.expiryDate);
      exp.setHours(0, 0, 0, 0);
      daysToExpiry = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    }

    return {
      id: lic.id,
      assetId: lic.assetId,
      softwareName: lic.softwareName,
      licenseType: lic.licenseType,
      licenseKey: lic.licenseKey,
      totalSeats: lic.totalSeats,
      publisher: lic.publisher,
      version: lic.version,
      logoUrl: lic.logoUrl ? signed[lic.logoUrl] ?? null : null,
      vendorName: lic.vendorName,
      vendorContact: lic.vendorContact,
      expiryDate: lic.expiryDate ? lic.expiryDate.toISOString() : null,
      purchaseDate: lic.purchaseDate ? lic.purchaseDate.toISOString() : null,
      purchasePrice: lic.purchasePrice != null ? Number(lic.purchasePrice) : null,
      notes: lic.notes,
      departmentId: lic.departmentId,
      department: lic.department ? { id: lic.department.id, name: lic.department.name } : null,
      usedSeats,
      daysToExpiry,
      keys: lic.keys.map((k) => ({
        id: k.id,
        masked: k.keyMasked ?? "•••••",
        status: k.status as "available" | "assigned",
        assetId: k.asset?.assetId ?? null,
        deviceName: k.asset?.deviceName ?? null,
      })),
    };
  });

  const expiringSoon = rows.filter((r) => r.daysToExpiry !== null && r.daysToExpiry >= 0 && r.daysToExpiry <= 90).length;
  const subtitle =
    expiringSoon > 0
      ? `ทั้งหมด ${rows.length} รายการ · ใกล้หมดอายุ (90 วัน) ${expiringSoon} รายการ`
      : `บริหารจัดการลิขสิทธิ์ซอฟต์แวร์ · ทั้งหมด ${rows.length} รายการ`;

  return (
    <div className="flex flex-col">
      <TopBar title="Software Asset Management" subtitle={subtitle} />
      <SamTable licenses={rows} departments={departments} computers={computers} />
    </div>
  );
}
