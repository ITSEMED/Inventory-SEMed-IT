import { prisma } from "@/lib/prisma";
import { isP1Stream, type ProgrammerStreamCode } from "@/lib/programmer-workflow";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { minutesPerDay } from "@/lib/business-hours";
import { mergeStreamSla, slaMinutesFor } from "@/lib/stream-sla";
import { resolveRange } from "@/lib/report-range";
import { computeRequestAckSla, slaPercent, type TicketInput } from "@/lib/kpi/compute";
import { toHistoryRow, thaiDayParts } from "@/lib/request-history";
import { RequestHistoryView } from "@/components/service-desk/request-history-view";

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
  streamCode: ProgrammerStreamCode; title: string; backHref: string; backLabel: string;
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

  const rows = requests.map((r) => toHistoryRow(r, {
    priorityLabels: cfg.priorityLabels, businessHours: bh.config,
    respondSlaMinutes: slaMinutesFor(sla.respondMinutes, r.priority, sla.defaultMinutes),
  }));

  const now = new Date();
  // เดือนปฏิทินไทยของ "ตอนนี้" — ต้องผ่าน resolveRange() เสมอ (runtime บน Vercel เป็น UTC)
  const monthRange = resolveRange({ period: "month" }, now);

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
    <PageShell title={title} subtitle="คำร้องที่ปิดแล้วทั้งหมด ไม่จำกัดช่วงเวลา">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RequestHistoryView
            rows={rows} variant="programmer" showRating={!!stream?.collectRating}
            backHref={backHref} backLabel={backLabel} scope={`เฉพาะ${stream?.name ?? "คำร้องของระบบนี้"}`}
            perDay={minutesPerDay(bh.config)} nowYm={thaiDayParts(now).ym} nowMs={now.getTime()}
            capped={rows.length >= MAX_ROWS} exportName={`${streamCode}-request-history`}
            p1={{ pct: p1Pct, ontime: p1.inputs.ontime ?? 0, total: p1.inputs.total ?? 0 }}
            kpiP1={isP1Stream(streamCode)}
          />
        </div>
      </div>
    </PageShell>
  );
}
