export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getAppSettings } from "@/lib/actions/app-settings";
import { requireCap } from "@/lib/actions/_session";
import { getTicketConfig } from "@/lib/ticket-config";
import { TICKET_FORM_TEXT_DEFAULTS, type TicketFormTextKey } from "@/lib/ticket-form-texts";
import { TicketFormClient } from "./ticket-form-client";

const TEXT_KEYS = Object.keys(TICKET_FORM_TEXT_DEFAULTS) as TicketFormTextKey[];

export default async function TicketFormSettingsPage() {
  // สิทธิ์เดียวกับ action ที่หน้านี้เรียกบันทึก (เดิมไม่ตรวจที่ระดับหน้า ใครล็อกอินได้ก็เปิดดูโครงฟอร์มได้)
  await requireCap("repair:update");
  const [fields, texts, streams, cfg] = await Promise.all([
    prisma.ticketField.findMany({ orderBy: { sortOrder: "asc" } }),
    getAppSettings(TEXT_KEYS),
    // ตัวเลือก "ใช้กับ stream ไหน" ของแต่ละฟิลด์ — รวม it_support ที่ปิดใช้งานไม่ได้ (isSystem) ด้วย
    prisma.requestStream.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" }, select: { code: true, name: true } }),
    getTicketConfig(),
  ]);
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";

  return (
    <PageShell title="ตั้งค่าฟอร์มแจ้งปัญหา" subtitle="หัวข้อที่พนักงานต้องกรอก และข้อความบนหน้าฟอร์มกับหน้าติดตาม">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <TicketFormClient
            publicUrl={site ? `${site}/report-issue` : ""}
            // ช่องแสดงข้อความที่ใช้อยู่จริง: ค่าที่ตั้งเอง หรือค่าเริ่มต้นเมื่อยังไม่ได้ตั้ง
            texts={Object.fromEntries(TEXT_KEYS.map((k) => [k, texts[k]?.trim() || TICKET_FORM_TEXT_DEFAULTS[k]])) as Record<TicketFormTextKey, string>}
            streams={streams}
            priorityLabels={cfg.priorityLabels}
            fields={fields.map((f) => ({
              id: f.id, key: f.key, label: f.label, type: f.type, placeholder: f.placeholder,
              options: f.options, source: f.source, mapsTo: f.mapsTo, required: f.required, active: f.active, system: f.system,
              streamCode: f.streamCode,
            }))}
          />
        </div>
      </div>
    </PageShell>
  );
}
