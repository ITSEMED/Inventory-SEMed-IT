"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/utils";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createProblemNote, markProblemNoteResolved } from "@/lib/actions/asset-problem-notes";
import { NX_DLG } from "@/styles/nx-fonts";

export type NoteKind = "problem" | "note";

export type ProblemNoteItem = {
  id: number;
  kind: NoteKind;
  rootCause: string;
  permanentFix: string | null;
  resolved: boolean;
  recordedByEmail: string | null;
  createdAt: string;
};

const KIND_TAB: { value: NoteKind; label: string }[] = [
  { value: "problem", label: "สาเหตุที่แท้จริง" },
  { value: "note", label: "โน้ตทั่วไป" },
];

/** การ์ดบันทึกสาเหตุที่แท้จริง (root cause) + โน้ตทั่วไปต่ออุปกรณ์ (เช่น พฤติกรรมผู้ใช้/สิ่งที่ต้องเช็คประจำ) */
export function ProblemNotesCard({ assetId, assetIdStr, notes }: { assetId: number; assetIdStr: string; notes: ProblemNoteItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<NoteKind>("problem");
  const [rootCause, setRootCause] = useState("");
  const [rootCauseError, setRootCauseError] = useState("");
  const [permanentFix, setPermanentFix] = useState("");

  function openDialog(initialKind: NoteKind) {
    setKind(initialKind);
    setRootCauseError("");
    setOpen(true);
  }

  const isDirty = open && (rootCause !== "" || permanentFix !== "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rootCause.trim()) { setRootCauseError(kind === "note" ? "กรุณากรอกโน้ต" : "กรุณากรอกสาเหตุที่แท้จริง"); return; }
    setRootCauseError("");
    start(async () => {
      const r = await createProblemNote({ assetId, assetIdStr, kind, rootCause, permanentFix: kind === "problem" ? (permanentFix || null) : null });
      if (r.ok) {
        toast.success("บันทึกแล้ว");
        setOpen(false); setRootCause(""); setPermanentFix("");
        router.refresh();
      } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function toggleResolved(id: number, resolved: boolean) {
    start(async () => {
      const r = await markProblemNoteResolved({ id, assetIdStr, resolved });
      if (r.ok) router.refresh();
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  // แบบ B "ปัญหาและวิธีแก้" (docs/mockups/asset-item-panels-nx-minimal-b.html): "เสียเพราะ" คู่กับ "แก้ถาวรด้วย" สองฝั่ง
  // ฝั่งขวาว่าง = ยังไม่มีวิธีแก้ · โน้ตทั่วไปแยกไว้ข้างล่าง (ไม่ใช่ปัญหา ไม่มีสถานะแก้/ไม่แก้)
  const problems = notes.filter((n) => n.kind !== "note");
  const memos = notes.filter((n) => n.kind === "note");
  const open_ = problems.filter((n) => !n.resolved).length;

  return (
    <>
      <div className="nxai-sech">
        <h2>ปัญหาและวิธีแก้</h2>
        <small>
          {notes.length === 0 ? "ยังไม่มีบันทึก"
            : [problems.length > 0 ? (open_ > 0 ? `ยังไม่แก้ถาวร ${open_} เรื่อง` : `แก้ถาวรครบ ${problems.length} เรื่อง`) : null, memos.length > 0 ? `โน้ต ${memos.length}` : null].filter(Boolean).join(" · ")}
        </small>
      </div>

      {notes.length === 0 && (
        <p className="nxai-empty">ถ้าเครื่องนี้เสียซ้ำ ๆ บันทึกสาเหตุที่แท้จริงไว้ หรือถ้ามีเรื่องอื่นต้องจดจำเฉพาะเครื่อง (เช่น ผู้ใช้คนนี้บ่นเรื่อง WiFi ช้า เช็กทุกเดือน) ใช้ “เพิ่มโน้ต”</p>
      )}

      {problems.length > 0 && (
        <ul className="nxai-pairs">
          {problems.map((n) => (
            <li key={n.id} className={n.resolved ? "done" : undefined}>
              <div className="side">
                <small>เสียเพราะ · {formatDateTime(n.createdAt)}</small>
                <b>{n.rootCause}</b>
                <small>บันทึกโดย {n.recordedByEmail ?? "-"}</small>
              </div>
              <span className="arrow" aria-hidden="true" />
              <div className="side">
                <small>แก้ถาวรด้วย</small>
                {n.permanentFix ? <p>{n.permanentFix}</p> : <p className="nxai-dim">ยังไม่ได้บันทึกวิธีแก้ถาวร</p>}
                <div className="nxai-sw">
                  <span>แก้ถาวรแล้ว<small>{n.resolved ? "ทำแล้ว" : "ยังไม่ได้ทำ"}</small></span>
                  <button type="button" aria-pressed={n.resolved} aria-label={`แก้ถาวรแล้ว: ${n.rootCause.slice(0, 60)}`} disabled={pending} onClick={() => toggleResolved(n.id, !n.resolved)} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {memos.length > 0 && (
        <>
          <h3 className="nxai-h3">โน้ตภายใน</h3>
          <ul className="nxai-memo">
            {memos.map((n) => (
              <li key={n.id}><b>{n.rootCause}</b><span>{n.recordedByEmail ?? "-"} · {formatDateTime(n.createdAt)}</span></li>
            ))}
          </ul>
        </>
      )}

      <div className="nxai-row">
        <button type="button" className="nxai-btn sm" onClick={() => openDialog("problem")}>บันทึกสาเหตุ</button>
        <button type="button" className="nxai-btn sm" onClick={() => openDialog("note")}>เพิ่มโน้ต</button>
      </div>

      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, setOpen); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>{kind === "note" ? "เพิ่มโน้ตทั่วไป" : "บันทึกสาเหตุที่แท้จริง"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <div className="inline-flex w-fit rounded-lg border border-border p-0.5">
                {KIND_TAB.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setKind(t.value)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      kind === t.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <Field label={kind === "note" ? "โน้ต" : "สาเหตุที่แท้จริง (Root Cause)"} required error={rootCauseError}>
                <Textarea
                  value={rootCause}
                  onChange={(e) => { setRootCause(e.target.value); if (rootCauseError) setRootCauseError(""); }}
                  placeholder={kind === "note" ? "เช่น user คนนี้บ่นเรื่อง WiFi ช้า เช็คทุกเดือน" : "เช่น สายไฟ adapter หลวมจากโรงงาน ทำให้เครื่องดับกะทันหันซ้ำๆ"}
                />
              </Field>
              {kind === "problem" && (
                <Field label="แนวทางแก้ถาวร (ถ้ามี)">
                  <Textarea value={permanentFix} onChange={(e) => setPermanentFix(e.target.value)} placeholder="เช่น เปลี่ยน adapter รุ่นใหม่ทั้งหมดในรุ่นนี้" />
                </Field>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
