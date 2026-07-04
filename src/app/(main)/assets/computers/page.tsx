export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { ComputerTable } from "./computer-table";

async function getComputers() {
  return prisma.asset.findMany({
    where: { category: { code: "01" } },
    include: {
      computerSpecs: true,
      department: true,
      site: true,
      assignedEmployee: true,
      vendor: true,
    },
    orderBy: { assetId: "asc" },
  });
}

export default async function ComputersPage() {
  const computers = await getComputers();

  const stats = {
    total:   computers.length,
    active:  computers.filter((c) => c.status === "active").length,
    spare:   computers.filter((c) => c.status === "spare").length,
    repair:  computers.filter((c) => c.status === "repair").length,
    retired: computers.filter((c) => c.status === "retired").length,
  };

  return (
    <div className="flex flex-col">
      <TopBar
        title="คอมพิวเตอร์"
        subtitle={`ทั้งหมด ${stats.total} เครื่อง · PC, Notebook, AIO, Mini PC, Server`}
      />
      <div className="flex-1 p-6">
        <ComputerTable data={computers} stats={stats} />
      </div>
    </div>
  );
}
