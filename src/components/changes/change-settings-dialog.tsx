"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";
import { saveChangeSettings } from "@/lib/actions/changes";
import type { ChangeSystemRow, PersonOption } from "@/lib/changes-server";

type SysForm = { id?: number; code: string; name: string; description: string; ownerEmployeeId: string; sortOrder: number; isActive: boolean };

function PersonSelect({ value, onChange, employees, empty }: { value: string; onChange: (v: string) => void; employees: PersonOption[]; empty: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {employees.map((e) => <option key={e.id} value={String(e.id)}>{e.name}{e.hasLine ? "" : " (ยังไม่ผูก LINE)"}</option>)}
    </Select>
  );
}

/**
 * ตั้งผู้อนุมัติ (หัวหน้า IT · ผู้อำนวยการ · เจ้าของระบบรายระบบ) และรายชื่อระบบ — ผู้ดูแลระบบเท่านั้น
 * มีผลกับใบที่ส่งหลังบันทึก (ใบที่ส่งไปแล้วเก็บผู้อนุมัติของตัวเองไว้) · ระบบที่มีใบอยู่แล้วลบไม่ได้ ให้ปิดใช้งานแทน
 */
export function ChangeSettingsDialog({ systems, employees, itHeadEmployeeId, directorEmployeeId, onClose }: {
  systems: ChangeSystemRow[]; employees: PersonOption[]; itHeadEmployeeId: number | null; directorEmployeeId: number | null; onClose: () => void;
}) {
  const router = useRouter();
  const [init] = useState(() => ({
    itHead: itHeadEmployeeId ? String(itHeadEmployeeId) : "",
    director: directorEmployeeId ? String(directorEmployeeId) : "",
    systems: systems.map((s): SysForm => ({ id: s.id, code: s.code, name: s.name, description: s.description ?? "", ownerEmployeeId: s.ownerEmployeeId ? String(s.ownerEmployeeId) : "", sortOrder: s.sortOrder, isActive: s.isActive })),
  }));
  const [f, setF] = useState(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(JSON.stringify(f) !== JSON.stringify(init), confirm);
  const setSys = (i: number, patch: Partial<SysForm>) => {
    setF((s) => ({ ...s, systems: s.systems.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
    setErrors((e) => ({ ...e, [`code${i}`]: "", [`name${i}`]: "" }));
  };

  function save(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    f.systems.forEach((s, i) => {
      if (!/^[A-Za-z0-9_]{2,30}$/.test(s.code.trim())) errs[`code${i}`] = "รหัสใช้ A–Z 0–9 _ ยาว 2–30 ตัว";
      if (!s.name.trim()) errs[`name${i}`] = "กรอกชื่อระบบ";
    });
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await saveChangeSettings({
        itHeadEmployeeId: f.itHead ? Number(f.itHead) : null,
        directorEmployeeId: f.director ? Number(f.director) : null,
        systems: f.systems.map((s) => ({ id: s.id, code: s.code, name: s.name, description: s.description || null, ownerEmployeeId: s.ownerEmployeeId ? Number(s.ownerEmployeeId) : null, sortOrder: s.sortOrder, isActive: s.isActive })),
      });
      if (!r.ok) {
        if (r.fieldErrors) { setErrors(r.fieldErrors); focusFirstError(r.fieldErrors, { summaryRef }); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
        return;
      }
      toast.success("บันทึกสายอนุมัติแล้ว มีผลกับใบที่ส่งหลังจากนี้");
      onClose();
      router.refresh();
    });
  }

  return (
    <>
      {confirmDialog}
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { if (!v) onClose(); }); }}>
        <DialogContent className={cn(NX_DLG, "grid max-h-[calc(100dvh-32px)] max-w-[760px] gap-5 overflow-y-auto")} onInteractOutside={(e) => e.preventDefault()}>
          <div className="grid gap-1">
            <DialogTitle className="text-xl font-normal">ตั้งค่าสายอนุมัติ</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">
              มีผลกับใบที่ส่งหลังบันทึก · ผู้อนุมัติที่ผูก LINE แล้วได้การ์ดอนุมัติทาง LINE · ขั้นที่ยังไม่ได้ตั้งคน ผู้ดูแลระบบตัดสินแทน
            </DialogDescription>
          </div>
          <form className="contents" noValidate onSubmit={save}>
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Field label="หัวหน้า IT" hint="ขั้นแรกของทุกใบ (ยกเว้นงานมาตรฐาน)" id="f-itHead">
                <PersonSelect value={f.itHead} onChange={(v) => setF((s) => ({ ...s, itHead: v }))} employees={employees} empty="— ยังไม่ได้ตั้ง —" />
              </Field>
              <Field label="ผู้อำนวยการ" hint="ขั้นสุดท้ายของงานความเสี่ยงสูง" id="f-director">
                <PersonSelect value={f.director} onChange={(v) => setF((s) => ({ ...s, director: v }))} employees={employees} empty="— ยังไม่ได้ตั้ง —" />
              </Field>
            </div>

            <fieldset className="grid min-w-0 gap-3">
              <legend className="mb-1 text-sm font-medium">ระบบและเจ้าของระบบ</legend>
              <p className="m-0 text-[13px] text-muted-foreground">เจ้าของระบบอนุมัติงานความเสี่ยงกลางและสูงของระบบนั้น · ไม่ตั้ง = ข้ามขั้นนี้</p>
              {f.systems.map((s, i) => (
                <div key={s.id ?? `n${i}`} className={cn("grid grid-cols-1 gap-3 rounded-2xl border border-border p-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]", !s.isActive && "opacity-70")}>
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-3">
                    <Field label="รหัส" required error={errors[`code${i}`]} id={`f-code${i}`}>
                      <Input value={s.code} disabled={!!s.id} onChange={(e) => setSys(i, { code: e.target.value.toUpperCase() })} />
                    </Field>
                    <Field label="ชื่อ" required error={errors[`name${i}`]} id={`f-name${i}`}>
                      <Input value={s.name} maxLength={80} onChange={(e) => setSys(i, { name: e.target.value })} />
                    </Field>
                  </div>
                  <Field label="เจ้าของระบบ" id={`f-owner${i}`}>
                    <PersonSelect value={s.ownerEmployeeId} onChange={(v) => setSys(i, { ownerEmployeeId: v })} employees={employees} empty="— ไม่มีขั้นเจ้าของระบบ —" />
                  </Field>
                  <Field label="คำอธิบาย" id={`f-desc${i}`}>
                    <Input value={s.description} maxLength={150} onChange={(e) => setSys(i, { description: e.target.value })} />
                  </Field>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2.5 self-end text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={s.isActive} onChange={(e) => setSys(i, { isActive: e.target.checked })} />
                    ใช้งานอยู่ (ไม่ติ๊ก = ไม่ขึ้นเป็นตัวเลือกในใบใหม่)
                  </label>
                </div>
              ))}
              <Button type="button" variant="outline" className="justify-self-start"
                onClick={() => setF((s) => ({ ...s, systems: [...s.systems, { code: "", name: "", description: "", ownerEmployeeId: "", sortOrder: (s.systems.at(-1)?.sortOrder ?? 0) + 10, isActive: true }] }))}>
                <Plus aria-hidden="true" />เพิ่มระบบ
              </Button>
            </fieldset>

            <div className="sticky bottom-[-26px] z-[2] -mx-[26px] -mb-[26px] flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-card px-[26px] py-3.5 max-[560px]:bottom-[-20px] max-[560px]:-mx-[18px] max-[560px]:-mb-[20px] max-[560px]:px-[18px]">
              <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (v) => { if (!v) onClose(); })}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
