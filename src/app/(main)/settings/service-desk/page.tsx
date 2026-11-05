import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/actions/_session";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { formatHhMm, minutesPerDay, thDateKey, toBusinessHoursDto } from "@/lib/business-hours";
import { mergeStreamSla, type Priority } from "@/lib/stream-sla";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { todayISOInThailand } from "@/lib/utils";
import { ServiceDeskView } from "./service-desk-view";
import { DESIGN_LEAVE_NAME } from "@/lib/service-leave";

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
  const [streams, cfg, holidays, bh, appUsers, counts, leaves, openCounts, locks] = await Promise.all([
    prisma.requestStream.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
    getTicketConfig(),
    prisma.orgHoliday.findMany({ orderBy: { date: "asc" } }),
    loadBusinessHours([thisYear]),
    // ตัวเลือกผู้รับเรื่องของประเภทคำร้อง — อ้าง AppUser.email (ไม่ใช่ Employee.email)
    prisma.appUser.findMany({ where: { isActive: true }, select: { email: true, fullName: true }, orderBy: { fullName: "asc" } }),
    prisma.repairRequest.groupBy({ by: ["streamId"], where: { deletedAt: null }, _count: { _all: true } }),
    // วันลาของผู้ให้บริการ (แท็บ "วันลา") — ล่าสุดก่อน
    prisma.serviceLeave.findMany({ orderBy: [{ startDate: "desc" }, { id: "desc" }], take: 200 }),
    // คำร้องที่ยังเปิดอยู่ต่อช่อง — บอกในฟอร์มว่าเพิ่มวันลาแล้วจะเลื่อนเส้นตายกี่ใบ
    prisma.repairRequest.groupBy({ by: ["streamId"], where: { deletedAt: null, closedAt: null }, _count: { _all: true } }),
    // เดือนที่ส่งรายงาน KPI แล้ว — แก้/ลบวันลาในเดือนนี้ไม่ได้ (server action ตรวจซ้ำ)
    prisma.kpiPeriodLock.findMany({ where: { unlockedAt: null }, select: { periodYear: true, periodMonth: true }, distinct: ["periodYear", "periodMonth"] }),
  ]);
  // งานกราฟิกที่ยืนยันวันส่งแล้วและยังไม่ส่ง — ตัวเลขในฟอร์มเมื่อเลือกช่อง "งานกราฟิก"
  const openDesigns = await prisma.designRequest.count({ where: { deletedAt: null, committedDueDate: { not: null }, deliveredAt: null, status: { notIn: ["delivered", "cancelled"] } } });

  // จำนวนคำร้องที่คาบเกี่ยววันลาแต่ละรายการ (แจ้งก่อนวันลาสิ้นสุด และยังไม่ปิดก่อนวันลาเริ่ม) = ใบที่เส้นตายเลื่อน
  const affected = await Promise.all(leaves.map((l) => {
    const endOfLeave = new Date(l.endDate.getTime() + 86_400_000 - 7 * 3_600_000);
    const startOfLeave = new Date(l.startDate.getTime() - 7 * 3_600_000);
    // งานกราฟิก: นับงานที่ยืนยันวันส่งแล้วและยังไม่ส่งก่อนวันลาเริ่ม (วันส่งที่อาจเลื่อน)
    if (l.target === "design") return prisma.designRequest.count({
      where: { deletedAt: null, committedDueDate: { not: null }, createdAt: { lt: endOfLeave }, OR: [{ deliveredAt: null }, { deliveredAt: { gte: startOfLeave } }] },
    });
    return prisma.repairRequest.count({
      where: { deletedAt: null, streamId: l.streamId ?? 0, createdAt: { lt: endOfLeave }, OR: [{ closedAt: null }, { closedAt: { gte: startOfLeave } }] },
    });
  }));
  const lockedMonths = new Set(locks.map((k) => `${k.periodYear}-${String(k.periodMonth).padStart(2, "0")}`));
  const nameOfUser = new Map(appUsers.map((u) => [u.email, u.fullName || u.email]));
  const streamOf = new Map(streams.map((s) => [s.id, s]));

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
            leaves={leaves.map((l, i) => {
              const start = thDateKey(l.startDate), end = thDateKey(l.endDate);
              const months = [start.slice(0, 7), end.slice(0, 7)];
              return {
                id: l.id, target: l.target === "design" ? "design" : "stream", streamId: l.streamId,
                streamName: l.target === "design" ? DESIGN_LEAVE_NAME : streamOf.get(l.streamId ?? 0)?.name ?? "-",
                startDate: start, endDate: end, part: l.part, reason: l.reason, note: l.note, announce: l.announce,
                createdBy: l.createdByEmail ? nameOfUser.get(l.createdByEmail) ?? l.createdByEmail : null,
                createdAt: l.createdAt.toISOString(), createdDay: thDateKey(l.createdAt),
                affected: affected[i], locked: months.some((m) => lockedMonths.has(m)),
              };
            })}
            openByStream={{ ...Object.fromEntries(openCounts.map((c) => [String(c.streamId), c._count._all])), design: openDesigns }}
            lockedMonths={[...lockedMonths]}
            businessHoursDto={toBusinessHoursDto(bh.config)}
          />
        </div>
      </div>
    </PageShell>
  );
}
