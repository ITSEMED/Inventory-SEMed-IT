"use client";

import { memo, type Ref } from "react";
import { Trash2 } from "lucide-react";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import { type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { StatusPill, AssigneePill } from "./row-selects";
import { SlaBar } from "./sla-bar";
import { REQUEST_CLOCK_STOPPED_STATUSES } from "@/lib/request-overdue";
import { StreamBadge } from "./stream-badge";
import { PriorityTag, RequestSignals } from "./request-card";
import { RequestQuickActions } from "./request-actions";

/**
 * ตารางคำร้องในธีม nx — <table> จริงตัวเดียวใช้ทั้งจอกว้างและจอแคบ
 * จอกว้างเป็นตารางเส้นบาง · เนื้อหา ≤860px แถวละการ์ด (สลับด้วย container query ใน nx-requests.css)
 * หัวตาราง/แถวใช้ร่วมกัน 3 ที่: ตารางหลัก, "คำร้องใหม่" (new-requests-section), "ปิดแล้ว" (closed-requests-section)
 */
export function RequestTableHead({ allSelected, onToggleAll, selectLabel, headRef }: {
  allSelected: boolean;
  onToggleAll: () => void;
  selectLabel: string;
  headRef?: Ref<HTMLInputElement>;
}) {
  return (
    <thead>
      <tr>
        <th className="w-no">
          <span className="cb">
            <label><input ref={headRef} type="checkbox" checked={allSelected} onChange={onToggleAll} aria-label={selectLabel} /></label>
            เลขที่คำร้อง
          </span>
        </th>
        <th>อาการ</th>
        <th className="w-who">ผู้แจ้ง</th>
        <th className="w-sel">ผู้รับผิดชอบ</th>
        <th className="w-sel">สถานะ</th>
        <th className="w-sla">SLA คงเหลือ</th>
        <th className="w-act"><span className="nx-sr">การทำงาน</span></th>
      </tr>
    </thead>
  );
}

interface Props {
  row: Row;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busy: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onStatus: (s: string) => void;
  onAssign: (email: string | null) => void;
  onDelete: () => void;
}

/** เวลาที่แจ้ง — บรรทัดรองใต้เลขคำร้อง (วัน/เดือน + เวลา แบบสั้น) */
function fmtReported(iso: string) {
  return new Date(iso).toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });
}

const stop = (e: React.MouseEvent) => e.stopPropagation();

function RequestRowInner({ row: r, staff, nameOf, nowMs, busy, selected, onToggle, onOpen, onStatus, onAssign, onDelete }: Props) {
  const wf = useRequestWorkflow();
  const attachments = r.attachments.filter(Boolean).length;
  const closed = !wf.isOpenish(r.status) && !REQUEST_CLOCK_STOPPED_STATUSES.has(r.status);
  // รอทดสอบ (HIS/CRM) · ส่งซ่อมอยู่ (IT) = นาฬิกาหยุดแต่ยังไม่ปิด — ต้องไม่ขึ้นว่า "ปิดแล้ว" (ข้อความเดียวกับชื่อขั้นบนกระดาน)
  const stopped = REQUEST_CLOCK_STOPPED_STATUSES.has(r.status) ? (r.status === "testing" ? "รอทดสอบ" : "ส่งซ่อม") : undefined;
  const done = wf.collapseColumns.includes(wf.columnOf(r));

  return (
    // คลิกที่ไหนในแถวก็เปิดรายละเอียด · คีย์บอร์ดเข้าทางปุ่มเลขที่คำร้อง · ช่องที่มีตัวควบคุมกัน click ไม่ให้ทะลุ
    <tr onClick={onOpen} className={cn(selected && "sel", busy && "busy")}>
      <td className="c-no">
        <span className="cb">
          <label onClick={stop}>
            <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`เลือกคำร้อง ${r.requestNo}`} />
          </label>
          <button type="button" data-request-card={r.id} onClick={(e) => { e.stopPropagation(); onOpen(); }}
            aria-label={`เปิดรายละเอียดคำร้อง ${r.requestNo}`} translate="no">{r.requestNo}</button>
          {!wf.singleStream && <StreamBadge code={r.streamCode} name={r.streamName} accent={r.streamAccent} />}
        </span>
        <small>แจ้ง {fmtReported(r.createdAt)}</small>
      </td>

      <td className="c-sub">
        <b title={r.description}>{r.description || "—"}</b>
        <span className="m">
          <PriorityTag row={r} />
          {r.problemTypes.slice(0, 2).map((pt) => <span key={pt} className="nxr-tag">{pt}</span>)}
          {r.problemTypes.length > 2 && <span className="nxr-tag">+{r.problemTypes.length - 2}</span>}
          {attachments > 0 && <span className="nxr-tag">แนบรูป {attachments}</span>}
          <RequestSignals row={r} />
        </span>
        <span className="who2">{r.reporterName}{r.departmentName ? ` · ${r.departmentName}` : ""}{r.location ? ` · ${r.location}` : ""}</span>
      </td>

      <td className="c-who">
        <b>{r.reporterName}</b>
        <span>{r.departmentName ?? "ไม่ระบุแผนก"}{r.location ? ` · ${r.location}` : ""}</span>
      </td>

      <td className="c-asg" onClick={stop}>
        <span className="k">ผู้รับผิดชอบ</span>
        <AssigneePill row={r} staff={staff} nameOf={nameOf} disabled={busy} onAssign={onAssign} />
      </td>

      <td className="c-st" onClick={stop}>
        <span className="k">สถานะ</span>
        <StatusPill row={r} disabled={busy} onStatus={onStatus} />
      </td>

      <td className="c-sla">
        <SlaBar streamCode={r.streamCode} startIso={r.createdAt} dueIso={r.dueDate} nowMs={nowMs} closed={closed} stopped={stopped} label={`SLA แก้ไขเสร็จของคำร้อง ${r.requestNo}`} />
      </td>

      <td className="c-act" onClick={stop}>
        {!done && <RequestQuickActions row={r} busy={busy} />}
        <button type="button" onClick={onDelete} disabled={busy} className="nxr-del"
          aria-label={`ลบคำร้อง ${r.requestNo}`} title={`ลบคำร้อง ${r.requestNo}`}>
          <Trash2 aria-hidden="true" />
        </button>
      </td>
    </tr>
  );
}

export const RequestRow = memo(RequestRowInner);
