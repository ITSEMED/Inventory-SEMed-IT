export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getAppSettings } from "@/lib/actions/app-settings";
import { requireCap } from "@/lib/actions/_session";
import { TicketFormClient } from "./ticket-form-client";

const TEXT_KEYS = ["form_title", "form_subtitle", "form_footer", "track_title", "track_subtitle", "track_footer"];

export default async function TicketFormSettingsPage() {
  // สิทธิ์เดียวกับ action ที่หน้านี้เรียกบันทึก (เดิมไม่ตรวจที่ระดับหน้า ใครล็อกอินได้ก็เปิดดูโครงฟอร์มได้)
  await requireCap("repair:update");
  const [fields, texts, streams] = await Promise.all([
    prisma.ticketField.findMany({ orderBy: { sortOrder: "asc" } }),
    getAppSettings(TEXT_KEYS),
    // ตัวเลือก "ใช้กับ stream ไหน" ของแต่ละฟิลด์ — รวม it_support ที่ปิดใช้งานไม่ได้ (isSystem) ด้วย
    prisma.requestStream.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" }, select: { code: true, name: true } }),
  ]);
  const publicUrl = `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/report-issue`;

  return (
    <div className="flex flex-col">
      <TopBar title="ตั้งค่าฟอร์มแจ้งปัญหา" subtitle="เพิ่ม/ลบ/จัดเรียงหัวข้อที่พนักงานต้องกรอก · Ticket Support" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <TicketFormClient
          publicUrl={publicUrl}
          texts={Object.fromEntries(TEXT_KEYS.map((k) => [k, texts[k] ?? ""]))}
          streams={streams}
          fields={fields.map((f) => ({
            id: f.id, key: f.key, label: f.label, type: f.type, placeholder: f.placeholder,
            options: f.options, source: f.source, mapsTo: f.mapsTo, required: f.required, active: f.active, system: f.system,
            streamCode: f.streamCode,
          }))}
        />
      </div>
    </div>
  );
}
