export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { BulkWorkbookImport } from "@/components/settings/bulk-workbook-import";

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
  return (
    <PageShell title="นำเข้า/ส่งออกอุปกรณ์ + พนักงาน" subtitle="ส่งออกเป็น Excel แก้ไข แล้วนำเข้ากลับเป็นการอัปเดตของเดิม (ไม่ใช่แค่เพิ่มใหม่)">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <BulkWorkbookImport />
        </div>
      </div>
    </PageShell>
  );
}
