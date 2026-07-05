"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { markInspection, removeInspection } from "@/lib/actions/inspections";

type Insp = { fiscalYear: number; result: string | null; inspectionDate: string | Date | null };

/** ปีงบประมาณ พ.ศ. ที่แสดง (ปีนี้ + ย้อนหลัง 2 ปี) — currentBEYear ส่งจาก server */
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
  const years = [currentBEYear, currentBEYear - 1, currentBEYear - 2];
  const byYear = new Map(inspections.map((i) => [i.fiscalYear, i]));

  function toggle(year: number, done: boolean) {
    start(async () => {
      const r = done ? await removeInspection({ assetId, fiscalYear: year })
                     : await markInspection({ assetId, fiscalYear: year });
      if (r.ok) toast.success(done ? `ยกเลิกบันทึกตรวจ ${year}` : `บันทึกตรวจปี ${year} แล้ว`);
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      {years.map((year) => {
        const insp = byYear.get(year);
        const done = !!insp;
        return (
          <button
            key={year}
            disabled={pending}
            onClick={() => toggle(year, done)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition-all disabled:opacity-50 ${
              done
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "border-border bg-card/50 text-muted-foreground hover:border-primary/30"
            }`}
            title={done ? "คลิกเพื่อยกเลิก" : "คลิกเพื่อบันทึกว่าตรวจแล้ว"}
          >
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
            ปี {year}
          </button>
        );
      })}
    </div>
  );
}
