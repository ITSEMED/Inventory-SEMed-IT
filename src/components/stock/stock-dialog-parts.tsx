"use client";

import type { ReactNode } from "react";
import { ArrowRight, Minus, Plus } from "lucide-react";
import { useFieldControl } from "@/components/ui/field";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/procurement/nx-procurement-dialogs.css";

/**
 * ชิ้นส่วนที่หน้าต่างของหน้าคลังใช้ร่วมกัน (จ่ายออก · รับเข้า · คืนของ · ปรับยอด) — แบบ docs/mockups/stock-forms-nx-minimal.html
 * CSS อยู่ที่ components/procurement/nx-procurement-dialogs.css (nxqd-) · ใช้ในหน้าต่างที่ใส่ NX_DIALOG + "nxpw nxqd" เท่านั้น
 */

/** ช่องจำนวนแบบกดเพิ่มลด — ค่าเป็นข้อความเพื่อให้พิมพ์เองได้ (ผู้เรียกตรวจความถูกต้องตอนส่ง) · วางใน <Field> แล้วป้ายผูกให้เอง */
export function QtyStepper({ value, onChange, min = 1, max, label, id }: {
  value: string;
  onChange: (v: string) => void;
  min?: number;
  /** ไม่ส่ง = ไม่มีเพดาน */
  max?: number;
  /** ชื่อของจำนวนนี้สำหรับปุ่มเพิ่มลด เช่น "จำนวนที่รับเข้า" */
  label: string;
  id?: string;
}) {
  const control = useFieldControl(id);
  const n = Number(value);
  const valid = value !== "" && Number.isFinite(n);
  const clamp = (v: number) => String(Math.max(min, max != null ? Math.min(max, v) : v));
  return (
    <div className="nxqd-step">
      <button type="button" aria-label={`ลด${label}`} disabled={!valid || n <= min} onClick={() => onChange(clamp(n - 1))}><Minus className="nxpw-ico mx-auto" aria-hidden /></button>
      <input {...control} value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" autoComplete="off" />
      <button type="button" aria-label={`เพิ่ม${label}`} disabled={valid && max != null && n >= max} onClick={() => onChange(valid ? clamp(n + 1) : String(min))}><Plus className="nxpw-ico mx-auto" aria-hidden /></button>
    </div>
  );
}

/** ข้อมูลของรายการที่หน้าต่างใช้แสดงป้ายและคำเตือน — ทุกช่องไม่บังคับ มีเท่าไหนแสดงเท่านั้น */
export type StockPlateInfo = {
  name?: string | null;
  brand?: string | null; model?: string | null; variantLabel?: string | null; location?: string | null;
  /** คำอธิบายสำเร็จรูป (ใช้แทน ยี่ห้อ/รุ่น/ตัวเลือก เมื่อผู้เรียกมีอยู่แล้ว) */
  detail?: string | null;
  reorderLevel?: number | null;
  /** ราคาต่อหน่วยปัจจุบัน */
  unitPrice?: number | null;
};

/** คำเตือนเมื่อยอดหลังทำรายการแตะจุดสั่งซื้อหรือหมด — undefined = ไม่มีอะไรต้องเตือน */
export function lowStockNote(after: number | null, reorderLevel?: number | null): string | undefined {
  if (after == null) return undefined;
  if (after <= 0) return "ของจะหมดคลัง";
  if (reorderLevel != null && reorderLevel > 0 && after <= reorderLevel) return `จะถึงจุดสั่งซื้อ (${reorderLevel.toLocaleString()})`;
  return undefined;
}

/** ป้ายของรายการที่กำลังทำ: ชื่อ + ยี่ห้อ/ตัวเลือก/ที่เก็บ/จุดสั่งซื้อ + คงเหลือในคลัง */
export function StockPlate({ info, onHand, unit }: { info?: StockPlateInfo; onHand: number; unit: string }) {
  const parts = [info?.detail ?? ([info?.brand, info?.model].filter(Boolean).join(" ") || null), info?.detail ? null : info?.variantLabel, info?.location].filter(Boolean);
  const reorder = info?.reorderLevel != null && info.reorderLevel > 0 ? info.reorderLevel : null;
  return (
    <div className="nxqd-item">
      <div>
        <b>{info?.name || "รายการในคลัง"}</b>
        {(parts.length > 0 || reorder != null) && (
          <><br /><span>{parts.join(" · ")}{parts.length > 0 && reorder != null ? " · " : ""}{reorder != null && <>จุดสั่งซื้อ <i>{reorder.toLocaleString()}</i></>}</span></>
        )}
      </div>
      <div className={onHand > 0 ? "stk" : "stk out"}><b>{onHand.toLocaleString()}</b><span>{unit}ในคลัง</span></div>
    </div>
  );
}

/** ผลของการกด: คงเหลือเดิม → คงเหลือใหม่ ตัวเลขใหญ่ · to = null เมื่อจำนวนที่กรอกยังใช้ไม่ได้ */
export function StockMath({ from, to, note, warn }: { from: number; to: number | null; note?: ReactNode; warn?: boolean }) {
  const delta = to == null ? 0 : to - from;
  return (
    <div className="nxqd-math" aria-live="polite">
      <span>คงเหลือ</span>
      <b className="dim">{from.toLocaleString()}</b>
      <ArrowRight aria-hidden />
      <b>{to == null ? "—" : to.toLocaleString()}</b>
      {to != null && <i className={delta > 0 ? "up" : delta < 0 ? "down" : undefined}>{delta === 0 ? "ไม่เปลี่ยน" : `${delta > 0 ? "+" : "−"}${Math.abs(delta).toLocaleString()}`}</i>}
      {note && <small className={warn ? "w" : undefined}>{note}</small>}
    </div>
  );
}
