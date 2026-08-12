"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, formatTime } from "@/lib/utils";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { deleteMovementHard } from "@/lib/actions/assets";
import { HelpCircle, ChevronDown, ChevronUp, Ban, PencilLine, ArrowRight, Paperclip, Trash2 } from "lucide-react";
import { MovementAttachments, type Attachment } from "./movement-attachments";
import { CorrectMovementDialog } from "./correct-movement-dialog";
import { MOVEMENT_TYPE_LABEL, MOVEMENT_TYPE_ICON, MOVEMENT_TYPE_PILL } from "@/lib/movement-type";
import { journeySides, initials, holdSpans, backdatedNote, type JourneySide } from "@/lib/movement-journey";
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

/** ชิปคน/สถานที่ — คนมีวงกลมอักษรย่อนำหน้า จะได้แยกออกจากสถานที่โดยไม่ต้องพึ่งสี */
function SideChip({ side }: { side: JourneySide }) {
  if (!side) return null;
  const person = side.kind === "person";
  return (
    <span
      className={`inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${
        person ? "border-border bg-card text-foreground" : "border-border bg-muted/60 text-muted-foreground"
      }`}
    >
      {person && (
        <span
          aria-hidden="true"
          className="flex h-[1.125rem] w-[1.125rem] shrink-0 items-center justify-center rounded-full bg-primary/15 text-2xs font-bold text-primary"
        >
          {initials(side.label)}
        </span>
      )}
      <span className="truncate">{side.label}</span>
    </span>
  );
}

export function MovementTimeline({
  movements, canCorrect = false, canDelete = false, departments = [], locations = [], assetId,
}: {
  movements: MovementItem[];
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
    return <p className="text-xs text-muted-foreground">ยังไม่มีประวัติการเคลื่อนไหว</p>;
  }
  const hiddenCount = source.length - COLLAPSED_COUNT;
  const visible = showAll || hiddenCount <= 0 ? source : source.slice(0, COLLAPSED_COUNT);

  return (
    <>
      <ul className="divide-y divide-border/60">
        {visible.map((m) => {
          const voided = Boolean(m.voidedAt);
          const key = m.movementType as MovementType;
          const known = Boolean(MOVEMENT_TYPE_LABEL[key]);
          const label = known ? MOVEMENT_TYPE_LABEL[key] : m.movementType;
          const Icon = known ? MOVEMENT_TYPE_ICON[key] : HelpCircle;
          const pill = known ? MOVEMENT_TYPE_PILL[key] : "text-muted-foreground border-border bg-muted/60";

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

          return (
            <li
              key={m.id}
              className={`grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-3 py-3 sm:grid-cols-[6.25rem_minmax(0,1fr)] sm:gap-x-4 ${voided ? "opacity-60" : ""}`}
            >
              {/* คอลัมน์เวลา — ชิดขวา ตัวเลขตรงกันทุกแถวด้วย tabular-nums จึงกวาดตาไล่เวลาได้ในครั้งเดียว */}
              <div className="pt-0.5 text-right">
                <p className="text-xs font-semibold tabular-nums leading-tight text-foreground">
                  {formatDate(m.movementDate)}
                </p>
                {created && (
                  <p className="text-2xs tabular-nums text-muted-foreground">{formatTime(created)} น.</p>
                )}
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${voided ? "border-border bg-muted/60 text-muted-foreground" : pill}`}>
                    {voided ? <Ban className="h-3 w-3" aria-hidden="true" /> : <Icon className="h-3 w-3" aria-hidden="true" />}
                    <span className={voided ? "line-through" : ""}>{label}</span>
                  </span>

                  {m.documentNo && (
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-2xs tabular-nums text-muted-foreground" translate="no">
                      {m.documentNo}
                    </span>
                  )}
                  {attachments.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-2xs text-muted-foreground">
                      <Paperclip className="h-3 w-3" aria-hidden="true" />
                      <span className="tabular-nums">{attachments.length}</span>
                    </span>
                  )}
                  {/* ป้ายกำกับด้วยคำ ไม่ใช่แค่จางลง — ต้องอ่านออกโดยไม่พึ่งสี (DESIGN.md §6) */}
                  {voided && (
                    <span className="rounded-md border border-border px-1.5 py-0.5 text-2xs font-medium text-muted-foreground">ยกเลิกแล้ว</span>
                  )}
                  {m.correctsMovementId != null && !voided && (
                    <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-2xs font-medium text-primary">แก้ไขแล้ว</span>
                  )}

                  {canCorrect && !voided && (
                    <button
                      type="button"
                      onClick={() => setCorrecting(m)}
                      aria-label={`แก้รายการ ${label} วันที่ ${formatDate(m.movementDate)}`}
                      className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <PencilLine className="h-3 w-3" aria-hidden="true" /> แก้ไข
                    </button>
                  )}
                  {/* ลบถาวร — แอดมินเท่านั้น สำหรับล้างข้อมูลที่คีย์ตอนทดสอบระบบ
                      ไม่มี ml-auto เพราะปุ่ม "แก้ไข" ดันมาแล้ว (ถ้าไม่มีสิทธิ์แก้ ตัวนี้ดันเอง) */}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(m, label)}
                      aria-label={`ลบรายการ ${label} วันที่ ${formatDate(m.movementDate)} ถาวร`}
                      className={`${canCorrect && !voided ? "" : "ml-auto "}inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40`}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" /> ลบ
                    </button>
                  )}
                </div>

                {/* เส้นทาง: ต้นทาง → ปลายทาง — ข้อมูลที่ตารางเก็บไว้ครบแต่หน้าจอเดิมไม่เคยแสดง */}
                {!voided && (from || to) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SideChip side={from} />
                    {from && to && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    <SideChip side={to} />
                    {extras.map((e) => (
                      <span key={e} className="inline-flex max-w-full items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground">
                        <span className="truncate">{e}</span>
                      </span>
                    ))}
                  </div>
                )}

                {voided && (
                  <p className="text-xs text-muted-foreground">
                    {m.voidReason ?? "ยกเลิกรายการ"}{m.voidedByEmail ? ` · โดย ${m.voidedByEmail}` : ""}
                  </p>
                )}

                {m.notes && <p className="text-xs text-muted-foreground/80">{m.notes}</p>}

                <p className="text-2xs text-muted-foreground/70">
                  {/* คำนวณจากผลต่างของสองรายการที่ติดกัน — ไม่ต้องเก็บข้อมูลเพิ่มในฐานข้อมูลเลย */}
                  {!voided && held != null && (
                    <span className="text-muted-foreground">
                      ห่างจากรายการก่อนหน้า <span className="font-semibold tabular-nums">{held}</span> วัน
                    </span>
                  )}
                  {!voided && held != null && (m.performedByEmail || backdated) && " · "}
                  {m.performedByEmail && <span>บันทึกโดย {m.performedByEmail}</span>}
                  {/* เวลาที่แสดงมาจาก createdAt (ตอนคีย์) ส่วน movementDate ไม่มีเวลา — ถ้าคนละวันต้องกำกับ ไม่งั้นเข้าใจผิด */}
                  {backdated && <span className="text-amber-600 dark:text-amber-400"> · {backdated}</span>}
                </p>

                {attachments.length > 0 && <MovementAttachments movementId={m.id} attachments={attachments} />}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-4">
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            {showAll ? <>แสดงน้อยลง <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /></> : <>แสดงทั้งหมด ({source.length}) <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /></>}
          </button>
        )}
        {voidedCount > 0 && (
          <button
            type="button"
            onClick={() => setShowVoided((v) => !v)}
            aria-pressed={showVoided}
            className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
          >
            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
            {showVoided ? "ซ่อนรายการที่ยกเลิก" : `แสดงรายการที่ยกเลิก (${voidedCount})`}
          </button>
        )}
      </div>

      {canCorrect && (
        <CorrectMovementDialog movement={correcting} departments={departments} locations={locations} onOpenChange={(v) => { if (!v) setCorrecting(null); }} />
      )}
      {dialog}
      {promptDialog}
    </>
  );
}
