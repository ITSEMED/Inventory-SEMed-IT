"use client";

import * as React from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadXlsxAoaStyled } from "@/lib/export/xlsx-styled";
import { downloadCsv } from "@/lib/export/csv";
import { getKpiExportData } from "@/lib/actions/kpi-export";
import { buildKpiSheet } from "@/lib/kpi/export-sheet";

/**
 * ปุ่มส่งออกใบ KPI
 *
 * ผู้ใช้ต้องเอาไฟล์ไปเก็บบนโฟลเดอร์องค์กรตามระเบียบ ISO — จึงต้องได้ทั้ง
 *  - **ใบนี้** (1 ชีต หน้าตาเหมือนต้นฉบับ)
 *  - **ทั้งเล่ม** (ทุก KPI ของปีนั้นในไฟล์เดียว รวมทั้งชุดเก่าและชุดใหม่ เพราะปี 2569 มีสองชุด)
 *  - **CSV** สำหรับเอาไปวิเคราะห์ต่อ
 *
 * ข้อมูลดึงผ่าน server action ตอนกด (ไม่ส่งมากับหน้าตั้งแต่แรก) — ทั้งเล่มคือ 15 ใบ × 12 งวด
 * ถ้าฝังมากับ HTML ทุกครั้งที่เปิดหน้าจะหนักโดยที่คนส่วนใหญ่ไม่ได้กดส่งออก
 */
export function KpiExportButtons({ metricKey, year }: { metricKey: string; year: number }) {
  const [busy, setBusy] = React.useState<"" | "one" | "all" | "csv">("");
  const [error, setError] = React.useState("");

  async function run(kind: "one" | "all" | "csv") {
    setBusy(kind);
    setError("");
    try {
      const res = await getKpiExportData({ year, metricKey: kind === "all" ? undefined : metricKey });
      if (!res.success || !res.data) throw new Error(res.error ?? "ดึงข้อมูลไม่สำเร็จ");
      const { metrics } = res.data;

      if (kind === "csv") {
        // CSV เป็นข้อมูลดิบสำหรับเอาไปวิเคราะห์ต่อ — ช่องค่าดิบต่างกันไปตาม KPI จึงยุบเป็น
        // คอลัมน์ "ช่อง/ค่า" แทนการกางเป็นคอลัมน์ละช่อง (ไม่งั้นไฟล์เดียวจะมีคอลัมน์ปนกันหลายชุด)
        const headers = ["ตัวชี้วัด", "ปี", "งวด", "ช่องข้อมูล", "ค่า", "ค่า KPI", "สาเหตุ KPI ไม่ถึงเป้าหมาย", "สาเหตุราก", "การแก้ไข", "ผู้รับผิดชอบ", "หมายเหตุ"];
        const rows: (string | number | null)[][] = [];
        for (const m of metrics) {
          for (const p of m.periods) {
            if (!p.effective) continue;
            for (const i of m.metric.inputs) {
              rows.push([
                m.metric.name,
                year + 543,
                p.month,
                i.label,
                p.inputs[i.key] ?? "",
                p.value ?? "",
                p.note?.reasonNotMet ?? "",
                p.note?.rootCause ?? "",
                p.note?.correctiveAction ?? "",
                p.note?.owner ?? "",
                p.note?.remark ?? "",
              ]);
            }
          }
        }
        downloadCsv(`kpi-${year + 543}${metricKey ? `-${metricKey}` : ""}.csv`, headers, rows);
        return;
      }

      const sheets = metrics.map((m) =>
        buildKpiSheet({ metric: m.metric, year, periods: m.periods, summary: m.summary })
      );
      const filename =
        kind === "all"
          ? `FM-MR-16-1 ใบบันทึก KPI เทคโนโลยีสารสนเทศ ${year + 543}.xlsx`
          : `FM-MR-16-1 ${metrics[0]?.metric.name ?? "KPI"} ${year + 543}.xlsx`;
      await downloadXlsxAoaStyled(filename, sheets);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ส่งออกไม่สำเร็จ");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={busy !== ""} onClick={() => run("one")}>
        <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" aria-hidden />
        {busy === "one" ? "กำลังสร้าง…" : "ส่งออก Excel (ใบนี้)"}
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={busy !== ""} onClick={() => run("all")}>
        <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden />
        {busy === "all" ? "กำลังสร้าง…" : "ส่งออกทั้งเล่ม"}
      </Button>
      <Button type="button" size="sm" variant="ghost" disabled={busy !== ""} onClick={() => run("csv")}>
        {busy === "csv" ? "กำลังสร้าง…" : "CSV"}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
