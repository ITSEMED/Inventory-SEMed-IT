import { CalendarDays, CheckCircle2, Star, Timer } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { addBusinessMinutes, businessMinutesBetween } from "@/lib/business-hours";
import { mergeStreamSla, slaMinutesFor } from "@/lib/stream-sla";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { formatDateTime } from "@/lib/utils";
import { resolveRange } from "@/lib/report-range";
import { computeRequestAckSla, slaPercent, type TicketInput } from "@/lib/kpi/compute";
import { ProgrammerRequestHistoryTable, type ProgrammerHistoryRow } from "./programmer-request-history-table";

const MAX_ROWS = 500;

/**
 * ประวัติคำร้องที่ปิดแล้วของบอร์ดโปรแกรมเมอร์ (/his/history, /crm/history) — คู่ขนานกับ
 * /repairs/requests/history ของ IT แต่ **แยกกันคนละหน้า** เพราะตัวเลขสรุปเป็นของทีมนั้นโดยนิยาม
 * (คะแนนความพึงพอใจ/เวลาตอบรับของ HIS ไม่ใช่ของ IT) เหมือนที่หน้าประวัติของ IT กรอง
 * streamId = IT_SUPPORT_STREAM_ID ไว้อยู่แล้ว
 *
 * หน้าหลัก (/his, /crm) โชว์เฉพาะใบที่ปิดภายใน retentionDays ล่าสุด — หน้านี้ไม่มี cutoff
 * (จำกัดแค่ 500 แถวล่าสุดกันหน้าค้างเมื่อข้อมูลสะสมมาก เหมือนหน้าของ IT)
 */
export async function ProgrammerRequestHistory({ streamCode, title, backHref, backLabel }: {
  streamCode: "his" | "crm"; title: string; backHref: string; backLabel: string;
}) {
  const [cfg, bh, stream] = await Promise.all([
    getTicketConfig(),
    loadBusinessHours(),
    prisma.requestStream.findUnique({
      where: { code: streamCode },
      select: { id: true, name: true, collectRating: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true },
    }),
  ]);

  const requests = stream
    ? await prisma.repairRequest.findMany({
      where: { deletedAt: null, status: "closed", streamId: stream.id },
      include: { department: { select: { name: true } } },
      orderBy: [{ closedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
      take: MAX_ROWS,
    })
    : [];

  // เส้นตาย "ตอบรับ" คิดด้วยสูตรเดียวกับ toRow() (row-mapper.ts) และ kpi/compute.ts เป๊ะ —
  // ผ่าน mergeStreamSla() ที่เดียว (ค่าตั้งทับต่อ stream หน่วยนาที ทับค่ากลางหน่วยชั่วโมง)
  // ห้ามคำนวณจาก cfg ตรง ๆ ที่นี่ ไม่งั้น % "ตอบรับทัน SLA" ในหน้านี้จะไม่ตรงกับ KPI P1 ที่รายงานจริง
  const sla = mergeStreamSla(stream, cfg);

  const rows: ProgrammerHistoryRow[] = requests.map((r) => {
    const respondMinutes = r.respondedAt ? businessMinutesBetween(r.createdAt, r.respondedAt, bh.config) : null;
    const resolveMinutes = r.closedAt ? businessMinutesBetween(r.createdAt, r.closedAt, bh.config) : null;
    const respondDue = addBusinessMinutes(r.createdAt, slaMinutesFor(sla.respondMinutes, r.priority, sla.defaultMinutes), bh.config);
    return {
      key: `${r.id}`,
      id: r.id,
      requestNo: r.requestNo,
      reporterFullName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
      departmentName: r.department?.name ?? null,
      description: r.description,
      priority: r.priority,
      priorityLabel: cfg.priorityLabels[r.priority] ?? r.priority,
      createdAt: r.createdAt,
      closedAt: r.closedAt,
      respondMinutes,
      resolveMinutes,
      respondOnTime: r.respondedAt ? r.respondedAt.getTime() <= respondDue.getTime() : null,
      rating: r.rating,
    };
  });

  const now = new Date();
  // เดือนปฏิทินไทยของ "ตอนนี้" — ต้องผ่าน resolveRange()/thaiParts() เสมอ ห้ามใช้
  // new Date(now.getFullYear(), now.getMonth(), 1) ตรง ๆ (บั๊กเดิม: runtime เป็น UTC บน Vercel ทำให้
  // "เดือนนี้" คลาดไป 7 ชม. แรกของทุกวันไทยช่วงต้น/ปลายเดือน)
  const monthRange = resolveRange({ period: "month" }, now);
  const closedThisMonth = rows.filter((r) => r.closedAt && r.closedAt >= monthRange.from && r.closedAt <= monthRange.to);
  const responded = rows.filter((r) => r.respondMinutes !== null);
  const resolved = rows.filter((r) => r.resolveMinutes !== null);
  const avg = (list: number[]) => (list.length > 0 ? list.reduce((s, x) => s + x, 0) / list.length : null);
  const avgRespond = avg(responded.map((r) => r.respondMinutes as number));
  const avgResolve = avg(resolved.map((r) => r.resolveMinutes as number));
  const rated = rows.filter((r) => r.rating != null);
  const avgRating = rated.length > 0 ? (rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length).toFixed(1) : null;

  // %ตอบรับทัน SLA "(KPI P1)" — ต้องผ่าน computeRequestAckSla() ตัวเดียวกับ /kpi เท่านั้น ห้ามหาร
  // onTime/responded ของแถวที่ปิดแล้วเอง (บั๊กเดิม 2569-09-08: หารด้วย "ใบที่กดรับเรื่องแล้ว" เท่านั้น
  // ใบที่ไม่เคยกดรับและเลยกำหนดจะหายไปจากทั้งเศษและส่วน ทำให้ % สูงกว่าความจริงเสมอ ทั้งที่ป้ายอ้างว่า
  // ตรงกับ KPI) ต้องดึงคำร้อง "แจ้งเข้าเดือนนี้" ทุกสถานะ (ไม่ใช่แค่ที่ปิดแล้ว) มาป้อนสูตรจริงแยกต่างหาก
  const monthIntake = stream
    ? await prisma.repairRequest.findMany({
      where: { deletedAt: null, streamId: stream.id, createdAt: { gte: monthRange.from, lte: monthRange.to } },
      select: {
        id: true, requestNo: true, createdAt: true, priority: true, respondedAt: true,
        reporterName: true, reporterSurname: true, description: true,
        department: { select: { name: true } },
      },
    })
    : [];
  const monthTickets: TicketInput[] = monthIntake.map((r) => ({
    id: r.id, requestNo: r.requestNo, createdAt: r.createdAt, priority: r.priority,
    closedAt: null, respondedAt: r.respondedAt, streamCode,
    reporterName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
    departmentName: r.department?.name ?? null, summary: r.description.slice(0, 160),
  }));
  const p1 = computeRequestAckSla({
    range: monthRange, businessHours: bh.config, now, tickets: monthTickets, streamCodes: [streamCode],
    streamRespondMinutes: { [streamCode]: sla.respondMinutes },
  });
  const p1Pct = slaPercent(p1.inputs.ontime, p1.inputs.total);

  return (
    <PageShell title={title} subtitle="คำร้องที่ปิดแล้วทั้งหมด — ไม่จำกัดช่วงเวลา (บอร์ดหลักโชว์แค่ที่ปิดภายในช่วงที่ตั้งค่าไว้)">
      <BackLink href={backHref} label={backLabel} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="ปิดแล้วทั้งหมด" value={String(rows.length)}
          sub={rows.length >= MAX_ROWS ? `แสดงสูงสุด ${MAX_ROWS} รายการล่าสุด` : "ทุกรายการที่ปิดแล้ว"}
          icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald}
        />
        <StatTile
          label="ปิดเดือนนี้" value={String(closedThisMonth.length)}
          sub={p1Pct != null ? `ตอบรับทัน SLA ${Math.round(p1Pct)}% (KPI P1 — ${p1.inputs.ontime}/${p1.inputs.total} ใบที่แจ้งเข้าเดือนนี้)` : "ยังไม่มีคำร้องแจ้งเข้าเดือนนี้"}
          icon={CalendarDays} accent={STAT_TILE_ACCENTS.primary}
        />
        <StatTile
          label="เวลาตอบรับเฉลี่ย" value={avgRespond === null ? "-" : fmtBusinessMinutes(avgRespond)}
          sub={responded.length > 0 ? `จาก ${responded.length} ใบที่กดรับเรื่อง` : "ยังไม่มีใบที่กดรับเรื่อง"}
          icon={Timer} accent={STAT_TILE_ACCENTS.amber}
        />
        {stream?.collectRating ? (
          <StatTile
            label="คะแนนเฉลี่ย" value={avgRating ?? "-"}
            sub={rated.length > 0 ? `จาก ${rated.length} รายการที่ให้คะแนน` : "ยังไม่มีคนให้คะแนน"}
            icon={Star} accent={STAT_TILE_ACCENTS.violet}
          />
        ) : (
          <StatTile
            label="เวลาปิดงานเฉลี่ย" value={avgResolve === null ? "-" : fmtBusinessMinutes(avgResolve)}
            sub={resolved.length > 0 ? `จาก ${resolved.length} ใบที่ปิดแล้ว` : "ยังไม่มีใบที่ปิด"}
            icon={Timer} accent={STAT_TILE_ACCENTS.violet}
          />
        )}
      </div>

      <p className="text-2xs text-muted-foreground">
        ดึงข้อมูลล่าสุด {formatDateTime(now)}{rows.length >= MAX_ROWS ? ` · แสดง ${MAX_ROWS} รายการล่าสุด` : ""}
        {" · เวลาทั้งหมดนับเฉพาะเวลาทำการ (ตั้งค่าที่ ตั้งค่า → วันหยุดและเวลาทำการ)"}
      </p>

      <ProgrammerRequestHistoryTable data={rows} tableId={`${streamCode}-request-history`} showRating={!!stream?.collectRating} />
    </PageShell>
  );
}
