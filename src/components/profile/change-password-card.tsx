"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { KeyRound, Eye, EyeOff, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { changeOwnPassword } from "@/lib/actions/users";

/** เปลี่ยนรหัสผ่านของตัวเอง (ธีม nx) — ปุ่มเปิดเสมอ กดแล้วบอกข้อผิดพลาดใต้ช่อง (DESIGN.md §7) */
export function ChangePasswordCard() {
  const [pending, start] = useTransition();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [tried, setTried] = useState(false);

  const longEnough = pw.length >= 8;
  const same = longEnough && pw === confirm;
  const pwError = !longEnough && (pw.length > 0 || tried) ? "รหัสสั้นเกินไป ต้องมีอย่างน้อย 8 ตัว" : null;
  const confirmError = pw !== confirm && (confirm.length > 0 || (tried && longEnough)) ? "รหัสผ่านสองช่องไม่ตรงกัน" : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!same) return;
    start(async () => {
      const r = await changeOwnPassword({ password: pw });
      if (r.ok) { toast.success("เปลี่ยนรหัสผ่านเรียบร้อย"); setPw(""); setConfirm(""); setTried(false); }
      else toast.error(r.error ?? "เปลี่ยนรหัสไม่สำเร็จ");
    });
  }

  const type = show ? "text" : "password";

  return (
    <section className="nx-card nx-still" aria-label="รหัสผ่าน">
      <form className="nxme-sec" onSubmit={submit} noValidate>
        <div className="nxme-sh"><h2>เปลี่ยนรหัสผ่าน</h2></div>
        <div className="nxme-pw">
          <div className="nxme-f">
            <label htmlFor="new-password">รหัสผ่านใหม่</label>
            <div className="nxme-inw">
              <input
                id="new-password" type={type} autoComplete="new-password" value={pw}
                onChange={(e) => setPw(e.target.value)}
                aria-invalid={pwError ? true : undefined} aria-describedby={pwError ? "new-password-error" : undefined}
              />
              <button type="button" className="nxme-eye" aria-pressed={show} aria-label="แสดงรหัสผ่าน" onClick={() => setShow((v) => !v)}>
                {show ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </div>
            {pwError && <p className="nxme-err" id="new-password-error">{pwError}</p>}
          </div>
          <div className="nxme-f">
            <label htmlFor="confirm-password">ยืนยันรหัสผ่าน</label>
            <div className="nxme-inw">
              <input
                id="confirm-password" type={type} autoComplete="new-password" value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                aria-invalid={confirmError ? true : undefined} aria-describedby={confirmError ? "confirm-password-error" : undefined}
              />
            </div>
            {confirmError && <p className="nxme-err" id="confirm-password-error">{confirmError}</p>}
          </div>
        </div>
        <div className="nxme-pwf">
          <ul className="nxme-rule">
            <li className={cn(longEnough && "ok")}>อย่างน้อย 8 ตัว</li>
            <li className={cn(same && "ok")}>สองช่องตรงกัน</li>
          </ul>
          <button type="submit" className="nxr-btn pri" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <KeyRound aria-hidden="true" />}บันทึกรหัสใหม่
          </button>
        </div>
      </form>
    </section>
  );
}
