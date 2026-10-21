export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { resolveRange, PERIOD_LABEL, thaiParts } from "@/lib/report-range";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { RepairComponentReportView, type ComponentReportMode, type ComponentReportSource } from "@/components/repairs/repair-component-report-view";
import { summarizeParts, type PartRow } from "@/lib/repair-component-report";
import { COMPONENT_TYPE_LABEL } from "@/lib/asset-component-spec";
import { thaiDayParts } from "@/lib/request-history";
import { formatDate, formatCurrency, formatDateTime, TH_TIME_ZONE } from "@/lib/utils";
import { thresholdCountInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import { previousRange, compareDelta } from "@/lib/report-compare";
import { viewGate } from "@/components/layout/require-view";

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
const short = (d: Date) => SHORT_DATE.format(d);

// ป้ายประเภทชิ้นส่วนของเอกสาร PDF (ยาวกว่าป้ายบนจอ) — คงถ้อยคำเดิมของรายงานไว้ ไม่ให้เอกสารที่เคยพิมพ์ไปแล้วเปลี่ยนคำ
// บนจอใช้ COMPONENT_TYPE_LABEL (lib/asset-component-spec.ts) ชุดเดียวกับหน้าอื่น
const PDF_TYPE_LABEL: Record<string, string> = {
  cpu: "CPU/หน่วยประมวลผล",
  ram: "RAM/หน่วยความจำ",
  storage: "Storage/SSD-HDD",
  gpu: "การ์ดจอ (GPU)",
  motherboard: "เมนบอร์ด",
  psu: "Power Supply",
  case_chassis: "เคส",
  cooler: "ระบบระบายความร้อน",
  monitor: "จอมอนิเตอร์ (ผูกกับเครื่อง)",
  other: "อื่นๆ",
};

function buildComponentReport(range: ReturnType<typeof resolveRange>, source: ComponentReportSource) {
  return prisma.assetComponent.findMany({
    // installedDate เป็นฟิลด์บังคับ (default now()) แต่ removedDate เป็นออปชัน — ชิ้นที่ "ถอดในช่วงนี้"
    // อาจติดตั้งมาก่อนช่วงที่กรองนานแล้ว จึงต้องนับเข้าด้วยถ้า removedDate อยู่ในช่วง ไม่ใช่แค่ installedDate
    // source: "manual" = คนกรอกเอง (อัพเกรด/เปลี่ยนชิ้นส่วนจริง) ต่างจาก "agent_sync" = agent สแกน
    // แล้วเพิ่ม BOM ให้อัตโนมัติ (asset-link.ts) — ปนกันจะทำให้ยอด "อัพเกรด" เพี้ยน (ผู้ใช้แจ้ง 2569-08-27)
    where: {
      source,
      OR: [
        { installedDate: { gte: range.from, lte: range.to } },
        { removedDate: { gte: range.from, lte: range.to } },
      ],
    },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true } },
      vendor: { select: { name: true } },
      replacedBy: { select: { id: true, brand: true, model: true, installedDate: true } },
      claimTickets: { select: { ticketNo: true } },
    },
    orderBy: [{ installedDate: "desc" }],
  });
}

function buildUpsBatteryReport(range: ReturnType<typeof resolveRange>) {
  return prisma.upsBatteryReplacement.findMany({
    where: { replacedDate: { gte: range.from, lte: range.to } },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true } },
      vendor: { select: { name: true } },
      performer: { select: { fullName: true } },
      repairTicket: { select: { ticketNo: true } },
      batteries: { select: { id: true, serialNo: true, brand: true, price: true } },
    },
    orderBy: [{ replacedDate: "desc" }],
  });
}

/** จำนวนรายการรายเดือนตามปฏิทินไทย — กราฟของ PDF */
function monthlyCounts(dates: Date[]) {
  const map = new Map<number, number>();
  for (const d of dates) {
    const { y, m } = thaiParts(d);
    map.set(y * 12 + m, (map.get(y * 12 + m) ?? 0) + 1);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([k, n]) => ({ name: `${TH_MONTHS[k % 12]} ${Math.floor(k / 12) + 543}`, count: n }));
}

/**
 * รายงานอัพเกรด / เปลี่ยนชิ้นส่วน และแบตเตอรี่ UPS — สามรายงานในหน้าเดียว (type=component|ups, source=manual|agent_sync)
 * ทั้งสามถูกแปลงเป็น PartRow รูปเดียวกัน แล้วใช้หน้าจอ components/repairs/repair-component-report-view.tsx ร่วมกัน
 * ตัวเลขสรุป: lib/repair-component-report.ts (ใช้ร่วมกันทั้งหน้าจอและ PDF) · เอกสาร PDF คงโครงและถ้อยคำเดิมไว้ทุกอย่าง
 */
export default async function ComponentReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; type?: string; source?: string }> }) {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const sp = await searchParams;
  const range = resolveRange(sp);
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน
  const mode: ComponentReportMode = sp.type === "ups" ? "ups" : "component";
  // ดีฟอลต์ "manual" (อัพเกรดจริงที่คนกรอกเอง) — "agent_sync" เป็นแท็บแยกไว้เผื่ออยากตรวจของที่ agent เจอเอง
  const source: ComponentReportSource = sp.source === "agent_sync" ? "agent_sync" : "manual";

  const [components, upsReplacements, operator, prevComponents, prevUps] = await Promise.all([
    mode === "component" ? buildComponentReport(range, source) : Promise.resolve([]),
    mode === "ups" ? buildUpsBatteryReport(range) : Promise.resolve([]),
    getOperator(),
    // งวดก่อน: ตัวสร้างรายงานตัวเดียวกัน ต่างแค่ช่วงวัน — ใช้แค่จำนวนครั้งและมูลค่ารวม
    mode === "component" ? buildComponentReport(prev, source) : Promise.resolve([]),
    mode === "ups" ? buildUpsBatteryReport(prev) : Promise.resolve([]),
  ]);
  const prevList: { price: unknown }[] = mode === "ups" ? prevUps : prevComponents;
  const prevN = prevList.length;
  const prevTotal = prevList.reduce((x: number, r) => x + (r.price != null ? Number(r.price) : 0), 0);

  const componentStatus = (c: (typeof components)[number]) =>
    c.replacedById ? (["replaced", "ถูกแทนที่"] as const) : c.status === "active" ? (["active", "ใช้งานอยู่"] as const) : (["removed", "ถอดแล้ว"] as const);

  const rows: PartRow[] = mode === "ups"
    ? upsReplacements.map((r) => ({
        id: r.id,
        assetId: r.asset.assetId,
        device: r.asset.deviceName ?? r.asset.brand ?? "-",
        groupKey: r.batteryBrand ?? "ไม่ระบุยี่ห้อ",
        groupLabel: r.batteryBrand ?? "ไม่ระบุยี่ห้อ",
        tag: `${r.batteries.length || 1} ก้อน`,
        name: r.batteryBrand ?? "ไม่ระบุยี่ห้อ",
        serialNo: r.batterySerialNo,
        vendor: r.vendor?.name ?? null,
        performer: r.performer?.fullName ?? null,
        startDay: thaiDayParts(r.replacedDate).day,
        startLabel: short(r.replacedDate),
        endDay: r.nextDueDate ? thaiDayParts(r.nextDueDate).day : null,
        endLabel: r.nextDueDate ? short(r.nextDueDate) : null,
        price: r.price != null ? Number(r.price) : null,
        status: r.repairTicket ? "ticket" : "cycle",
        statusLabel: r.repairTicket ? "ผูกใบซ่อม" : "เปลี่ยนตามรอบ",
        tickets: r.repairTicket ? [{ no: r.repairTicket.ticketNo, kind: "repair" }] : [],
        replacedBy: null,
        sortMs: r.replacedDate.getTime(),
      }))
    : components.map((c) => {
        const [status, statusLabel] = componentStatus(c);
        return {
          id: c.id,
          assetId: c.asset.assetId,
          device: c.asset.deviceName ?? c.asset.brand ?? "-",
          groupKey: c.componentType,
          groupLabel: COMPONENT_TYPE_LABEL[c.componentType] ?? c.componentType,
          tag: COMPONENT_TYPE_LABEL[c.componentType] ?? c.componentType,
          name: [c.brand, c.model].filter(Boolean).join(" ") || "ไม่ระบุยี่ห้อ/รุ่น",
          serialNo: c.serialNo,
          vendor: c.vendor?.name ?? null,
          performer: null,
          startDay: thaiDayParts(c.installedDate).day,
          startLabel: short(c.installedDate),
          endDay: c.removedDate ? thaiDayParts(c.removedDate).day : null,
          endLabel: c.removedDate ? short(c.removedDate) : null,
          price: c.price != null ? Number(c.price) : null,
          status,
          statusLabel,
          tickets: c.claimTickets.map((t) => ({ no: t.ticketNo, kind: "claim" as const })),
          replacedBy: c.replacedBy
            ? { name: [c.replacedBy.brand, c.replacedBy.model].filter(Boolean).join(" ") || "ชิ้นใหม่", dateLabel: short(c.replacedBy.installedDate) }
            : null,
          sortMs: c.installedDate.getTime(),
        };
      });
  const sum = summarizeParts(rows);

  // สัญญาณ "เครื่องนี้เปลี่ยนซ้ำหลายครั้ง" ต่ออุปกรณ์ — ข้อความจาก report-insights.ts แหล่งเดียวกับ PDF
  const noun = mode === "ups" ? "เปลี่ยนแบตเตอรี่" : "เปลี่ยนชิ้นส่วน";
  const repeats = sum.devices.flatMap((d) => {
    const label = `${d.assetId} ${d.device === "-" ? "" : d.device}`.trim();
    return thresholdCountInsight(d.n, 3, { subject: `${label} ${noun}` }).map((ins) => ({ assetId: d.assetId, ins }));
  });

  const periodLabel = PERIOD_LABEL[range.period] ?? "กำหนดเอง";
  const generatedAt = formatDateTime(new Date());
  const now = new Date();
  const pdfBase = {
    org: ORG,
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt,
    filterSummary: `ช่วงเวลา: ${periodLabel} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    logo: true,
    callouts: repeats.map((r) => r.ins),
    appendix: true,
    appendixOrientation: "landscape" as const,
  };
  const kpiCommon = (allLabel: string, deviceLabel: string, topLabel: string, top: string) => [
    { label: allLabel, value: `${sum.n} ครั้ง`, ...compareDelta(sum.n, prevN || null, { word: prev.word, format: (n) => `${n} ครั้ง` }) },
    { label: "มูลค่ารวม", value: formatCurrency(sum.total), ...compareDelta(sum.total, prevN ? prevTotal : null, { word: prev.word, higherIsGood: false, format: (n) => formatCurrency(n) }) },
    { label: deviceLabel, value: `${sum.devices.length} เครื่อง` },
    { label: topLabel, value: top },
  ];

  let title: string, pdfName: string, pdfSpec;
  if (mode === "ups") {
    title = "รายงานการเปลี่ยนแบตเตอรี่ UPS";
    pdfName = "component-report-ups";
    const byMonth = monthlyCounts(upsReplacements.map((r) => r.replacedDate));
    pdfSpec = {
      ...pdfBase,
      title,
      docSlug: "component-report-ups",
      kpis: kpiCommon("การเปลี่ยนแบตเตอรี่ทั้งหมด", "UPS ที่ได้รับผลกระทบ", "ยี่ห้อที่เปลี่ยนบ่อยสุด", sum.groups[0] ? `${sum.groups[0].label} (${sum.groups[0].n})` : "-"),
      charts: [
        ...(byMonth.length ? [{ type: "column" as const, heading: "จำนวนการเปลี่ยนแบตเตอรี่รายเดือน", items: byMonth }] : []),
        ...(sum.groups.length ? [{ type: "ranked" as const, heading: "จำนวนแยกตามยี่ห้อแบตเตอรี่", items: sum.groups.map((g) => ({ name: g.label, count: g.n })) }] : []),
      ],
      table: {
        heading: `รายการเปลี่ยนแบตเตอรี่ (${upsReplacements.length})`,
        columns: ["Asset ID", "UPS", "ยี่ห้อแบต/S-N", "วันที่เปลี่ยน", "ครบกำหนดถัดไป", "จำนวนก้อน", "ราคา", "ร้าน", "ผู้ดำเนินการ", "สถานะ"],
        colFlex: [0.9, 1.4, 1.6, 1, 1, 0.8, 0.9, 1.1, 1.2, 1],
        rows: upsReplacements.map((r) => [
          r.asset.assetId,
          r.asset.deviceName ?? r.asset.brand ?? "-",
          [r.batteryBrand, r.batterySerialNo ? `S/N ${r.batterySerialNo}` : null].filter(Boolean).join(" · ") || "-",
          formatDate(r.replacedDate),
          r.nextDueDate ? formatDate(r.nextDueDate) : "-",
          `${r.batteries.length || 1}`,
          r.price != null ? formatCurrency(Number(r.price)) : "-",
          r.vendor?.name ?? "-",
          r.performer?.fullName ?? "-",
          r.repairTicket ? "ผูกใบซ่อม" : "เปลี่ยนตามรอบ",
        ]),
      },
    };
  } else {
    title = source === "manual" ? "รายงานอุปกรณ์ที่อัพเกรด / เปลี่ยนชิ้นส่วนภายใน" : "รายการที่ Agent เพิ่ม BOM อัตโนมัติ";
    pdfName = "component-report";
    // ชิ้นที่เข้ารายงานเพราะ "ถอดในช่วงนี้" (ติดตั้งมาก่อนช่วงที่เลือก) ให้นับที่เดือนที่ถอด —
    // ถ้านับที่วันติดตั้งเสมอ กราฟจะมีแท่งของเดือนที่อยู่นอกช่วงที่เลือก
    const inRange = (d: Date) => d >= range.from && d <= range.to;
    const byMonth = monthlyCounts(components.map((c) => (inRange(c.installedDate) || !c.removedDate ? c.installedDate : c.removedDate)));
    const topKey = sum.groups[0];
    pdfSpec = {
      ...pdfBase,
      title: "รายงานอุปกรณ์ที่อัพเกรด/เปลี่ยนชิ้นส่วนภายใน",
      docSlug: "component-report",
      kpis: kpiCommon(
        source === "manual" ? "การเปลี่ยน/อัพเกรดทั้งหมด" : "Agent เพิ่ม BOM อัตโนมัติทั้งหมด", "อุปกรณ์ที่ได้รับผลกระทบ", "ประเภทที่เปลี่ยนบ่อยสุด",
        topKey ? `${PDF_TYPE_LABEL[topKey.key] ?? topKey.key} (${topKey.n})` : "-",
      ),
      charts: [
        ...(byMonth.length ? [{ type: "column" as const, heading: "จำนวนการเปลี่ยนชิ้นส่วนรายเดือน", items: byMonth }] : []),
        ...(sum.groups.length ? [{ type: "ranked" as const, heading: "จำนวนแยกตามประเภทชิ้นส่วน", items: sum.groups.map((g) => ({ name: PDF_TYPE_LABEL[g.key] ?? g.key, count: g.n })) }] : []),
      ],
      table: {
        heading: `รายการชิ้นส่วนที่เปลี่ยน/อัพเกรด (${components.length})`,
        columns: ["Asset ID", "อุปกรณ์", "ประเภทชิ้นส่วน", "ยี่ห้อ/รุ่น/S-N", "วันที่ติดตั้ง", "วันที่ถอด", "ราคา", "ร้าน", "ใบเคลม", "สถานะ"],
        colFlex: [0.9, 1.4, 1.1, 1.6, 1, 1, 0.9, 1.1, 1, 0.9],
        rows: components.map((c) => [
          c.asset.assetId,
          c.asset.deviceName ?? c.asset.brand ?? "-",
          PDF_TYPE_LABEL[c.componentType] ?? c.componentType,
          [c.brand, c.model, c.serialNo ? `S/N ${c.serialNo}` : null].filter(Boolean).join(" · ") || "-",
          formatDate(c.installedDate),
          c.removedDate ? formatDate(c.removedDate) : "-",
          c.price != null ? formatCurrency(Number(c.price)) : "-",
          c.vendor?.name ?? "-",
          c.claimTickets.length ? c.claimTickets.map((t) => t.ticketNo).join(", ") : "-",
          componentStatus(c)[1],
        ]),
      },
    };
  }

  const rangeQuery = `period=${range.period}${sp.from ? `&from=${sp.from}` : ""}${sp.to ? `&to=${sp.to}` : ""}`;

  return (
    <PageShell subnav={<RepairSubnav />} title="อัพเกรด / เปลี่ยนชิ้นส่วน" subtitle={`${title} · ${periodLabel} · ${range.label}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          {/* key: สลับรายงานแล้วให้ตัวกรอง/มุมมองกลับค่าเริ่มต้น (ไม่งั้น state ค้างข้ามรายงานเพราะเป็น route เดียวกัน) */}
          <RepairComponentReportView
            key={`${mode}-${source}`}
            mode={mode} source={source} rows={rows} warnings={repeats.map((r) => ({ assetId: r.assetId, text: r.ins.text }))}
            title={title} periodLabel={periodLabel} rangeLabel={range.label} generatedAt={generatedAt}
            todayDay={thaiDayParts(now).day} rangeQuery={rangeQuery}
            toolbar={
              <NxReportToolbar basePath="/repairs/component-report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName={pdfName}
                keepParams={mode === "ups" ? { type: "ups" } : { type: "component", source }} />
            }
          />
        </div>
      </div>
    </PageShell>
  );
}
