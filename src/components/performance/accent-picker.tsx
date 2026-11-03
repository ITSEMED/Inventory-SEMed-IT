"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { setEmployeeAccent } from "@/lib/actions/performance";
import { ACCENT_PRESETS, wheelColor, wheelPosition } from "@/lib/performance/clip-tone";
import type { BoardEmployee } from "./types";

/**
 * สีประจำตัวในแท็บ "คลิป" — วงล้อเฉดสี + แถบความสว่าง (mockup docs/mockups/performance-color-wheel.src.html)
 * แถบความสว่างเลื่อนได้เฉพาะช่วงที่อ่านออกบนพื้นดำ (wheelColor ใน clip-tone.ts) · server ตรวจซ้ำด้วย isReadableAccent
 * ลาก/เลื่อน = พรีวิวทั้งจอทันที (onChange) แต่ยังไม่บันทึก · "บันทึกสีนี้" ถึงเขียนจริง · "ยกเลิก" คืนสีที่บันทึกไว้
 * อัตโนมัติจากคลิป = accentColor null · ต้อง remount ต่อคน (key={employee.id}) เพราะจำสีที่บันทึกไว้ตอนเปิด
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
  const [saved, setSaved] = useState(employee.accentColor);
  const start = wheelPosition(employee.accentColor ?? employee.clipAccent ?? ACCENT_PRESETS[6]);
  const [hue, setHue] = useState(start.h);
  const [t, setT] = useState(start.t);
  const [busy, setBusy] = useState(false);
  const wheelRef = useRef<HTMLDivElement>(null);

  const current = employee.accentColor;
  const dirty = current !== saved;
  const source = current ? (dirty ? "เลือกเอง (ยังไม่บันทึก)" : "เลือกเอง") : employee.clipAccent ? "อัตโนมัติจากคลิป" : "สีตามลำดับในทีม";
  const hex = current ?? employee.clipAccent;

  const preview = (h: number, pos: number) => { setHue(h); setT(pos); onChange(wheelColor(h, pos)); };
  const fromPointer = (e: React.PointerEvent) => {
    const b = wheelRef.current?.getBoundingClientRect();
    if (!b) return;
    const deg = (Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180) / Math.PI;
    preview(Math.round((deg + 360) % 360), t);
  };

  const save = async () => {
    if (busy || !dirty) return;
    setBusy(true);
    try {
      const res = await setEmployeeAccent({ employeeId: employee.id, color: current });
      if (!res.ok) { toast.error(res.error ?? "บันทึกสีไม่สำเร็จ"); return; }
      setSaved(current);
      toast.success(current ? "บันทึกสีประจำตัวแล้ว" : "กลับไปใช้สีอัตโนมัติจากคลิปแล้ว");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกสีไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    onChange(saved);
    const p = wheelPosition(saved ?? employee.clipAccent ?? ACCENT_PRESETS[6]);
    setHue(p.h); setT(p.t);
  };

  const rad = (hue * Math.PI) / 180;

  return (
    <div className="nxpb-tone">
      <h3 className="nxpb-ph">สีประจำตัว</h3>
      <div className="now">
        <span className="sw" aria-hidden="true" />
        <b>{source}</b>
        {hex && <code>{hex}</code>}
      </div>
      {!employee.clipAccent && !current && (
        <p className="note">{employee.clipUrl ? "คลิปนี้ไม่มีโทนสีเด่น จึงใช้สีตามลำดับในทีม" : "ยังไม่มีคลิป จึงใช้สีตามลำดับในทีม — อัปโหลดคลิปแล้วสีจะเปลี่ยนตามโทนคลิปเอง"}</p>
      )}
      {canEdit && (
        <>
          <div className="seg" role="radiogroup" aria-label="แหล่งสี">
            <button type="button" role="radio" aria-checked={!current} onClick={() => onChange(null)}>อัตโนมัติจากคลิป</button>
            <button type="button" role="radio" aria-checked={!!current} onClick={() => onChange(wheelColor(hue, t))}>เลือกเอง</button>
          </div>
          <div className="box">
            <div className="wheel-wrap">
              <div
                ref={wheelRef}
                className="wheel"
                role="slider"
                tabIndex={0}
                aria-label="เฉดสี"
                aria-valuemin={0}
                aria-valuemax={359}
                aria-valuenow={hue}
                aria-valuetext={`${hue} องศา`}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e); }}
                onPointerMove={(e) => { if (e.buttons) fromPointer(e); }}
                onKeyDown={(e) => {
                  const d = ({ ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 } as Record<string, number>)[e.key];
                  if (d) { e.preventDefault(); preview((hue + d + 360) % 360, t); }
                }}
              />
              <span className="thumb" aria-hidden="true" style={{ left: `${50 + Math.cos(rad) * 38.5}%`, top: `${50 + Math.sin(rad) * 38.5}%` }} />
              <span className="mid" aria-hidden="true">{hue}°</span>
            </div>
            <div className="side">
              <label>
                ความสว่าง
                <input type="range" min={0} max={100} value={Math.round(t * 100)} onChange={(e) => preview(hue, Number(e.target.value) / 100)} />
              </label>
              <div className="recent" role="group" aria-label="สีที่แนะนำ">
                <span>สีที่แนะนำ</span>
                {ACCENT_PRESETS.map((c) => (
                  <button key={c} type="button" aria-label={`สี ${c}`} style={{ "--c": c } as React.CSSProperties} onClick={() => { const p = wheelPosition(c); setHue(p.h); setT(p.t); onChange(c); }}>
                    <i aria-hidden="true" />
                  </button>
                ))}
              </div>
              <div className="act">
                <button type="button" className="nxr-btn pri" onClick={save} disabled={busy || !dirty}>{busy ? "กำลังบันทึก…" : "บันทึกสีนี้"}</button>
                <button type="button" className="nxr-btn" onClick={cancel} disabled={busy || !dirty}>ยกเลิก</button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
