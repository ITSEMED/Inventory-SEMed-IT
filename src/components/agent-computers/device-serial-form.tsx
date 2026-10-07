"use client";

import { useState, useTransition } from "react";
import { updateAgentDeviceSerial } from "@/lib/actions/agent-computers";

/**
 * Serial เครื่อง/mainboard เดี๋ยวเดียวก็หายได้ตอน full-scan รอบถัดไป ถ้า agent อ่านไม่ได้แล้วเขียนทับ
 * ซึ่งฝั่ง API เขียนกันไว้แล้วว่าจะไม่เขียนทับค่าที่กรอกเองทิ้ง (ดู full-scan/route.ts)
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
      <div className="nxag-acts">
        <button type="button" className="nxag-btn" onClick={() => setEditing(true)}>แก้ Serial ที่ BIOS ไม่รายงาน</button>
      </div>
    );
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateAgentDeviceSerial(deviceId, { serialNo: serial, baseboardSerial: boardSerial });
      if (!res.ok) { setError(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      setError(null);
      setEditing(false);
    });
  }

  return (
    <form className="nxag-edit" onSubmit={handleSave} noValidate>
      <div className="nxag-flds">
        <div className="nxag-fld">
          <label htmlFor="nxag-serial">Serial เครื่อง</label>
          <input id="nxag-serial" className="nxag-in sq" value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="จากสติกเกอร์ตัวเครื่อง" />
        </div>
        <div className="nxag-fld">
          <label htmlFor="nxag-board-serial">Serial Mainboard</label>
          <input id="nxag-board-serial" className="nxag-in sq" value={boardSerial} onChange={(e) => setBoardSerial(e.target.value)} placeholder="จากสติกเกอร์บอร์ด" />
        </div>
      </div>
      {error && <p className="nxag-err" role="alert">{error}</p>}
      <div className="nxag-acts" style={{ margin: 0 }}>
        <button type="submit" className="nxag-btn pri" disabled={isPending}>{isPending ? "กำลังบันทึก…" : "บันทึก Serial"}</button>
        <button type="button" className="nxag-btn" onClick={() => setEditing(false)} disabled={isPending}>ยกเลิก</button>
      </div>
    </form>
  );
}
