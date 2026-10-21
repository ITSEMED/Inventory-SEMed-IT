export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { NxPdfActions } from "@/components/reports/nx-report-toolbar";
import { RepairDeviceReportView } from "@/components/repairs/repair-device-report-view";
import { summarizeDevice, type DeviceListItem, type DeviceTicket } from "@/lib/repair-device-report";
import { thaiDayParts } from "@/lib/request-history";
import { formatDate, formatCurrency, formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import { REPAIR_TYPE_LABEL_SHORT } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL as STATUS_TH } from "@/lib/repair-status";
import { thresholdCountInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import { viewGate } from "@/components/layout/require-view";

const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
// ใบซ่อมที่นับเป็น "ประวัติ" ของเครื่อง: ไม่ใช่ใบที่ยกเลิก และไม่ใช่ใบที่ถูกลบ (ย้ายลงถังขยะ)
const HISTORY_WHERE = { status: { not: "cancelled" as const }, deletedAt: null };
// ใบช่างเข้าหน้างานที่นับเป็น "ครั้งซ่อม": เฉพาะชนิดซ่อมเสีย (corrective) — งานบำรุงรักษาตามรอบ (preventive)
// ไม่ใช่การซ่อม (MaintenanceKind ใน schema.prisma) ถ้านับเข้าด้วย คำเตือน "ซ่อมซ้ำ ควรพิจารณาเปลี่ยน" จะขึ้นผิด
const VISIT_WHERE = { ...HISTORY_WHERE, kind: "corrective" as const };
const VISIT_STATUS_TH: Record<string, string> = { open: "กำลังดำเนินการ", completed: "เสร็จสิ้น" };

/**
 * รายงานประวัติซ่อมรายเครื่อง — เลือกเครื่องจากรายการจัดอันดับ แล้วดูแฟ้มเครื่อง + เส้นเวลาการซ่อม
 * หน้าจอ: components/repairs/repair-device-report-view.tsx · ตัวเลขสรุป: lib/repair-device-report.ts (ใช้ร่วมกันทั้งหน้าจอและ PDF)
 * เอกสาร PDF (pdfSpec) คงโครงเดิมไว้ทุกอย่าง — รอบเข้าธีม nx เปลี่ยนเฉพาะหน้าจอ
 */
export default async function DeviceRepairReportPage({ searchParams }: { searchParams: Promise<{ assetId?: string }> }) {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const sp = await searchParams;
  const parsed = sp.assetId ? Number(sp.assetId) : NaN;
  const assetId = Number.isInteger(parsed) && parsed > 0 ? parsed : null;

  const [operator, asset, counts, visits, visitCounts] = await Promise.all([
    getOperator(),
    assetId
      ? prisma.asset.findUnique({
          where: { id: assetId },
          include: {
            category: { select: { nameTh: true } },
            department: { select: { name: true } },
            assignedEmployee: { select: { fullName: true } },
            repairTickets: { where: HISTORY_WHERE, orderBy: { createdAt: "asc" } },
          },
        })
      : Promise.resolve(null),
    // จำนวนครั้งและค่าซ่อมรวมต่อเครื่อง — ใช้จัดอันดับในหน้าเลือกเครื่อง (และตอนค้นหาเปลี่ยนเครื่อง)
    prisma.repairTicket.groupBy({ by: ["assetId"], where: HISTORY_WHERE, _count: { _all: true }, _sum: { cost: true } }),
    assetId
      ? prisma.maintenanceVisit.findMany({ where: { ...VISIT_WHERE, assetId }, orderBy: { createdAt: "asc" } })
      : Promise.resolve([]),
    prisma.maintenanceVisit.groupBy({ by: ["assetId"], where: VISIT_WHERE, _count: { _all: true }, _sum: { totalCost: true } }),
  ]);
  // รวมใบซ่อมกับใบช่างเข้าหน้างานต่อเครื่อง — หน้าประวัติซ่อมและรายงานซ่อมนับทั้งสองอย่าง หน้านี้ต้องนับเหมือนกัน
  const countById = new Map<number, { repairs: number; cost: number }>();
  for (const c of counts) countById.set(c.assetId, { repairs: c._count._all, cost: Number(c._sum.cost ?? 0) });
  for (const v of visitCounts) {
    const cur = countById.get(v.assetId) ?? { repairs: 0, cost: 0 };
    countById.set(v.assetId, { repairs: cur.repairs + v._count._all, cost: cur.cost + Number(v._sum.totalCost ?? 0) });
  }
  const listAssets = await prisma.asset.findMany({
    where: { id: { in: [...countById.keys()] } },
    select: { id: true, assetId: true, deviceName: true, brand: true, series: true, serialNo: true, category: { select: { nameTh: true } }, assignedEmployee: { select: { fullName: true } } },
  });
  const devices: DeviceListItem[] = listAssets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    label: [a.deviceName, a.brand, a.series].filter(Boolean).join(" ") || "-",
    category: a.category.nameTh,
    user: a.assignedEmployee?.fullName ?? null,
    serialNo: a.serialNo,
    repairs: countById.get(a.id)?.repairs ?? 0,
    cost: countById.get(a.id)?.cost ?? 0,
  }));

  // แถวรวมของเครื่องที่เลือก เรียงตามลำดับเปิดใบ (ครั้งที่ 1 → n) — start/end เก็บเป็น Date ไว้ให้ PDF จัดรูปวันที่เต็ม
  type Entry = Omit<DeviceTicket, "seq" | "startDay" | "startLabel" | "endDay" | "endLabel"> & { openedAt: Date; start: Date; end: Date | null };
  const entries: Entry[] = asset
    ? [
        ...asset.repairTickets.map((t): Entry => ({
          openedAt: t.createdAt,
          start: t.sentDate ?? t.createdAt,
          end: t.returnedDate,
          no: t.ticketNo,
          href: `/repairs/${t.ticketNo}`,
          type: t.type,
          typeLabel: REPAIR_TYPE_LABEL_SHORT[t.type],
          symptom: t.symptom,
          resolution: t.resolution,
          vendor: t.vendorName,
          cost: t.cost != null ? Number(t.cost) : null,
          status: t.status,
          statusLabel: STATUS_TH[t.status] ?? t.status,
          returned: t.status === "returned",
          outcome: t.outcome,
        })),
        ...visits.map((v): Entry => ({
          openedAt: v.createdAt,
          start: v.visitDate,
          end: v.completedDate,
          no: v.visitNo,
          href: `/maintenance/${v.visitNo}`,
          type: "visit",
          typeLabel: "ช่างเข้าหน้างาน",
          // ใบช่างเข้าหน้างานไม่มีช่อง "อาการ" แยก — สรุปงานเป็นข้อความเดียวของใบ
          symptom: v.workSummary,
          resolution: null,
          vendor: [v.vendorName, v.technicianName].filter(Boolean).join(" · ") || null,
          cost: v.totalCost != null ? Number(v.totalCost) : null,
          status: v.status,
          statusLabel: VISIT_STATUS_TH[v.status] ?? v.status,
          returned: v.status === "completed",
          outcome: null,
        })),
      ].sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime())
    : [];
  const tickets: DeviceTicket[] = entries.map(({ openedAt: _openedAt, start, end, ...rest }, i) => ({
    ...rest,
    seq: i + 1,
    startDay: thaiDayParts(start).day,
    startLabel: SHORT_DATE.format(start),
    endDay: end ? thaiDayParts(end).day : null,
    endLabel: end ? SHORT_DATE.format(end) : null,
  }));
  const sum = summarizeDevice(tickets);
  const firstEntry = sum.first ? entries[sum.first.seq - 1] : null;

  // แหล่งเดียวของ "ซ่อมซ้ำ N ครั้ง ควรพิจารณาเปลี่ยน" — เว็บกับ PDF พูดข้อความเดียวกัน
  const repeatInsight = thresholdCountInsight(sum.returned, 3, { subject: `เครื่องนี้ซ่อม` })[0];
  const generatedAt = formatDateTime(new Date());

  const pdfSpec = asset
    ? {
        title: `ประวัติการซ่อม — ${asset.assetId}`,
        org: ORG,
        docSlug: "repair-device",
        preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
        generatedAt,
        filterSummary: `อุปกรณ์: ${asset.deviceName ?? asset.brand ?? asset.category.nameTh} · ${asset.category.nameTh}${asset.assignedEmployee?.fullName ? ` · ผู้ใช้ ${asset.assignedEmployee.fullName}` : ""}${asset.department?.name ? ` · ${asset.department.name}` : ""}`,
        logo: true,
        kpis: [
          { label: "ซ่อมจบแล้ว", value: `${sum.returned} ครั้ง` },
          { label: "งานทั้งหมด", value: `${sum.n} (เคลม ${sum.claims})` },
          { label: "ซ่อมครั้งแรก", value: firstEntry ? formatDate(firstEntry.start) : "-" },
          { label: "ค่าซ่อมรวม", value: formatCurrency(sum.cost) },
        ],
        callouts: repeatInsight ? [repeatInsight] : [],
        charts: entries.length
          ? [{ type: "column" as const, heading: "ค่าซ่อมแต่ละครั้ง", items: entries.map((t, i) => ({ name: `#${i + 1}`, count: t.cost ?? 0 })) }]
          : undefined,
        appendix: true,
        appendixOrientation: "landscape" as const,
        table: {
          heading: `รายการซ่อมทั้งหมด (${entries.length})`,
          columns: ["ครั้งที่", "เลขที่", "วันส่งซ่อม", "ประเภท", "อาการ", "ผลการซ่อม / ร้าน", "ค่าซ่อม", "สถานะ"],
          colFlex: [0.6, 1.1, 1.1, 0.8, 1.7, 1.8, 1, 1],
          rows: entries.map((t, i) => [
            String(i + 1),
            t.no,
            formatDate(t.start),
            t.typeLabel,
            t.symptom ?? "-",
            [t.resolution, t.vendor].filter(Boolean).join(" · ") || "-",
            t.cost != null ? formatCurrency(t.cost) : "-",
            t.statusLabel,
          ]),
        },
      }
    : null;

  return (
    <PageShell subnav={<RepairSubnav />} title="รายงานรายเครื่อง" subtitle={asset ? `${asset.assetId} · ${asset.deviceName ?? asset.brand ?? asset.category.nameTh}` : "เลือกเครื่องเพื่อดูประวัติการซ่อมทั้งหมด"}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RepairDeviceReportView
            devices={devices}
            device={asset ? {
              assetId: asset.assetId,
              name: asset.deviceName ?? asset.brand ?? asset.category.nameTh,
              category: asset.category.nameTh,
              department: asset.department?.name ?? null,
              user: asset.assignedEmployee?.fullName ?? null,
            } : null}
            tickets={tickets}
            repeatWarning={repeatInsight?.text ?? null}
            generatedAt={generatedAt}
            pdfActions={asset && pdfSpec ? <NxPdfActions pdfSpec={pdfSpec} pdfName={`device-report-${asset.assetId}`} /> : null}
          />
        </div>
      </div>
    </PageShell>
  );
}
