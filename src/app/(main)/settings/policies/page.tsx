export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { getPolicy } from "@/lib/policy/policy-server";
import { loadPolicyImpact } from "@/lib/policy/policy-impact";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";
import { prisma } from "@/lib/prisma";
import { PoliciesForm } from "./policies-form";

export default async function PoliciesSettingsPage() {
  await requireAdmin();
  const [policy, impact, upsSample] = await Promise.all([
    getPolicy(),
    loadPolicyImpact(),
    // ตัวอย่างของรอบแบต UPS — เครื่องที่บันทึกเปลี่ยนแบตล่าสุด (ไม่มี = ไม่แสดงตัวอย่าง)
    prisma.assetUpsDetail.findFirst({
      where: { lastBatteryChangeDate: { not: null }, asset: { status: { in: ["active", "spare"] } } },
      orderBy: { lastBatteryChangeDate: "desc" },
      select: { lastBatteryChangeDate: true, asset: { select: { assetId: true, deviceName: true } } },
    }),
  ]);
  return (
    <PageShell title="เกณฑ์และนโยบาย" subtitle="ค่าที่ใช้ร่วมกันทั้งระบบ — เตือนล่วงหน้า เตือนซ้ำ และรอบงาน">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <PoliciesForm
            current={policy}
            defaults={DEFAULT_POLICY}
            impact={impact}
            upsSample={upsSample?.lastBatteryChangeDate
              ? { assetId: upsSample.asset.assetId, name: upsSample.asset.deviceName, lastISO: upsSample.lastBatteryChangeDate.toISOString().slice(0, 10) }
              : null}
          />
        </div>
      </div>
    </PageShell>
  );
}
