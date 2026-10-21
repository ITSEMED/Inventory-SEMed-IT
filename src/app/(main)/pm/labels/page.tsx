import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { PmLabelsNx } from "@/components/pm/pm-labels-nx";
import type { LabelRow } from "@/lib/pm/pm-labels-view.pure";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const PM_CATEGORY_CODES = ["01", "14", "10", "11", "13", "12"]; // computer/printer/access-control/ap/network/cctv

/**
 * พิมพ์สติ๊กเกอร์ QR ของ PM — หน้าจอ: components/pm/pm-labels-nx.tsx · ตรรกะ: lib/pm/pm-labels-view.pure.ts
 * ส่งที่ตั้งของเครื่องไปด้วย เพราะอุปกรณ์ติดผนังจำนวนมากไม่มีชื่อเครื่อง ที่ตั้งคือสิ่งเดียวที่บอกว่าเป็นตัวไหน
 */
export default async function PmLabelsPage() {
  const denied = await viewGate("pm:view");
  if (denied) return denied;
  const assets = await prisma.asset.findMany({
    where: { category: { code: { in: PM_CATEGORY_CODES } }, status: { in: ["active", "spare", "repair"] } },
    select: {
      id: true, assetId: true, deviceName: true, location: true, pmPublicToken: true,
      category: { select: { nameTh: true } },
      department: { select: { name: true } },
    },
    orderBy: { assetId: "asc" },
  });

  const rows: LabelRow[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    name: a.deviceName?.trim() ?? "",
    location: a.location?.trim() ?? "",
    category: a.category.nameTh,
    department: a.department?.name ?? "",
    token: a.pmPublicToken,
  }));

  return (
    <PageShell title="พิมพ์สติ๊กเกอร์ QR (PM)" subtitle="สติ๊กเกอร์ QR ประวัติการตรวจเช็ค ติดครั้งเดียวตลอดอายุเครื่อง">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <PmLabelsNx rows={rows} />
        </div>
      </div>
    </PageShell>
  );
}
