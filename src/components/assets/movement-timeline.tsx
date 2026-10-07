"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, formatTime } from "@/lib/utils";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { deleteMovementHard } from "@/lib/actions/assets";
import { MovementAttachments, type Attachment } from "./movement-attachments";
import { CorrectMovementDialog } from "./correct-movement-dialog";
import { MOVEMENT_TYPE_LABEL } from "@/lib/movement-type";
import { journeySides, holdSpans, backdatedNote, custodySegments, custodySpanLabel } from "@/lib/movement-journey";
import type { MovementType } from "@prisma/client";

/** จำนวนรายการที่โชว์ก่อนพับ — เครื่องที่มีประวัติเคลื่อนไหวเยอะ (เบิก/คืน/ซ่อมถี่ๆ) จะได้ไม่ทำหน้ายาวจนต้องเลื่อนไม่รู้จบ */
const COLLAPSED_COUNT = 6;

export type MovementItem = {
  id: number;
  movementType: string;
  movementDate: string | Date;
  createdAt?: string | Date;
  toEmployee?: { fullName: string } | null;
  fromEmployee?: { fullName: string } | null;
  toDepartment?: { name: string } | null;
  fromDepartment?: { name: string } | null;
  recipientName?: string | null;
  toLocation?: string | null;
  fromLocation?: string | null;
  documentNo?: string | null;
  notes?: string | null;
  performedByEmail?: string | null;
  attachments?: Attachment[];
  /** รายการที่ถูกยกเลิก — ยังอยู่ในประวัติเสมอ (หลักฐาน ISO) แค่ไม่นับและไม่แสดงจนกว่าจะกดดู */
  voidedAt?: string | Date | null;
  voidedByEmail?: string | null;
  voidReason?: string | null;
  correctsMovementId?: number | null;
};

const toDate = (v: string | Date | null | undefined): Date | null => {
  if (!v) return null;
  const d = typeof v === "string" ? new Date(v) : v;
  return isNaN(d.getTime()) ? null : d;
};

export function MovementTimeline({
  movements, canCorrect = false, canDelete = false, departments = [], locations = [], assetId, nowMs,
}: {
  movements: MovementItem[];
  /** เวลาจาก server (หน้าอ่านนาฬิกาครั้งเดียว) — ใช้คิดว่าผู้ถือปัจจุบันถือมากี่วัน · ไม่ส่ง = ไม่วาดแถบสายการถือครอง */
  nowMs?: number;
  /** มีสิทธิ์ asset:write — ปุ่มแก้ไขโผล่เฉพาะคนที่ทำได้จริง */
  canCorrect?: boolean;
  /** มีสิทธิ์ asset:delete (แอดมิน) — ปุ่มลบถาวรสำหรับล้างข้อมูลที่คีย์ตอนทดสอบระบบ */
  canDelete?: boolean;
  departments?: { id: number; name: string }[];
  /** สถานที่ที่เคยกรอกไว้จริงทั้งระบบ — ใช้ทำ Combobox ในไดอะล็อก "แก้รายการที่คีย์ผิด" */
  locations?: string[];
  /** ใช้ revalidate หน้ารายละเอียดเครื่องหลังลบ */
  assetId?: string;
}) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const [, startDelete] = useTransition();
  const [showAll, setShowAll] = useState(false);
  const [showVoided, setShowVoided] = useState(false);
  const [correcting, setCorrecting] = useState<MovementItem | null>(null);

  /** ลบถาวร — ต่างจาก "แก้ไข" ที่เก็บแถวเดิมไว้เป็นหลักฐาน ใช้เฉพาะล้างข้อมูลทดสอบ */
  async function onDelete(m: MovementItem, label: string) {
    const ok = await confirm({
      title: `ลบรายการ "${label}" ถาวร?`,
      description: "รายการจะหายจากประวัติอย่างถาวร กู้คืนไม่ได้ และไม่เหลือร่องรอยในไทม์ไลน์ (ต่างจาก “แก้ไข” ที่เก็บรายการเดิมไว้) — ถ้าเป็นการคีย์ผิดของงานจริง ให้ใช้ “แก้ไข” แทน · ถ้ารายการนี้เป็นตัวล่าสุด สถานะเครื่องจะถูกคำนวณใหม่จากรายการที่เหลือ",
      confirmLabel: "ลบถาวร",
      tone: "destructive",
    });
    if (!ok) return;
    const reason = await prompt({ title: "เหตุผลที่ลบ", label: "บันทึกลง audit log", defaultValue: "ข้อมูลทดสอบระบบ" });
    if (reason == null || !reason.trim()) return;
    startDelete(async () => {
      const r = await deleteMovementHard({
        movementId: m.id,
        reason,
        revalidatePaths: assetId ? [`/assets/item/${assetId}`] : undefined,
      });
      if (r.ok) { toast.success("ลบรายการแล้ว"); router.refresh(); }
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  const voidedCount = movements.filter((m) => m.voidedAt).length;
  const live = movements.filter((m) => !m.voidedAt);
  const source = showVoided ? movements : live;

  // ระยะเวลาถือครองคิดจากลิสต์เต็มเสมอ ไม่ใช่จากที่กำลังแสดง — ไม่งั้นตัวเลขจะเปลี่ยนตามการพับ/กางหน้าจอ
  const spans = holdSpans(
    movements
      .map((m) => ({ id: m.id, movementDate: toDate(m.movementDate) ?? new Date(0), voidedAt: m.voidedAt ?? null }))
  );

  if (movements.length === 0) {
    return <p className="nxai-empty">ยังไม่มีประวัติการเคลื่อนไหว</p>;
  }
  const hiddenCount = source.length - COLLAPSED_COUNT;
  const visible = showAll || hiddenCount <= 0 ? source : source.slice(0, COLLAPSED_COUNT);

  // สายการถือครอง (แบบ B: docs/mockups/asset-item-panels-nx-minimal-b.html) — แถบตามสัดส่วนเวลา คิดจากรายการที่ยังมีผลทั้งหมด
  const chain = nowMs == null ? [] : custodySegments(
    live.map((m) => ({ movementType: m.movementType, movementDate: toDate(m.movementDate) ?? new Date(0), who: m.toEmployee?.fullName ?? m.recipientName ?? null })),
    nowMs,
  );
  const sumDays = (k: string) => chain.filter((x) => x.kind === k).reduce((t, x) => t + x.days, 0);
  const firstDate = live.length > 0 ? toDate(live[live.length - 1].movementDate) : null;

  return (
    <>
      {chain.length > 0 && (
        <div className="nxai-chain">
          <div className="strip" role="img" aria-label={`สายการถือครอง: ${chain.map((x) => `${x.label} ${custodySpanLabel(x.days)}`).join(" แล้ว ")}`}>
            {chain.map((x, i) => (
              <span key={i} className={x.current ? "now" : x.kind === "user" ? undefined : x.kind} style={{ flex: Math.max(x.days, 1) }} title={`${x.label} · ${custodySpanLabel(x.days)}`}>
                {x.kind === "stock" ? "" : x.label}
              </span>
            ))}
          </div>
          <div className="scale"><span>{firstDate ? formatDate(firstDate) : ""}</span><span>{chain[chain.length - 1].current ? "วันนี้" : "สิ้นสุด"}</span></div>
          <ul className="nxai-keys">
            <li><i />อยู่กับผู้ใช้ {custodySpanLabel(sumDays("user"))}</li>
            {chain.some((x) => x.current) && <li><i className="now" />ผู้ถือปัจจุบัน</li>}
            {sumDays("shop") > 0 && <li><i className="shop" />อยู่ร้านซ่อม {custodySpanLabel(sumDays("shop"))}</li>}
            {chain.some((x) => x.kind === "stock") && <li><i className="stock" />อยู่คลัง {custodySpanLabel(sumDays("stock"))}</li>}
          </ul>
        </div>
      )}

      <ol className="nxai-log">
        {visible.map((m) => {
          const voided = Boolean(m.voidedAt);
          const key = m.movementType as MovementType;
          const label = MOVEMENT_TYPE_LABEL[key] ?? m.movementType;

          const eventDate = toDate(m.movementDate);
          const created = toDate(m.createdAt);
          const backdated = eventDate ? backdatedNote(eventDate, created) : null;

          const { from, to, extras } = journeySides({
            movementType: m.movementType,
            movementDate: eventDate ?? new Date(0),
            fromEmployee: m.fromEmployee, toEmployee: m.toEmployee, recipientName: m.recipientName,
            fromDepartment: m.fromDepartment, toDepartment: m.toDepartment,
            fromLocation: m.fromLocation, toLocation: m.toLocation,
          });
          const held = spans.get(m.id);
          const attachments = m.attachments ?? [];
          // เส้นทาง: ต้นทาง ไป ปลายทาง (+ แผนก/สถานที่ประกอบ)
          const way = [from?.label, to?.label].filter(Boolean).join(" ไป ");
          const tags = [
            m.documentNo ? `เอกสาร ${m.documentNo}` : null,
            attachments.length > 0 ? `แนบไฟล์ ${attachments.length} รายการ` : null,
            // ป้ายกำกับด้วยคำ ไม่ใช่แค่จางลง — ต้องอ่านออกโดยไม่พึ่งสี (DESIGN.md §6)
            voided ? "ยกเลิกแล้ว" : m.correctsMovementId != null ? "แก้ไขแล้ว" : null,
          ].filter(Boolean).join(" · ");
          const foot = [
            // คำนวณจากผลต่างของสองรายการที่ติดกัน — ไม่ต้องเก็บข้อมูลเพิ่มในฐานข้อมูล
            !voided && held != null ? `ห่างจากรายการก่อนหน้า ${held} วัน` : null,
            m.performedByEmail ? `บันทึกโดย ${m.performedByEmail}` : null,
            // เวลาที่แสดงมาจาก createdAt (ตอนคีย์) ส่วน movementDate ไม่มีเวลา — ถ้าคนละวันต้องกำกับ
            backdated,
          ].filter(Boolean).join(" · ");

          return (
            <li key={m.id} className={voided ? "void" : undefined}>
              <time>{formatDate(m.movementDate)}{created && <small>{formatTime(created)} น.</small>}</time>
              <b>{label}{to?.kind === "person" && !voided ? ` ${to.label}` : ""}{tags && <small>{tags}</small>}</b>
              <span>
                {voided
                  ? `${m.voidReason ?? "ยกเลิกรายการ"}${m.voidedByEmail ? ` · โดย ${m.voidedByEmail}` : ""}`
                  : [way, ...extras].filter(Boolean).join(" · ") || "ไม่ระบุต้นทางและปลายทาง"}
                {m.notes && <small>{m.notes}</small>}
                {foot && <small>{foot}</small>}
              </span>
              <div className="nxai-row">
                {canCorrect && !voided && (
                  <button type="button" className="nxai-btn sm ghost" onClick={() => setCorrecting(m)} aria-label={`แก้รายการ ${label} วันที่ ${formatDate(m.movementDate)}`}>แก้ไข</button>
                )}
                {/* ลบถาวร — แอดมินเท่านั้น สำหรับล้างข้อมูลที่คีย์ตอนทดสอบระบบ */}
                {canDelete && (
                  <button type="button" className="nxai-btn sm ghost danger" onClick={() => onDelete(m, label)} aria-label={`ลบรายการ ${label} วันที่ ${formatDate(m.movementDate)} ถาวร`}>ลบ</button>
                )}
              </div>
              {attachments.length > 0 && <div className="nxai-logfiles"><MovementAttachments movementId={m.id} attachments={attachments} /></div>}
            </li>
          );
        })}
      </ol>

      {(hiddenCount > 0 || voidedCount > 0) && (
        <div className="nxai-row">
          {hiddenCount > 0 && (
            <button type="button" className="nxai-btn sm ghost" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              {showAll ? "แสดงน้อยลง" : `แสดงทั้งหมด ${source.length} รายการ`}
            </button>
          )}
          {voidedCount > 0 && (
            <button type="button" className="nxai-btn sm ghost" onClick={() => setShowVoided((v) => !v)} aria-pressed={showVoided}>
              {showVoided ? "ซ่อนรายการที่ยกเลิก" : `แสดงรายการที่ยกเลิก ${voidedCount} รายการ`}
            </button>
          )}
        </div>
      )}

      {canCorrect && (
        <CorrectMovementDialog movement={correcting} departments={departments} locations={locations} onOpenChange={(v) => { if (!v) setCorrecting(null); }} />
      )}
      {dialog}
      {promptDialog}
    </>
  );
}
