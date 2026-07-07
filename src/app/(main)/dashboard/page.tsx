export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { StatsGrid } from "@/components/dashboard/stats-grid";
import { StatusChart } from "@/components/dashboard/status-chart";
import { CategoryChart } from "@/components/dashboard/category-chart";
import { WarrantyAlert } from "@/components/dashboard/warranty-alert";
import { RecentMovements } from "@/components/dashboard/recent-movements";
import { getAlerts } from "@/lib/alerts";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { ShieldAlert, Wrench, ClipboardCheck, Boxes } from "lucide-react";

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
        asset: { include: { category: true, networkDetails: { select: { ipAddress: true } }, assignedEmployee: { select: { fullName: true } } } },
        toEmployee: true,
        toDepartment: true,
      },
      orderBy: { createdAt: "desc" },
      take: 6,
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
    code: categoryMap[c.categoryId]?.code ?? "",
    value: c._count.categoryId,
  }));

  const total = Object.values(statusMap).reduce((a, b) => a + b, 0);

  return { statusMap, categoryData, warrantyAlerts, recentMovements, total };
}

const ACTION_STYLE = "flex items-center justify-between rounded-2xl border p-4 transition-all hover:brightness-105";

export default async function DashboardPage() {
  const [{ statusMap, categoryData, warrantyAlerts, recentMovements, total }, alerts] =
    await Promise.all([getDashboardData(), getAlerts()]);

  const actions = [
    { href: "/alerts", icon: ShieldAlert, label: "ประกันใกล้หมด", count: alerts.warranty.length, cls: "border-amber-500/25 bg-amber-500/[0.07] text-amber-500" },
    { href: "/repairs", icon: Wrench, label: "กำลังซ่อม/เคลม", count: statusMap["repair"] ?? 0, cls: "border-red-500/25 bg-red-500/[0.07] text-red-500" },
    { href: "/pm", icon: ClipboardCheck, label: "ยังไม่ตรวจ PM ปีนี้", count: alerts.notInspected, cls: "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-500" },
    { href: "/stock", icon: Boxes, label: "ของสิ้นเปลืองใกล้หมด", count: alerts.lowStock.length, cls: "border-violet-500/25 bg-violet-500/[0.07] text-violet-500" },
  ];

  return (
    <div className="flex flex-col">
      <TopBar
        title="Dashboard"
        subtitle="ภาพรวมทรัพย์สิน IT ทั้งหมด — บริษัท เซเมด จำกัด"
      />
      <div className="flex-1 space-y-6 p-6">
        {/* ต้องดำเนินการ */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className={`${ACTION_STYLE} ${a.cls}`}>
              <div className="flex items-center gap-3">
                <a.icon className="h-5 w-5" />
                <span className="text-xs font-medium text-foreground">{a.label}</span>
              </div>
              <span className="font-manrope text-2xl font-bold tabular-nums text-foreground">{a.count}</span>
            </Link>
          ))}
        </div>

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
