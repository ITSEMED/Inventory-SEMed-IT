import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { AcquisitionsReport } from "./acquisitions-report";

export const dynamic = "force-dynamic";

export default async function AcquisitionsReportPage() {
  // ครุภัณฑ์ที่มีวันที่รับเข้า — สำหรับรายงานรับเข้าตามช่วงเวลา
  const assets = await prisma.asset.findMany({
    where: { dateAdded: { not: null } },
    orderBy: { dateAdded: "desc" },
    select: {
      assetId: true, deviceName: true, brand: true, series: true,
      dateAdded: true, purchasePrice: true, acquisitionSource: true,
      category: { select: { code: true, nameTh: true } },
      vendor: { select: { name: true } },
      department: { select: { name: true } },
    },
  });

  const rows = assets.map((a) => ({
    assetId: a.assetId,
    name: a.deviceName ?? [a.brand, a.series].filter(Boolean).join(" ") ?? "",
    categoryLabel: a.category ? `${a.category.code} · ${a.category.nameTh}` : "",
    dateAdded: a.dateAdded!.toISOString(),
    price: a.purchasePrice != null ? Number(a.purchasePrice) : null,
    source: a.acquisitionSource ?? null,
    vendorName: a.vendor?.name ?? null,
    departmentName: a.department?.name ?? null,
  }));

  return (
    <PageShell title="รายงานครุภัณฑ์รับเข้า" subtitle="ครุภัณฑ์ที่ได้มาในแต่ละเดือน/ปี · แยกตามวิธีได้มา">
      <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" />
      <AcquisitionsReport rows={rows} />
    </PageShell>
  );
}
