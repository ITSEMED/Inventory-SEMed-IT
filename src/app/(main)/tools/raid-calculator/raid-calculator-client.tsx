"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, HardDrive, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import { BayPanel, type Bay } from "@/components/storage/bay-panel";
import { SectionCard } from "@/components/ui/section-card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FS_OVERHEAD, RAID_LEVELS, calcRaid, survives, tbToTib, type RaidLevel } from "@/lib/storage-calc/raid";
import { BAY_OPTIONS, DRIVE_SIZES_TB } from "@/lib/storage-calc/backup";
import { formatLabelTb } from "@/lib/format-capacity";

type Mode = "edit" | "simulate";

const EMPTY = "";
const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1).replace(/\.0$/, ""));

export function RaidCalculatorClient() {
  const [bayCount, setBayCount] = useState(8);
  // ขนาดดิสก์ (TB ตามฉลาก) ต่อช่อง — null = ว่าง · เริ่มต้นใส่ 6 ลูก ×16TB เป็นตัวอย่างที่ใกล้เคียงการใช้งานจริง
  const [sizes, setSizes] = useState<(number | null)[]>(() => Array.from({ length: 24 }, (_, i) => (i < 6 ? 16 : null)));
  const [level, setLevel] = useState<RaidLevel>("raid6");
  const [fsKey, setFsKey] = useState("btrfs");
  const [mode, setMode] = useState<Mode>("edit");
  const [selected, setSelected] = useState<number | null>(null);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const [fillSize, setFillSize] = useState("16");

  const slots = sizes.slice(0, bayCount);
  const filledSlots = slots.map((s, i) => (s != null ? i + 1 : null)).filter((x): x is number => x != null);
  const diskSizes = filledSlots.map((slot) => slots[slot - 1] as number);

  const result = calcRaid(level, diskSizes);
  const fs = FS_OVERHEAD.find((f) => f.key === fsKey) ?? FS_OVERHEAD[0];
  const levelMeta = RAID_LEVELS.find((l) => l.key === level)!;

  const failedIdx = filledSlots.map((slot, i) => (failed.has(slot) ? i : -1)).filter((i) => i >= 0);
  const alive = survives(level, diskSizes.length, failedIdx);

  const bays: Bay[] = slots.map((s, i) => {
    const slot = i + 1;
    if (s == null) return { slot, disk: null };
    return { slot, disk: { sizeLabel: formatLabelTb(s), status: failed.has(slot) ? "fail" : "ok" } };
  });

  function changeBayCount(next: number) {
    setBayCount(next);
    setSelected((s) => (s != null && s > next ? null : s));
    setFailed((f) => new Set([...f].filter((x) => x <= next)));
  }

  function handleSelect(slot: number) {
    if (mode === "simulate") {
      if (slots[slot - 1] == null) return;
      setFailed((f) => {
        const n = new Set(f);
        if (n.has(slot)) n.delete(slot);
        else n.add(slot);
        return n;
      });
      return;
    }
    setSelected(slot);
  }

  function setSlotSize(slot: number, v: string) {
    setSizes((prev) => prev.map((x, i) => (i === slot - 1 ? (v === EMPTY ? null : Number(v)) : x)));
    setFailed((f) => {
      const n = new Set(f);
      n.delete(slot);
      return n;
    });
  }

  function fillAll() {
    const v = Number(fillSize);
    setSizes((prev) => prev.map((x, i) => (i < bayCount ? v : x)));
    setFailed(new Set());
  }

  function clearAll() {
    setSizes((prev) => prev.map((x, i) => (i < bayCount ? null : x)));
    setFailed(new Set());
    setSelected(null);
  }

  const usableAfterFs = result.ok ? result.usable * (1 - fs.pct) : 0;
  const pct = (x: number) => (result.ok && result.raw > 0 ? (x / result.raw) * 100 : 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <SectionCard title="ตัวเครื่องและดิสก์" icon={<HardDrive className="h-4 w-4" />}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="จำนวนช่องของตัวเครื่อง">
              <Select value={String(bayCount)} onChange={(e) => changeBayCount(Number(e.target.value))}>
                {BAY_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n} ช่อง
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="ใส่ดิสก์ขนาดเดียวกันทุกช่อง">
              <div className="flex gap-2">
                <Select value={fillSize} onChange={(e) => setFillSize(e.target.value)} className="min-w-0 flex-1">
                  {DRIVE_SIZES_TB.map((s) => (
                    <option key={s} value={s}>
                      {s} TB
                    </option>
                  ))}
                </Select>
                <Button type="button" variant="outline" onClick={fillAll}>
                  ใส่ทุกช่อง
                </Button>
              </div>
            </Field>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="โหมดของภาพเครื่อง">
            <button type="button" aria-pressed={mode === "edit"} onClick={() => setMode("edit")} className={cn("min-h-11 rounded-full border px-3 py-1 text-xs sm:min-h-0", mode === "edit" ? "neb-pill-active" : "neb-pill")}>
              จัดดิสก์
            </button>
            <button type="button" aria-pressed={mode === "simulate"} onClick={() => setMode("simulate")} className={cn("min-h-11 rounded-full border px-3 py-1 text-xs sm:min-h-0", mode === "simulate" ? "neb-pill-active" : "neb-pill")}>
              จำลองดิสก์พัง
            </button>
            <Button type="button" variant="ghost" size="sm" onClick={clearAll} aria-label="ถอดดิสก์ออกจากทุกช่อง">
              <Trash2 className="h-4 w-4" /> ถอดทั้งหมด
            </Button>
          </div>

          <BayPanel bays={bays} selectedSlot={mode === "edit" ? selected : null} onSelect={handleSelect} title="RAID Simulator" health={failed.size === 0 ? "ok" : alive ? "warn" : "fail"} />

          {mode === "edit" ? (
            selected != null ? (
              <Field label={`ช่อง ${selected}`}>
                <Select value={slots[selected - 1] == null ? EMPTY : String(slots[selected - 1])} onChange={(e) => setSlotSize(selected, e.target.value)}>
                  <option value={EMPTY}>ว่าง (ไม่ใส่ดิสก์)</option>
                  {DRIVE_SIZES_TB.map((s) => (
                    <option key={s} value={s}>
                      {s} TB
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <p className="text-xs text-muted-foreground">กดช่องในภาพเพื่อใส่หรือเปลี่ยนขนาดดิสก์</p>
            )
          ) : (
            <p className="text-xs text-muted-foreground">กดช่องที่มีดิสก์เพื่อสมมติว่าพัง กดซ้ำเพื่อคืนสภาพ — ดูผลที่ฝั่งขวา</p>
          )}
        </SectionCard>

        <SectionCard title="ชนิด RAID และ filesystem">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="ชนิด RAID" hint={levelMeta.hint}>
              <Select value={level} onChange={(e) => setLevel(e.target.value as RaidLevel)}>
                {RAID_LEVELS.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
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
        </SectionCard>
      </div>

      <div className="min-w-0 space-y-4">
        {result.ok ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <StatTile label="ใช้เก็บข้อมูลได้" value={`${fmt(usableAfterFs)} TB`} sub={`≈ ${fmt(tbToTib(usableAfterFs))} TiB ที่ DSM/Windows แสดง`} icon={HardDrive} accent={STAT_TILE_ACCENTS.primary} />
              <StatTile label="ดิสก์ทั้งหมด" value={`${fmt(result.raw)} TB`} sub={`${diskSizes.length} ลูก`} icon={HardDrive} accent={STAT_TILE_ACCENTS.violet} />
            </div>

            <SectionCard title="พื้นที่ไปไหนบ้าง">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-foreground/[0.06]" role="img" aria-label={`ใช้ได้ ${fmt(result.usable)} TB ป้องกัน ${fmt(result.protection)} TB ใช้ไม่ได้ ${fmt(result.wasted)} TB`}>
                <div className="h-full bg-primary" style={{ width: `${pct(result.usable)}%` }} />
                <div className="h-full bg-violet" style={{ width: `${pct(result.protection)}%` }} />
                <div className="h-full bg-muted-foreground/40" style={{ width: `${pct(result.wasted)}%` }} />
              </div>
              <ul className="space-y-1.5 text-sm">
                <LegendRow swatch="bg-primary" label="ใช้เก็บข้อมูลได้ (ก่อนหัก filesystem)" value={result.usable} />
                <LegendRow swatch="bg-violet" label="ใช้เป็นตัวป้องกัน (parity/สำเนา)" value={result.protection} />
                <LegendRow swatch="bg-muted-foreground/40" label="ใช้ไม่ได้ (ดิสก์ใหญ่กว่าลูกอื่น)" value={result.wasted} />
                {fs.pct > 0 && <LegendRow swatch="bg-warm" label={`หักสำหรับ filesystem ${(fs.pct * 100).toFixed(0)}%`} value={result.usable * fs.pct} />}
              </ul>
            </SectionCard>

            <SectionCard title="ทนดิสก์พังได้กี่ลูก" icon={result.tolerance.guaranteed > 0 ? <ShieldCheck className="h-4 w-4 text-primary" /> : <ShieldOff className="h-4 w-4 text-destructive" />}>
              {result.tolerance.guaranteed === 0 ? (
                <p className="text-sm text-destructive">ไม่มีการป้องกัน — ดิสก์ลูกเดียวพัง ข้อมูลหายตามที่ชนิด RAID นี้กำหนด</p>
              ) : (
                <p className="text-sm text-foreground">
                  รับประกัน <span className="font-semibold tabular-nums">{result.tolerance.guaranteed}</span> ลูก
                  {result.tolerance.max > result.tolerance.guaranteed && <> · สูงสุด <span className="font-semibold tabular-nums">{result.tolerance.max}</span> ลูก (ถ้าพังคนละคู่)</>}
                </p>
              )}
              <p className="text-xs text-muted-foreground">RAID ไม่ใช่ที่สำรองข้อมูล — ควรมี backup แยกอย่างน้อย 1 ชุดนอกเครื่องนี้ (กฎ 3-2-1)</p>
            </SectionCard>

            {failed.size > 0 && (
              <div
                role="status"
                className={cn("flex items-start gap-2 rounded-xl border p-3 text-sm", alive ? "border-warm/40 bg-warm/10 text-warm" : "border-destructive/40 bg-destructive/10 text-destructive")}
              >
                {alive ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <ShieldOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
                <p className="min-w-0">
                  {alive ? (
                    <>
                      <strong>ข้อมูลยังอยู่</strong> แต่อยู่ในสถานะ degraded (พัง {failed.size} ลูก) — ต้องเปลี่ยนดิสก์และรอ rebuild โดยไม่มีดิสก์พังเพิ่ม
                    </>
                  ) : (
                    <>
                      <strong>ข้อมูลหาย</strong> — ดิสก์พัง {failed.size} ลูก เกินกว่า {levelMeta.label} จะรับไหว ต้องกู้จาก backup
                    </>
                  )}
                </p>
              </div>
            )}
            {failed.size === 0 && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden /> ดิสก์ทุกลูกปกติ — เปิดโหมด &quot;จำลองดิสก์พัง&quot; แล้วกดช่องเพื่อลอง
              </p>
            )}
          </>
        ) : (
          <SectionCard title="ผลการคำนวณ">
            <p role="alert" className="text-sm text-destructive">{result.error}</p>
          </SectionCard>
        )}
        <p className="text-xs text-muted-foreground">ตัวเลขเป็นค่าประมาณ ความจุจริงขึ้นกับรุ่นเครื่อง ระบบไฟล์ และเวอร์ชันซอฟต์แวร์ของผู้ผลิต</p>
      </div>
    </div>
  );
}

function LegendRow({ swatch, label, value }: { swatch: string; label: string; value: number }) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2">
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-sm", swatch)} />
        <span className="min-w-0 text-muted-foreground">{label}</span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums text-foreground">{fmt(value)} TB</span>
    </li>
  );
}
