"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import type { BoardSkill } from "./types";
import { NX_DLG } from "@/styles/nx-fonts";

export function SkillDialog({
  open,
  onOpenChange,
  skill,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = สร้างทักษะใหม่, มีค่า = แก้ชื่อทักษะเดิม */
  skill: BoardSkill | null;
  onSubmit: (input: { skillId: number | null; label: string }) => Promise<boolean>;
}) {
  const initialLabel = skill?.label ?? "";
  const [label, setLabel] = useState(initialLabel);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => { setLabel(skill?.label ?? ""); }, [skill, open]);

  const isDirty = open && label !== initialLabel;
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!saving) guardClose(v, onOpenChange); }}>
      <DialogContent className={NX_DLG}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!label.trim()) { setError("กรุณาระบุชื่อทักษะ"); return; }
            setError(undefined);
            setSaving(true);
            const ok = await onSubmit({ skillId: skill?.id ?? null, label: label.trim() });
            setSaving(false);
            if (ok) onOpenChange(false);
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>{skill ? "แก้ไขชื่อทักษะ" : "เพิ่มทักษะใหม่"}</DialogTitle>
          </DialogHeader>
          <Field label="ชื่อทักษะ" required error={error}>
            <Input placeholder="Network" value={label} onChange={(e) => { setLabel(e.target.value); if (error) setError(undefined); }} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => guardClose(false, onOpenChange)}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={saving}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
