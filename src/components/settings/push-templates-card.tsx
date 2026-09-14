"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { BellRing, RotateCcw, Save } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { savePushTemplate, resetPushTemplate, type PushTemplateRow } from "@/lib/actions/push-template";
import { PUSH_TEMPLATE_PLACEHOLDERS, PUSH_TEMPLATE_SAMPLE_VARS, renderPushTemplate } from "@/lib/push-template";

/** การ์ดแก้ข้อความแม่แบบของ Web Push ต่อหมวด — แอดมินแก้เองได้ไม่ต้องแก้โค้ด
 *  (ต่างจากหมวดที่แต่ละคนเลือกจะรับ/ไม่รับ — อันนั้นแก้ที่ /profile ของแต่ละคนเอง) */
export function PushTemplatesCard({ rows }: { rows: PushTemplateRow[] }) {
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
          <BellRing className="h-4 w-4 text-primary" aria-hidden="true" /> ข้อความแจ้งเตือนนอกเว็บ (Web Push)
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          แก้ข้อความที่เด้งเป็น Windows/Chrome notification ต่อหมวดคำร้อง — ใช้{" "}
          {PUSH_TEMPLATE_PLACEHOLDERS.map((p, i) => (
            <span key={p.key}>
              <code className="rounded bg-muted px-1">{`{${p.key}}`}</code> ({p.label})
              {i < PUSH_TEMPLATE_PLACEHOLDERS.length - 1 ? ", " : ""}
            </span>
          ))}{" "}
          แทนค่าจริงได้
        </p>
      </div>
      <div className="space-y-3">
        {rows.map((r) => (
          <PushTemplateItem key={r.category} row={r} />
        ))}
      </div>
    </Card>
  );
}

function PushTemplateItem({ row }: { row: PushTemplateRow }) {
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(row.template.title);
  const [body, setBody] = useState(row.template.body);
  const [isCustom, setIsCustom] = useState(row.isCustom);
  const preview = renderPushTemplate({ title, body }, PUSH_TEMPLATE_SAMPLE_VARS);
  const dirty = title !== row.template.title || body !== row.template.body;

  function save() {
    start(async () => {
      const r = await savePushTemplate(row.category, title, body);
      if (r.ok) { toast.success(`บันทึกข้อความ "${row.label}" แล้ว`); setIsCustom(true); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  function reset() {
    start(async () => {
      const r = await resetPushTemplate(row.category);
      if (r.ok) {
        toast.success(`กลับไปใช้ข้อความเริ่มต้นของ "${row.label}" แล้ว`);
        // ไม่มี default template ส่งมาให้ตรงนี้ — รีเฟรชหน้าง่ายกว่าดึงค่าเริ่มต้นมาเทียบเอง
        window.location.reload();
      } else toast.error(r.error ?? "รีเซ็ตไม่สำเร็จ");
    });
  }

  return (
    <div className="rounded-xl border border-border p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          {row.label}
          {isCustom ? (
            <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-2xs font-medium text-primary">ตั้งเองแล้ว</span>
          ) : (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">ค่าเริ่มต้น</span>
          )}
        </p>
        {isCustom && (
          <Button variant="ghost" size="sm" className="h-7 gap-1 text-2xs" disabled={pending} onClick={reset}>
            <RotateCcw className="h-3 w-3" aria-hidden="true" /> กลับค่าเริ่มต้น
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="หัวข้อ (title)">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </Field>
        <Field label="เนื้อหา (body)">
          <Input value={body} onChange={(e) => setBody(e.target.value)} maxLength={300} />
        </Field>
      </div>
      <div className="mt-2 rounded-lg border border-border/70 bg-foreground/[0.02] px-2.5 py-2">
        <p className="text-2xs uppercase tracking-wide text-muted-foreground">ตัวอย่างที่จะเห็นจริง</p>
        <p className="mt-0.5 truncate text-xs font-medium text-foreground">{preview.title || "(ว่าง)"}</p>
        <p className="truncate text-2xs text-muted-foreground">{preview.body || "(ว่าง)"}</p>
      </div>
      <div className="mt-2 flex justify-end">
        <Button size="sm" className="h-8 gap-1 text-xs" disabled={pending || !dirty || !title.trim() || !body.trim()} onClick={save}>
          <Save className="h-3.5 w-3.5" aria-hidden="true" /> บันทึก
        </Button>
      </div>
    </div>
  );
}
