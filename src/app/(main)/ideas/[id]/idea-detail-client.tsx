"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { IdeaStatus, IdeaSystemTag } from "@prisma/client";
import { Lightbulb, Rocket, PauseCircle, Ban, Search, Trash2, Eye, EyeOff, ArrowRight } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { formatDateTime } from "@/lib/utils";
import { IDEA_STATUS_META, IDEA_SYSTEM_TAG_LABEL } from "@/lib/idea/status";
import { setIdeaStatus, toggleIdeaPublished, promoteIdeaToProject, deleteIdea } from "@/lib/actions/improvement-ideas";

export type IdeaDetailDto = {
  id: number;
  ideaNo: string;
  trackToken: string | null;
  reporterName: string;
  department: string | null;
  systemTag: IdeaSystemTag;
  title: string;
  description: string;
  /** ขั้น 2 ของ wizard สาธารณะ (2569-09-14) — ไม่บังคับ ผู้เสนออาจไม่กรอกทั้งคู่ */
  frequency: string | null;
  workaround: string | null;
  status: IdeaStatus;
  rejectionReason: string | null;
  published: boolean;
  rejectedAt: Date | null;
  promotedAt: Date | null;
  createdAt: Date;
  projectId: number | null;
  projectName: string | null;
  supporters: { id: number; employeeName: string; createdAt: Date }[];
};

export function IdeaDetailClient({ idea }: { idea: IdeaDetailDto }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const { prompt, dialog: promptDialog } = usePrompt();
  const { confirm, dialog: confirmDialog } = useConfirm();

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) {
    setError("");
    start(async () => {
      const res = await fn();
      if (!res.ok) { setError(res.error ?? "เกิดข้อผิดพลาด"); return; }
      onOk?.();
      router.refresh();
    });
  }

  const meta = IDEA_STATUS_META[idea.status];
  const terminal = idea.status === "rejected" || idea.status === "promoted";

  async function onReject() {
    const reason = await prompt({ title: "ปฏิเสธไอเดียนี้", label: "เหตุผล (ไม่บังคับ — ผู้เสนอเห็นได้จากหน้าติดตาม)", placeholder: "เช่น ซ้ำกับของที่ทำอยู่แล้ว" });
    if (reason == null) return; // กด "ยกเลิก" ใน dialog
    run(() => setIdeaStatus(idea.id, "rejected", reason || null));
  }

  async function onPromote() {
    const ok = await confirm({
      title: "ยกเป็นโครงการ?",
      description: `จะสร้างโครงการใหม่ชื่อ "${idea.title}" ใน /budget/projects ทันที (งบ 0 บาท เริ่มวันนี้ จบใน 90 วัน — ไปแก้รายละเอียดต่อที่หน้าโครงการเอง) ไอเดียนี้จะเปลี่ยนเป็น "ยกเป็นโครงการแล้ว" ทันที ย้อนกลับไม่ได้`,
      confirmLabel: "ยืนยันยกเป็นโครงการ",
    });
    if (!ok) return;
    setError("");
    start(async () => {
      const res = await promoteIdeaToProject(idea.id);
      if (!res.ok) { setError(res.error ?? "เกิดข้อผิดพลาด"); return; }
      router.refresh();
    });
  }

  async function onDelete() {
    const ok = await confirm({
      title: "ลบไอเดียนี้?",
      description: `"${idea.title}" จะถูกย้ายไปถังขยะ (กู้คืนได้จาก /settings/trash) — ใช้สำหรับไอเดียที่ซ้ำซ้อน/ทดสอบระบบเท่านั้น`,
      confirmLabel: "ลบ", tone: "destructive",
    });
    if (!ok) return;
    setError("");
    start(async () => {
      const res = await deleteIdea(idea.id);
      if (!res.ok) { setError(res.error ?? "เกิดข้อผิดพลาด"); return; }
      router.push("/ideas");
    });
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-1 lg:order-2">
        <SectionCard title="สถานะ & การดำเนินการ" icon={<Lightbulb className="h-4 w-4" />}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={meta.badge}>{meta.label}</Badge>
            {idea.published ? (
              <span className="inline-flex items-center gap-1 text-xs text-primary"><Eye className="h-3.5 w-3.5" aria-hidden="true" /> เผยแพร่แล้ว</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> ซ่อนอยู่</span>
            )}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          {idea.status === "promoted" && idea.projectId && (
            <p className="text-sm">
              ยกเป็นโครงการแล้ว:{" "}
              <Link href={`/budget/projects/${idea.projectId}`} className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2">
                {idea.projectName} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </p>
          )}
          {idea.status === "rejected" && idea.rejectionReason && (
            <p className="text-sm text-muted-foreground">เหตุผลที่ปฏิเสธ: {idea.rejectionReason}</p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {idea.status === "new" && (
              <Button size="sm" disabled={pending} onClick={() => run(() => setIdeaStatus(idea.id, "reviewing"))}><Search className="h-3.5 w-3.5" />เริ่มพิจารณา</Button>
            )}
            {(idea.status === "new" || idea.status === "reviewing") && (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setIdeaStatus(idea.id, "parked"))}><PauseCircle className="h-3.5 w-3.5" />พักไว้</Button>
            )}
            {idea.status === "parked" && (
              <Button size="sm" disabled={pending} onClick={() => run(() => setIdeaStatus(idea.id, "reviewing"))}><Search className="h-3.5 w-3.5" />กลับมาพิจารณา</Button>
            )}
            {!terminal && (
              <Button size="sm" disabled={pending} onClick={onPromote}><Rocket className="h-3.5 w-3.5" />ยกเป็นโครงการ</Button>
            )}
            {!terminal && (
              <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={onReject}><Ban className="h-3.5 w-3.5" />ปฏิเสธ</Button>
            )}
            {!terminal && (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => toggleIdeaPublished(idea.id, !idea.published))}>
                {idea.published ? <><EyeOff className="h-3.5 w-3.5" />ซ่อนจากหน้าคลัง</> : <><Eye className="h-3.5 w-3.5" />เผยแพร่บนหน้าคลัง</>}
              </Button>
            )}
            <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={onDelete}><Trash2 className="h-3.5 w-3.5" />ลบ (ซ้ำ/ทดสอบ)</Button>
          </div>
        </SectionCard>

        <SectionCard title="ข้อมูลผู้เสนอ">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-muted-foreground">ชื่อ-นามสกุล</dt><dd>{idea.reporterName}</dd></div>
            {idea.department && <div><dt className="text-xs text-muted-foreground">แผนก</dt><dd>{idea.department}</dd></div>}
            <div><dt className="text-xs text-muted-foreground">เกี่ยวกับระบบ</dt><dd>{IDEA_SYSTEM_TAG_LABEL[idea.systemTag]}</dd></div>
            <div><dt className="text-xs text-muted-foreground">เสนอเมื่อ</dt><dd>{formatDateTime(idea.createdAt)}</dd></div>
            {idea.trackToken && <div><dt className="text-xs text-muted-foreground">รหัสติดตาม</dt><dd className="font-mono">{idea.trackToken}</dd></div>}
          </dl>
        </SectionCard>

        <SectionCard title={`เจอปัญหาเดียวกัน (${idea.supporters.length})`}>
          {idea.supporters.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีใครสนับสนุน</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {idea.supporters.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">{s.employeeName}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(s.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <div className="space-y-4 lg:col-span-2 lg:order-1">
        <SectionCard title="รายละเอียดไอเดีย">
          <p className="whitespace-pre-wrap break-words text-sm">{idea.description}</p>
          {(idea.frequency || idea.workaround) && (
            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
              {idea.frequency && (
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">เจอบ่อยแค่ไหน</dt>
                  <dd className="break-words text-sm">{idea.frequency}</dd>
                </div>
              )}
              {idea.workaround && (
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">ตอนนี้ทำอย่างไรแทน</dt>
                  <dd className="break-words text-sm">{idea.workaround}</dd>
                </div>
              )}
            </div>
          )}
        </SectionCard>
      </div>

      {promptDialog}
      {confirmDialog}
    </div>
  );
}
