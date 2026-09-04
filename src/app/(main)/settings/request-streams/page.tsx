import { Layers } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { BackLink } from "@/components/ui/back-link";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { getTicketConfig } from "@/lib/ticket-config";
import { RequestStreamManager } from "./request-stream-manager";

export const dynamic = "force-dynamic";

export default async function RequestStreamsSettingsPage() {
  await requireCap("masterdata:write");

  const [streams, cfg] = await Promise.all([
    prisma.requestStream.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
    getTicketConfig(),
  ]);

  return (
    <PageShell
      title="ประเภทคำร้อง"
      subtitle="แยกคำร้องที่เข้าฟอร์มสาธารณะ (/report-issue) ตามระบบที่รับผิดชอบ — แต่ละประเภทตั้ง SLA และผู้รับเรื่องเริ่มต้นแยกกันได้"
    >
      <BackLink href="/settings?tab=system" label="กลับหน้าตั้งค่า" className="w-fit" />

      <SectionCard title="ทำไมต้องมีหน้านี้" icon={<Layers className="h-4 w-4" />}>
        <p className="text-sm text-muted-foreground">
          เดิมฟอร์มแจ้งปัญหาสาธารณะรับได้เฉพาะงานของ IT support — ตอนนี้แยกเป็นหลายประเภทได้
          (เช่น ระบบ HIS/CRM ที่มีโปรแกรมเมอร์ดูแลแยกคนกัน) แต่ละประเภทมี SLA และตัวชี้วัด KPI
          เป็นของตัวเอง คำร้องของประเภทหนึ่ง<strong className="text-foreground">จะไม่ถูกนับปนกับตัวเลข KPI ของอีกประเภทเด็ดขาด</strong>
          <br />
          <span className="text-xs">
            SLA ที่ตั้งในนี้เป็นหน่วย &ldquo;นาที&rdquo; (ต่างจากหน้า{" "}
            <a href="/settings/ticket-system" className="underline underline-offset-2">
              ตั้งค่าระบบ Ticket
            </a>{" "}
            ที่เป็นหน่วยชั่วโมง) เว้นว่างช่องไหน = สืบทอดค่ากลางจากหน้านั้นโดยอัตโนมัติ
          </span>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          ค่ากลางตอนนี้: ด่วนสูง {cfg.slaHours.high} ชม. · ปกติ {cfg.slaHours.medium} ชม. · ต่ำ {cfg.slaHours.low} ชม.
          (แก้ไขเสร็จ) — ตอบรับ {cfg.slaResponseHours.high} / {cfg.slaResponseHours.medium} / {cfg.slaResponseHours.low} ชม.
        </p>
      </SectionCard>

      <RequestStreamManager
        streams={streams.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          prefix: s.prefix,
          accent: s.accent,
          defaultAssigneeEmail: s.defaultAssigneeEmail,
          slaResolveMinutes: s.slaResolveMinutes as Partial<Record<"high" | "medium" | "low", number>> | null,
          slaRespondMinutes: s.slaRespondMinutes as Partial<Record<"high" | "medium" | "low", number>> | null,
          slaDefaultMinutes: s.slaDefaultMinutes,
          collectRating: s.collectRating,
          active: s.active,
          isSystem: s.isSystem,
          sortOrder: s.sortOrder,
        }))}
      />
    </PageShell>
  );
}
