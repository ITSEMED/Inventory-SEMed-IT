import { prisma } from "@/lib/prisma";
import { ReportPage } from "@/components/reports/nx-report-page";
import { ReportBuilder } from "./report-builder";
import { getOperator } from "@/lib/actions/_session";
import type { ReportRow } from "./report-columns";
import { ageYearsOf, warrantyDaysOf } from "@/lib/report-fields";

export const dynamic = "force-dynamic";

export default async function ReportBuilderPage() {
  const op = await getOperator();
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
    <ReportPage
      className="nxbd"
      title="Custom Report Builder"
      subtitle="สร้างรายงานเอง เลือกคอลัมน์ + เงื่อนไข + ส่งออก"
      sub={`ทรัพย์สินในทะเบียนทั้งหมด ${rows.length.toLocaleString("th-TH")} รายการ`}
    >
      <ReportBuilder
        rows={rows}
        categories={categoryOptions}
        departments={departmentOptions}
        sites={siteOptions}
        preparedBy={op.name ? { name: op.name, jobTitle: op.jobTitle } : undefined}
      />
    </ReportPage>
  );
}
