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

const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
// ใบซ่อมที่นับเป็น "ประวัติ" ของเครื่อง: ไม่ใช่ใบที่ยกเลิก และไม่ใช่ใบที่ถูกลบ (ย้ายลงถังขยะ)
const HISTORY_WHERE = { status: { not: "cancelled" as const }, deletedAt: null };

/**
 * รายงานประวัติซ่อมรายเครื่อง — เลือกเครื่องจากรายการจัดอันดับ แล้วดูแฟ้มเครื่อง + เส้นเวลาการซ่อม
 * หน้าจอ: components/repairs/repair-device-report-view.tsx · ตัวเลขสรุป: lib/repair-device-report.ts (ใช้ร่วมกันทั้งหน้าจอและ PDF)
 * เอกสาร PDF (pdfSpec) คงโครงเดิมไว้ทุกอย่าง — รอบเข้าธีม nx เปลี่ยนเฉพาะหน้าจอ
 */
export default async function DeviceRepairReportPage({ searchParams }: { searchParams: Promise<{ assetId?: string }> }) {
  const sp = await searchParams;
  const parsed = sp.assetId ? Number(sp.assetId) : NaN;
  const assetId = Number.isInteger(parsed) && parsed > 0 ? parsed : null;

  const [operator, asset, counts] = await Promise.all([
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
  ]);
  const listAssets = await prisma.asset.findMany({
    where: { id: { in: counts.map((c) => c.assetId) } },
    select: { id: true, assetId: true, deviceName: true, brand: true, series: true, serialNo: true, category: { select: { nameTh: true } }, assignedEmployee: { select: { fullName: true } } },
  });
  const countById = new Map(counts.map((c) => [c.assetId, c]));
  const devices: DeviceListItem[] = listAssets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    label: [a.deviceName, a.brand, a.series].filter(Boolean).join(" ") || "-",
    category: a.category.nameTh,
    user: a.assignedEmployee?.fullName ?? null,
    serialNo: a.serialNo,
    repairs: countById.get(a.id)?._count._all ?? 0,
    cost: Number(countById.get(a.id)?._sum.cost ?? 0),
  }));

  const raw = asset?.repairTickets ?? [];
  const tickets: DeviceTicket[] = raw.map((t, i) => {
    const start = t.sentDate ?? t.createdAt;
    return {
      seq: i + 1,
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
      startDay: thaiDayParts(start).day,
      startLabel: SHORT_DATE.format(start),
      endDay: t.returnedDate ? thaiDayParts(t.returnedDate).day : null,
      endLabel: t.returnedDate ? SHORT_DATE.format(t.returnedDate) : null,
    };
  });
  const sum = summarizeDevice(tickets);
  const firstRaw = sum.first ? raw[sum.first.seq - 1] : null;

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
          { label: "ซ่อมครั้งแรก", value: firstRaw ? formatDate(firstRaw.sentDate ?? firstRaw.createdAt) : "-" },
          { label: "ค่าซ่อมรวม", value: formatCurrency(sum.cost) },
        ],
        callouts: repeatInsight ? [repeatInsight] : [],
        charts: raw.length
          ? [{ type: "column" as const, heading: "ค่าซ่อมแต่ละครั้ง", items: raw.map((t, i) => ({ name: `#${i + 1}`, count: t.cost != null ? Number(t.cost) : 0 })) }]
          : undefined,
        appendix: true,
        appendixOrientation: "landscape" as const,
        table: {
          heading: `รายการซ่อมทั้งหมด (${raw.length})`,
          columns: ["ครั้งที่", "เลขที่", "วันส่งซ่อม", "ประเภท", "อาการ", "ผลการซ่อม / ร้าน", "ค่าซ่อม", "สถานะ"],
          colFlex: [0.6, 1.1, 1.1, 0.8, 1.7, 1.8, 1, 1],
          rows: raw.map((t, i) => [
            String(i + 1),
            t.ticketNo,
            formatDate(t.sentDate ?? t.createdAt),
            REPAIR_TYPE_LABEL_SHORT[t.type],
            t.symptom ?? "-",
            [t.resolution, t.vendorName].filter(Boolean).join(" · ") || "-",
            t.cost != null ? formatCurrency(Number(t.cost)) : "-",
            STATUS_TH[t.status] ?? t.status,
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
