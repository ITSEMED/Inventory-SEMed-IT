"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, Circle, Loader2, ChevronDown } from "lucide-react";
import { markInspection, removeInspection } from "@/lib/actions/inspections";
import { formatDate } from "@/lib/utils";

type Insp = { fiscalYear: number; result: string | null; inspectionDate: string | null; notes: string | null; inspectedByName: string | null };

/**
 * แผงการตรวจประจำปี — โชว์ทุกปีที่มีบันทึก (ปีล่าสุดก่อน) พร้อมผล/วันที่/หมายเหตุ (checklist ที่เช็คจาก PM)
 * ปีปัจจุบัน + ย้อนหลัง 2 ปี กดเพื่อบันทึก/ยกเลิกด้วยมือได้ · currentBEYear ส่งจาก server
 */
export function InspectionPanel({
  assetId,
  inspections,
  currentBEYear,
}: {
  assetId: number;
  inspections: Insp[];
  currentBEYear: number;
}) {
  const [pending, start] = useTransition();
  const [openYear, setOpenYear] = useState<number | null>(null);
  const byYear = new Map(inspections.map((i) => [i.fiscalYear, i]));

  // ปีที่จะให้กด toggle ด้วยมือ (ปีนี้ + ย้อนหลัง 2) รวมกับปีอื่นที่มีบันทึกอยู่แล้ว
  const toggleYears = [currentBEYear, currentBEYear - 1, currentBEYear - 2];
  const allYears = Array.from(new Set([...toggleYears, ...inspections.map((i) => i.fiscalYear)])).sort((a, b) => b - a);

  function toggle(year: number, done: boolean) {
    start(async () => {
      const r = done ? await removeInspection({ assetId, fiscalYear: year })
                     : await markInspection({ assetId, fiscalYear: year });
      if (r.ok) toast.success(done ? `ยกเลิกบันทึกตรวจ ${year}` : `บันทึกตรวจปี ${year} แล้ว`);
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-1.5">
      {allYears.map((year) => {
        const insp = byYear.get(year);
        const done = !!insp;
        const canToggle = toggleYears.includes(year);
        const hasDetail = !!(insp && (insp.notes || insp.inspectionDate || insp.result || insp.inspectedByName));
        const expanded = openYear === year;
        return (
          <div
            key={year}
            className={`rounded-xl border ${done ? "border-primary/25 bg-primary/[0.06]" : "border-border bg-card/40"}`}
          >
            <div className="flex items-center gap-2 px-3 py-2">
              {/* toggle (เฉพาะปีปัจจุบัน/ย้อนหลัง) */}
              {canToggle ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => toggle(year, done)}
                  title={done ? "คลิกเพื่อยกเลิกบันทึก" : "คลิกเพื่อบันทึกว่าตรวจแล้ว"}
                  aria-label={done ? `ยกเลิกบันทึกตรวจปี ${year}` : `บันทึกตรวจปี ${year}`}
                  className="flex items-center gap-1.5 rounded-lg text-xs text-foreground transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : done ? <CheckCircle2 className="h-4 w-4 text-primary" /> : <Circle className="h-4 w-4 text-muted-foreground" />}
                </button>
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              )}

              <span className="text-xs font-semibold tabular-nums text-foreground">ปี {year}</span>

              {done && insp?.result && (
                <span className="rounded-md border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-2xs font-medium text-primary">
                  {insp.result}
                </span>
              )}
              {done && insp?.inspectionDate && (
                <span className="text-2xs text-muted-foreground">{formatDate(insp.inspectionDate)}</span>
              )}
              {!done && <span className="text-2xs text-muted-foreground">ยังไม่ตรวจ</span>}

              {hasDetail && (insp?.notes || insp?.inspectedByName) && (
                <button
                  type="button"
                  onClick={() => setOpenYear(expanded ? null : year)}
                  aria-expanded={expanded}
                  aria-label={`รายละเอียดการตรวจปี ${year}`}
                  className="ml-auto flex items-center gap-0.5 rounded-lg text-2xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  รายละเอียด <ChevronDown className={`h-3 w-3 transition-transform ${expanded ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>
            {expanded && (insp?.notes || insp?.inspectedByName) && (
              <div className="space-y-1 border-t border-border/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                {insp?.inspectedByName && <p>ผู้ตรวจ: {insp.inspectedByName}</p>}
                {insp?.notes && <p>{insp.notes}</p>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
