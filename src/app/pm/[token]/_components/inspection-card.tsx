import { Check, Minus, X } from "lucide-react";
import { formatDate, daysUntil } from "@/lib/utils";
import {
  INSPECTION_KIND_LABEL, fiscalYearCells, inspectionKind, inspectionVerdict, type InspectionKind,
} from "@/lib/pm/pm-public-view.pure";

export type PublicInspection = {
  fiscalYear: number; inspectionDate: Date | null; result: string | null; notes: string | null;
  inspector: { fullName: string } | null;
};

const CELL_ICON: Record<InspectionKind, typeof Check> = { pass: Check, fail: X, unknown: Minus, none: Minus };
const ST_TONE: Record<InspectionKind, string> = { pass: "ok", fail: "crit", unknown: "mute", none: "mute" };

function whenText(i: PublicInspection) {
  return i.inspectionDate ? formatDate(i.inspectionDate) : "ไม่ระบุวันที่";
}

function nextRoundText(dueDate: Date) {
  const left = daysUntil(dueDate);
  if (left == null) return null;
  return left < 0 ? `เลยกำหนด ${-left} วัน` : left === 0 ? "ครบกำหนดวันนี้" : `อีก ${left} วัน`;
}

/**
 * การ์ด "การตรวจเช็คประจำปี": คำตอบเป็นประโยค → แถบ 1 ช่อง = 1 ปีงบ ย้อนหลัง 5 ปี → รอบถัดไป → บันทึกรายปี
 * ช่องของแถบสื่อผลด้วยไอคอน + ลายพื้น ไม่ใช่สีอย่างเดียว และมีข้อความสำหรับโปรแกรมอ่านจอทุกช่อง
 */
export function InspectionCard({
  inspections, currentFy, nextPm,
}: {
  inspections: PublicInspection[];
  currentFy: number;
  nextPm: { dueDate: Date; status: string } | undefined;
}) {
  const verdict = inspectionVerdict(inspections, currentFy);
  const cells = fiscalYearCells(inspections, currentFy);

  let title: string;
  let sub: string;
  if (verdict.state === "current") {
    const r = verdict.record;
    title = `ตรวจแล้ว ${r.result ? `ผล${r.result}` : "ไม่ระบุผล"}`;
    sub = `ตรวจเมื่อ ${whenText(r)}${r.inspector?.fullName ? ` โดย ${r.inspector.fullName}` : ""}`;
  } else if (verdict.state === "previous") {
    const r = verdict.record;
    title = `ปีงบ ${currentFy} ยังไม่ได้ตรวจ`;
    sub = `ตรวจล่าสุดปีงบ ${r.fiscalYear} ${r.result ? `ผล${r.result}` : "ไม่ระบุผล"} เมื่อ ${whenText(r)}`;
  } else {
    title = "ยังไม่มีบันทึกการตรวจ";
    sub = "เครื่องนี้ยังไม่เคยถูกบันทึกผลตรวจเช็คประจำปีในระบบ";
  }
  const nextLeft = nextPm ? nextRoundText(nextPm.dueDate) : null;

  return (
    <section className="nx-card nxq-card">
      <h2>
        การตรวจเช็คประจำปี <small>ปีงบ {currentFy}</small>
      </h2>
      <p className="nxq-verdict">{title}</p>
      <p>{sub}</p>

      <ul className="nxq-years" aria-label="ผลตรวจย้อนหลัง 5 ปีงบ">
        {cells.map((c) => {
          const Icon = CELL_ICON[c.kind];
          return (
            <li key={c.year} className={`nxq-y ${c.kind}${c.current ? " now" : ""}`}>
              <i><Icon aria-hidden="true" /></i>
              <b>{c.year}</b>
              <span className="nx-sr">ปีงบ {c.year} {INSPECTION_KIND_LABEL[c.kind]}{c.current ? " (ปีงบปัจจุบัน)" : ""}</span>
            </li>
          );
        })}
      </ul>
      <p className="nxq-key" aria-hidden="true">
        <span><Check />ผ่าน</span>
        <span><X />ไม่ผ่าน</span>
        <span><Minus />ไม่มีบันทึก</span>
        <span>กรอบ = ปีงบนี้</span>
      </p>

      {nextPm && (
        <div className="nxq-next">
          <span>รอบตรวจถัดไป{nextPm.status === "in_progress" ? " · กำลังดำเนินการ" : ""}</span>
          <b>{formatDate(nextPm.dueDate)}{nextLeft && <span> {nextLeft}</span>}</b>
        </div>
      )}

      {inspections.length > 0 && (
        <>
          <h3 className="nxq-h3">บันทึกรายปี</h3>
          <ul className="nxq-recs">
            {inspections.map((i) => {
              const kind = inspectionKind(i.result);
              return (
                <li key={i.fiscalYear}>
                  <div className="nxq-rtop">
                    <b>ปีงบ {i.fiscalYear}</b>
                    <span className={`nxq-st ${ST_TONE[kind]}`}>{INSPECTION_KIND_LABEL[kind]}</span>
                  </div>
                  <p>{whenText(i)}{i.inspector?.fullName ? ` · โดย ${i.inspector.fullName}` : ""}</p>
                  {i.notes && <p className="note">{i.notes}</p>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
