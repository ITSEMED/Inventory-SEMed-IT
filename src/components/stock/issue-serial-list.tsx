"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { duplicateSerialIndexes, pasteSerials, resizeSerials, SERIAL_MAX_LEN } from "@/lib/stock-serials";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/procurement/nx-procurement-dialogs.css";

/**
 * ช่อง S/N รายชิ้น (ไม่บังคับ) ตอนจ่ายแบบ "ของสิ้นเปลือง" และ "ส่งมอบให้ลูกค้า" — แบบ docs/mockups/issue-serial-a.html
 * จำนวนช่อง = จำนวนที่จ่าย (count) · ยิงบาร์โค้ดต่อเนื่องได้ Enter = ช่องถัดไป · วางหลายบรรทัดในช่องเดียวแยกลงให้เอง
 * ผู้เรียกถือ value ไว้ (อาจยาวกว่า/สั้นกว่า count ได้) และส่ง resizeSerials(value, count) ตอนบันทึก
 * foldable = พับไว้เป็นปุ่มก่อน (ของสิ้นเปลืองส่วนใหญ่ไม่มีเลขประจำชิ้น) — ส่งมอบให้ลูกค้าเปิดไว้เลย
 */
export function IssueSerialList({ value, count, onChange, foldable = false, error }: {
  value: string[];
  count: number;
  onChange: (next: string[]) => void;
  foldable?: boolean;
  /** error ระดับรายการจากฝั่ง server/validate (เช่น ซ้ำ) — ซ้ำรายช่องคิดเองจาก value */
  error?: string;
}) {
  const rows = resizeSerials(value, count);
  const [open, setOpen] = useState(() => !foldable || value.some((s) => s.trim() !== ""));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const dup = duplicateSerialIndexes(rows);
  const filled = rows.filter((s) => s.trim() !== "").length;

  if (count < 1) return null;
  if (!open) {
    return (
      <button type="button" className="nxpw-dis slim" aria-expanded={false}
        onClick={() => { setOpen(true); requestAnimationFrame(() => refs.current[0]?.focus()); }}>
        <span className="a"><b>ระบุ S/N รายชิ้น</b><small>ไม่บังคับ — ใช้กับของที่มีเลขประจำชิ้น เช่น แฟลชไดรฟ์ ฮาร์ดดิสก์</small></span>
        <ChevronDown className="nxpw-ico" aria-hidden="true" />
      </button>
    );
  }

  const set = (i: number, v: string) => onChange(rows.map((s, j) => (j === i ? v : s)));

  return (
    <section className="nxpw-sec" id="f-serialNos">
      <div className="nxpw-sh"><h3>S/N รายชิ้น</h3><span>ใส่แล้ว <b>{filled}/{count}</b> · ไม่บังคับ</span></div>
      <div className="nxqd-pcs sn">
        {rows.map((s, i) => {
          const bad = dup.has(i);
          return (
            <div key={i} className={bad ? "nxqd-pc bad" : "nxqd-pc"}>
              <span className="ix" aria-hidden="true">#{i + 1}</span>
              <Input
                ref={(el) => { refs.current[i] = el; }}
                value={s}
                maxLength={SERIAL_MAX_LEN}
                onChange={(e) => set(i, e.target.value)}
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text");
                  if (!/[\r\n\t,;]/.test(text.trim())) return;
                  e.preventDefault();
                  onChange(pasteSerials(rows, i, text));
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault(); // ปืนบาร์โค้ดส่ง Enter ท้ายสแกน — กันไม่ให้ submit ฟอร์ม
                  refs.current[i + 1]?.focus();
                }}
                placeholder={`S/N ชิ้นที่ ${i + 1} (สแกนหรือพิมพ์)`}
                aria-label={`S/N ชิ้นที่ ${i + 1}`}
                aria-invalid={bad || undefined}
                className="font-mono" spellCheck={false} autoCapitalize="off" autoComplete="off"
              />
              {bad && <small className="er">S/N นี้ซ้ำกับชิ้นอื่นในรายการนี้</small>}
            </div>
          );
        })}
      </div>
      {error && dup.size === 0 && <small className="nxqd-err">{error}</small>}
      <small className="nxqd-hint">ยิงบาร์โค้ดได้ Enter = ชิ้นถัดไป · วาง S/N หลายบรรทัดในช่องแรกได้ ระบบแยกลงทีละช่องให้ · จำนวนช่องเท่ากับจำนวนที่จ่าย</small>
    </section>
  );
}
