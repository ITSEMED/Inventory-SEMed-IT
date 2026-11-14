"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Pencil } from "lucide-react";
import { CATEGORY_TH, fmtMinutes } from "@/lib/incident-report";
import { impactMinutesNow, incidentOrigin, incidentState, INCIDENT_STATE_LABEL, responseMinutes, waitMinutesNow, type IncidentViewRow } from "@/lib/incidents-view";
import { IncidentBarView, IncidentPoints, STATE_COLOR } from "@/components/incidents/incident-parts";
import { IncidentFormDialog } from "@/components/incidents/incident-form-dialog";
import { IncidentDeleteButton } from "@/components/incidents/incident-delete-button";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-incidents.css";

/**
 * หน้ารายละเอียดเหตุขัดข้อง (ธีม nx) — แบบที่อนุมัติ: docs/mockups/incidents-nx-minimal-b.html (แท็บ "หน้ารายละเอียด")
 * แถบเวลาเต็มความกว้างของเหตุนี้ คู่กับเวลา 3 ช่วงที่ไม่ถูกบวกรวมกัน (docs/adr/0019) · แก้ไขได้จากหน้านี้ด้วยฟอร์มเดียวกับหน้าทะเบียน
 */
export function IncidentDetailNx({ row, vendors, canWrite, canDelete, nowMs, m3Target, rcaSlot }: {
  row: IncidentViewRow;
  vendors: { id: number; name: string }[];
  canWrite: boolean;
  /** มีสิทธิ์ kpi:admin — เห็นปุ่มลบ */
  canDelete: boolean;
  nowMs: number;
  /** เป้าของ KPI M3 (นาที) — null = ยังไม่ได้ตั้งเป้า */
  m3Target: number | null;
  /** ทางเข้า RCA (server component) */
  rcaSlot: ReactNode;
}) {
  const router = useRouter();
  const [editSeq, setEditSeq] = useState(0);
  const [editing, setEditing] = useState(false);
  const state = incidentState(row);
  const response = responseMinutes(row);
  const wait = waitMinutesNow(row, nowMs);
  const usersBack = row.mitMs != null || row.resMs != null;

  return (
    <div className="nxr nxrp nxi">
      <div className="nxr-wrap nx-enter">
        <Link href="/incidents" className="nxi-back"><ChevronLeft aria-hidden="true" />ทะเบียนเหตุขัดข้อง</Link>
        <header className="nxrp-title">
          <div>
            <h1>{row.title}</h1>
            <p><b>เหตุขัดข้อง #{row.id}</b> · {CATEGORY_TH[row.category]} · <span className="nxrp-pill" style={{ "--c": STATE_COLOR[state] } as CSSProperties}>{INCIDENT_STATE_LABEL[state]}</span></p>
          </div>
          <div className="nxi-head-r">
            {rcaSlot}
            {canDelete && <IncidentDeleteButton id={row.id} title={row.title} onDeleted={() => router.push("/incidents")} />}
            {canWrite && <button type="button" className="nxr-btn pri" onClick={() => { setEditSeq((s) => s + 1); setEditing(true); }}><Pencil aria-hidden="true" />แก้ไขเหตุขัดข้อง</button>}
          </div>
        </header>

        <section className="nx-card nxi-axis">
          <h2>ช่วงเวลาของเหตุนี้</h2>
          <IncidentBarView row={row} nowMs={nowMs} scaleMinutes={1} />
          <dl className="nxi-facts">
            <div>
              <dt><i className="nxi-sw act" />เริ่มลงมือใน</dt>
              <dd>{response == null ? "—" : fmtMinutes(response)}<small>{response == null ? "ยังไม่บันทึกเวลาเริ่มลงมือ" : m3Target != null ? `นับเข้า KPI M3 · เป้า ${m3Target} นาที` : "นับเข้า KPI M3"}</small></dd>
            </div>
            <div>
              <dt><i className="nxi-sw imp" />ผู้ใช้เดือดร้อน</dt>
              <dd>{fmtMinutes(impactMinutesNow(row, nowMs))}<small>{usersBack ? "รู้เหตุ ถึงผู้ใช้กลับมาทำงานได้" : "ยังนับอยู่ ผู้ใช้ยังทำงานไม่ได้"}</small></dd>
            </div>
            <div>
              <dt><i className="nxi-sw wait" />รอผู้ให้บริการ</dt>
              <dd>{wait == null ? "—" : fmtMinutes(wait)}<small>{wait == null ? "ไม่มีทางเลี่ยง จึงไม่มีช่วงรอ" : row.resMs != null ? "ผู้ใช้ทำงานได้แล้ว ถึงระบบปกติจริง" : "ยังนับอยู่ ระบบจริงยังไม่กลับมา"}</small></dd>
            </div>
          </dl>
        </section>

        <div className="nxi-dt">
          <section className="nx-card nxi-card">
            <h2>เวลา 4 จุด</h2>
            <IncidentPoints row={row} />
          </section>
          <section className="nx-card nxi-card">
            <h2>สาเหตุและการแก้ไข</h2>
            <dl className="nxi-kv">
              <div>
                <dt>ต้นเหตุ</dt>
                <dd>{row.responsibility === "external" && row.vendorId ? <Link href={`/vendors/${row.vendorId}`}>{incidentOrigin(row)}</Link> : incidentOrigin(row)}</dd>
              </div>
              {row.responsibility !== "external" && row.vendorName && (
                <div><dt>ผู้ให้บริการที่เกี่ยวข้อง</dt><dd>{row.vendorId ? <Link href={`/vendors/${row.vendorId}`}>{row.vendorName}</Link> : row.vendorName}</dd></div>
              )}
              <div><dt>สาเหตุ</dt><dd>{row.cause ?? "ยังไม่ได้บันทึก"}</dd></div>
              <div><dt>การแก้ไข / หมายเหตุ</dt><dd>{row.note ?? "ยังไม่ได้บันทึก"}</dd></div>
              {row.requestNo && row.requestId && <div><dt>ที่มา</dt><dd><Link href={`/repairs/requests/${row.requestId}`}>คำร้อง {row.requestNo}</Link></dd></div>}
            </dl>
          </section>
        </div>
      </div>

      {canWrite && editing && <IncidentFormDialog key={editSeq} row={row} vendors={vendors} open onOpenChange={(o) => { if (!o) setEditing(false); }} />}
    </div>
  );
}
