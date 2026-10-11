import { CalendarOff, Layers } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { BackLink } from "@/components/ui/back-link";
import { UrlTabs, type UrlTab } from "@/components/ui/url-tabs";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/actions/_session";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { formatHhMm, minutesPerDay } from "@/lib/business-hours";
import { mergeStreamSla, type Priority } from "@/lib/stream-sla";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { todayISOInThailand } from "@/lib/utils";
import { TicketSystemClient } from "../ticket-system/ticket-system-client";
import { HolidayManager } from "../holidays/holiday-manager";
import { RequestStreamManager } from "../request-streams/request-stream-manager";

export const dynamic = "force-dynamic";

/**
 * ตั้งค่า Service Desk — รวม 3 หน้าเดิม (ตั้งค่าระบบ Ticket · ประเภทคำร้อง · เวลาทำการ/วันหยุดองค์กร) ไว้หน้าเดียว 4 แท็บ
 * (ADR 0023) · ผู้ดูแลระบบเท่านั้น — ค่าทั้งหมดในนี้กระทบเส้นตาย SLA ของคำร้องทุกใบและ KPI ทุกข้อ
 * ทุกแท็บถูกเรนเดอร์พร้อมกัน (UrlTabs ซ่อนแท็บที่ไม่ได้เปิด) ค่าที่พิมพ์ค้างไว้จึงไม่หายตอนสลับแท็บ
 * แต่ละแท็บบันทึกแยกกัน (server action เดิมของแต่ละส่วน ไม่ได้ย้าย)
 */
export default async function ServiceDeskSettingsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireAdmin();
  const editParam = Number((await searchParams).edit);
  const initialEditId = Number.isInteger(editParam) && editParam > 0 ? editParam : null;

  // ปีปัจจุบันตามปฏิทินไทย — ห้ามใช้ Date.now() ตรง ๆ ใน server component และห้ามใช้ getFullYear() ของ runtime (Vercel รัน UTC)
  const thisYear = Number(todayISOInThailand().slice(0, 4));
  const [streams, cfg, holidays, bh, appUsers] = await Promise.all([
    prisma.requestStream.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
    getTicketConfig(),
    prisma.orgHoliday.findMany({ orderBy: { date: "asc" } }),
    loadBusinessHours([thisYear]),
    // ตัวเลือกผู้รับเรื่องของประเภทคำร้อง — อ้าง AppUser.email (ไม่ใช่ Employee.email)
    prisma.appUser.findMany({ where: { isActive: true }, select: { email: true, fullName: true }, orderBy: { fullName: "asc" } }),
  ]);

  // เส้นตายที่มีผลจริงต่อ stream (หลังรวมค่าตั้งทับกับค่ากลางแล้ว) — ตัวเลขชุดเดียวกับที่ row-mapper ใช้ติดธง
  // "เกินกำหนด" บนกระดาน และที่ kpi/compute.ts ใช้ตัดสิน M2/P1 (mergeStreamSla ที่เดียว)
  const order: Priority[] = ["high", "medium", "low"];
  // 1 วันทำการ = นาทีทำการต่อวันจริงตามที่ตั้งไว้ (ไม่ใช่ 24 ชม./8 ชม.) — ตัวเลขที่อ่านถึงจะตรงกับที่ระบบนับ
  const perDay = minutesPerDay(bh.config);
  const line = (m: Record<Priority, number>) => order.map((p) => fmtBusinessMinutes(m[p], perDay)).join(" / ");
  const effective = streams.map((s) => {
    const sla = mergeStreamSla(s, cfg);
    return { id: s.id, name: s.name, active: s.active, respond: line(sla.respondMinutes), resolve: line(sla.resolveMinutes) };
  });
  const slaSummary = Object.fromEntries(effective.map((e) => [e.id, { respond: e.respond, resolve: e.resolve }]));

  const hhmm = (m: number | null | undefined) => (m != null ? formatHhMm(m) : "");

  const tabs: UrlTab[] = [
    {
      key: "sla",
      label: "SLA & เวลาทำการ",
      content: (
        <div className="max-w-4xl space-y-4">
          <SectionCard title="SLA ที่มีผลจริงของแต่ละประเภทคำร้อง" icon={<Layers className="h-4 w-4" />}>
            <p className="mb-3 text-xs text-muted-foreground">
              เรียงตาม ด่วนสูง / ปกติ / ต่ำ · หน่วยเป็น &ldquo;นาทีทำการ&rdquo; (1 วันทำการ = {perDay} นาที ตามเวลาทำการด้านล่าง) ·
              กด &ldquo;แก้ไข&rdquo; เพื่อตั้ง SLA ของประเภทนั้น
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-1.5 pr-3 font-medium">ประเภทคำร้อง</th>
                    <th className="py-1.5 pr-3 font-medium">ตอบรับ</th>
                    <th className="py-1.5 pr-3 font-medium">แก้ไขเสร็จ</th>
                    <th className="w-16 py-1.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {effective.map((e) => (
                    <tr key={e.id}>
                      <td className="py-1.5 pr-3 font-medium">{e.name}{!e.active && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(ปิดใช้งาน)</span>}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{e.respond}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{e.resolve}</td>
                      <td className="py-1.5 text-right">
                        <a href={`/settings/service-desk?tab=streams&edit=${e.id}`} className="inline-flex min-h-11 items-center px-2 text-xs font-medium text-primary underline-offset-2 hover:underline sm:min-h-0 sm:px-0">แก้ไข</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
          <HolidayManager
            part="hours"
            thisYear={thisYear}
            workdays={[...bh.config.workdays]}
            start={formatHhMm(bh.config.startMinute)}
            end={formatHhMm(bh.config.endMinute)}
            breakStart={hhmm(bh.config.breakStartMinute)}
            breakEnd={hhmm(bh.config.breakEndMinute)}
            holidays={[]}
          />
        </div>
      ),
    },
    {
      key: "streams",
      label: "ประเภทคำร้อง",
      count: streams.length,
      content: (
        <div className="space-y-4">
          <SectionCard title="ประเภทคำร้องคืออะไร" icon={<Layers className="h-4 w-4" />}>
            <p className="text-sm text-muted-foreground">
              ฟอร์มแจ้งปัญหาสาธารณะ (/report-issue) แยกเป็นหลายประเภทได้ (เช่น ระบบ HIS/CRM ที่มีโปรแกรมเมอร์ดูแลแยกคนกัน)
              แต่ละประเภทมี SLA และตัวชี้วัด KPI เป็นของตัวเอง คำร้องของประเภทหนึ่ง
              <strong className="text-foreground">จะไม่ถูกนับปนกับตัวเลข KPI ของอีกประเภทเด็ดขาด</strong>
              <br />
              <span className="text-xs">
                SLA ตั้งเป็น &ldquo;นาทีทำการ&rdquo; ต่อประเภทและต่อความเร่งด่วน — ช่องที่เว้นว่างจะใช้ค่าตั้งต้นของระบบ (แสดงเป็นตัวเลขจางในช่อง)
              </span>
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
              backupAssigneeEmail: s.backupAssigneeEmail,
              slaResolveMinutes: s.slaResolveMinutes as Partial<Record<"high" | "medium" | "low", number>> | null,
              slaRespondMinutes: s.slaRespondMinutes as Partial<Record<"high" | "medium" | "low", number>> | null,
              slaDefaultMinutes: s.slaDefaultMinutes,
              collectRating: s.collectRating,
              active: s.active,
              isSystem: s.isSystem,
              sortOrder: s.sortOrder,
            }))}
            slaSummary={slaSummary}
            perDay={perDay}
            initialEditId={initialEditId}
            central={{ resolve: cfg.slaResolveMinutes, respond: cfg.slaRespondMinutes }}
            assignees={appUsers.map((u) => ({ email: u.email, fullName: u.fullName || u.email }))}
          />
        </div>
      ),
    },
    {
      key: "holidays",
      label: "วันหยุด",
      count: holidays.length,
      content: (
        <div className="max-w-4xl space-y-4">
          <SectionCard title="วันหยุดองค์กร" icon={<CalendarOff className="h-4 w-4" />}>
            <p className="text-sm text-muted-foreground">
              องค์กรนี้เลื่อนวันหยุดเองได้ ไม่ตรงปฏิทินราชการเสมอไป ระบบจึงไม่เดาให้ ต้องกรอกเองปีละ 13 วัน
              (คัดลอกจากปีก่อนแล้วแก้วันที่ได้) · วันหยุดมีผลกับเส้นตาย SLA ของคำร้องทุกใบและ KPI ทุกข้อ
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              วันหยุดที่ตั้งไว้ {bh.holidayCount} วัน (ปี {thisYear + 543}) · เวลาทำการตั้งที่แท็บ SLA & เวลาทำการ
            </p>
          </SectionCard>
          <HolidayManager
            part="holidays"
            thisYear={thisYear}
            workdays={[...bh.config.workdays]}
            start={formatHhMm(bh.config.startMinute)}
            end={formatHhMm(bh.config.endMinute)}
            breakStart={hhmm(bh.config.breakStartMinute)}
            breakEnd={hhmm(bh.config.breakEndMinute)}
            holidays={holidays.map((h) => ({ id: h.id, date: h.date.toISOString().slice(0, 10), name: h.name }))}
          />
        </div>
      ),
    },
    {
      key: "general",
      label: "ทั่วไป",
      content: <div className="max-w-4xl"><TicketSystemClient config={cfg} /></div>,
    },
  ];

  return (
    <PageShell
      title="ตั้งค่า Service Desk"
      subtitle="SLA · เวลาทำการ · ประเภทคำร้อง · วันหยุด · ไฟล์แนบ · ป้ายสถานะ — ค่าทั้งหมดกระทบเส้นตายของคำร้องและตัวชี้วัด KPI"
    >
      <BackLink href="/settings?tab=system" label="กลับหน้าตั้งค่า" className="w-fit" />
      <UrlTabs tabs={tabs} label="หมวดตั้งค่า Service Desk" />
    </PageShell>
  );
}
