export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getSignedUrls } from "@/lib/media";
import { SamTable } from "./sam-table";
import type { SamLicenseRow } from "./sam-table";

export default async function SoftwarePage() {
  const [licenses, departments, computers, edrComputers, m365Emps] = await Promise.all([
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
    // เครื่องที่ติดตั้ง EDR (ไม่นับเครื่องที่ชำรุด/สูญหาย) → นับ seat license EDR
    prisma.asset.findMany({
      where: { computerSpecs: { edrInstalled: true }, status: { notIn: ["retired", "lost"] } },
      select: { assetId: true, deviceName: true, assignedEmployee: { select: { fullName: true } } },
      orderBy: { assetId: "asc" },
    }),
    // พนักงานที่ใช้ Microsoft 365 → นับ seat license M365 Basic/Standard
    prisma.employee.findMany({
      where: { m365Plan: { in: ["basic", "standard"] }, deletedAt: null },
      select: { id: true, fullName: true, nickname: true, m365Plan: true, department: { select: { name: true } } },
      orderBy: { fullName: "asc" },
    }),
  ]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const DAY = 1000 * 60 * 60 * 24;

  // ── รายชื่อผู้ใช้ seat แยกตามแหล่งนับ (สำหรับ drill-down คลิกดูได้) ──
  type Consumer = { kind: "employee" | "computer"; label: string; sub: string | null };
  const edrConsumers: Consumer[] = edrComputers.map((c) => ({
    kind: "computer",
    label: `${c.assetId}${c.deviceName ? ` · ${c.deviceName}` : ""}`,
    sub: c.assignedEmployee?.fullName ?? null,
  }));
  const empConsumer = (e: (typeof m365Emps)[number]): Consumer => ({
    kind: "employee",
    label: `${e.fullName}${e.nickname ? ` (${e.nickname})` : ""}`,
    sub: e.department?.name ?? null,
  });
  const basicConsumers = m365Emps.filter((e) => e.m365Plan === "basic").map(empConsumer);
  const standardConsumers = m365Emps.filter((e) => e.m365Plan === "standard").map(empConsumer);

  const consumersFor = (source: string | null): Consumer[] =>
    source === "edr" ? edrConsumers
      : source === "m365_basic" ? basicConsumers
        : source === "m365_standard" ? standardConsumers
          : [];

  // sign logo URLs in batch
  const logoPaths = licenses.map((l) => l.logoUrl).filter((v): v is string => !!v);
  const signed = await getSignedUrls(logoPaths);

  const rows: SamLicenseRow[] = licenses.map((lic) => {
    const seatConsumers = consumersFor(lic.seatSource);
    const usedSeats = lic.seatSource ? seatConsumers.length : lic.installations.length;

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
      pricePerSeat: lic.pricePerSeat != null ? Number(lic.pricePerSeat) : null,
      seatSource: lic.seatSource,
      billingCycle: lic.billingCycle,
      cancelledAt: lic.cancelledAt ? lic.cancelledAt.toISOString() : null,
      notes: lic.notes,
      departmentId: lic.departmentId,
      department: lic.department ? { id: lic.department.id, name: lic.department.name } : null,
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
      <SamTable licenses={rows} departments={departments} computers={computers} licenseTypes={licenseTypes} />
    </div>
  );
}
