import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackLink } from "@/components/ui/back-link";
import { ReportBuilder } from "./report-builder";
import type { ReportRow } from "./report-columns";
import { ageYearsOf, warrantyDaysOf } from "@/lib/report-fields";

export const dynamic = "force-dynamic";

export default async function ReportBuilderPage() {
  const [assets, categories, departments, sites] = await Promise.all([
    prisma.asset.findMany({
      include: {
        category: true,
        department: true,
        site: true,
        assignedEmployee: true,
        vendor: true,
        computerSpecs: { select: { ram: true, cpu: true, vga: true, deviceType: true, osLicenseType: true, edrInstalled: true } },
      },
      orderBy: { assetId: "asc" },
    }),
    prisma.assetCategory.findMany({ orderBy: { code: "asc" } }),
    prisma.department.findMany({ orderBy: { code: "asc" } }),
    prisma.site.findMany({ orderBy: { code: "asc" } }),
  ]);

  const now = Date.now();
  const rows: ReportRow[] = assets.map((a) => ({
    assetId: a.assetId,
    deviceName: a.deviceName ?? "",
    brand: a.brand ?? "",
    series: a.series ?? "",
    serialNo: a.serialNo ?? "",
    category: a.category?.nameTh ?? "",
    itemType: a.itemType ?? "",
    department: a.department?.name ?? "",
    site: a.site?.name ?? "",
    location: a.location ?? "",
    assignedTo: a.assignedEmployee?.fullName ?? "",
    status: a.status,
    purchasePrice: a.purchasePrice != null ? Number(a.purchasePrice) : null,
    vendor: a.vendor?.name ?? "",
    warrantyEnd: a.warrantyEnd ? a.warrantyEnd.toISOString().slice(0, 10) : "",
    dateAdded: a.dateAdded ? a.dateAdded.toISOString().slice(0, 10) : "",
    remark: a.remark ?? "",
    // สเปคคอมพิวเตอร์ + ตัวเลขที่กรองได้
    ram: a.computerSpecs?.ram ?? "",
    cpu: a.computerSpecs?.cpu ?? "",
    vga: a.computerSpecs?.vga ?? "",
    osLicense: a.computerSpecs?.osLicenseType ?? "",
    edr: a.computerSpecs ? (a.computerSpecs.edrInstalled ? "ติดตั้งแล้ว" : "ยังไม่ติดตั้ง") : "",
    ageYears: ageYearsOf(a.dateAdded, now),
    warrantyDays: warrantyDaysOf(a.warrantyEnd, now),
  }));

  const categoryOptions = categories.map((c) => c.nameTh);
  const departmentOptions = departments.map((d) => d.name);
  const siteOptions = sites.map((s) => s.name);

  return (
    <div className="flex flex-col">
      <TopBar
        title="Custom Report Builder"
        subtitle="สร้างรายงานเอง เลือกคอลัมน์ + เงื่อนไข + ส่งออก"
      />
      <div className="px-6 pt-4"><BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" /></div>
      <ReportBuilder
        rows={rows}
        categories={categoryOptions}
        departments={departmentOptions}
        sites={siteOptions}
      />
    </div>
  );
}
