"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { markInspection, removeInspection } from "@/lib/actions/inspections";
import { formatDate } from "@/lib/utils";

type Insp = { fiscalYear: number; result: string | null; inspectionDate: string | null; notes: string | null; inspectedByName: string | null };

/**
 * แผงการตรวจประจำปี — โชว์ทุกปีที่มีบันทึก (ปีล่าสุดก่อน) พร้อมผล/วันที่/หมายเหตุ (checklist ที่เช็คจาก PM)
 * ปีปัจจุบัน + ย้อนหลัง 2 ปี กดเพื่อบันทึก/ยกเลิกด้วยมือได้ · currentBEYear ส่งจาก server
 */
export function InspectionPanel({
  assetId,
  inspections,
  currentBEYear,
}: {
  assetId: number;
  inspections: Insp[];
  currentBEYear: number;
}) {
  const [pending, start] = useTransition();
  const [openYear, setOpenYear] = useState<number | null>(null);
  const byYear = new Map(inspections.map((i) => [i.fiscalYear, i]));

  // ปีที่จะให้กด toggle ด้วยมือ (ปีนี้ + ย้อนหลัง 2) รวมกับปีอื่นที่มีบันทึกอยู่แล้ว
  const toggleYears = [currentBEYear, currentBEYear - 1, currentBEYear - 2];
  const allYears = Array.from(new Set([...toggleYears, ...inspections.map((i) => i.fiscalYear)])).sort((a, b) => b - a);

  function toggle(year: number, done: boolean) {
    start(async () => {
      const r = done ? await removeInspection({ assetId, fiscalYear: year })
                     : await markInspection({ assetId, fiscalYear: year });
      if (r.ok) toast.success(done ? `ยกเลิกบันทึกตรวจ ${year}` : `บันทึกตรวจปี ${year} แล้ว`);
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  // ธีม nx (หน้ารายละเอียดอุปกรณ์เป็นที่เดียวที่ใช้) — ปุ่มเป็นคำ สูง 44px ไม่ใช่ไอคอนวงกลมที่ต้องเดาว่ากดได้
  return (
    <ul className="nxai-items">
      {allYears.map((year) => {
        const insp = byYear.get(year);
        const done = !!insp;
        const canToggle = toggleYears.includes(year);
        const hasDetail = !!(insp && (insp.notes || insp.inspectedByName));
        const expanded = openYear === year;
        return (
          <li key={year}>
            <div className="nxai-item-m">
              <p>
                <span className="nxai-mono">ปี {year}</span>
                {done ? <span className="nxai-pill ok">{insp?.result || "ตรวจแล้ว"}</span> : <span className="nxai-dim">ยังไม่ตรวจ</span>}
                {done && insp?.inspectionDate && <span className="nxai-dim">{formatDate(insp.inspectionDate)}</span>}
              </p>
              {expanded && hasDetail && (
                <span>{[insp?.inspectedByName ? `ผู้ตรวจ: ${insp.inspectedByName}` : null, insp?.notes].filter(Boolean).join(" · ")}</span>
              )}
            </div>
            <div className="nxai-row">
              {hasDetail && (
                <button type="button" className="nxai-btn sm" onClick={() => setOpenYear(expanded ? null : year)} aria-expanded={expanded} aria-label={`รายละเอียดการตรวจปี ${year}`}>
                  {expanded ? "ซ่อนรายละเอียด" : "รายละเอียด"}
                </button>
              )}
              {canToggle && (
                <button type="button" className="nxai-btn sm" disabled={pending} onClick={() => toggle(year, done)} aria-label={done ? `ยกเลิกบันทึกตรวจปี ${year}` : `บันทึกตรวจปี ${year}`}>
                  {pending && <Loader2 className="animate-spin" aria-hidden="true" />}{done ? "ยกเลิกบันทึก" : "บันทึกว่าตรวจแล้ว"}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
