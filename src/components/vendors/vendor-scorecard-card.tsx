import Link from "next/link";
import { Gauge, ArrowUpRight } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { formatCurrency, cn } from "@/lib/utils";
import type { VendorScorecardRow } from "@/lib/utils/vendor-scorecard";

/**
 * คะแนนร้านซ่อมของร้านนี้ — ตัวเลขทุกตัวมาจาก buildVendorScorecard() ตัวเดียวกับหน้า /reports/vendors
 *
 * ⚠️ เจตนาไม่มี "คะแนนรวม /100" หรือคะแนนความเร็วส่งของ/คุณภาพ/SLA แบบที่ dashboard ผู้ขายทั่วไปมี
 * เพราะระบบนี้ไม่ได้เก็บข้อมูลที่จะคำนวณมันได้จริง (ไม่มีวันที่ของมาถึง ไม่มีคะแนนคุณภาพรายชิ้น
 * ไม่มีการวัด SLA) — ตัวเลขที่ปั้นขึ้นมาเองจะถูกเอาไปใช้ตัดสินใจต่อสัญญาจริง จึงยอมโชว์น้อยแต่จริง
 */
export function VendorScorecardCard({ scorecard, avgTurnaroundAllVendors, incidentWaitStats }: {
  scorecard: VendorScorecardRow | null;
  /** ค่าเฉลี่ยเวลาซ่อมของทุกร้าน — ใช้บอกว่าร้านนี้เร็ว/ช้ากว่าค่ากลางเท่าไร (null = เทียบไม่ได้) */
  avgTurnaroundAllVendors: number | null;
  /** เวลารอผู้ให้บริการเฉลี่ยตอนเกิดเหตุขัดข้องระบบ — คนละเรื่องกับใบซ่อมปกติ (ดู KPI M3) */
  incidentWaitStats?: { count: number; avgMinutes: number | null; totalMinutes?: number };
}) {
  const waitBlock = incidentWaitStats && incidentWaitStats.count > 0 ? (
    <div className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
      <div className="flex items-end justify-between gap-2">
        <span className="text-xs text-muted-foreground">เวลารอผู้ให้บริการเฉลี่ย (เหตุขัดข้อง)</span>
        <span className="font-manrope text-lg font-bold tabular-nums text-foreground">
          {incidentWaitStats.avgMinutes != null
            ? incidentWaitStats.avgMinutes >= 60
              ? `${(incidentWaitStats.avgMinutes / 60).toFixed(1)} ชม.`
              : `${Math.round(incidentWaitStats.avgMinutes)} นาที`
            : "—"}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        จากเหตุขัดข้องระบบที่ผูกกับร้านนี้ {incidentWaitStats.count.toLocaleString("th-TH")} ครั้ง
        {incidentWaitStats.totalMinutes ? ` · รวม ${(incidentWaitStats.totalMinutes / 60).toFixed(1)} ชม.` : ""}
        {" — นับเฉพาะช่วงหลังจากทีมวางทางเลี่ยงให้ผู้ใช้ทำงานต่อได้แล้ว จึงเป็นเวลารอของผู้ให้บริการล้วน ๆ ใช้ต่อรอง SLA ได้"}
      </p>
    </div>
  ) : null;

  if (!scorecard || scorecard.ticketCount === 0) {
    return (
      <SectionCard title="คะแนนร้านซ่อม" icon={<Gauge className="h-4 w-4 text-muted-foreground" />} contentClassName="space-y-4">
        <p className="py-4 text-center text-xs text-muted-foreground">
          ยังไม่เคยส่งซ่อมกับร้านนี้ — คะแนนจะคำนวณเมื่อมีใบซ่อมที่ปิดงานแล้ว
        </p>
        {waitBlock}
      </SectionCard>
    );
  }

  const { ticketCount, totalCost, avgTurnaroundDays, recurrenceRatePercent } = scorecard;
  const diff = avgTurnaroundDays != null && avgTurnaroundAllVendors != null ? avgTurnaroundDays - avgTurnaroundAllVendors : null;

  return (
    <SectionCard
      title="คะแนนร้านซ่อม"
      icon={<Gauge className="h-4 w-4 text-muted-foreground" />}
      actions={
        <Link href="/reports/vendors" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
          เทียบทุกร้าน <ArrowUpRight className="h-3 w-3" />
        </Link>
      }
      contentClassName="space-y-4"
    >
      <div className="grid grid-cols-2 gap-3">
        <Metric label="ใบซ่อมทั้งหมด" value={ticketCount.toLocaleString("th-TH")} unit="ใบ" />
        <Metric label="ค่าซ่อมรวม" value={formatCurrency(totalCost)} />
      </div>

      {/* เวลาซ่อมเฉลี่ย: หน่วยเป็น "วัน" ไม่มีสเกล 0-100 ตามธรรมชาติ จึงโชว์ตัวเลขจริงแล้วเทียบกับค่ากลางแทนแถบ */}
      <div className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
        <div className="flex items-end justify-between gap-2">
          <span className="text-xs text-muted-foreground">เวลาซ่อมเฉลี่ย</span>
          <span className="font-manrope text-lg font-bold tabular-nums text-foreground">
            {avgTurnaroundDays != null ? `${avgTurnaroundDays.toFixed(1)} วัน` : "—"}
          </span>
        </div>
        {diff != null && (
          <p className={cn("mt-1 text-xs", diff <= 0 ? "text-primary" : "text-warm")}>
            {diff <= 0 ? `เร็วกว่าค่าเฉลี่ยทุกร้าน ${Math.abs(diff).toFixed(1)} วัน` : `ช้ากว่าค่าเฉลี่ยทุกร้าน ${diff.toFixed(1)} วัน`}
          </p>
        )}
        {avgTurnaroundDays == null && (
          <p className="mt-1 text-xs text-muted-foreground">ยังไม่มีใบที่ปิดงาน (ต้องมีทั้งวันส่งและวันรับคืน)</p>
        )}
      </div>

      {/* % ซ่อมซ้ำเป็นเปอร์เซ็นต์อยู่แล้ว → ใช้แถบได้ตรง ๆ · ยิ่งน้อยยิ่งดี จึงกลับสี */}
      <div className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
        <div className="flex items-end justify-between gap-2">
          <span className="text-xs text-muted-foreground">ซ่อมซ้ำภายใน 30 วัน</span>
          <span className={cn(
            "font-manrope text-lg font-bold tabular-nums",
            recurrenceRatePercent == null ? "text-foreground" : recurrenceRatePercent > 20 ? "text-destructive" : recurrenceRatePercent > 0 ? "text-warm" : "text-primary",
          )}>
            {recurrenceRatePercent != null ? `${recurrenceRatePercent.toFixed(0)}%` : "—"}
          </span>
        </div>
        {recurrenceRatePercent != null && (
          <>
            <div
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"
              role="img"
              aria-label={`ซ่อมซ้ำภายใน 30 วัน ${recurrenceRatePercent.toFixed(0)} เปอร์เซ็นต์`}
            >
              <div
                className={cn("h-full rounded-full", recurrenceRatePercent > 20 ? "bg-destructive" : recurrenceRatePercent > 0 ? "bg-warm" : "bg-primary")}
                style={{ width: `${Math.min(100, Math.max(recurrenceRatePercent, recurrenceRatePercent > 0 ? 4 : 0))}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              เครื่องที่ซ่อมแล้วกลับมาเปิดใบใหม่ภายใน 30 วัน — ยิ่งน้อยยิ่งดี
            </p>
          </>
        )}
      </div>

      {waitBlock}
    </SectionCard>
  );
}

function Metric({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-manrope text-lg font-bold tabular-nums text-foreground">
        {value}{unit && <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span>}
      </p>
    </div>
  );
}
