export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { SamTable } from "./sam-table";
import type { SamLicenseRow } from "./sam-table";

export default async function SoftwarePage() {
  const licenses = await prisma.softwareLicense.findMany({
    include: {
      department: true,
      installations: {
        include: {
          asset: true,
        },
      },
    },
    orderBy: { softwareName: "asc" },
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const rows: SamLicenseRow[] = licenses.map((lic) => {
    const usedSeats = lic.installations.length;

    let daysToExpiry: number | null = null;
    if (lic.expiryDate) {
      const exp = new Date(lic.expiryDate);
      exp.setHours(0, 0, 0, 0);
      daysToExpiry = Math.ceil(
        (exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
      );
    }

    return {
      id: lic.id,
      assetId: lic.assetId,
      softwareName: lic.softwareName,
      licenseType: lic.licenseType,
      totalSeats: lic.totalSeats,
      publisher: lic.publisher,
      version: lic.version,
      expiryDate: lic.expiryDate,
      purchaseDate: lic.purchaseDate,
      purchasePrice: lic.purchasePrice?.toString() ?? null,
      notes: lic.notes,
      department: lic.department
        ? { id: lic.department.id, name: lic.department.name }
        : null,
      usedSeats,
      daysToExpiry,
    };
  });

  const expiringSoon = rows.filter(
    (r) => r.daysToExpiry !== null && r.daysToExpiry >= 0 && r.daysToExpiry <= 30
  ).length;

  const subtitle =
    expiringSoon > 0
      ? `ทั้งหมด ${rows.length} รายการ · ใกล้หมดอายุ ${expiringSoon} รายการ`
      : `บริหารจัดการลิขสิทธิ์ซอฟต์แวร์ · ทั้งหมด ${rows.length} รายการ`;

  return (
    <div className="flex flex-col">
      <TopBar
        title="Software Asset Management"
        subtitle={subtitle}
      />
      <SamTable licenses={rows} />
    </div>
  );
}
