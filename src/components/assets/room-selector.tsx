"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { DoorOpen, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { setAssetRoom } from "@/lib/actions/asset-room";
import type { RoomOption } from "@/lib/actions/asset-room";

/**
 * เลือกห้องที่ติดตั้งของอุปกรณ์ตัวนี้ — ใช้แก้รายตัวหลังกรอกทีเดียวทั้งแผนกไปแล้ว
 * แยกจากฟอร์มแก้ไขหลักโดยตั้งใจ (แบบเดียวกับ <LoanableToggle>) เพราะเป็นค่าที่มัก
 * แก้ตอนเดินตรวจเจอว่าเครื่องย้ายที่ ไม่ใช่ตอนแก้สเปคเครื่อง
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
  const [value, setValue] = useState(currentRoomId != null ? String(currentRoomId) : "");

  function save() {
    start(async () => {
      const res = await setAssetRoom(assetId, value ? Number(value) : null);
      if (res.success) { toast.success("บันทึกห้องแล้ว"); setEditing(false); router.refresh(); }
      else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <Card className="p-4">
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
            <Select value={value} onChange={(e) => setValue(e.target.value)} className="min-w-[16rem]">
              <option value="">- ไม่ระบุห้อง -</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
            <Button size="sm" onClick={save} disabled={pending} className="gap-1.5">
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึก
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setValue(currentRoomId != null ? String(currentRoomId) : ""); }} disabled={pending}>
              ยกเลิก
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={rooms.length === 0}>
            {rooms.length === 0 ? "ยังไม่มีห้องในแผนผัง" : "เปลี่ยนห้อง"}
          </Button>
        )}
      </div>
    </Card>
  );
}
