"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload, FileSpreadsheet, CheckCircle2, XCircle, Download } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { parseImportRows, importSummary, type ParsedRow, type RawRow } from "@/lib/budget-project-import";
import { importProjectActivities } from "@/lib/actions/budget-projects";
import type { BudgetDocStatus } from "@prisma/client";

/**
 * นำเข้ากิจกรรมจาก Excel — บังคับให้ผ่าน "พรีวิว" ก่อนเสมอ ไม่มีทางลัดนำเข้าทันที
 * เพราะไฟล์ที่คนกรอกเองมักมีแถวเพี้ยนปนเสมอ และการนำเข้าเงียบ ๆ แล้วมารู้ทีหลังว่าข้อมูลผิด
 * แก้ยากกว่าการให้ดูก่อนกดมาก
 *
 * การตรวจที่นี่เป็นแค่ความสะดวก — ฝั่ง server ตรวจซ้ำทั้งหมดอีกรอบเสมอ (importProjectActivities)
 */

type ProjectLite = { id: number; name: string; docStatus: BudgetDocStatus };

export function ImportClient({ year, projects, existingActivities }: {
  year: number; projects: ProjectLite[]; existingActivities: { projectId: number; name: string }[];
}) {
  const router = useRouter();
  const [fileName, setFileName] = useState<string | null>(null);
  const [raw, setRaw] = useState<RawRow[]>([]);
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [pending, startTransition] = useTransition();

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      // cellDates: ให้ xlsx คืนคอลัมน์วันที่เป็น Date แทน serial ตรง ๆ (ตัว parser รองรับทั้งสองแบบอยู่แล้ว)
      const wb = XLSX.read(buf, { cellDates: true });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) { toast.error("ไม่พบชีตในไฟล์"); return; }
      const json = XLSX.utils.sheet_to_json<RawRow>(sheet, { defval: "" });
      setFileName(file.name);
      setRaw(json);
      setRows(parseImportRows(json, projects.map((p) => ({ id: p.id, name: p.name })), existingActivities));
    } catch (err) {
      toast.error(`อ่านไฟล์ไม่สำเร็จ: ${(err as Error).message}`);
    } finally {
      e.target.value = ""; // ให้เลือกไฟล์เดิมซ้ำได้
    }
  }

  function downloadTemplate() {
    downloadXlsxSingle(`template-กิจกรรมโครงการ-${year}`, "กิจกรรม", [
      { "โครงการ": projects[0]?.name ?? "ชื่อโครงการที่มีอยู่แล้ว", "กิจกรรม": "ตัวอย่าง: สำรวจหน้างาน", "รายละเอียด": "", "ผู้รับผิดชอบ": "name@semed.co.th", "วันเริ่ม": "2026-01-05", "วันเป้าหมาย": "2026-02-27" },
    ]);
  }

  function doImport() {
    startTransition(async () => {
      const res = await importProjectActivities(year, raw);
      if (!res.ok) { toast.error(res.error ?? "นำเข้าไม่สำเร็จ"); return; }
      toast.success(`นำเข้าแล้ว ${res.created} กิจกรรม${res.skipped?.length ? ` · ข้าม ${res.skipped.length} แถว` : ""}`);
      setRows(null); setRaw([]); setFileName(null);
      router.refresh();
    });
  }

  const summary = rows ? importSummary(rows) : null;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-muted-foreground" aria-hidden />
          <h3 className="text-sm font-semibold text-foreground">เลือกไฟล์ Excel</h3>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          คอลัมน์ที่ต้องมี: <strong className="text-foreground">โครงการ · กิจกรรม · วันเริ่ม · วันเป้าหมาย</strong>
          (ไม่บังคับ: รายละเอียด, ผู้รับผิดชอบ) · ชื่อโครงการต้อง<strong className="text-foreground">ตรงกับโครงการที่มีอยู่แล้ว</strong>ในปีงบ {year} —
          ระบบจะไม่สร้างโครงการใหม่ให้เอง · วันที่กรอกเป็น พ.ศ. หรือ ค.ศ. ก็ได้
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-input bg-card/60 px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40",
            "focus-within:outline-none focus-within:ring-2 focus-within:ring-primary/40",
          )}>
            <Upload className="h-4 w-4" aria-hidden />
            เลือกไฟล์ .xlsx
            <input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} className="sr-only" />
          </label>
          <Button variant="outline" size="sm" onClick={downloadTemplate}>
            <Download className="h-4 w-4" aria-hidden /> ดาวน์โหลดไฟล์ตัวอย่าง
          </Button>
          {fileName && <span className="text-xs text-muted-foreground">{fileName}</span>}
        </div>
        {projects.length === 0 && (
          <p className="rounded-lg border border-warm/40 bg-warm/10 px-3 py-2 text-xs text-warm">
            ปีงบ {year} ยังไม่มีโครงการเลย — สร้างโครงการก่อนจึงจะนำเข้ากิจกรรมได้
          </p>
        )}
      </Card>

      {rows && summary && (
        <Card className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">พรีวิวก่อนนำเข้า</h3>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1 text-primary">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> นำเข้าได้ {summary.ok}
              </span>
              {summary.failed > 0 && (
                <span className="inline-flex items-center gap-1 text-destructive">
                  <XCircle className="h-3.5 w-3.5" aria-hidden /> มีปัญหา {summary.failed}
                </span>
              )}
            </div>
          </div>

          <div className="max-h-[26rem] overflow-auto rounded-xl border border-border">
            <table className="w-full min-w-[860px] text-2xs">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b border-border-strong text-muted-foreground">
                  <th scope="col" className="px-2 py-2 text-left">แถว</th>
                  <th scope="col" className="px-2 py-2 text-left">โครงการ</th>
                  <th scope="col" className="px-2 py-2 text-left">กิจกรรม</th>
                  <th scope="col" className="px-2 py-2 text-left">ผู้รับผิดชอบ</th>
                  <th scope="col" className="px-2 py-2 text-left">วันเริ่ม</th>
                  <th scope="col" className="px-2 py-2 text-left">วันเป้าหมาย</th>
                  <th scope="col" className="px-2 py-2 text-left">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.rowNo} className={cn(r.error && "bg-destructive/[0.04]")}>
                    <td className="px-2 py-1.5 tabular-nums text-muted-foreground">{r.rowNo}</td>
                    <td className="px-2 py-1.5 text-foreground">{r.projectName || "—"}</td>
                    <td className="px-2 py-1.5 text-foreground">{r.name || "—"}</td>
                    <td className="px-2 py-1.5 text-muted-foreground">{r.picEmail || "—"}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{r.startDate || "—"}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{r.targetDate || "—"}</td>
                    <td className="px-2 py-1.5">
                      {r.error
                        ? <span className="text-destructive">{r.error}</span>
                        : <span className="text-primary">พร้อมนำเข้า</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-2xs text-muted-foreground">
              เฉพาะแถวที่ “พร้อมนำเข้า” เท่านั้นที่จะถูกบันทึก · แถวที่มีปัญหาจะถูกข้ามไป แก้ไฟล์แล้วนำเข้าใหม่ได้
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => { setRows(null); setRaw([]); setFileName(null); }} disabled={pending}>ยกเลิก</Button>
              <Button variant="primary" size="sm" onClick={doImport} loading={pending} disabled={summary.ok === 0}>
                นำเข้า {summary.ok} กิจกรรม
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
