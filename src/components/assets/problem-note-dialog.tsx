"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertOctagon, StickyNote, Plus, CheckCircle2, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/utils";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createProblemNote, markProblemNoteResolved } from "@/lib/actions/asset-problem-notes";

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

  return (
    <div className="space-y-3">
      {/* flex-wrap — หัวข้อ + ปุ่ม "เพิ่มโน้ต"/"บันทึกสาเหตุ" ไม่ wrap เดิม กว้างเกินจอมือถือ
          320-412px ปุ่มท้ายแถวล้นขอบขวาแล้วโดน overflow-hidden ของ layout ตัดหายเงียบๆ
          (ผู้ใช้แจ้ง 2569-08-28 — สแกนหน้า /assets/item/[id] ที่ 320-412px) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
          <AlertOctagon className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> สาเหตุที่แท้จริง & โน้ตภายใน
        </h2>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => openDialog("note")}>
            <StickyNote className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่มโน้ต
          </Button>
          <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => openDialog("problem")}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> บันทึกสาเหตุ
          </Button>
        </div>
      </div>

      {notes.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          ยังไม่มีบันทึก — ถ้าเครื่องนี้เสียซ้ำๆ ลองบันทึกสาเหตุที่แท้จริงไว้ หรือถ้ามีเรื่องอื่นต้องจดจำเฉพาะเครื่อง (เช่น &ldquo;user คนนี้บ่นเรื่อง WiFi ช้า เช็คทุกเดือน&rdquo;) ใช้ &ldquo;เพิ่มโน้ต&rdquo; ได้เลย
        </p>
      ) : (
        <ol className="space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg border border-border px-3 py-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="mb-1 inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-0.5 text-2xs font-medium text-muted-foreground">
                    {n.kind === "note" ? <StickyNote className="h-2.5 w-2.5" aria-hidden="true" /> : <AlertOctagon className="h-2.5 w-2.5" aria-hidden="true" />}
                    {n.kind === "note" ? "โน้ต" : "สาเหตุที่แท้จริง"}
                  </span>
                  <p className="font-medium text-foreground">{n.rootCause}</p>
                  {n.permanentFix && <p className="mt-0.5 text-muted-foreground">แนวทางแก้ถาวร: {n.permanentFix}</p>}
                </div>
                {n.kind === "problem" && (
                  <button
                    type="button"
                    onClick={() => toggleResolved(n.id, !n.resolved)}
                    disabled={pending}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium transition-colors ${
                      n.resolved
                        ? "border-primary/30 bg-primary/15 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {n.resolved ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : <Circle className="h-3 w-3" aria-hidden="true" />}
                    {n.resolved ? "แก้ถาวรแล้ว" : "ยังไม่แก้ถาวร"}
                  </button>
                )}
              </div>
              <p className="mt-1 text-2xs text-muted-foreground">{n.recordedByEmail ?? "-"} · {formatDateTime(n.createdAt)}</p>
            </li>
          ))}
        </ol>
      )}

      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, setOpen); }}>
        <DialogContent>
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
    </div>
  );
}
