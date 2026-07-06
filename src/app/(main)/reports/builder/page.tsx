import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { ReportBuilder, type ReportRow } from "./report-builder";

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
      },
      orderBy: { assetId: "asc" },
    }),
    prisma.assetCategory.findMany({ orderBy: { code: "asc" } }),
    prisma.department.findMany({ orderBy: { code: "asc" } }),
    prisma.site.findMany({ orderBy: { code: "asc" } }),
  ]);

  const rows: ReportRow[] = assets.map((a) => ({
    assetId: a.assetId,
    deviceName: a.deviceName ?? "",
    brand: a.brand ?? "",
    series: a.series ?? "",
    serialNo: a.serialNo ?? "",
    category: a.category?.nameTh ?? "",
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
      <ReportBuilder
        rows={rows}
        categories={categoryOptions}
        departments={departmentOptions}
        sites={siteOptions}
      />
    </div>
  );
}
