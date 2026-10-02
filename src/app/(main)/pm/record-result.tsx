"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardCheck, Loader2, Bot } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { updatePmChecklistItem, savePmProgress, completePmSchedule } from "@/lib/actions/pm";
import type { PmScheduleRow } from "./pm-dashboard";

export function RecordResult({
  schedules,
  preselected,
  onDoneSelect,
}: {
  schedules: PmScheduleRow[];
  preselected: PmScheduleRow | null;
  onDoneSelect?: () => void;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<"ผ่าน" | "ไม่ผ่าน">("ผ่าน");
  const [checkedMap, setCheckedMap] = useState<Record<number, boolean>>({});
  const [expanded, setExpanded] = useState(false);
  const [pending, startTransition] = useTransition();

  const selected = schedules.find((s) => s.id === selectedId) ?? null;
  // ปิดงานเป็น "ผ่าน" ต้องติ๊กครบทุกรายการก่อน (เซิร์ฟเวอร์บังคับอยู่แล้ว — เช็คฝั่งนี้ด้วยกันกดแล้วเจอ error ย้อนกลับ)
  const allChecked = selected ? selected.checklistItems.every((c) => checkedMap[c.id] ?? c.checked) : true;
  const blockedByChecklist = result === "ผ่าน" && !allChecked;

  useEffect(() => {
    if (preselected) {
      setSelectedId(preselected.id);
      setNotes(preselected.notes ?? "");
      setResult("ผ่าน");
      setCheckedMap(Object.fromEntries(preselected.checklistItems.map((c) => [c.id, c.checked])));
      setExpanded(true);
    }
  }, [preselected]);

  useEffect(() => {
    if (selected) {
      setNotes(selected.notes ?? "");
      setResult("ผ่าน");
      setCheckedMap(Object.fromEntries(selected.checklistItems.map((c) => [c.id, c.checked])));
    }
  }, [selected?.id]);

  function toggleItem(itemId: number, checked: boolean) {
    setCheckedMap((m) => ({ ...m, [itemId]: checked }));
    startTransition(async () => {
      const r = await updatePmChecklistItem(itemId, checked);
      if (!r.success) toast.error(r.error ?? "บันทึกไม่สำเร็จ");
      else router.refresh();
    });
  }

  function handleSaveProgress() {
    if (!selected) return;
    startTransition(async () => {
      const r = await savePmProgress(selected.id, notes);
      if (r.success) {
        toast.success("บันทึกความคืบหน้าแล้ว");
        router.refresh();
      } else {
        toast.error(r.error ?? "บันทึกไม่สำเร็จ");
      }
    });
  }

  function handleComplete() {
    if (!selected) return;
    startTransition(async () => {
      // ผลรวมคำนวณฝั่ง server จากผลรายข้อ (ADR 0024) — เลือก "ไม่ผ่าน" ในหน้าจอเดิม = ปิดทั้งที่ตรวจไม่ครบ
      const r = await completePmSchedule(selected.id, notes, result === "ไม่ผ่าน" ? { incompleteReason: notes.trim() || "ปิดงานก่อนตรวจครบ" } : undefined);
      if (r.success) {
        if (r.overall === "ไม่ผ่าน") {
          toast.warning(`ปิดงาน PM แล้ว — พบปัญหาที่ ${selected.deviceName} ลองเปิดใบซ่อมให้เครื่องนี้ต่อได้ที่หน้าอุปกรณ์`, { duration: 6000 });
        } else {
          toast.success("ปิดงาน PM เรียบร้อย");
        }
        setSelectedId(null);
        setExpanded(false);
        onDoneSelect?.();
        router.refresh();
      } else {
        toast.error(r.error ?? "ปิดงานไม่สำเร็จ");
      }
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2">
        <CardTitle className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
          <ClipboardCheck className="h-4 w-4 text-primary" /> บันทึกผลการบำรุงรักษา
          {/* บอกก่อนกางว่าแผงนี้ทำอะไรและมีงานรออยู่เท่าไร (P4) — เดิมต้องกดขยายถึงจะรู้ */}
          <span className="basis-full text-xs font-normal text-muted-foreground sm:basis-auto">
            {schedules.length > 0 ? `${schedules.length} งานรอบันทึกผล — ปิดงานเป็น ผ่าน/ไม่ผ่าน พร้อมเช็คลิสต์` : "ไม่มีงานรอบันทึกผล"}
          </span>
        </CardTitle>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="min-h-11 px-2 text-xs text-muted-foreground hover:text-foreground sm:min-h-0 sm:px-0"
        >
          {expanded ? "ย่อ" : "ขยาย"}
        </button>
      </CardHeader>

      {expanded && (
        <CardContent className="space-y-4 p-4 pt-2">
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">เลือกงาน PM ที่ค้างอยู่</label>
            <Select
              value={selectedId ?? ""}
              onChange={(e) => setSelectedId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">-- เลือกงาน PM --</option>
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.pmNo} - {s.deviceName} (กำหนด: {formatDate(s.dueDate)})
                </option>
              ))}
            </Select>
          </div>

          {selected && (
            <>
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs">
                <p>
                  <span className="text-muted-foreground">รายละเอียด: </span>
                  {selected.deviceName}
                </p>
                <p>
                  <span className="text-muted-foreground">สถานที่: </span>
                  {selected.location ?? "-"}
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">รายการตรวจสอบ</p>
                {selected.checklistItems.length === 0 && (
                  <p className="text-xs text-muted-foreground">ไม่มีรายการงานสำหรับแผนนี้</p>
                )}
                {selected.checklistItems.map((item) => (
                  <label key={item.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <input
                      type="checkbox"
                      checked={checkedMap[item.id] ?? item.checked}
                      onChange={(e) => toggleItem(item.id, e.target.checked)}
                      className="h-4 w-4 rounded border-border accent-primary"
                    />
                    <span className={checkedMap[item.id] ? "text-muted-foreground line-through" : "text-foreground"}>
                      {item.label}
                    </span>
                    {/* ระบบติ๊กให้จากข้อมูล Agent (ยังไม่มีคนแตะ) - หายไปทันทีที่ช่างติ๊ก/ยกเลิกเอง
                        (manualOverride=true) ดู docs/adr/0009-pm-checklist-agent-autocheck.md */}
                    {item.ruleKey && !item.manualOverride && (
                      <Badge variant="outline" className="gap-1 text-2xs font-normal text-muted-foreground">
                        <Bot className="h-3 w-3 shrink-0" aria-hidden /> ระบบติ๊กให้อัตโนมัติ
                      </Badge>
                    )}
                  </label>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs text-muted-foreground">ผลการตรวจ (บันทึกลงประวัติตรวจประจำปี)</label>
                <Select value={result} onChange={(e) => setResult(e.target.value as "ผ่าน" | "ไม่ผ่าน")}>
                  <option value="ผ่าน">ผ่าน</option>
                  <option value="ไม่ผ่าน">ไม่ผ่าน — พบปัญหา</option>
                </Select>
              </div>

              <div>
                <label className="mb-1 block text-xs text-muted-foreground">บันทึกรายละเอียด/อะไหล่ที่ใช้</label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="รายละเอียดการดำเนินงาน อะไหล่ที่เปลี่ยน ฯลฯ" />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled={pending} onClick={handleSaveProgress}>
                  {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึกความคืบหน้า
                </Button>
                <Button
                  size="sm"
                  disabled={pending || blockedByChecklist}
                  title={blockedByChecklist ? 'ติ๊กเช็คลิสต์ให้ครบทุกรายการก่อนปิดงานเป็น "ผ่าน"' : undefined}
                  onClick={handleComplete}
                  className="bg-primary text-primary-foreground hover:bg-primary/90 hover:brightness-100"
                >
                  {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} ปิดงาน PM (เสร็จสิ้น)
                </Button>
              </div>
              {blockedByChecklist && (
                <p className="text-2xs text-muted-foreground">
                  ติ๊กเช็คลิสต์ให้ครบทุกรายการก่อน หรือเปลี่ยน &quot;ผลการตรวจ&quot; เป็น &quot;ไม่ผ่าน&quot; ถ้าต้องหยุดตรวจกลางคัน
                </p>
              )}
            </>
          )}

          {!selected && schedules.length === 0 && (
            <p className="text-xs text-muted-foreground">ไม่มีงาน PM ที่ค้างอยู่ในขณะนี้</p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
