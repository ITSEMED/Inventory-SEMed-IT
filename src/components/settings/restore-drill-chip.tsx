"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldAlert, CalendarClock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { setNextRestoreDrillDue } from "@/lib/actions/backup";
import { cn, TH_TIME_ZONE } from "@/lib/utils";

const DAY_MS = 24 * 60 * 60 * 1000;

/** เตือนซ้อมกู้คืน (restore drill) รายไตรมาส — เขียว/เหลือง/แดงตามวันครบกำหนด แก้วันที่ได้ */
export function RestoreDrillChip({ dueDate }: { dueDate: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(dueDate ?? "");

  const daysLeft = dueDate ? Math.round((new Date(dueDate).getTime() - Date.now()) / DAY_MS) : null;
  const status = daysLeft == null ? "unset" : daysLeft < 0 ? "overdue" : daysLeft <= 14 ? "soon" : "ok";
  const STYLE: Record<string, string> = {
    unset: "border-border text-muted-foreground",
    ok: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    soon: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    overdue: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  };
  const LABEL: Record<string, string> = {
    unset: "ยังไม่ได้ตั้งกำหนดซ้อมกู้คืน",
    ok: `ซ้อมกู้คืนครั้งถัดไปอีก ${daysLeft} วัน`,
    soon: `ใกล้ถึงกำหนดซ้อมกู้คืน (${daysLeft} วัน)`,
    overdue: `เลยกำหนดซ้อมกู้คืนมาแล้ว ${Math.abs(daysLeft ?? 0)} วัน`,
  };

  function save() {
    start(async () => {
      const r = await setNextRestoreDrillDue(date);
      if (r.success) { toast.success("บันทึกกำหนดซ้อมกู้คืนแล้ว"); setEditing(false); router.refresh(); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted">
            <ShieldAlert className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold text-foreground">ซ้อมกู้คืนข้อมูล (Restore Drill)</p>
            <span className={cn("mt-0.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium", STYLE[status])}>
              <CalendarClock className="h-3 w-3" aria-hidden="true" /> {LABEL[status]}
              {dueDate && ` · ${new Date(dueDate).toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "numeric", timeZone: TH_TIME_ZONE })}`}
            </span>
          </div>
        </div>
        {/* DatePicker (w-full ตามค่าเริ่มต้น) + ปุ่ม 2 อันแถวเดียวไม่มี wrap — ล้นขอบจอ 320px ได้
            (แพตเทิร์นเดียวกับที่เจอจริงใน report-toolbar/movements/logs) */}
        {editing ? (
          <div className="flex flex-wrap items-center gap-2">
            <DatePicker value={date} onChange={setDate} />
            <Button size="sm" loading={pending} onClick={save}>บันทึก</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={pending}>ยกเลิก</Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>ตั้งกำหนดใหม่</Button>
        )}
      </div>
    </Card>
  );
}
