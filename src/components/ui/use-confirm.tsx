"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * ยืนยันก่อนทำ แบบเรียกเป็น promise — สลับจาก `window.confirm` ได้ทีละบรรทัด
 *
 *   const { confirm, dialog } = useConfirm();
 *   if (!(await confirm({ title: "ลบชั้นนี้?", description: "…" }))) return;
 *   …
 *   return (<>{เนื้อหา}{dialog}</>);
 *
 * ทำไมต้องเลิกใช้ `window.confirm` (DESIGN.md §11): กล่องของเบราว์เซอร์ไม่เข้าธีม
 * บล็อกทั้งเธรด บนมือถือขึ้นชื่อโดเมนแทนบริบทที่ผู้ใช้กำลังทำ และบางเบราว์เซอร์
 * ให้กด "ไม่ต้องแสดงอีก" ซึ่งทำให้การยืนยันหายไปเงียบ ๆ ทั้งหน้า
 *
 * ⚠️ **ห้าม `await confirm()` ข้างใน `startTransition`** (บั๊กจริง 2569-08-28 ที่ปุ่ม
 * "ยกเลิกถือครอง" ในหน้าตั้งค่า): React 19 ถือ async callback ที่ส่งให้ `startTransition`
 * เป็น "Action" แล้วหน่วง commit ของ state update ทุกตัวข้างในไว้จนกว่า action จะจบ
 * → `setOpts()` ที่สั่งเปิดกล่องไม่ถูก commit → กล่องไม่โผล่ → promise ไม่มีวัน resolve
 * → action ไม่จบ = deadlock (กดปุ่มแล้วเงียบสนิท ไม่มี error ใน console เลย และ `isPending`
 * ค้าง true จนกว่าจะ refresh หน้า) ให้ถามยืนยันให้เสร็จก่อน แล้วค่อยเปิด transition:
 *
 *   const ok = await confirm({ … });
 *   if (!ok) return;
 *   startTransition(async () => { await serverAction(); });
 */
export type ConfirmOptions = {
  title: string;
  /** อธิบายผลที่จะเกิด ไม่ใช่แค่ถามซ้ำ */
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "destructive" | "default";
};

export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpts(null);
  }, []);

  const confirm = useCallback((o: ConfirmOptions) => {
    // ถ้ามีกล่องค้างอยู่ ให้ถือว่าอันเก่าถูกยกเลิก — กัน promise ค้างไม่ resolve ตลอดกาล
    resolver.current?.(false);
    setOpts(o);
    return new Promise<boolean>((resolve) => { resolver.current = resolve; });
  }, []);

  const dialog = (
    <ConfirmDialog
      open={opts != null}
      onOpenChange={(v) => { if (!v) settle(false); }}
      title={opts?.title ?? ""}
      description={opts?.description ?? ""}
      confirmLabel={opts?.confirmLabel}
      cancelLabel={opts?.cancelLabel}
      tone={opts?.tone}
      onConfirm={() => settle(true)}
    />
  );

  return { confirm, dialog };
}

/**
 * กล่องกรอกข้อความสั้น ๆ แทน `window.prompt` — ใช้แบบเดียวกับ useConfirm
 *
 *   const { prompt, dialog } = usePrompt();
 *   const name = await prompt({ title: "ชื่อชั้น", defaultValue: floor.name });
 *   if (name == null) return;   // กดยกเลิก
 */
export function usePrompt() {
  const [opts, setOpts] = useState<PromptOptions | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const resolver = useRef<((v: string | null) => void) | null>(null);

  const settle = useCallback((v: string | null) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
    setError(undefined);
  }, []);

  const prompt = useCallback((o: PromptOptions) => {
    resolver.current?.(null);
    setValue(o.defaultValue ?? "");
    setError(undefined);
    setOpts(o);
    return new Promise<string | null>((resolve) => { resolver.current = resolve; });
  }, []);

  // null = ยกเลิกเสมอ · ช่องบังคับกรอกเป็นค่าตั้งต้น ส่ง opts.optional มาเมื่อเว้นว่างได้
  // ปุ่มยังเปิดเสมอ (loading-buttons) กดว่างแล้วขึ้น error ใต้ช่องแทนการ disable ล่วงหน้า
  function trySubmit() {
    const v = value.trim();
    if (!v && !opts?.optional) { setError("กรุณากรอกข้อมูล"); return; }
    settle(v);
  }

  const dialog = (
    <Dialog open={opts != null} onOpenChange={(v) => { if (!v) settle(null); }}>
      <DialogContent className={`${NX_DLG} max-w-sm`}>
        <DialogHeader>
          <DialogTitle>{opts?.title ?? ""}</DialogTitle>
          {opts?.description && <DialogDescription>{opts.description}</DialogDescription>}
        </DialogHeader>
        <Field label={opts?.label ?? opts?.title ?? ""} required={!opts?.optional} error={error}>
          <Input
            autoFocus
            value={value}
            onChange={(e) => { setValue(e.target.value); if (error) setError(undefined); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); trySubmit(); } }}
            placeholder={opts?.placeholder}
          />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => settle(null)}>ยกเลิก</Button>
          <Button onClick={trySubmit}>{opts?.confirmLabel ?? "บันทึก"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { prompt, dialog };
}

export type PromptOptions = {
  title: string;
  description?: ReactNode;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
  /** เว้นว่างแล้วกดยืนยันได้ (คืน "") — ใช้กับช่องที่ไม่บังคับ เช่น เหตุผลตอนไม่ผ่านไอเดีย · null ยังแปลว่ากดยกเลิก */
  optional?: boolean;
};
