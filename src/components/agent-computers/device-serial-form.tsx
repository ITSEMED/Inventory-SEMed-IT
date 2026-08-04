"use client";

import { useState, useTransition } from "react";
import { Pencil, X, Check } from "lucide-react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { updateAgentDeviceSerial } from "@/lib/actions/agent-computers";

/**
 * Serial เครื่อง/mainboard เดี๋ยวเดียวก็หายได้ตอน full-scan รอบถัดไป ถ้า agent อ่านไม่ได้แล้วส่ง null มา
 * ซึ่งฝั่ง API เขียนกันไว้แล้วว่าจะไม่เขียนทับค่าที่กรอกเองทิ้ง (ดู full-scan/route.ts) — ฟอร์มนี้แค่รับ input
 */
export function DeviceSerialForm({
  deviceId,
  serialNo,
  baseboardSerial,
}: {
  deviceId: number;
  serialNo: string | null;
  baseboardSerial: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [serial, setSerial] = useState(serialNo ?? "");
  const [boardSerial, setBoardSerial] = useState(baseboardSerial ?? "");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="inline-flex items-center gap-1 text-2xs text-muted-foreground underline decoration-dotted hover:text-foreground"
      >
        <Pencil className="h-3 w-3" /> แก้ serial
      </button>
    );
  }

  function handleSave() {
    startTransition(async () => {
      const res = await updateAgentDeviceSerial(deviceId, { serialNo: serial, baseboardSerial: boardSerial });
      if (!res.ok) { setError(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      setError(null);
      setEditing(false);
    });
  }

  return (
    <div className="col-span-full space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Serial เครื่อง">
          <Input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="กรอกเอง เช่น จากสติกเกอร์ตัวเครื่อง" />
        </Field>
        <Field label="Serial Mainboard">
          <Input value={boardSerial} onChange={(e) => setBoardSerial(e.target.value)} placeholder="กรอกเอง เช่น จากสติกเกอร์บอร์ด" />
        </Field>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={handleSave} disabled={isPending}><Check className="h-3.5 w-3.5" /> บันทึก</Button>
        <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={isPending}><X className="h-3.5 w-3.5" /> ยกเลิก</Button>
      </div>
    </div>
  );
}
