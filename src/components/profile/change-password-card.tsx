"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { KeyRound, Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { changeOwnPassword } from "@/lib/actions/users";

export function ChangePasswordCard() {
  const [pending, start] = useTransition();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");

  const tooShort = pw.length > 0 && pw.length < 8;
  const mismatch = confirm.length > 0 && pw !== confirm;
  const valid = pw.length >= 8 && pw === confirm;

  function submit() {
    if (!valid) return;
    start(async () => {
      const r = await changeOwnPassword({ password: pw });
      if (r.ok) { toast.success("เปลี่ยนรหัสผ่านเรียบร้อย"); setPw(""); setConfirm(""); }
      else toast.error(r.error ?? "เปลี่ยนรหัสไม่สำเร็จ");
    });
  }

  return (
    <Card className="p-6">
      <div className="mb-4 flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
          <KeyRound className="h-4 w-4 text-primary" />
        </div>
        <div>
          <h3 className="font-manrope text-sm font-semibold text-foreground">เปลี่ยนรหัสผ่าน</h3>
          <p className="text-xs text-muted-foreground">ตั้งรหัสผ่านใหม่ของบัญชีตัวเอง (อย่างน้อย 8 ตัว)</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <Label htmlFor="new-password">รหัสผ่านใหม่</Label>
          <Input id="new-password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="อย่างน้อย 8 ตัว" />
          {tooShort && <p className="text-xs text-destructive">รหัสสั้นเกินไป</p>}
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="confirm-password">ยืนยันรหัสผ่าน</Label>
          <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {mismatch && <p className="text-xs text-destructive">รหัสผ่านไม่ตรงกัน</p>}
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" size="sm" className="gap-1.5" loading={pending} disabled={!valid} onClick={submit}>
          {!pending && <Check className="h-3.5 w-3.5" />} บันทึกรหัสใหม่
        </Button>
      </div>
    </Card>
  );
}
