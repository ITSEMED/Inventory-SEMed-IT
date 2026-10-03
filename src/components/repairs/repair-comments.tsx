"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, Trash2, MessageSquare } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/use-confirm";
import { formatDateTime, cn } from "@/lib/utils";
import { addRepairComment, deleteRepairComment } from "@/lib/actions/repairs";

/** authorName = ชื่อที่หาได้จากอีเมล (หน้า server เติมให้) ไม่ส่งมา = แสดงอีเมลเหมือนเดิม · authorEmail=null คือข้อความจากผู้แจ้งในหน้าติดตาม */
export type RepairCommentItem = { id: number; body: string; authorEmail: string | null; authorName?: string | null; createdAt: string; internal: boolean };
export type RepairCommentTarget = { repairTicketId: number; repairRequestId?: never } | { repairRequestId: number; repairTicketId?: never };

export function RepairComments({ target, comments, currentEmail, onChanged }: { target: RepairCommentTarget; comments: RepairCommentItem[]; currentEmail: string | null; onChanged?: () => void }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  /**
   * ⚠️ ค่าเริ่มต้นคือ "บันทึกภายใน" (ผู้แจ้งไม่เห็น) ตั้งแต่ 2569-09-06 — กลับด้านจากเดิม
   * ตั้งแต่หน้าติดตามของผู้แจ้งโชว์คอมเมนต์ที่ internal=false ได้จริง ทิศทางที่พลาดแล้วเสียหายน้อยกว่า
   * คือ "ผู้แจ้งไม่เห็นทั้งที่อยากให้เห็น" (พิมพ์ซ้ำได้) ไม่ใช่ "ผู้แจ้งเห็นทั้งที่ไม่ควรเห็น" (เรียกคืนไม่ได้)
   * ติ๊กช่อง = ตั้งใจคุยกับผู้แจ้ง
   */
  const [replyToReporter, setReplyToReporter] = useState(false);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  function submit() {
    const text = body.trim();
    if (!text) return;
    start(async () => {
      const r = await addRepairComment({ ...target, body: text, internal: !replyToReporter });
      // มี onChanged (เช่น panel รายการ) แล้ว = ผู้เรียก refetch เองอยู่แล้ว ไม่ต้อง router.refresh() ซ้ำ
      if (r.ok) { setBody(""); if (onChanged) onChanged(); else router.refresh(); }
      else toast.error(r.error ?? "บันทึกความคิดเห็นไม่สำเร็จ");
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter ส่งความคิดเห็น (⌘/Ctrl+Enter ก็ใช้ได้เหมือนกัน) · Shift+Enter ขึ้นบรรทัดใหม่
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
  }

  async function remove(id: number) {
    if (!(await confirm({ title: "ลบความคิดเห็นนี้?", description: "กู้คืนไม่ได้", tone: "destructive" }))) return;
    start(async () => {
      const r = await deleteRepairComment({ id });
      if (r.ok) { if (onChanged) onChanged(); else router.refresh(); }
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-3">
      {confirmDialog}
      <div className="space-y-1.5">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="บันทึกภายใน… (Enter เพื่อส่ง, Shift+Enter ขึ้นบรรทัดใหม่) — ติ๊ก “ตอบผู้แจ้ง” ถ้าต้องการให้ผู้แจ้งเห็น"
          className="min-h-[44px]"
        />
        <div className="flex items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 text-2xs text-muted-foreground">
            <input type="checkbox" className="h-3.5 w-3.5 accent-[hsl(var(--primary))]" checked={replyToReporter} onChange={(e) => setReplyToReporter(e.target.checked)} />
            ตอบผู้แจ้ง (ผู้แจ้งเห็นข้อความนี้ในหน้าติดตาม)
          </label>
          <Button size="sm" className="gap-1.5" disabled={pending || !body.trim()} onClick={submit}>
            <Send className="h-3.5 w-3.5" aria-hidden="true" /> ส่ง
          </Button>
        </div>
      </div>
      {comments.length === 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" /> ยังไม่มีความคิดเห็น
        </p>
      ) : (
        <ol className="space-y-2">
          {comments.map((c) => (
            <li key={c.id} className={cn("group rounded-lg border px-3 py-2 text-xs", c.internal ? "border-border" : "border-primary/25 bg-primary/[0.05]")}>
              <div className="flex items-start justify-between gap-2">
                <p className="whitespace-pre-wrap text-foreground">{c.body}</p>
                {c.authorEmail === currentEmail && (
                  <button
                    onClick={() => remove(c.id)}
                    aria-label="ลบความคิดเห็นนี้"
                    className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {/* ต้องเป็น <div> ไม่ใช่ <p> — <Badge> เรนเดอร์เป็น <div> (ดู components/ui/badge.tsx)
                  ซึ่งซ้อนใน <p> ไม่ได้ตามสเปก HTML เบราว์เซอร์จะปิด <p> ให้เองก่อนถึง <div> ทำให้ DOM
                  ฝั่ง client ไม่ตรงกับที่ server ส่งมา → hydration error จริงบนหน้ารายละเอียดคำร้อง
                  (บั๊กเดิมที่บันทึกไว้ใน handoff 2569-09-04 ว่าเจอแล้วแต่ยังไม่ได้แก้) */}
              <div className="mt-1 flex items-center gap-1.5 text-2xs text-muted-foreground">
                <span title={c.authorEmail ?? undefined}>{c.authorEmail ? (c.authorName ?? c.authorEmail) : "ผู้แจ้ง (จากหน้าติดตาม)"}</span> · {formatDateTime(c.createdAt)}
                {c.internal
                  ? <Badge variant="secondary" className="text-2xs">ภายใน</Badge>
                  : <Badge variant="active" className="text-2xs">ผู้แจ้งเห็นได้</Badge>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
