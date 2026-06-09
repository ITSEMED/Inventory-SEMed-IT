import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { StatsGrid } from "@/components/dashboard/stats-grid";
import { StatusChart } from "@/components/dashboard/status-chart";
import { CategoryChart } from "@/components/dashboard/category-chart";
import { WarrantyAlert } from "@/components/dashboard/warranty-alert";
import { RecentMovements } from "@/components/dashboard/recent-movements";

async function getDashboardData() {
  const [statusCounts, categoryCounts, warrantyAlerts, recentMovements] = await Promise.all([
    // นับตามสถานะ
    prisma.asset.groupBy({
      by: ["status"],
      _count: { status: true },
    }),

    // นับตาม category
    prisma.asset.groupBy({
      by: ["categoryId"],
      _count: { categoryId: true },
      orderBy: { _count: { categoryId: "desc" } },
    }),

    // อุปกรณ์ประกันหมดใน 90 วัน
    prisma.asset.findMany({
      where: {
        warrantyEnd: {
          gte: new Date(),
          lte: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        },
        status: { in: ["active", "spare"] },
      },
      include: { category: true, vendor: true },
      orderBy: { warrantyEnd: "asc" },
      take: 5,
    }),

    // การเคลื่อนไหวล่าสุด
    prisma.assetMovement.findMany({
      include: {
        asset: true,
        toEmployee: true,
        toDepartment: true,
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ]);

  const statusMap = Object.fromEntries(
    statusCounts.map((s) => [s.status, s._count.status])
  );

  const categories = await prisma.assetCategory.findMany();
  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));

  const categoryData = categoryCounts.map((c) => ({
    name: categoryMap[c.categoryId]?.nameTh ?? "-",
    nameEn: categoryMap[c.categoryId]?.nameEn ?? "-",
    value: c._count.categoryId,
  }));

  const total = Object.values(statusMap).reduce((a, b) => a + b, 0);

  return { statusMap, categoryData, warrantyAlerts, recentMovements, total };
}

export default async function DashboardPage() {
  const { statusMap, categoryData, warrantyAlerts, recentMovements, total } =
    await getDashboardData();

  return (
    <div className="flex flex-col">
      <TopBar
        title="Dashboard"
        subtitle="ภาพรวมทรัพย์สิน IT ทั้งหมด — บริษัท เซเมด จำกัด"
      />
      <div className="flex-1 space-y-6 p-6">
        <StatsGrid statusMap={statusMap} total={total} warrantyCount={warrantyAlerts.length} />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <StatusChart statusMap={statusMap} />
          <CategoryChart data={categoryData} />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <WarrantyAlert assets={warrantyAlerts} />
          <RecentMovements movements={recentMovements} />
        </div>
      </div>
    </div>
  );
}
