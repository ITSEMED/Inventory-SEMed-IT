"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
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

  // เปลี่ยนจาก native <Select> เป็น Combobox ค้นหาได้ — ตั้งแต่ 2569-08-25 เลิกกรองห้องตามอาคารแล้ว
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

  const reset = () => { setEditing(false); setValue(currentRoomId != null ? (labelById.get(currentRoomId) ?? UNSET_LABEL) : UNSET_LABEL); };

  // ธีม nx — เป็นค่าของแถว "ห้องในผังชั้น" ในการ์ดที่ตั้ง (หน้ารายละเอียดอุปกรณ์เป็นที่เดียวที่ใช้)
  if (editing) {
    return (
      <div className="nxai-roomed">
        <Combobox value={value} onChange={setValue} options={options} allowCreate={false} placeholder="ค้นหาห้อง..." aria-label="ห้องในผังชั้น" />
        <span className="nxai-row">
          <button type="button" className="nxai-btn sm pri" onClick={save} disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />}บันทึก
          </button>
          <button type="button" className="nxai-btn sm" onClick={reset} disabled={pending}>ยกเลิก</button>
        </span>
      </div>
    );
  }
  return (
    <>
      {currentRoomId != null && currentRoomLabel
        ? <Link className="nxai-add" href={`/rooms/${currentRoomId}`}>{currentRoomLabel}</Link>
        : <span className="nxai-dim">ยังไม่ผูกห้อง</span>}
      {rooms.length === 0
        ? <small>ยังไม่มีห้องในแผนผัง</small>
        : <button type="button" className="nxai-btn sm" onClick={() => setEditing(true)}>{currentRoomId != null ? "เปลี่ยนห้อง" : "เลือกห้อง"}</button>}
    </>
  );
}
