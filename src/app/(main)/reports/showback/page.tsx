import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { buildShowback, type ShowbackAssetInput, type ShowbackIssueInput } from "@/lib/utils/showback";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportPage } from "@/components/reports/nx-report-page";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { NxShareRing, NxRankBars } from "@/components/reports/nx-finance-charts";
import { seriesSlots, slotOf } from "@/lib/chart-colors";
import "@/components/reports/nx-report-finance.css";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import { previousRange, compareDelta } from "@/lib/report-compare";

export const dynamic = "force-dynamic";

const NO_DEPT = "ไม่ระบุแผนก";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <section className="nx-card nx-still nxdm-tile">
      <h3>{label}</h3>
      <strong className="md">{value}</strong>
      {sub && <small>{sub}</small>}
    </section>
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
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน

  const [[assets, tickets, visits, batteries, toners, issues], operator, prevData] = await Promise.all([
    getCachedShowbackData(range.from.toISOString(), range.to.toISOString()),
    getOperator(),
    getCachedShowbackData(prev.from.toISOString(), prev.to.toISOString()),
  ]);
  // ต้นทุนของงวดก่อน — รวมแบบเดียวกับงวดนี้ (ค่าซ่อม = ใบซ่อม + ช่างหน้างาน · สิ้นเปลือง = แบต + หมึก + เบิกจากคลัง)
  const [, pT, pV, pB, pTn, pI] = prevData;
  const num = (v: unknown) => (v != null ? Number(v) : 0);
  const prevRepair = pT.reduce((x, t) => x + num(t.cost), 0) + pV.reduce((x, v) => x + num(v.totalCost), 0);
  const prevConsumable = pB.reduce((x, b) => x + num(b.price), 0) + pTn.reduce((x, t) => x + num(t.price), 0) + pI.reduce((x, i) => x + i.quantity * num(i.stockItem.unitPrice), 0);
  const prevHasData = pT.length + pV.length + pB.length + pTn.length + pI.length > 0;
  const money = (cur: number, prevN: number) => compareDelta(cur, prevHasData ? prevN : null, { word: prev.word, higherIsGood: false, format: (n) => formatCurrency(n) });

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
  // แผนกเดียวกันได้สีเดียวกันทั้งวงแหวน แถบจัดอันดับ และตาราง
  const deptSlots = seriesSlots(pieData.map((d) => d.name));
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
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    kpis: [
      { label: "แผนกทั้งหมด", value: `${rows.length}` },
      { label: "มูลค่าเครื่องรวม (ปัจจุบัน ไม่ผูกช่วงเวลา)", value: formatCurrency(totalAssetValue) },
      { label: "ค่าซ่อม+ช่างเข้าหน้างาน (ช่วงที่เลือก)", value: formatCurrency(totalRepairCost), ...money(totalRepairCost, prevRepair) },
      { label: "วัสดุสิ้นเปลือง (ช่วงที่เลือก)", value: formatCurrency(totalConsumableCost), ...money(totalConsumableCost, prevConsumable) },
      { label: "รวมต้นทุนดำเนินงานช่วงนี้ (ไม่รวมมูลค่าเครื่อง)", value: formatCurrency(totalPeriodCost), ...money(totalPeriodCost, prevRepair + prevConsumable) },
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

  const periodLabel = PERIOD_LABEL[range.period] ?? "กำหนดเอง";
  const share = (v: number) => (grandTotal > 0 ? (v / grandTotal) * 100 : null);

  return (
    <ReportPage
      className="nxfn"
      title="IT Showback"
      subtitle="ต้นทุนการใช้ทรัพยากร IT แยกตามแผนก — ใช้ประกอบการขออนุมัติงบประมาณ"
      sub={`ต้นทุนการใช้ทรัพยากร IT แยกตามแผนก · ${periodLabel} · ${range.label}`}
    >
      <NxReportToolbar basePath="/reports/showback" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="it-showback" pdfSpec={pdfSpec} pdfName="it-showback" pdfCtrlP />

      <div className="screen-only nxfn-stack">
        <section className="nxdm-sec">
          <h2>สรุปภาพรวม</h2>
          <div className="nxfn-kpis">
            <Stat label="แผนกที่มีต้นทุน" value={rows.length.toLocaleString("th-TH")} />
            <Stat label="มูลค่าเครื่องที่ถือครอง" value={formatCurrency(totalAssetValue)} sub="ปัจจุบัน — ไม่ผูกช่วงเวลาที่เลือก" />
            <Stat label="ค่าซ่อม + ช่างเข้าหน้างาน" value={formatCurrency(totalRepairCost)} sub={PERIOD_LABEL[range.period]} />
            <Stat label="วัสดุสิ้นเปลือง" value={formatCurrency(totalConsumableCost)} sub={PERIOD_LABEL[range.period]} />
            <Stat label="รวมต้นทุนดำเนินงานช่วงนี้" value={formatCurrency(totalPeriodCost)} sub={`${PERIOD_LABEL[range.period]} · ไม่รวมมูลค่าเครื่อง`} />
          </div>
        </section>

        {rows.length === 0 ? (
          <section className="nx-card nx-still">
            <div className="nxdm-empty"><b>ยังไม่มีข้อมูลในช่วงที่เลือก</b>ลองเปลี่ยนช่วงเวลา หรือรอให้มีอุปกรณ์ผูกแผนก/ประวัติซ่อมสะสมมากขึ้น</div>
          </section>
        ) : (
          <>
            <div className="nxdm-two">
              <section className="nx-card nx-still nxfn-chartc">
                <h2>สัดส่วนต้นทุนรวมต่อแผนก</h2>
                <NxShareRing data={pieData} totalLabel="ต้นทุนรวม" slots={deptSlots} restUnit="แผนก" />
              </section>
              <section className="nx-card nx-still nxfn-chartc">
                <h2>ต้นทุนรวมต่อแผนก (สูงสุด 15 แผนก)</h2>
                <NxRankBars data={barData} slots={deptSlots} />
              </section>
            </div>

            <section className="nxdm-sec">
              <h2>ต้นทุน IT รายแผนก</h2>
              <p className="nxdm-note">
                &ldquo;มูลค่าเครื่อง&rdquo; เป็นสแนปช็อตปัจจุบัน ไม่ผูกกับช่วงเวลาที่เลือก — ถ้าต้องการดูเฉพาะต้นทุนที่เกิดขึ้นจริงในช่วงนี้ ให้ดูที่การ์ด &ldquo;รวมต้นทุนดำเนินงานช่วงนี้&rdquo; ด้านบนแทน
              </p>
              {/* จอแคบกว่า 900px ตารางนี้กลายเป็นการ์ดต่อแถวเอง (nxrt-tbl + data-l) — ข้อมูลชุดเดียวกัน */}
              <section className="nx-card nx-still nxrt-tblc">
                <table className="nxrt-tbl">
                  <thead>
                    <tr>
                      <th>แผนก</th>
                      <th className="r">มูลค่าเครื่อง</th>
                      <th className="r">ค่าซ่อม</th>
                      <th className="r">วัสดุสิ้นเปลือง</th>
                      <th className="r">รวม</th>
                      <th className="r">% ของต้นทุนรวม</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const pct = share(r.totalCost);
                      return (
                        <tr key={r.departmentId ?? "none"} data-c={slotOf(deptSlots, r.departmentName)}>
                          <td>{r.departmentName}</td>
                          <td className="r nxrt-muted" data-l="มูลค่าเครื่อง">{formatCurrency(r.assetValue)}</td>
                          <td className="r nxrt-muted" data-l="ค่าซ่อม">{formatCurrency(r.repairCost)}</td>
                          <td className="r nxrt-muted" data-l="วัสดุสิ้นเปลือง">{formatCurrency(r.consumableCost)}</td>
                          <td className="r" data-l="รวม"><b style={{ fontWeight: 500 }}>{formatCurrency(r.totalCost)}</b></td>
                          <td className="r nxrt-muted" data-l="% ของต้นทุนรวม">
                            {pct != null ? `${pct.toFixed(1)}%` : "-"}
                            {pct != null && <span className="nxfn-share" style={{ ["--p" as string]: `${Math.min(100, pct)}%` }} aria-hidden="true" />}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            </section>
          </>
        )}
      </div>

    </ReportPage>
  );
}
