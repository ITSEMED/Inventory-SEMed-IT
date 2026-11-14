import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { Gauge, ArrowUpRight } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCurrency, cn } from "@/lib/utils";
import type { VendorScorecardRow } from "@/lib/utils/vendor-scorecard";

/**
 * คะแนนร้านซ่อมของร้านนี้ — ตัวเลขทุกตัวมาจาก buildVendorScorecard() ตัวเดียวกับหน้า /reports/vendors
 *
 * ⚠️ เจตนาไม่มี "คะแนนรวม /100" หรือคะแนนความเร็วส่งของ/คุณภาพ/SLA แบบที่ dashboard ผู้ขายทั่วไปมี
 * เพราะระบบนี้ไม่ได้เก็บข้อมูลที่จะคำนวณมันได้จริง (ไม่มีวันที่ของมาถึง ไม่มีคะแนนคุณภาพรายชิ้น
 * ไม่มีการวัด SLA) — ตัวเลขที่ปั้นขึ้นมาเองจะถูกเอาไปใช้ตัดสินใจต่อสัญญาจริง จึงยอมโชว์น้อยแต่จริง
 *
 * ทุกช่องวางโครงเดียวกัน (ป้าย → ตัวเลข → คำอธิบาย) ในกริด 2 คอลัมน์เท่ากัน — เดิม 2 ช่องแรกเป็นกล่องเล็ก
 * แต่อีก 2 ช่องเป็นแถวเต็มความกว้างที่ตัวเลขลอยขวา อ่านเทียบกันไม่ได้และไม่สมมาตร (2569-09-23)
 */
export function VendorScorecardCard({ scorecard, avgTurnaroundAllVendors, incidentWaitStats }: {
  scorecard: VendorScorecardRow | null;
  /** ค่าเฉลี่ยเวลาซ่อมของทุกร้าน — ใช้บอกว่าร้านนี้เร็ว/ช้ากว่าค่ากลางเท่าไร (null = เทียบไม่ได้) */
  avgTurnaroundAllVendors: number | null;
  /** เวลารอผู้ให้บริการเฉลี่ยตอนเกิดเหตุขัดข้องระบบ — คนละเรื่องกับใบซ่อมปกติ (ดู KPI M3) */
  incidentWaitStats?: { count: number; avgMinutes: number | null; totalMinutes?: number };
}) {
  const waitBlock = incidentWaitStats && incidentWaitStats.count > 0 ? (
    <Metric
      className="sm:col-span-2"
      label="เวลารอผู้ให้บริการเฉลี่ย (เหตุขัดข้อง)"
      value={incidentWaitStats.avgMinutes != null
        ? incidentWaitStats.avgMinutes >= 60
          ? `${(incidentWaitStats.avgMinutes / 60).toFixed(1)} ชม.`
          : `${Math.round(incidentWaitStats.avgMinutes)} นาที`
        : "—"}
      note={
        <>
          จากเหตุขัดข้องระบบที่ผูกกับร้านนี้ {incidentWaitStats.count.toLocaleString("th-TH")} ครั้ง
          {incidentWaitStats.totalMinutes ? ` · รวม ${(incidentWaitStats.totalMinutes / 60).toFixed(1)} ชม.` : ""}
          {" — นับเฉพาะช่วงหลังทีมวางทางเลี่ยงให้ผู้ใช้ทำงานต่อได้แล้ว จึงเป็นเวลารอของผู้ให้บริการล้วน ๆ ใช้ต่อรอง SLA ได้"}
        </>
      }
    />
  ) : null;

  if (!scorecard || scorecard.ticketCount === 0) {
    return (
      <SectionCard title="คะแนนร้านซ่อม" icon={<Gauge className="h-4 w-4 text-muted-foreground" />} contentClassName="space-y-3">
        <EmptyState
          icon={<Gauge className="h-8 w-8" />}
          title="ยังไม่เคยส่งซ่อมกับร้านนี้"
          description="คะแนนจะคำนวณเมื่อมีใบซ่อมที่ปิดงานแล้ว"
        />
        {waitBlock && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{waitBlock}</div>}
      </SectionCard>
    );
  }

  const { ticketCount, totalCost, avgTurnaroundDays, recurrenceRatePercent } = scorecard;
  const diff = avgTurnaroundDays != null && avgTurnaroundAllVendors != null ? avgTurnaroundDays - avgTurnaroundAllVendors : null;
  const recurrenceTone = recurrenceRatePercent == null ? "text-foreground" : recurrenceRatePercent > 20 ? "text-destructive" : recurrenceRatePercent > 0 ? "text-warm" : "text-primary";

  return (
    <SectionCard
      title="คะแนนร้านซ่อม"
      icon={<Gauge className="h-4 w-4 text-muted-foreground" />}
      actions={
        <Link href="/reports/vendors" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
          เทียบทุกร้าน <ArrowUpRight className="h-3 w-3" />
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Metric label="ใบซ่อมทั้งหมด" value={ticketCount.toLocaleString("th-TH")} unit="ใบ" note="ไม่นับใบที่ยกเลิก" />
        <Metric label="ค่าซ่อมรวม" value={formatCurrency(totalCost)} note="รวมค่าใช้จ่ายจริงของทุกใบ" />

        {/* หน่วยเป็น "วัน" ไม่มีสเกล 0-100 ตามธรรมชาติ จึงโชว์ตัวเลขจริงแล้วเทียบกับค่ากลางแทนแถบ */}
        <Metric
          label="เวลาซ่อมเฉลี่ย"
          value={avgTurnaroundDays != null ? avgTurnaroundDays.toFixed(1) : "—"}
          unit={avgTurnaroundDays != null ? "วัน" : undefined}
          note={
            avgTurnaroundDays == null
              ? "ยังไม่มีใบที่ปิดงาน (ต้องมีทั้งวันส่งและวันรับคืน)"
              : diff == null
                ? "ยังเทียบกับร้านอื่นไม่ได้"
                : <span className={diff <= 0 ? "text-primary" : "text-warm"}>
                    {diff <= 0 ? `เร็วกว่าค่าเฉลี่ยทุกร้าน ${Math.abs(diff).toFixed(1)} วัน` : `ช้ากว่าค่าเฉลี่ยทุกร้าน ${diff.toFixed(1)} วัน`}
                  </span>
          }
        />

        {/* % ซ่อมซ้ำเป็นเปอร์เซ็นต์อยู่แล้ว → ใช้แถบได้ตรง ๆ · ยิ่งน้อยยิ่งดี จึงกลับสี */}
        <Metric
          label="ซ่อมซ้ำภายใน 30 วัน"
          value={recurrenceRatePercent != null ? `${recurrenceRatePercent.toFixed(0)}%` : "—"}
          valueClassName={recurrenceTone}
          note={
            recurrenceRatePercent != null ? (
              <>
                <span
                  className="mb-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-muted"
                  role="img"
                  aria-label={`ซ่อมซ้ำภายใน 30 วัน ${recurrenceRatePercent.toFixed(0)} เปอร์เซ็นต์`}
                >
                  <span
                    className={cn("block h-full rounded-full", recurrenceRatePercent > 20 ? "bg-destructive" : recurrenceRatePercent > 0 ? "bg-warm" : "bg-primary")}
                    style={{ width: `${Math.min(100, Math.max(recurrenceRatePercent, recurrenceRatePercent > 0 ? 4 : 0))}%` }}
                  />
                </span>
                เครื่องที่ซ่อมแล้วกลับมาเปิดใบใหม่ภายใน 30 วัน — ยิ่งน้อยยิ่งดี
              </>
            ) : "ยังไม่มีใบที่ปิดงาน"
          }
        />

        {waitBlock}
      </div>
    </SectionCard>
  );
}

function Metric({ label, value, unit, note, valueClassName, className }: {
  label: string; value: string; unit?: string; note?: ReactNode; valueClassName?: string; className?: string;
}) {
  return (
    <div className={cn("flex flex-col rounded-xl border border-border bg-card/60 px-3.5 py-3", className)}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 font-manrope text-lg font-bold tabular-nums text-foreground", valueClassName)}>
        {value}{unit && <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span>}
      </p>
      {note && <div className="mt-auto pt-1 text-xs text-muted-foreground">{note}</div>}
    </div>
  );
}
