import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { buildShowback, type ShowbackAssetInput, type ShowbackIssueInput } from "@/lib/utils/showback";
import { Wallet, Wrench, Boxes, Building2 } from "lucide-react";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { PieReport, BarReport } from "@/components/reports/lazy-charts";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

const NO_DEPT = "ไม่ระบุแผนก";

function Stat({ icon: Icon, label, value, sub }: { icon: typeof Wrench; label: string; value: string; sub?: string }) {
  return (
    <Card className="surface-interactive p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="font-manrope text-xl font-bold tracking-tight text-foreground tabular-nums">{value}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
    </Card>
  );
}

// เครื่องที่ "ยังเป็นทรัพย์สินขององค์กรอยู่" — รวม repair ด้วย เพราะเครื่องที่กำลังส่งซ่อมยังเป็นของแผนกเดิม
// (ตัด retired/lost ออกเพราะไม่ใช่ทรัพย์สินที่ถือครองแล้ว) ใช้ filter เดียวกันทั้งฝั่งมูลค่าและฝั่งต้นทุน
// กันปัญหาเดิม: เครื่อง status=repair ถูกตัดออกจากมูลค่าแต่ค่าซ่อมยังถูกนับ ทำให้ % ต่อแผนกเพี้ยน
const ownedStatus = ["active", "spare", "repair"] as const;

// ครอบ 6 query หนัก (ไม่รวม getOperator ที่ผูกผู้ใช้ — คอมเมนต์เดียวกับ /reports/mttr) แคชแยกต่อ
// ช่วงวันที่จริง ไม่มี Date instance หลุดออกจากผลลัพธ์ (เลือกเฉพาะ Decimal/number/string) จึงไม่เจอ
// ปัญหา Date→string หลัง JSON round-trip เหมือน /reports/executive (ยังไม่แคชเพราะพึ่ง .getTime()/
// .getMonth() ของ Date จริงหลายจุด) revalidate 60 วิ ไม่มี updateTag (แหล่งข้อมูลกระจายทั่วระบบ
// เหมือนกับ /reports/compliance)
const getCachedShowbackData = unstable_cache(
    (fromISO: string, toISO: string) => {
      const from = new Date(fromISO), to = new Date(toISO);
      return Promise.all([
        // มูลค่าเครื่องที่ถือครองอยู่ตอนนี้ (สแนปช็อตปัจจุบัน — ไม่ผูกช่วงเวลา)
        prisma.asset.findMany({
          where: { status: { in: [...ownedStatus] } },
          select: { departmentId: true, purchasePrice: true, department: { select: { name: true } } },
        }),
        // ค่าซ่อมภายนอก — เฉพาะที่เกิดในช่วงเวลาที่เลือก
        prisma.repairTicket.findMany({
          where: { status: { not: "cancelled" }, deletedAt: null, createdAt: { gte: from, lte: to }, asset: { status: { in: [...ownedStatus] } } },
          select: { cost: true, asset: { select: { departmentId: true, department: { select: { name: true } } } } },
        }),
        // ค่าช่างเข้าหน้างาน (on-site) — เฉพาะที่เกิดในช่วงเวลาที่เลือก
        prisma.maintenanceVisit.findMany({
          where: { deletedAt: null, status: { not: "cancelled" }, visitDate: { gte: from, lte: to }, asset: { status: { in: [...ownedStatus] } } },
          select: { totalCost: true, asset: { select: { departmentId: true, department: { select: { name: true } } } } },
        }),
        // แบต UPS ที่เปลี่ยนในช่วงเวลาที่เลือก — ยกเว้นที่ผูกกับใบซ่อม (นับอยู่ใน RepairTicket.cost แล้ว กันนับซ้ำ)
        prisma.upsBatteryReplacement.findMany({
          where: { replacedDate: { gte: from, lte: to }, repairTicketId: null, asset: { status: { in: [...ownedStatus] } } },
          select: { price: true, asset: { select: { departmentId: true, department: { select: { name: true } } } } },
        }),
        // หมึกพิมพ์ที่เปลี่ยนในช่วงเวลาที่เลือก — ยกเว้นที่ผูกกับใบซ่อม (เหตุผลเดียวกับแบต)
        prisma.printerTonerReplacement.findMany({
          where: { replacedDate: { gte: from, lte: to }, repairTicketId: null, asset: { status: { in: [...ownedStatus] } } },
          select: { price: true, asset: { select: { departmentId: true, department: { select: { name: true } } } } },
        }),
        // วัสดุสิ้นเปลืองที่เบิกตรงถึงแผนก (ไม่ผูกเครื่องเฉพาะ) ในช่วงเวลาที่เลือก
        // ยกเว้นรายการที่ถูกแปลงเป็น Asset ใหม่ (createdAssetId) — เครื่องนั้นถูกนับเป็น "มูลค่าเครื่องที่ถือครอง" ไปแล้ว
        prisma.stockTransaction.findMany({
          where: { txnType: "issue", txnDate: { gte: from, lte: to }, createdAssetId: null },
          select: { quantity: true, departmentId: true, department: { select: { name: true } }, stockItem: { select: { unitPrice: true } } },
        }),
      ]);
    },
    ["showback-report"],
    { revalidate: 60 }
  );

export default async function ShowbackReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "fiscal" });

  const [[assets, tickets, visits, batteries, toners, issues], operator] = await Promise.all([
    getCachedShowbackData(range.from.toISOString(), range.to.toISOString()),
    getOperator(),
  ]);

  const assetInputs: ShowbackAssetInput[] = assets.map((a) => ({
    departmentId: a.departmentId, departmentName: a.department?.name ?? NO_DEPT,
    assetValue: a.purchasePrice != null ? Number(a.purchasePrice) : 0,
    repairCost: 0, consumableCost: 0,
  }));
  for (const t of tickets) {
    assetInputs.push({ departmentId: t.asset.departmentId, departmentName: t.asset.department?.name ?? NO_DEPT, assetValue: 0, repairCost: t.cost != null ? Number(t.cost) : 0, consumableCost: 0 });
  }
  for (const v of visits) {
    assetInputs.push({ departmentId: v.asset.departmentId, departmentName: v.asset.department?.name ?? NO_DEPT, assetValue: 0, repairCost: v.totalCost != null ? Number(v.totalCost) : 0, consumableCost: 0 });
  }
  for (const b of batteries) {
    assetInputs.push({ departmentId: b.asset.departmentId, departmentName: b.asset.department?.name ?? NO_DEPT, assetValue: 0, repairCost: 0, consumableCost: b.price != null ? Number(b.price) : 0 });
  }
  for (const p of toners) {
    assetInputs.push({ departmentId: p.asset.departmentId, departmentName: p.asset.department?.name ?? NO_DEPT, assetValue: 0, repairCost: 0, consumableCost: p.price != null ? Number(p.price) : 0 });
  }
  const issueInputs: ShowbackIssueInput[] = issues.map((i) => ({
    departmentId: i.departmentId, departmentName: i.department?.name ?? NO_DEPT,
    issuedCost: i.quantity * (i.stockItem.unitPrice != null ? Number(i.stockItem.unitPrice) : 0),
  }));

  const rows = buildShowback(assetInputs, issueInputs);
  const grandTotal = rows.reduce((s, r) => s + r.totalCost, 0);
  const totalAssetValue = rows.reduce((s, r) => s + r.assetValue, 0);
  const totalRepairCost = rows.reduce((s, r) => s + r.repairCost, 0);
  const totalConsumableCost = rows.reduce((s, r) => s + r.consumableCost, 0);
  // ต้นทุนที่ "เกิดขึ้นจริงในช่วงเวลาที่เลือก" (ไม่รวมมูลค่าเครื่องซึ่งเป็นสแนปช็อตปัจจุบัน ไม่ขึ้นกับช่วงที่เลือก)
  // แยกไว้ให้ดูเพราะ "รวมทั้งหมด"/"% ของต้นทุนรวม" ถูกมูลค่าเครื่องกลบจนแทบไม่ขยับตามช่วงเวลา
  const totalPeriodCost = totalRepairCost + totalConsumableCost;

  const pieData = rows.filter((r) => r.totalCost > 0).map((r) => ({ name: r.departmentName, value: Math.round(r.totalCost) }));
  const barData = rows.filter((r) => r.totalCost > 0).slice(0, 15).map((r) => ({ name: r.departmentName, value: Math.round(r.totalCost) }));

  const excelRows = rows.map((r) => ({
    "แผนก": r.departmentName,
    "มูลค่าเครื่องที่ถือครอง": r.assetValue,
    "ค่าซ่อม (ช่วงที่เลือก)": r.repairCost,
    "วัสดุสิ้นเปลือง (ช่วงที่เลือก)": r.consumableCost,
    "รวมต้นทุน IT": r.totalCost,
    "% ของต้นทุนรวม (รวมมูลค่าเครื่อง)": grandTotal > 0 ? Math.round((r.totalCost / grandTotal) * 1000) / 10 : 0,
  }));

  const pdfCols = excelRows.length ? Object.keys(excelRows[0]) : [];
  // แผนก / มูลค่าเครื่องที่ถือครอง / ค่าซ่อม / วัสดุสิ้นเปลือง / รวมต้นทุน IT / % ของต้นทุนรวม
  const pdfColFlex = [1.6, 1.3, 1.2, 1.3, 1.1, 1.1];
  const pdfSpec = {
    title: "รายงาน IT Showback — ต้นทุน IT รายแผนก",
    org: ORG,
    docSlug: "showback",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    kpis: [
      { label: "แผนกทั้งหมด", value: `${rows.length}` },
      { label: "มูลค่าเครื่องรวม (ปัจจุบัน ไม่ผูกช่วงเวลา)", value: formatCurrency(totalAssetValue) },
      { label: "ค่าซ่อม+ช่างเข้าหน้างาน (ช่วงที่เลือก)", value: formatCurrency(totalRepairCost) },
      { label: "วัสดุสิ้นเปลือง (ช่วงที่เลือก)", value: formatCurrency(totalConsumableCost) },
      { label: "รวมต้นทุนดำเนินงานช่วงนี้ (ไม่รวมมูลค่าเครื่อง)", value: formatCurrency(totalPeriodCost) },
    ],
    logo: true,
    callouts: topOutlierInsight(rows.map((r) => ({ name: r.departmentName, value: r.totalCost })), { subject: "แผนกที่มีต้นทุน IT สูงสุด", unit: "บาท" }),
    charts: [
      ...(barData.length ? [{ type: "ranked" as const, heading: "ต้นทุน IT รายแผนก (Top 15)", items: barData.map((d) => ({ name: d.name, count: d.value })) }] : []),
      { type: "donut" as const, heading: "สัดส่วนประเภทต้นทุนรวม", items: [
        { name: "มูลค่าเครื่องที่ถือครอง", count: Math.round(totalAssetValue) },
        { name: "ค่าซ่อม+ช่างเข้าหน้างาน", count: Math.round(totalRepairCost) },
        { name: "วัสดุสิ้นเปลือง", count: Math.round(totalConsumableCost) },
      ] },
    ],
    appendix: true,
    table: {
      heading: `ต้นทุน IT รายแผนก (${excelRows.length})`,
      columns: pdfCols,
      colFlex: pdfColFlex,
      rows: excelRows.map((r) => pdfCols.map((c) => {
        const v = (r as Record<string, unknown>)[c];
        return typeof v === "number" ? (c.includes("%") ? `${v}%` : formatCurrency(v)) : String(v ?? "");
      })),
    },
  };

  return (
    <div className="flex flex-col">
      <div className="no-print"><TopBar title="IT Showback" subtitle="ต้นทุนการใช้ทรัพยากร IT แยกตามแผนก — ใช้ประกอบการขออนุมัติงบประมาณ" /></div>
      <div className="flex-1 space-y-6 p-6">
        <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="no-print w-fit" />
        <ReportToolbar basePath="/reports/showback" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="it-showback" pdfSpec={pdfSpec} pdfName="it-showback" />

        <div className="screen-only space-y-6">
          <section className="space-y-4">
            <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">สรุปภาพรวม</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Stat icon={Building2} label="แผนกที่มีต้นทุน" value={rows.length.toLocaleString("th-TH")} />
              <Stat icon={Wallet} label="มูลค่าเครื่องที่ถือครอง" value={formatCurrency(totalAssetValue)} sub="ปัจจุบัน — ไม่ผูกช่วงเวลาที่เลือก" />
              <Stat icon={Wrench} label="ค่าซ่อม + ช่างเข้าหน้างาน" value={formatCurrency(totalRepairCost)} sub={PERIOD_LABEL[range.period]} />
              <Stat icon={Boxes} label="วัสดุสิ้นเปลือง" value={formatCurrency(totalConsumableCost)} sub={PERIOD_LABEL[range.period]} />
              <Stat icon={Wrench} label="รวมต้นทุนดำเนินงานช่วงนี้" value={formatCurrency(totalPeriodCost)} sub={`${PERIOD_LABEL[range.period]} · ไม่รวมมูลค่าเครื่อง`} />
            </div>
          </section>

          {rows.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
              <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีข้อมูลในช่วงที่เลือก</p>
              <p className="max-w-md text-xs text-muted-foreground">ลองเปลี่ยนช่วงเวลา หรือรอให้มีอุปกรณ์ผูกแผนก/ประวัติซ่อมสะสมมากขึ้น</p>
            </Card>
          ) : (
            <>
              <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card className="p-5">
                  <h3 className="mb-3 font-manrope text-sm font-semibold text-foreground">สัดส่วนต้นทุนรวมต่อแผนก</h3>
                  <PieReport data={pieData} />
                </Card>
                <Card className="p-5">
                  <h3 className="mb-3 font-manrope text-sm font-semibold text-foreground">ต้นทุนรวมต่อแผนก (สูงสุด 15 แผนก)</h3>
                  <BarReport data={barData} colorful />
                </Card>
              </section>

              <section className="space-y-4">
                <div>
                  <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">ต้นทุน IT รายแผนก</h2>
                  <p className="mt-1 text-2xs text-muted-foreground">
                    &ldquo;มูลค่าเครื่อง&rdquo; เป็นสแนปช็อตปัจจุบัน ไม่ผูกกับช่วงเวลาที่เลือก — ถ้าต้องการดูเฉพาะต้นทุนที่เกิดขึ้นจริงในช่วงนี้ ให้ดูที่การ์ด &ldquo;รวมต้นทุนดำเนินงานช่วงนี้&rdquo; ด้านบนแทน
                  </p>
                </div>
                {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
                <Card className="hidden overflow-x-auto p-0 sm:block">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border bg-foreground/[0.03] text-2xs uppercase tracking-wider text-muted-foreground">
                        <th className="px-3 py-2 text-left">แผนก</th>
                        <th className="px-3 py-2 text-right">มูลค่าเครื่อง</th>
                        <th className="px-3 py-2 text-right">ค่าซ่อม</th>
                        <th className="px-3 py-2 text-right">วัสดุสิ้นเปลือง</th>
                        <th className="px-3 py-2 text-right">รวม</th>
                        <th className="px-3 py-2 text-right">% ของต้นทุนรวม</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((r) => (
                        <tr key={r.departmentId ?? "none"}>
                          <td className="px-3 py-2 text-foreground">{r.departmentName}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(r.assetValue)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(r.repairCost)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(r.consumableCost)}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold text-foreground">{formatCurrency(r.totalCost)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{grandTotal > 0 ? `${((r.totalCost / grandTotal) * 100).toFixed(1)}%` : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>

                {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง */}
                <div className="no-print space-y-2 sm:hidden">
                  {rows.map((r) => (
                    <Card key={r.departmentId ?? "none"} className="space-y-1.5 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-foreground">{r.departmentName}</p>
                        <span className="shrink-0 text-2xs text-muted-foreground">{grandTotal > 0 ? `${((r.totalCost / grandTotal) * 100).toFixed(1)}%` : "-"}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-1.5 text-2xs">
                        <div><p className="text-muted-foreground">มูลค่าเครื่อง</p><p className="tabular-nums text-foreground">{formatCurrency(r.assetValue)}</p></div>
                        <div><p className="text-muted-foreground">ค่าซ่อม</p><p className="tabular-nums text-foreground">{formatCurrency(r.repairCost)}</p></div>
                        <div><p className="text-muted-foreground">วัสดุ</p><p className="tabular-nums text-foreground">{formatCurrency(r.consumableCost)}</p></div>
                      </div>
                      <p className="text-right text-xs font-semibold tabular-nums text-foreground">รวม {formatCurrency(r.totalCost)}</p>
                    </Card>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>

        <div className="print-only print-root">
          <div className="mb-4 border-b-2 border-primary/50 pb-3">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-manrope text-lg font-bold">IT Showback — ต้นทุน IT รายแผนก</h1>
                <p className="text-sm text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b> · {range.label}</p>
                <p className="mt-0.5">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
              </div>
            </div>
          </div>
          <table className="w-full text-2xs">
            <thead><tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1">แผนก</th><th className="py-1 text-right">มูลค่าเครื่อง</th><th className="py-1 text-right">ค่าซ่อม</th><th className="py-1 text-right">วัสดุ</th><th className="py-1 text-right">รวม</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.departmentId ?? "none"} className="border-b border-border/50">
                  <td className="py-1">{r.departmentName}</td>
                  <td className="py-1 text-right tabular-nums">{formatCurrency(r.assetValue)}</td>
                  <td className="py-1 text-right tabular-nums">{formatCurrency(r.repairCost)}</td>
                  <td className="py-1 text-right tabular-nums">{formatCurrency(r.consumableCost)}</td>
                  <td className="py-1 text-right tabular-nums">{formatCurrency(r.totalCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
