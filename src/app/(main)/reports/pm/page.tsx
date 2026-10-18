import { pdfCellText } from "@/lib/export/pdf-cell";
import { prisma } from "@/lib/prisma";
import type { CSSProperties } from "react";
import { formatDate, formatDateTime } from "@/lib/utils";
import { seriesSlots, slotOf } from "@/lib/chart-colors";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportPage } from "@/components/reports/nx-report-page";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { PmInspectionsTable, type InspectionRow } from "@/components/reports/pm-inspections-table";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import "@/components/reports/nx-report-ops.css";
import { previousRange, compareDelta } from "@/lib/report-compare";

const TITLE = "ผลตรวจ PM ประจำปี";
const SUBTITLE = "สรุปผลตรวจอุปกรณ์ให้ผู้บริหารรับทราบ";

export default async function PmReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "fiscal" });
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน
  const rangeText = `${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`;

  const [operator, inspections, activeAssetCount, prevInspections] = await Promise.all([
    getOperator(),
    // เพิ่ม 2569-09-08 ผ่าน /wayfinder (ticket T-F) — หน้านี้อ้างว่าเป็น "ผลตรวจ PM ประจำปี" โดยเฉพาะ
    // แต่เดิมนับทุก AssetInspection ปนกันทั้ง 3 ที่มา (ปิดงาน PM / คนติ๊กเองหน้า asset / ปิดรอบตรวจนับ
    // ที่แค่ยืนยันว่าเครื่องอยู่ตรงนั้น) กรองเหลือเฉพาะ source="pm" ให้ตรงชื่อหน้าจริง
    prisma.assetInspection.findMany({
      where: { inspectionDate: { gte: range.from, lte: range.to }, source: "pm" },
      include: {
        asset: { select: { assetId: true, deviceName: true, department: { select: { name: true } } } },
        inspector: { select: { fullName: true } },
      },
      orderBy: { inspectionDate: "desc" },
    }),
    // ตัวหาร = เครื่องที่อยู่ในแผน PM จริง (pmRequired) ไม่ใช่ทุกเครื่อง active — เดิมนับ "active" เฉยๆ
    // ด้วย (ไม่รวม spare) ปรับให้ตรงกับ IN_SERVICE ของ /reports/compliance (T-C)
    prisma.asset.count({ where: { status: { in: ["active", "spare"] }, pmRequired: true } }),
    // งวดก่อน: เงื่อนไขเดียวกัน (source="pm") ต่างแค่ช่วงวัน
    prisma.assetInspection.findMany({ where: { inspectionDate: { gte: prev.from, lte: prev.to }, source: "pm" }, select: { result: true, asset: { select: { assetId: true } } } }),
  ]);

  if (inspections.length === 0) {
    return (
      <ReportPage title={TITLE} subtitle={SUBTITLE} sub={`${rangeText} · ยังไม่มีผลตรวจ`} className="nxop">
        <NxReportToolbar basePath="/reports/pm" period={range.period} from={sp.from} to={sp.to} />
        <section className="nx-card nx-still nxrt-pad">
          <div className="nxdm-empty">
            <b>ยังไม่มีผลตรวจ PM ในช่วงที่เลือก</b>
            ผลตรวจจะถูกบันทึกอัตโนมัติทุกครั้งที่ปิดงาน PM ในหน้า &ldquo;งาน PM&rdquo;
          </div>
        </section>
      </ReportPage>
    );
  }

  const rows: InspectionRow[] = inspections.map((i) => ({
    id: i.id,
    assetId: i.asset.assetId,
    deviceName: i.asset.deviceName,
    departmentName: i.asset.department?.name ?? null,
    inspectionDate: i.inspectionDate,
    inspectorName: i.inspector?.fullName ?? null,
    result: i.result,
    notes: i.notes,
  }));

  const passCount = rows.filter((r) => r.result === "ผ่าน").length;
  const failCount = rows.filter((r) => r.result === "ไม่ผ่าน").length;
  const inspectedAssetCount = new Set(rows.map((r) => r.assetId)).size;
  // เทียบกับอุปกรณ์ active ทั้งหมด — ไม่ใช่แค่ในช่วงที่กรอง เพราะ "ยังไม่ตรวจ" ต้องมองทั้งระบบ
  const notInspectedCount = Math.max(0, activeAssetCount - inspectedAssetCount);
  const pc = (cur: number, prevN: number, higherIsGood: boolean | null) =>
    compareDelta(cur, prevInspections.length ? prevN : null, { word: prev.word, higherIsGood });
  const prevInspected = new Set(prevInspections.map((i) => i.asset.assetId)).size;

  const resultDonut = [
    { name: "ผ่าน", value: passCount },
    { name: "ไม่ผ่าน", value: failCount },
  ].filter((d) => d.value > 0);

  // จำนวนตรวจแยกตามแผนก (top 10) — ให้เห็นว่าแผนกไหนยังตรวจไม่ครบ
  const byDept = new Map<string, number>();
  for (const r of rows) {
    const key = r.departmentName ?? "ไม่ระบุแผนก";
    byDept.set(key, (byDept.get(key) ?? 0) + 1);
  }
  const deptBarData = [...byDept.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  // ผ่าน/ไม่ผ่านแยกตามแผนก (top 10 ตามจำนวนตรวจรวม) — สำหรับ StackedBar ใน PDF
  const deptResultMap = new Map<string, { pass: number; fail: number }>();
  for (const r of rows) {
    const key = r.departmentName ?? "ไม่ระบุแผนก";
    const cur = deptResultMap.get(key) ?? { pass: 0, fail: 0 };
    if (r.result === "ผ่าน") cur.pass++; else if (r.result === "ไม่ผ่าน") cur.fail++;
    deptResultMap.set(key, cur);
  }
  const deptStackedData = deptBarData.map((d) => {
    const r = deptResultMap.get(d.name) ?? { pass: 0, fail: 0 };
    return { name: d.name, segments: [{ label: "ผ่าน", count: r.pass }, { label: "ไม่ผ่าน", count: r.fail }] };
  });

  const excelRows = rows.map((r) => ({
    "Asset ID": r.assetId, "อุปกรณ์": r.deviceName ?? "", "แผนก": r.departmentName ?? "ไม่ระบุแผนก",
    "วันที่ตรวจ": r.inspectionDate ? formatDate(r.inspectionDate.toISOString()) : "-",
    "ผู้ตรวจ": r.inspectorName ?? "-", "ผลตรวจ": r.result ?? "-", "หมายเหตุ": r.notes ?? "",
  }));

  const pdfCols = excelRows.length ? Object.keys(excelRows[0]) : [];
  // Asset ID / อุปกรณ์ / แผนก / วันที่ตรวจ / ผู้ตรวจ / ผลตรวจ / หมายเหตุ
  const pdfColFlex = [1, 1.8, 1.4, 1, 1.2, 0.8, 1.8];
  const pdfSpec = {
    title: "รายงานผลตรวจ PM ประจำปี",
    org: ORG,
    docSlug: "pm",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    logo: true,
    kpis: [
      { label: "ตรวจแล้ว (อุปกรณ์)", value: `${inspectedAssetCount}`, ...pc(inspectedAssetCount, prevInspected, true) },
      { label: "ผ่าน", value: `${passCount}`, ...pc(passCount, prevInspections.filter((i) => i.result === "ผ่าน").length, true) },
      { label: "ไม่ผ่าน", value: `${failCount}`, ...pc(failCount, prevInspections.filter((i) => i.result === "ไม่ผ่าน").length, false) },
      { label: "ยังไม่ตรวจ", value: `${notInspectedCount}` },
    ],
    charts: [
      { type: "gauge" as const, heading: "ตรวจครบแล้ว", value: activeAssetCount > 0 ? Math.round((inspectedAssetCount / activeAssetCount) * 100) : 0 },
      ...(deptStackedData.length ? [{ type: "stacked" as const, heading: "ผ่าน/ไม่ผ่านแยกตามแผนก (Top 10)", rows: deptStackedData, seriesLabels: ["ผ่าน", "ไม่ผ่าน"] }] : []),
    ],
    appendix: true,
    table: {
      heading: `รายการผลตรวจ (${excelRows.length})`,
      columns: pdfCols,
      colFlex: pdfColFlex,
      rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
    },
  };

  const resultTotal = passCount + failCount;
  const passShare = resultTotal > 0 ? (passCount / resultTotal) * 100 : 0;
  const failShare = resultTotal > 0 ? 100 - passShare : 0;
  const deptMax = deptBarData[0]?.value ?? 0;
  const deptSlots = seriesSlots(deptBarData.map((d) => d.name));

  return (
    <ReportPage
      title={TITLE} subtitle={SUBTITLE} className="nxop nxop-doc"
      sub={`${rangeText} · ตรวจ ${rows.length.toLocaleString("th-TH")} ครั้ง`}
    >
      <NxReportToolbar basePath="/reports/pm" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="pm-inspections" pdfSpec={pdfSpec} pdfName="pm-inspections" pdfCtrlP />
      <div className="screen-only" style={{ display: "grid", gap: 22, minWidth: 0 }}>
          {/* ── Summary ── */}
          <div className="nxdm-sec">
            <h2>สรุปภาพรวม</h2>
            <div className="nxdm-tiles" style={{ "--n": 4 } as CSSProperties}>
              <section className="nx-card nx-still nxdm-tile">
                <h3>ตรวจแล้ว (อุปกรณ์)</h3>
                <strong>{inspectedAssetCount.toLocaleString("th-TH")}</strong>
                <small>{rows.length} ครั้ง</small>
              </section>
              <section className="nx-card nx-still nxdm-tile">
                <h3>ผ่าน</h3>
                <strong>{passCount.toLocaleString("th-TH")}</strong>
              </section>
              <section className="nx-card nx-still nxdm-tile">
                <h3>ไม่ผ่าน</h3>
                <strong className={failCount > 0 ? "nxrt-crit" : undefined}>{failCount.toLocaleString("th-TH")}</strong>
              </section>
              <section className="nx-card nx-still nxdm-tile">
                <h3>ยังไม่ตรวจ</h3>
                <strong>{notInspectedCount.toLocaleString("th-TH")}</strong>
                <small>จาก {activeAssetCount} เครื่องที่ใช้งานอยู่</small>
              </section>
            </div>
          </div>

          {/* ── Charts ── */}
          <div className="nxdm-two">
            <section className="nx-card nx-still nxrt-pad">
              <div className="nxop-h"><b>สัดส่วนผลตรวจ</b><small>ผ่าน / ไม่ผ่าน ในช่วงที่เลือก</small></div>
              {resultDonut.length > 0 ? (
                <div className="nxop-ringrow">
                  <div className="nxop-ring">
                    <svg viewBox="0 0 120 120" aria-hidden="true">
                      <circle cx="60" cy="60" r="52" style={{ stroke: "rgb(var(--nx-w) / 0.08)" }} />
                      {passCount > 0 && <circle cx="60" cy="60" r="52" pathLength={100} strokeDasharray={`${passShare} ${100 - passShare}`} style={{ stroke: "var(--nx-ok)" }} />}
                      {failCount > 0 && <circle cx="60" cy="60" r="52" pathLength={100} strokeDasharray={`${failShare} ${100 - failShare}`} strokeDashoffset={-passShare} style={{ stroke: "var(--nx-crit)" }} />}
                    </svg>
                    <div><b>{resultTotal.toLocaleString("th-TH")}</b><span>ครั้ง</span></div>
                  </div>
                  <div className="nxop-legend">
                    {resultDonut.map((d) => (
                      <div key={d.name} style={{ "--c": d.name === "ผ่าน" ? "var(--nx-ok)" : "var(--nx-crit)" } as CSSProperties}>
                        <i /><span>{d.name}</span><b>{d.value.toLocaleString("th-TH")}</b><em>{Math.round((d.value / resultTotal) * 100)}%</em>
                      </div>
                    ))}
                  </div>
                </div>
              ) : <div className="nxdm-empty">ไม่มีข้อมูล</div>}
            </section>
            <section className="nx-card nx-still nxrt-pad">
              <div className="nxop-h"><b>จำนวนตรวจแยกตามแผนก</b><small>Top 10 แผนกที่ตรวจมากที่สุด</small></div>
              {deptBarData.length > 0 ? (
                <div className="nxop-bars">
                  {deptBarData.map((d) => (
                    <div key={d.name} className="nxop-bar" data-c={slotOf(deptSlots, d.name)}>
                      <span>{d.name}</span>
                      <div className="t"><i style={{ "--p": `${deptMax > 0 ? (d.value / deptMax) * 100 : 0}%` } as CSSProperties} /></div>
                      <b>{d.value.toLocaleString("th-TH")}</b>
                    </div>
                  ))}
                </div>
              ) : <div className="nxdm-empty">ไม่มีข้อมูล</div>}
            </section>
          </div>

          {/* ── รายละเอียดเชิงลึก ── */}
          <div className="nxdm-sec">
            <h2>รายการผลตรวจรายเครื่อง</h2>
            <PmInspectionsTable rows={rows} passCount={passCount} failCount={failCount} />
          </div>
      </div>

    </ReportPage>
  );
}
