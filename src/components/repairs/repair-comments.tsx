"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, Trash2, MessageSquare } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils";
import { addRepairComment, deleteRepairComment } from "@/lib/actions/repairs";

export type RepairCommentItem = { id: number; body: string; authorEmail: string | null; createdAt: string };

export function RepairComments({ repairTicketId, comments, currentEmail }: { repairTicketId: number; comments: RepairCommentItem[]; currentEmail: string | null }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();

  function submit() {
    const text = body.trim();
    if (!text) return;
    start(async () => {
      const r = await addRepairComment({ repairTicketId, body: text });
      if (r.ok) { setBody(""); router.refresh(); }
      else toast.error(r.error ?? "บันทึกความคิดเห็นไม่สำเร็จ");
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter ส่งความคิดเห็น (⌘/Ctrl+Enter ก็ใช้ได้เหมือนกัน) · Shift+Enter ขึ้นบรรทัดใหม่
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
  }

  function remove(id: number) {
    if (!confirm("ลบความคิดเห็นนี้?")) return;
    start(async () => {
      const r = await deleteRepairComment({ id });
      if (r.ok) router.refresh();
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="เขียนความคิดเห็น/บันทึกความคืบหน้า… (Enter เพื่อส่ง, Shift+Enter ขึ้นบรรทัดใหม่)"
          className="min-h-[44px] flex-1"
        />
        <Button size="sm" className="gap-1.5 self-end" disabled={pending || !body.trim()} onClick={submit}>
          <Send className="h-3.5 w-3.5" aria-hidden="true" /> ส่ง
        </Button>
      </div>
      {comments.length === 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" /> ยังไม่มีความคิดเห็น
        </p>
      ) : (
        <ol className="space-y-2">
          {comments.map((c) => (
            <li key={c.id} className="group rounded-lg border border-border px-3 py-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <p className="whitespace-pre-wrap text-foreground">{c.body}</p>
                {c.authorEmail === currentEmail && (
                  <button
                    onClick={() => remove(c.id)}
                    aria-label="ลบความคิดเห็นนี้"
                    className="shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-1 text-2xs text-muted-foreground">{c.authorEmail ?? "ไม่ทราบผู้เขียน"} · {formatDateTime(c.createdAt)}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
