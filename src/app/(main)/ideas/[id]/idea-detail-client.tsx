"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import type { IdeaStatus, IdeaSystemTag } from "@prisma/client";
import { Lightbulb, Rocket, PauseCircle, Ban, Search, Trash2, Eye, EyeOff, ArrowRight, Users } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { formatDate, formatDateTime } from "@/lib/utils";
import { IDEA_STATUS_META, IDEA_SYSTEM_TAG_LABEL } from "@/lib/idea/status";
import { setIdeaStatus, toggleIdeaPublished, promoteIdeaToProject, deleteIdea } from "@/lib/actions/improvement-ideas";

/**
 * เส้นทาง "บวก" เดียวกับที่หน้าติดตามสาธารณะ /track-idea ใช้ (new → reviewing → promoted) —
 * parked/rejected ไม่ใช่ก้าวถัดไปของเส้นทางนี้ (ปักไว้ที่ T-B: parked ไม่ใช่ความล้มเหลว ไม่ใช่ขั้น
 * ระหว่างทาง) จึงแยกเป็นข้อความอธิบายต่างหาก ไม่ยัดใส่ StepTracker เดียวกัน — ให้แอดมินเห็นภาพวงจร
 * ชีวิตของไอเดียแบบเดียวกับที่ผู้เสนอเห็น (สอดคล้องกันทั้งสองฝั่ง) แทนที่จะมีแค่ badge เปล่า ๆ
 */
const STEP_ORDER = ["new", "reviewing", "promoted"] as const;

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
  supporters: { id: number; employeeName: string; department: string | null; createdAt: Date }[];
};

export function IdeaDetailClient({ idea }: { idea: IdeaDetailDto }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { prompt, dialog: promptDialog } = usePrompt();
  const { confirm, dialog: confirmDialog } = useConfirm();

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) {
    start(async () => {
      const res = await fn();
      if (!res.ok) { toast.error(res.error ?? "เกิดข้อผิดพลาด"); return; }
      onOk?.();
      router.refresh();
    });
  }

  const meta = IDEA_STATUS_META[idea.status];
  const terminal = idea.status === "rejected" || idea.status === "promoted";

  const onPositivePath = idea.status === "new" || idea.status === "reviewing" || idea.status === "promoted";
  const currentIndex = onPositivePath ? STEP_ORDER.indexOf(idea.status as (typeof STEP_ORDER)[number]) : -1;
  const stepItems: StepItem[] = STEP_ORDER.map((s, i) => ({
    key: s,
    label: s === "new" ? "เสนอไอเดีย" : s === "reviewing" ? "กำลังพิจารณา" : "ยกเป็นโครงการแล้ว",
    state: currentIndex < 0 ? "todo" : i < currentIndex ? "done" : i === currentIndex ? "active" : "todo",
  }));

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
    start(async () => {
      const res = await promoteIdeaToProject(idea.id);
      if (!res.ok) { toast.error(res.error ?? "เกิดข้อผิดพลาด"); return; }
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
    start(async () => {
      const res = await deleteIdea(idea.id);
      if (!res.ok) { toast.error(res.error ?? "เกิดข้อผิดพลาด"); return; }
      router.push("/ideas");
    });
  }

  return (
    <div className="space-y-4">
      {/* Hero เต็มความกว้าง — สถานะ + วงจรชีวิตไอเดีย + ปุ่มสั่งการ รวมจุดเดียวที่เห็นก่อนสุดเสมอ
          (เดิมถูกบีบอยู่ในคอลัมน์ข้าง 1/3 ทั้งที่เป็นสิ่งที่แอดมินต้องใช้ตัดสินใจก่อนอ่านอย่างอื่น) */}
      <SectionCard title="สถานะ & การดำเนินการ" icon={<Lightbulb className="h-4 w-4" />}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={meta.badge}>{meta.label}</Badge>
          {idea.published ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-primary"><Eye className="h-3.5 w-3.5" aria-hidden="true" /> เผยแพร่บนหน้าคลังแล้ว</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground"><EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> ซ่อนจากหน้าคลัง</span>
          )}
        </div>

        {idea.status === "parked" && (
          <p className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
            พักไว้พิจารณาต่อ — ยังไม่ถูกปฏิเสธ รอโอกาส/งบประมาณที่เหมาะสม ไม่มีกำหนดเวลาที่แน่นอน
          </p>
        )}
        {idea.status === "rejected" && (
          <div className="space-y-1 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <p className="font-medium">ไอเดียนี้ถูกปฏิเสธแล้ว</p>
            {idea.rejectionReason && <p className="text-destructive/90">เหตุผล: {idea.rejectionReason}</p>}
          </div>
        )}
        {idea.status === "promoted" && idea.projectId && (
          <p className="rounded-xl border border-primary/25 bg-primary/10 px-4 py-3 text-sm text-primary">
            ยกเป็นโครงการแล้ว:{" "}
            <Link href={`/budget/projects/${idea.projectId}`} className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
              {idea.projectName} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </p>
        )}

        {onPositivePath && <StepTracker steps={stepItems} />}

        {/* กลุ่มปุ่มสั่งงาน (เริ่มพิจารณา/พักไว้/ยกเป็นโครงการ/เผยแพร่) รวมแถวเดียว แยกจากปุ่มทำลาย
            (ปฏิเสธ/ลบ) ด้วยเส้นคั่นด้านล่าง — เดิมวางปนกันแถวเดียวหมด เสี่ยงกดพลาด */}
        <div className="flex flex-wrap gap-2 pt-1">
          {idea.status === "new" && (
            <Button size="sm" loading={pending} onClick={() => run(() => setIdeaStatus(idea.id, "reviewing"))}><Search className="h-3.5 w-3.5" />เริ่มพิจารณา</Button>
          )}
          {idea.status === "parked" && (
            <Button size="sm" loading={pending} onClick={() => run(() => setIdeaStatus(idea.id, "reviewing"))}><Search className="h-3.5 w-3.5" />กลับมาพิจารณา</Button>
          )}
          {!terminal && (
            <Button size="sm" loading={pending} onClick={onPromote}><Rocket className="h-3.5 w-3.5" />ยกเป็นโครงการ</Button>
          )}
          {(idea.status === "new" || idea.status === "reviewing") && (
            <Button size="sm" variant="outline" loading={pending} onClick={() => run(() => setIdeaStatus(idea.id, "parked"))}><PauseCircle className="h-3.5 w-3.5" />พักไว้</Button>
          )}
          {!terminal && (
            <Button size="sm" variant="outline" loading={pending} onClick={() => run(() => toggleIdeaPublished(idea.id, !idea.published))}>
              {idea.published ? <><EyeOff className="h-3.5 w-3.5" />ซ่อนจากหน้าคลัง</> : <><Eye className="h-3.5 w-3.5" />เผยแพร่บนหน้าคลัง</>}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          {!terminal && (
            <Button size="sm" variant="ghost" className="text-destructive" loading={pending} onClick={onReject}><Ban className="h-3.5 w-3.5" />ปฏิเสธ</Button>
          )}
          <Button size="sm" variant="ghost" className="text-destructive" loading={pending} onClick={onDelete}><Trash2 className="h-3.5 w-3.5" />ลบ (ซ้ำ/ทดสอบ)</Button>
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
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

          <SectionCard
            title="เจอปัญหาเดียวกัน"
            icon={<Users className="h-4 w-4" />}
            actions={<span className="text-sm font-semibold tabular-nums text-foreground">{idea.supporters.length}</span>}
          >
            {idea.supporters.length === 0 ? (
              <p className="text-sm text-muted-foreground">ยังไม่มีใครสนับสนุน</p>
            ) : (
              <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {idea.supporters.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 rounded-lg border border-border/70 bg-background/40 p-2.5">
                    <Avatar name={s.employeeName} size={32} className="text-xs" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{s.employeeName}</p>
                      {s.department && <p className="truncate text-xs text-muted-foreground">{s.department}</p>}
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(s.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4 lg:col-span-1">
          <SectionCard title="ข้อมูลผู้เสนอ">
            <dl className="space-y-2 text-sm">
              <div><dt className="text-xs text-muted-foreground">ชื่อ-นามสกุล</dt><dd>{idea.reporterName}</dd></div>
              {idea.department && <div><dt className="text-xs text-muted-foreground">แผนก</dt><dd>{idea.department}</dd></div>}
              <div><dt className="text-xs text-muted-foreground">เกี่ยวกับระบบ</dt><dd>{IDEA_SYSTEM_TAG_LABEL[idea.systemTag]}</dd></div>
              <div><dt className="text-xs text-muted-foreground">เสนอเมื่อ</dt><dd>{formatDate(idea.createdAt)}</dd></div>
              {idea.trackToken && <div><dt className="text-xs text-muted-foreground">รหัสติดตาม</dt><dd className="font-mono" translate="no">{idea.trackToken}</dd></div>}
            </dl>
          </SectionCard>
        </div>
      </div>

      {promptDialog}
      {confirmDialog}
    </div>
  );
}
