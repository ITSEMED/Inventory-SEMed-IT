"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { DoorOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { setAssetRoom } from "@/lib/actions/asset-room";
import type { RoomOption } from "@/lib/actions/asset-room";

const UNSET_LABEL = "— ไม่ระบุห้อง —";

/**
 * เลือกห้องที่ติดตั้งของอุปกรณ์ตัวนี้ — ใช้แก้รายตัวหลังกรอกทีเดียวทั้งแผนกไปแล้ว
 * แยกจากฟอร์มแก้ไขหลักโดยตั้งใจ (แบบเดียวกับ <LoanableToggle>) เพราะเป็นค่าที่มัก
 * แก้ตอนเดินตรวจเจอว่าเครื่องย้ายที่ ไม่ใช่ตอนแก้สเปคเครื่อง
 *
 * ไม่มี <Card> ห่อของตัวเอง — เรียกใช้ในการ์ด "ห้อง & ยืม-คืน" ที่หน้าเรียกรวมกับ
 * <LoanableToggle> (2569-08-28 — เดิมทั้งสองเป็นการ์ดเต็มความกว้างแยกกันสำหรับแค่คอนโทรลเดียว)
 */
export function RoomSelector({ assetId, currentRoomId, currentRoomLabel, rooms }: {
  assetId: number;
  currentRoomId: number | null;
  currentRoomLabel: string | null;
  rooms: RoomOption[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);

  // เปลี่ยนจาก native <select> เป็น Combobox ค้นหาได้ — ตั้งแต่ 2569-08-25 เลิกกรองห้องตามอาคารแล้ว
  // (ดูคอมเมนต์ที่ page.tsx ตรง roomOptions) รายการเลยยาวขึ้นมาก (รวมทุกอาคารของสาขา HOSPITAL)
  // เลื่อนหาในลิสต์แบนยาวๆ ด้วย native select ไม่ไหวแล้ว
  //
  // label อาจซ้ำกันได้ในทางทฤษฎี (สองห้องที่ "(ไม่ตั้งชื่อ)" บนชั้นเดียวกัน) — ต่อท้าย id เมื่อจำเป็น
  // เท่านั้น กัน Combobox (dedupe ด้วย label string ล้วน) ไปจับคู่ผิดห้องแบบเงียบๆ
  const { options, idByLabel, labelById } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rooms) counts.set(r.label, (counts.get(r.label) ?? 0) + 1);
    const displayLabel = (r: RoomOption) => ((counts.get(r.label) ?? 0) > 1 ? `${r.label} (#${r.id})` : r.label);
    const idByLabel = new Map(rooms.map((r) => [displayLabel(r), r.id]));
    const labelById = new Map(rooms.map((r) => [r.id, displayLabel(r)]));
    return { options: [UNSET_LABEL, ...rooms.map(displayLabel)], idByLabel, labelById };
  }, [rooms]);

  const [value, setValue] = useState(currentRoomId != null ? (labelById.get(currentRoomId) ?? UNSET_LABEL) : UNSET_LABEL);

  function save() {
    const roomId = value === UNSET_LABEL ? null : idByLabel.get(value) ?? null;
    start(async () => {
      const res = await setAssetRoom(assetId, roomId);
      if (res.success) { toast.success("บันทึกห้องแล้ว"); setEditing(false); router.refresh(); }
      else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted">
          <DoorOpen className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-semibold text-foreground">ห้องที่ติดตั้ง</p>
          <p className="mt-0.5 text-2xs text-muted-foreground">
            {currentRoomId != null && currentRoomLabel ? (
              <Link href={`/rooms/${currentRoomId}`} className="text-primary hover:underline">{currentRoomLabel}</Link>
            ) : (
              "ยังไม่ระบุห้อง"
            )}
          </p>
        </div>
      </div>

      {editing ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[16rem]">
            <Combobox value={value} onChange={setValue} options={options} allowCreate={false} placeholder="ค้นหาห้อง..." />
          </div>
          <Button size="sm" onClick={save} disabled={pending} className="gap-1.5">
            {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึก
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setValue(currentRoomId != null ? (labelById.get(currentRoomId) ?? UNSET_LABEL) : UNSET_LABEL); }} disabled={pending}>
            ยกเลิก
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={rooms.length === 0}>
          {rooms.length === 0 ? "ยังไม่มีห้องในแผนผัง" : "เปลี่ยนห้อง"}
        </Button>
      )}
    </div>
  );
}
