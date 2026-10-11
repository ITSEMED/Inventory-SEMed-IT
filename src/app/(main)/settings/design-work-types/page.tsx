import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap } from "@/lib/actions/_session";
import { getDesignWorkTypes } from "@/lib/design/work-types-server";
import { getDesignDefaultAssigneeSetting, listDesignAssigneeCandidates } from "@/lib/design/default-assignee";
import { DesignSettingsView } from "./design-settings-view";

export const dynamic = "force-dynamic";

export default async function DesignWorkTypesSettingsPage() {
  await requireCap("masterdata:update");
  const [workTypes, candidates, savedAssignee] = await Promise.all([
    getDesignWorkTypes(),
    listDesignAssigneeCandidates(),
    getDesignDefaultAssigneeSetting(),
  ]);

  return (
    <PageShell title="ตั้งค่างานกราฟิก" subtitle="ตัวเลือกในช่อง “ลักษณะงาน” ของฟอร์มขอผลิตงานกราฟิก · ผู้รับเรื่องเริ่มต้น">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <DesignSettingsView workTypes={workTypes} candidates={candidates} assignee={savedAssignee} />
        </div>
      </div>
    </PageShell>
  );
}
