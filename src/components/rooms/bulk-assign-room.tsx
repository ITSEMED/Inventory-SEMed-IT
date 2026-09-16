"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Wand2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { bulkAssignRoomByDepartment } from "@/lib/actions/asset-room";
import type { RoomOption } from "@/lib/actions/asset-room";

type Option = { id: number; name: string };

/**
 * กรอกห้องให้อุปกรณ์ทั้งแผนกในครั้งเดียว — ของเดิมเกือบพันรายการกรอกทีละตัวไม่ไหว
 * ค่าเริ่มต้นคือ "เฉพาะที่ยังว่าง" จึงกดซ้ำได้โดยไม่ทับงานที่แก้รายตัวไปแล้ว
 */
export function BulkAssignRoom({ departments, sites, rooms }: {
  departments: Option[];
  sites: (Option & { code: string })[];
  rooms: RoomOption[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [departmentId, setDepartmentId] = useState("");
  const [siteId, setSiteId] = useState("");
  const [floorRoomId, setFloorRoomId] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const [errors, setErrors] = useState<{ department?: string; room?: string }>({});

  // เลือกอาคารแล้วให้เหลือเฉพาะห้องของอาคารนั้น — กันผูกห้อง "บัญชี" ข้ามอาคาร
  const visibleRooms = useMemo(
    () => (siteId ? rooms.filter((r) => r.siteId === Number(siteId)) : rooms),
    [rooms, siteId]
  );

  function submit() {
    const errs: { department?: string; room?: string } = {};
    if (!departmentId) errs.department = "เลือกแผนกก่อน";
    if (!floorRoomId) errs.room = "เลือกห้องก่อน";
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    start(async () => {
      const res = await bulkAssignRoomByDepartment({
        departmentId: Number(departmentId),
        siteId: siteId ? Number(siteId) : null,
        floorRoomId: Number(floorRoomId),
        onlyEmpty,
      });
      if (res.success) {
        toast.success(res.count ? `กำหนดห้องให้อุปกรณ์ ${res.count} รายการแล้ว` : "ไม่มีอุปกรณ์ที่เข้าเงื่อนไข (อาจกรอกห้องไว้หมดแล้ว)");
        router.refresh();
      } else {
        toast.error(res.error ?? "ไม่สำเร็จ");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Wand2 className="h-4.5 w-4.5 text-primary" /> กรอกห้องทีเดียวทั้งแผนก
        </CardTitle>
        <CardDescription>
          เลือกแผนก + อาคาร แล้วกำหนดห้องให้ทุกเครื่องของแผนกนั้นพร้อมกัน จากนั้นค่อยไล่แก้เฉพาะตัวที่ไม่ตรง
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="แผนก" required error={errors.department}>
            <Select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); if (errors.department) setErrors((p) => ({ ...p, department: undefined })); }}>
              <option value="">- เลือกแผนก -</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
          <Field label="อาคาร">
            <Select value={siteId} onChange={(e) => { setSiteId(e.target.value); setFloorRoomId(""); }}>
              <option value="">ทุกอาคาร</option>
              {sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
            </Select>
          </Field>
          <Field label="ห้องปลายทาง" required error={errors.room}>
            <Select value={floorRoomId} onChange={(e) => { setFloorRoomId(e.target.value); if (errors.room) setErrors((p) => ({ ...p, room: undefined })); }} disabled={visibleRooms.length === 0}>
              <option value="">{visibleRooms.length ? "- เลือกห้อง -" : "ยังไม่มีห้องในแผนผัง"}</option>
              {visibleRooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} className="h-3.5 w-3.5" />
            เฉพาะเครื่องที่ยังไม่ได้ระบุห้อง (ไม่ทับของที่แก้ไว้แล้ว)
          </label>
          <Button size="sm" onClick={submit} disabled={pending} className="gap-1.5">
            {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} กำหนดห้อง
          </Button>
        </div>
        <p className="text-2xs text-muted-foreground">
          นับเฉพาะอุปกรณ์สถานะ ใช้งาน / สำรอง · ห้องที่เลือกได้มาจากห้องที่วาดไว้ในแผนผังชั้น (ตั้งค่าที่หน้าแผนผัง 3D อาคาร)
        </p>
      </CardContent>
    </Card>
  );
}
