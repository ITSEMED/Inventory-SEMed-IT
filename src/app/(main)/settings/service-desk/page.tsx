import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/actions/_session";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { formatHhMm, minutesPerDay } from "@/lib/business-hours";
import { mergeStreamSla, type Priority } from "@/lib/stream-sla";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { todayISOInThailand } from "@/lib/utils";
import { ServiceDeskView } from "./service-desk-view";

export const dynamic = "force-dynamic";

/**
 * ตั้งค่า Service Desk — รวม 3 หน้าเดิม (ตั้งค่าระบบ Ticket · ประเภทคำร้อง · เวลาทำการ/วันหยุดองค์กร) ไว้หน้าเดียว 4 แท็บ
 * (ADR 0023) · ผู้ดูแลระบบเท่านั้น — ค่าทั้งหมดในนี้กระทบเส้นตาย SLA ของคำร้องทุกใบและ KPI ทุกข้อ
 * หน้าจออยู่ที่ service-desk-view.tsx (ธีม nx แบบ A) · แต่ละแท็บบันทึกแยกกัน (server action เดิมของแต่ละส่วน ไม่ได้ย้าย)
 */
export default async function ServiceDeskSettingsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireAdmin();
  const editParam = Number((await searchParams).edit);
  const initialEditId = Number.isInteger(editParam) && editParam > 0 ? editParam : null;

  // วันนี้และปีปัจจุบันตามปฏิทินไทย — ห้ามใช้ getFullYear() ของ runtime (Vercel รัน UTC)
  const todayIso = todayISOInThailand();
  const thisYear = Number(todayIso.slice(0, 4));
  const [streams, cfg, holidays, bh, appUsers, counts] = await Promise.all([
    prisma.requestStream.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
    getTicketConfig(),
    prisma.orgHoliday.findMany({ orderBy: { date: "asc" } }),
    loadBusinessHours([thisYear]),
    // ตัวเลือกผู้รับเรื่องของประเภทคำร้อง — อ้าง AppUser.email (ไม่ใช่ Employee.email)
    prisma.appUser.findMany({ where: { isActive: true }, select: { email: true, fullName: true }, orderBy: { fullName: "asc" } }),
    prisma.repairRequest.groupBy({ by: ["streamId"], where: { deletedAt: null }, _count: { _all: true } }),
  ]);

  // เส้นตายที่มีผลจริงต่อ stream (หลังรวมค่าตั้งทับกับค่ากลางแล้ว) — ตัวเลขชุดเดียวกับที่ row-mapper ใช้ติดธง
  // "เกินกำหนด" บนกระดาน และที่ kpi/compute.ts ใช้ตัดสิน M2/P1 (mergeStreamSla ที่เดียว)
  // 1 วันทำการ = นาทีทำการต่อวันจริงตามที่ตั้งไว้ (ไม่ใช่ 24 ชม./8 ชม.) — ตัวเลขที่อ่านถึงจะตรงกับที่ระบบนับ
  const perDay = minutesPerDay(bh.config);
  const tri = (m: Record<Priority, number>) => ({ high: fmtBusinessMinutes(m.high, perDay), medium: fmtBusinessMinutes(m.medium, perDay), low: fmtBusinessMinutes(m.low, perDay) });
  const countOf = new Map(counts.map((c) => [c.streamId, c._count._all]));
  const hhmm = (m: number | null | undefined) => (m != null ? formatHhMm(m) : "");

  return (
    <PageShell
      title="ตั้งค่า Service Desk"
      subtitle="SLA · เวลาทำการ · ประเภทคำร้อง · วันหยุด · ไฟล์แนบ · ป้ายสถานะ — ค่าทั้งหมดกระทบเส้นตายของคำร้องและตัวชี้วัด KPI"
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <ServiceDeskView
            streams={streams.map((s) => {
              const sla = mergeStreamSla(s, cfg);
              return {
                id: s.id, code: s.code, name: s.name, prefix: s.prefix, accent: s.accent,
                defaultAssigneeEmail: s.defaultAssigneeEmail, backupAssigneeEmail: s.backupAssigneeEmail,
                slaResolveMinutes: s.slaResolveMinutes as Partial<Record<Priority, number>> | null,
                slaRespondMinutes: s.slaRespondMinutes as Partial<Record<Priority, number>> | null,
                slaDefaultMinutes: s.slaDefaultMinutes,
                collectRating: s.collectRating, active: s.active, isSystem: s.isSystem,
                requestCount: countOf.get(s.id) ?? 0,
                respond: tri(sla.respondMinutes), resolve: tri(sla.resolveMinutes),
              };
            })}
            central={{ resolve: cfg.slaResolveMinutes, respond: cfg.slaRespondMinutes }}
            assignees={appUsers.map((u) => ({ email: u.email, fullName: u.fullName || u.email }))}
            hours={{ workdays: [...bh.config.workdays], start: formatHhMm(bh.config.startMinute), end: formatHhMm(bh.config.endMinute), breakStart: hhmm(bh.config.breakStartMinute), breakEnd: hhmm(bh.config.breakEndMinute) }}
            holidays={holidays.map((h) => ({ id: h.id, date: h.date.toISOString().slice(0, 10), name: h.name }))}
            config={cfg}
            thisYear={thisYear}
            todayIso={todayIso}
            savedPerDay={perDay}
            initialEditId={initialEditId}
          />
        </div>
      </div>
    </PageShell>
  );
}
