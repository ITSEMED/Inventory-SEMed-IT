"use client";

import { useState } from "react";
import { Database, HardDrive, ShieldAlert } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { FS_OVERHEAD, tbToTib } from "@/lib/storage-calc/raid";
import { DEFAULT_BACKUP_INPUT, calcBackup, recommendDrives, type BackupInput, type BackupStrategy } from "@/lib/storage-calc/backup";

const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1).replace(/\.0$/, "") : n.toFixed(2).replace(/0$/, "").replace(/\.$/, ""));

/** ค่าในฟอร์มเก็บเป็นข้อความ — พิมพ์ลบจนว่างได้โดยไม่เด้งเป็น 0 แล้วค่อยแปลงตอนคำนวณ */
type Draft = Record<Exclude<keyof BackupInput, "strategy">, string> & { strategy: BackupStrategy };

const toDraft = (i: BackupInput): Draft => ({
  sourceTb: String(i.sourceTb),
  dailyChangePct: String(i.dailyChangePct),
  annualGrowthPct: String(i.annualGrowthPct),
  planYears: String(i.planYears),
  strategy: i.strategy,
  dailyKeep: String(i.dailyKeep),
  weeklyFulls: String(i.weeklyFulls),
  monthlyFulls: String(i.monthlyFulls),
  yearlyFulls: String(i.yearlyFulls),
  compressionPct: String(i.compressionPct),
  dedupeRatio: String(i.dedupeRatio),
  workspacePct: String(i.workspacePct),
});

const num = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

function fromDraft(d: Draft): BackupInput {
  return {
    sourceTb: num(d.sourceTb),
    dailyChangePct: num(d.dailyChangePct),
    annualGrowthPct: num(d.annualGrowthPct),
    planYears: num(d.planYears),
    strategy: d.strategy,
    dailyKeep: Math.floor(num(d.dailyKeep)),
    weeklyFulls: Math.floor(num(d.weeklyFulls)),
    monthlyFulls: Math.floor(num(d.monthlyFulls)),
    yearlyFulls: Math.floor(num(d.yearlyFulls)),
    compressionPct: num(d.compressionPct),
    dedupeRatio: num(d.dedupeRatio),
    workspacePct: num(d.workspacePct),
  };
}

export function BackupCalculatorClient() {
  const [d, setD] = useState<Draft>(() => toDraft(DEFAULT_BACKUP_INPUT));
  const [parity, setParity] = useState<"1" | "2">("2");
  const [fsKey, setFsKey] = useState("xfs");

  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD((prev) => ({ ...prev, [k]: e.target.value }));
  const result = calcBackup(fromDraft(d));
  const fs = FS_OVERHEAD.find((f) => f.key === fsKey) ?? FS_OVERHEAD[0];
  const recs = result.ok ? recommendDrives(result.requiredTb, Number(parity) as 1 | 2, fs.pct) : [];
  const gfs = d.strategy === "gfs";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <SectionCard title="ข้อมูลต้นทาง" icon={<Database className="h-4 w-4" />}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <NumField label="ขนาดข้อมูล (TB)" value={d.sourceTb} onChange={set("sourceTb")} step="0.1" />
            <NumField label="เปลี่ยนแปลงต่อวัน (%)" value={d.dailyChangePct} onChange={set("dailyChangePct")} step="0.1" />
            <NumField label="ข้อมูลโตต่อปี (%)" value={d.annualGrowthPct} onChange={set("annualGrowthPct")} step="1" />
            <NumField label="วางแผนล่วงหน้า (ปี)" value={d.planYears} onChange={set("planYears")} step="1" />
          </div>
        </SectionCard>

        <SectionCard title="วิธี backup และการเก็บย้อนหลัง">
          <div className="flex flex-wrap gap-2" role="group" aria-label="วิธี backup">
            {([["gfs", "GFS (full + incremental)"], ["forever", "Forever-incremental"]] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={d.strategy === k}
                onClick={() => setD((prev) => ({ ...prev, strategy: k }))}
                className={cn("min-h-11 rounded-full border px-3 py-1 text-xs sm:min-h-0", d.strategy === k ? "neb-pill-active" : "neb-pill")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <NumField label="เก็บ incremental รายวัน (วัน)" value={d.dailyKeep} onChange={set("dailyKeep")} step="1" />
            {gfs && (
              <>
                <NumField label="full รายสัปดาห์ (ชุด)" value={d.weeklyFulls} onChange={set("weeklyFulls")} step="1" />
                <NumField label="full รายเดือน (ชุด)" value={d.monthlyFulls} onChange={set("monthlyFulls")} step="1" />
                <NumField label="full รายปี (ชุด)" value={d.yearlyFulls} onChange={set("yearlyFulls")} step="1" />
              </>
            )}
          </div>
        </SectionCard>

        <SectionCard title="การลดขนาดและพื้นที่ทำงาน">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <NumField label="ประหยัดจากการบีบอัด (%)" value={d.compressionPct} onChange={set("compressionPct")} step="1" />
            <NumField label="อัตรา dedupe (เท่า)" value={d.dedupeRatio} onChange={set("dedupeRatio")} step="0.1" />
            <NumField label="พื้นที่ทำงาน (%)" value={d.workspacePct} onChange={set("workspacePct")} step="1" hint="เผื่อ merge/ซ่อมข้อมูล" />
          </div>
        </SectionCard>
      </div>

      <div className="min-w-0 space-y-4">
        {result.ok ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <StatTile label="ที่เก็บต้องมีพื้นที่ใช้ได้" value={`${fmt(result.requiredTb)} TB`} sub={`≈ ${fmt(tbToTib(result.requiredTb))} TiB`} icon={HardDrive} accent={STAT_TILE_ACCENTS.primary} />
              <StatTile label="ข้อมูลต้นทางหลังโต" value={`${fmt(result.projectedSourceTb)} TB`} sub={`ใน ${num(d.planYears)} ปี`} icon={Database} accent={STAT_TILE_ACCENTS.violet} />
            </div>

            <SectionCard title="ประกอบด้วยอะไรบ้าง">
              <ul className="space-y-1.5 text-sm">
                <Row label={`full ${result.fullCount} ชุด × ${fmt(result.fullTb)} TB`} value={result.fullsTb} />
                <Row label={`incremental ${result.incrementalCount} วัน × ${fmt(result.incrementalTb)} TB`} value={result.incrementalsTb} />
                <Row label="พื้นที่ทำงาน" value={result.workspaceTb} />
                <li className="flex items-center justify-between gap-3 border-t border-border pt-1.5 font-semibold">
                  <span>รวม</span>
                  <span className="tabular-nums">{fmt(result.requiredTb)} TB</span>
                </li>
              </ul>
            </SectionCard>

            <SectionCard title="ควรใช้ดิสก์ลูกละเท่าไหร่">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* ข้อความตัวเลือกต้องสั้น: Select ที่ข้อความยาวกว่าคอลัมน์จะดันกล่องล้นไปทับช่องข้าง ๆ (คำแนะนำไปอยู่ใน hint) */}
                <Field label="การป้องกัน" hint="ที่เก็บ backup แนะนำทนพัง 2 ลูก">
                  <Select value={parity} onChange={(e) => setParity(e.target.value as "1" | "2")}>
                    <option value="1">ทนพัง 1 ลูก</option>
                    <option value="2">ทนพัง 2 ลูก</option>
                  </Select>
                </Field>
                <Field label="หักพื้นที่ filesystem (ประมาณ)">
                  <Select value={fsKey} onChange={(e) => setFsKey(e.target.value)}>
                    {FS_OVERHEAD.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {recs.map((r) => (
                  <li key={r.bays} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="text-muted-foreground">ตัวเครื่อง {r.bays} ช่อง</span>
                    {r.driveTb != null ? (
                      <span className="text-right tabular-nums">
                        <span className="font-semibold text-foreground">ลูกละ {r.driveTb} TB</span>
                        <span className="text-muted-foreground"> · ใช้ได้ {fmt(r.usableTb!)} TB</span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">ไม่พอ (ต้องเพิ่มช่องหรือแบ่งหลายเครื่อง)</span>
                    )}
                  </li>
                ))}
              </ul>
            </SectionCard>
          </>
        ) : (
          <SectionCard title="ผลการคำนวณ">
            <p role="alert" className="text-sm text-destructive">{result.error}</p>
          </SectionCard>
        )}
        <div className="flex items-start gap-2 rounded-xl border border-warm/40 bg-warm/10 p-3 text-xs text-warm">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p className="min-w-0">
            ควรมี backup อย่างน้อย 3 ชุด บนสื่อ 2 ชนิด และ 1 ชุดอยู่นอกสถานที่หรือแก้ไขไม่ได้ (กฎ 3-2-1) · ตัวเลขเป็นค่าประมาณ ซอฟต์แวร์ backup แต่ละตัวคำนวณต่างกัน
          </p>
        </div>
      </div>
    </div>
  );
}

function NumField({ label, value, onChange, step, hint }: { label: string; value: string; onChange: (e: { target: { value: string } }) => void; step: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <Input type="number" inputMode="decimal" min="0" step={step} value={value} onChange={onChange} className="tabular-nums" />
    </Field>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="min-w-0 text-muted-foreground">{label}</span>
      <span className="shrink-0 font-semibold tabular-nums text-foreground">{fmt(value)} TB</span>
    </li>
  );
}
