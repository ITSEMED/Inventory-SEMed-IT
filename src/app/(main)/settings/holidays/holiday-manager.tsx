"use client";

import * as React from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn } from "@/lib/utils";
import { addHoliday, copyHolidaysFromYear, removeHoliday, saveBusinessHours } from "@/lib/actions/holidays";

type Holiday = { id: number; date: string; name: string };

const DAY_LABELS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function thDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${TH_MONTHS[m - 1]} ${y + 543}`;
}

export function HolidayManager({
  part,
  thisYear,
  workdays,
  start,
  end,
  breakStart,
  breakEnd,
  holidays,
}: {
  /** `hours` = เวลาทำการ (แท็บ SLA & เวลาทำการ) · `holidays` = รายการวันหยุด (แท็บวันหยุด) */
  part: "hours" | "holidays";
  thisYear: number;
  workdays: number[];
  start: string;
  end: string;
  /** ช่วงพักเที่ยง — "" = ไม่มีช่วงพัก */
  breakStart: string;
  breakEnd: string;
  holidays: Holiday[];
}) {
  const { confirm, dialog } = useConfirm();
  const [days, setDays] = React.useState<number[]>(workdays);
  const [from, setFrom] = React.useState(start);
  const [to, setTo] = React.useState(end);
  const [hasBreak, setHasBreak] = React.useState(breakStart !== "" && breakEnd !== "");
  const [breakFrom, setBreakFrom] = React.useState(breakStart || "12:00");
  const [breakTo, setBreakTo] = React.useState(breakEnd || "13:00");
  const [hoursMsg, setHoursMsg] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const [newDate, setNewDate] = React.useState("");
  const [newName, setNewName] = React.useState("");
  const [addMsg, setAddMsg] = React.useState("");
  const [adding, setAdding] = React.useState(false);

  const years = [...new Set(holidays.map((h) => Number(h.date.slice(0, 4))))].sort((a, b) => b - a);
  const grouped = years.map((y) => ({ year: y, items: holidays.filter((h) => h.date.startsWith(String(y))) }));
  const hasThisYear = years.includes(thisYear);

  return (
    <>
      {dialog}
      {part === "hours" && (
      <SectionCard title="เวลาทำการ">
        <div className="space-y-3">
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-muted-foreground">วันทำงาน</legend>
            <div className="flex flex-wrap gap-2">
              {DAY_LABELS.map((label, i) => {
                const on = days.includes(i);
                return (
                  // neb-pill กับ neb-pill-active เป็น "ตัวเลือกแทนกัน" ไม่ใช่ซ้อนกัน (ดูการใช้ที่
                  // kanban-board/logs-view) — ใส่พร้อมกันแล้วชิปที่ปิดอยู่จะดูเหมือนเปิดทั้งแถว
                  <label
                    key={i}
                    className={cn(
                      "cursor-pointer select-none rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all",
                      on ? "neb-pill-active" : "neb-pill"
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      onChange={() =>
                        setDays((d) => (d.includes(i) ? d.filter((x) => x !== i) : [...d, i].sort()))
                      }
                    />
                    {label}
                    <span className="sr-only">{on ? " (เป็นวันทำงาน)" : " (ไม่ใช่วันทำงาน)"}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-3">
            <Field label="เปิดทำการ" className="max-w-[10rem]">
              <Input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="ปิดทำการ" className="max-w-[10rem]">
              <Input type="time" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>

          <div className="space-y-2 rounded-lg border border-border p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={hasBreak}
                onChange={(e) => setHasBreak(e.target.checked)}
                className="h-4 w-4"
              />
              หักช่วงพักออกจากนาฬิกา SLA/KPI (เช่น พักเที่ยง)
            </label>
            {hasBreak && (
              <div className="flex flex-wrap gap-3 pl-6">
                <Field label="เริ่มพัก" className="max-w-[10rem]">
                  <Input type="time" value={breakFrom} onChange={(e) => setBreakFrom(e.target.value)} />
                </Field>
                <Field label="เลิกพัก" className="max-w-[10rem]">
                  <Input type="time" value={breakTo} onChange={(e) => setBreakTo(e.target.value)} />
                </Field>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={saving}
              onClick={async () => {
                setSaving(true);
                setHoursMsg("");
                const res = await saveBusinessHours({
                  workdays: days,
                  start: from,
                  end: to,
                  breakStart: hasBreak ? breakFrom : "",
                  breakEnd: hasBreak ? breakTo : "",
                });
                setSaving(false);
                if (res.success) { toast.success("บันทึกเวลาทำการแล้ว — มีผลกับแถบ SLA และ KPI ทันที"); setHoursMsg(""); }
                else setHoursMsg(res.error ?? "บันทึกไม่สำเร็จ");
              }}
            >
              บันทึกเวลาทำการ
            </Button>
            {hoursMsg && <span role="alert" className="text-xs text-destructive">{hoursMsg}</span>}
          </div>
        </div>
      </SectionCard>
      )}

      {part === "holidays" && (
      <SectionCard
        title="วันหยุดองค์กร"
        actions={
          !hasThisYear && years.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                const res = await copyHolidaysFromYear({ fromYear: years[0], toYear: thisYear });
                if (!res.success) setAddMsg(res.error ?? "คัดลอกไม่สำเร็จ");
              }}
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              คัดลอกจากปี {years[0] + 543}
            </Button>
          ) : null
        }
      >
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setAdding(true);
            setAddMsg("");
            const res = await addHoliday({ date: newDate, name: newName });
            setAdding(false);
            if (res.success) {
              setNewDate("");
              setNewName("");
            } else setAddMsg(res.error ?? "บันทึกไม่สำเร็จ");
          }}
        >
          <Field label="วันที่" className="max-w-[12rem]">
            <Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} required />
          </Field>
          <Field label="ชื่อวันหยุด" className="min-w-[14rem] flex-1">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="เช่น วันสงกรานต์ (ชดเชย)"
              required
            />
          </Field>
          <Button type="submit" variant="primary" size="sm" disabled={adding}>
            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            {adding ? "กำลังเพิ่ม…" : "เพิ่มวันหยุด"}
          </Button>
        </form>
        {addMsg && <p className="mt-2 text-xs text-destructive">{addMsg}</p>}

        {holidays.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              title="ยังไม่ได้ตั้งวันหยุด"
              description="ระบบจะนับแค่การข้ามวันหยุดประจำสัปดาห์ไปก่อน จนกว่าจะกรอกวันหยุดของปีนี้"
            />
          </div>
        ) : (
          <div className="mt-3 space-y-4">
            {grouped.map((g) => (
              <div key={g.year}>
                <h3 className="section-title mb-1.5">
                  ปี {g.year + 543}{" "}
                  <span className="text-xs font-normal text-muted-foreground">({g.items.length} วัน)</span>
                </h3>
                <ul className="divide-y divide-border">
                  {g.items.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="min-w-0 truncate text-sm">
                        <span className="tabular-nums text-muted-foreground">{thDate(h.date)}</span>{" "}
                        <span className="font-medium">{h.name}</span>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`ลบวันหยุด ${h.name} (${thDate(h.date)})`}
                        onClick={async () => {
                          const ok = await confirm({
                            title: "ลบวันหยุดนี้?",
                            description: `${thDate(h.date)} — ${h.name} · การลบมีผลกับเส้นตาย SLA ของคำร้องที่คาบเกี่ยววันนี้ด้วย`,
                            confirmLabel: "ลบ",
                            tone: "destructive",
                          });
                          if (!ok) return;
                          await removeHoliday(h.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
      )}
    </>
  );
}
