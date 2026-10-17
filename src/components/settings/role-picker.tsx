"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { setUserRoles } from "@/lib/actions/users";
import { cn } from "@/lib/utils";
import { NX_DLG } from "@/styles/nx-fonts";

export type RoleOption = { id: number; key: string; name: string; description: string | null; isSystemAdmin: boolean };

const RoleOptionsContext = createContext<RoleOption[]>([]);
export const RoleOptionsProvider = RoleOptionsContext.Provider;
export const useRoleOptions = () => useContext(RoleOptionsContext);

/** บทบาทตั้งต้นที่ใช้เป็นค่าเริ่มต้นตอนสร้างผู้ใช้ (เจ้าหน้าที่) */
export function defaultRoleIds(options: RoleOption[]): number[] {
  const staff = options.find((r) => r.key === "staff");
  return staff ? [staff.id] : options[0] ? [options[0].id] : [];
}

/** เลือกบทบาทได้หลายอัน (ติ๊ก) — สิทธิ์ของผู้ใช้ = ผลรวมของทุกบทบาทที่ติ๊ก · ต้องเลือกอย่างน้อย 1 */
export function RolePicker({ value, onChange, disabled, className }: { value: number[]; onChange: (ids: number[]) => void; disabled?: boolean; className?: string }) {
  const options = useRoleOptions();
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div className={cn("flex flex-col gap-1.5", className)} role="group" aria-label="บทบาท">
      {options.map((r) => (
        <label key={r.id} className={cn("flex min-h-11 cursor-pointer items-start gap-2 rounded-xl border border-border px-3 py-2 text-sm md:min-h-0", value.includes(r.id) && "border-primary/40 bg-primary/[0.06]", disabled && "opacity-60")}>
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={value.includes(r.id)} disabled={disabled} onChange={() => toggle(r.id)} />
          <span className="min-w-0">
            <span className="font-medium">{r.name}</span>
            {r.isSystemAdmin && <span className="ml-1.5 text-2xs text-primary">ได้ทุกสิทธิ์</span>}
            {r.description && <span className="block text-2xs text-muted-foreground">{r.description}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}

/** แก้บทบาทของผู้ใช้ที่มีอยู่ — บันทึกทันที (เฉพาะผู้ดูแลระบบ · ฝั่ง server เช็คซ้ำและกันผู้ดูแลคนสุดท้ายหาย) */
export function UserRolesDialog({ userId, userName, current, open, onOpenChange }: { userId: number; userName: string; current: number[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [ids, setIds] = useState(current);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const save = () => {
    if (ids.length === 0) { setError("เลือกอย่างน้อย 1 บทบาท"); return; }
    start(async () => {
      const r = await setUserRoles({ id: userId, roleIds: ids });
      if (!r.ok) { setError(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("บันทึกบทบาทแล้ว");
      onOpenChange(false);
      router.refresh();
    });
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!pending) { if (o) { setIds(current); setError(""); } onOpenChange(o); } }}>
      <DialogContent className={NX_DLG}>
        <DialogHeader>
          <DialogTitle>บทบาทของ {userName}</DialogTitle>
          <DialogDescription>สิทธิ์ที่ได้ = ผลรวมของทุกบทบาทที่เลือก</DialogDescription>
        </DialogHeader>
        <RolePicker value={ids} onChange={(v) => { setIds(v); setError(""); }} />
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter className="mt-3">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>ยกเลิก</Button>
          <Button type="button" variant="primary" loading={pending} onClick={save}>บันทึก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** ปุ่มแสดงบทบาทปัจจุบัน (กดเพื่อแก้) — ใช้ในหัวโปรไฟล์ผู้ใช้ */
export function RolesButton({ names, onClick }: { names: string[]; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-[9px] py-0.5 text-[10.5px] font-semibold text-primary hover:bg-primary/15" aria-label="แก้ไขบทบาท">
      <ShieldCheck className="h-3 w-3" aria-hidden="true" /> {names.length ? names.join(" + ") : "ยังไม่มีบทบาท"}
    </button>
  );
}
