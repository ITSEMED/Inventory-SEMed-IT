"use client";

import { useState } from "react";
import { toast } from "sonner";
import { setEmployeeAccent } from "@/lib/actions/performance";
import { ACCENT_PRESETS } from "@/lib/performance/clip-tone";
import type { BoardEmployee } from "./types";

/**
 * สีประจำตัวในแท็บ "คลิป" (mockup docs/mockups/performance-clip-color.src.html)
 * อัตโนมัติจากคลิป = accentColor null · เลือกเอง = ทับสีจากคลิปและอยู่ต่อแม้เปลี่ยนคลิป
 * วงสีตัวอย่างใช้ var(--a) ของราก .nxpb (= คนที่ดูอยู่) จึงตรงกับสีที่ทั้งจอใช้จริงเสมอ
 */
export function AccentPicker({
  employee,
  canEdit,
  onChange,
}: {
  employee: BoardEmployee;
  canEdit: boolean;
  onChange: (accentColor: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const source = employee.accentColor ? "เลือกเอง" : employee.clipAccent ? "อัตโนมัติจากคลิป" : "สีตามลำดับในทีม";
  const hex = employee.accentColor ?? employee.clipAccent;

  const pick = async (color: string | null) => {
    if (busy || color === employee.accentColor) return;
    const prev = employee.accentColor;
    onChange(color);
    setBusy(true);
    try {
      const res = await setEmployeeAccent({ employeeId: employee.id, color });
      if (!res.ok) { onChange(prev); toast.error(res.error ?? "บันทึกสีไม่สำเร็จ"); }
    } catch (err) {
      onChange(prev);
      toast.error(err instanceof Error ? err.message : "บันทึกสีไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="nxpb-tone">
      <h3 className="nxpb-ph">สีประจำตัว</h3>
      <div className="now">
        <span className="sw" aria-hidden="true" />
        <b>{source}</b>
        {hex && <code>{hex}</code>}
      </div>
      {!employee.clipAccent && !employee.accentColor && (
        <p className="note">{employee.clipUrl ? "คลิปนี้ไม่มีโทนสีเด่น จึงใช้สีตามลำดับในทีม" : "ยังไม่มีคลิป จึงใช้สีตามลำดับในทีม — อัปโหลดคลิปแล้วสีจะเปลี่ยนตามโทนคลิปเอง"}</p>
      )}
      {canEdit && (
        <div className="pick" role="radiogroup" aria-label="เลือกสีประจำตัว">
          <button type="button" role="radio" aria-checked={!employee.accentColor} disabled={busy} onClick={() => pick(null)}>
            อัตโนมัติจากคลิป
          </button>
          {ACCENT_PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              className="c"
              aria-checked={employee.accentColor === c}
              aria-label={`สี ${c}`}
              disabled={busy}
              onClick={() => pick(c)}
              style={{ "--c": c } as React.CSSProperties}
            >
              <i aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
