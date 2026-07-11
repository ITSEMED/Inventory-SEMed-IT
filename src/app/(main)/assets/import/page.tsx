export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getOperator } from "@/lib/actions/_session";
import { AssetImport } from "@/components/assets/asset-import";

export default async function AssetImportPage() {
  const op = await getOperator();
  const canImport = op.role === "staff" || op.role === "admin";
  if (!canImport) {
    return (
      <div className="flex flex-col">
        <TopBar title="นำเข้าอุปกรณ์จาก Excel" subtitle="อัปโหลดไฟล์ Excel/CSV เพื่อเพิ่มอุปกรณ์จำนวนมาก" />
        <div className="flex-1 p-6"><p className="text-sm text-muted-foreground">คุณไม่มีสิทธิ์นำเข้าข้อมูล</p></div>
      </div>
    );
  }
  const categories = await prisma.assetCategory.findMany({ select: { code: true, nameTh: true }, orderBy: { code: "asc" } });

  return (
    <div className="flex flex-col">
      <TopBar title="นำเข้าอุปกรณ์จาก Excel" subtitle="อัปโหลด Excel/CSV → ตรวจสอบ → นำเข้า (ฟิลด์หลัก)" />
      <div className="flex-1 p-6">
        <AssetImport categories={categories} />
      </div>
    </div>
  );
}
