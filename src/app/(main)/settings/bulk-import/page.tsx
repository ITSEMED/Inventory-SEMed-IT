export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { prisma } from "@/lib/prisma";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { CATEGORY_SHEET_NAMES } from "@/lib/asset-category-sheets";
import { BulkWorkbookImport, type BulkCategoryOption, type BulkImportHistoryItem } from "@/components/settings/bulk-workbook-import";
import { TH_TIME_ZONE } from "@/lib/utils";

export default async function BulkImportPage() {
  const op = await getOperator();
  const canImport = op.isSystemAdmin || (await hasCap("import:run"));
  if (!canImport) {
    return (
      <PageShell title="นำเข้า/ส่งออกอุปกรณ์ + พนักงาน" subtitle="ส่งออกเป็น Excel แก้ไข แล้วนำเข้ากลับเป็นการอัปเดต">
        <p className="text-sm text-muted-foreground">คุณไม่มีสิทธิ์นำเข้าข้อมูล</p>
      </PageShell>
    );
  }

  // จำนวนแถวต่อชีต = ชุดเดียวกับที่ getBulkExportData ส่งออก (asset ทุกแถวของหมวด ไม่กรองสถานะ) · พนักงาน = deletedAt null
  const [cats, byCat, employeeCount, auditRows] = await Promise.all([
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true } }),
    prisma.asset.groupBy({ by: ["categoryId"], _count: true }),
    prisma.employee.count({ where: { deletedAt: null } }),
    // applyBulkImport เขียน audit 1–2 แถวต่อการนำเข้า 1 ครั้ง (อุปกรณ์ + พนักงาน) ขึ้นต้นด้วย "bulk import:"
    prisma.auditLog.findMany({
      where: { summary: { startsWith: "bulk import" } },
      orderBy: { id: "desc" }, take: 12,
      select: { createdAt: true, byEmail: true, entity: true, summary: true },
    }),
  ]);
  const countById = new Map(byCat.map((g) => [g.categoryId, g._count]));
  const categories: BulkCategoryOption[] = Object.entries(CATEGORY_SHEET_NAMES).map(([code, sheet]) => {
    const c = cats.find((x) => x.code === code);
    return { code, sheet, name: c?.nameTh ?? sheet, count: c ? countById.get(c.id) ?? 0 : 0 };
  });

  // รวมแถวอุปกรณ์+พนักงานของการนำเข้าครั้งเดียวกัน (คนเดียวกัน ห่างกันไม่เกิน 60 วินาที) เป็นรายการเดียว
  const history: BulkImportHistoryItem[] = [];
  let last: { at: number; by: string | null } | null = null;
  for (const r of auditRows) {
    const part = `${r.entity === "employee" ? "พนักงาน" : "อุปกรณ์"}: ${(r.summary ?? "").replace(/^bulk import:\s*/, "").replace(/\s*(อุปกรณ์|พนักงาน)$/, "")}`;
    const at = r.createdAt.getTime();
    if (last && last.by === r.byEmail && Math.abs(last.at - at) <= 60_000 && history.length > 0) {
      history[history.length - 1].parts.push(part);
    } else {
      if (history.length >= 3) break;
      history.push({
        when: r.createdAt.toLocaleString("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
        by: r.byEmail ?? "-", parts: [part],
      });
    }
    last = { at, by: r.byEmail };
  }

  return (
    <PageShell title="นำเข้า/ส่งออกอุปกรณ์ + พนักงาน" subtitle="ส่งออกเป็น Excel แก้ไข แล้วนำเข้ากลับเป็นการอัปเดตของเดิม (ไม่ใช่แค่เพิ่มใหม่)">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <BulkWorkbookImport categories={categories} employeeCount={employeeCount} history={history} canSeeLogs={op.isSystemAdmin} />
        </div>
      </div>
    </PageShell>
  );
}
