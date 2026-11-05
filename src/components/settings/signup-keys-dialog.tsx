"use client";

/**
 * ปุ่ม + หน้าต่าง "Key สมัคร" ในตั้งค่า › ผู้ใช้งาน (เฉพาะผู้ดูแลระบบ) — แบบ docs/mockups/signup-key.html
 * key เต็มโชว์ครั้งเดียวหลังกดออก (DB เก็บแค่ sha256) · หน้าสมัครคือ /join (actions/signup-join.ts)
 * หน้าต่างอยู่นอก .nasx → ใช้ token กลาง (hsl(var(--…))) ผ่านคลาส Tailwind ของ ui/
 */
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { KeyRound, Copy, TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { NX_DLG } from "@/styles/nx-fonts";
import { formatDate, formatDateTime } from "@/lib/utils";
import { issueSignupKey, listSignupKeys, revokeSignupKey, type SignupKeyRow } from "@/lib/actions/signup-keys";
import { SIGNUP_KEY_DAYS, SIGNUP_KEY_DEFAULT_DAYS, signupKeyStatus, type SignupKeyStatus } from "@/lib/signup-key.pure";

const STATUS_LABEL: Record<SignupKeyStatus, string> = { waiting: "รอใช้", used: "ใช้แล้ว", expired: "หมดอายุ", revoked: "ยกเลิกแล้ว" };
const STATUS_CLS: Record<SignupKeyStatus, string> = {
  waiting: "border-primary/50 text-primary-bright",
  used: "border-border text-foreground",
  expired: "border-border text-muted-foreground",
  revoked: "border-border text-muted-foreground",
};

/** เวลาปัจจุบันสำหรับคิดสถานะ key — เรียกหลังโหลดรายการเท่านั้น ไม่ใช่ตอน render */
const nowEpoch = () => Date.now();

export function SignupKeysButton({ waitingCount }: { waitingCount: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="nxr-btn" onClick={() => setOpen(true)} title="ออก key ให้เจ้าหน้าที่ IT คนใหม่สมัครเองที่หน้า /join">
        <KeyRound aria-hidden="true" />Key สมัคร{waitingCount > 0 ? ` · ${waitingCount}` : ""}
      </button>
      {open && <SignupKeysDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function SignupKeysDialog({ onClose }: { onClose: () => void }) {
  const [keys, setKeys] = useState<SignupKeyRow[] | null>(null);
  const [note, setNote] = useState("");
  const [days, setDays] = useState(String(SIGNUP_KEY_DEFAULT_DAYS));
  const [issued, setIssued] = useState<{ key: string; expiresAt: string } | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [copyErr, setCopyErr] = useState(false);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const reload = async () => {
    const r = await listSignupKeys();
    if (r.ok) { setKeys(r.keys); setNowMs(nowEpoch()); } else toast.error(r.error);
  };
  useEffect(() => {
    let alive = true;
    listSignupKeys().then((r) => {
      if (!alive) return;
      if (r.ok) { setKeys(r.keys); setNowMs(nowEpoch()); } else toast.error(r.error);
    });
    return () => { alive = false; };
  }, []);

  const link = typeof window !== "undefined" ? `${window.location.origin}/join` : "/join";

  const issue = () => start(async () => {
    const r = await issueSignupKey({ note, days: Number(days) });
    if (!r.ok) { toast.error(r.error); return; }
    setIssued({ key: r.key, expiresAt: r.expiresAt });
    setNote("");
    await reload();
  });

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setCopyErr(false); toast.success(`คัดลอก${what}แล้ว`); }
    catch { setCopyErr(true); }
  };

  const revoke = async (k: SignupKeyRow) => {
    const ok = await confirm({
      title: `ยกเลิก key ${k.prefix}-····?`,
      description: "คนที่ถือ key นี้จะสมัครไม่ได้อีก ยกเลิกแล้วเปิดกลับไม่ได้ ต้องออก key ใหม่แทน",
      confirmLabel: "ยกเลิก key",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await revokeSignupKey(k.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ยกเลิก key แล้ว");
      await reload();
    });
  };

  const detail = (k: SignupKeyRow, st: SignupKeyStatus) => {
    const parts: string[] = [];
    if (k.note) parts.push(k.note);
    if (st === "used") parts.push(`สมัครโดย ${k.usedByEmail ?? "-"} ${formatDate(k.usedAt)}`);
    if (st === "revoked") parts.push(`ยกเลิกโดย ${k.revokedBy ?? "-"} ${formatDate(k.revokedAt)}`);
    parts.push(`ออกโดย ${k.createdBy} ${formatDate(k.createdAt)}`);
    if (st === "waiting") parts.push(`หมดอายุ ${formatDateTime(k.expiresAt)}`);
    if (st === "expired") parts.push(`หมดอายุ ${formatDate(k.expiresAt)} ไม่มีใครใช้`);
    return parts.join(" · ");
  };

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !pending) onClose(); }}>
      <DialogContent className={`${NX_DLG} max-w-[560px]`} onInteractOutside={(e) => { if (issued) e.preventDefault(); }}>
        {confirmDialog}
        <DialogHeader>
          <DialogTitle>Key สมัครเป็นผู้ใช้</DialogTitle>
          <DialogDescription>ให้เจ้าหน้าที่ IT คนใหม่สมัครเองที่หน้า /join · ได้สิทธิ์เจ้าหน้าที่ IT · ใช้ได้ครั้งเดียว</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,150px)] gap-3 max-[480px]:grid-cols-[minmax(0,1fr)]">
            <Field label="ออกให้ใคร" hint="ไม่บังคับ — ไว้จำว่า key นี้ให้ใคร">
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="เช่น น้องใหม่ฝ่าย IT เริ่มงาน 1 ธ.ค." />
            </Field>
            <Field label="ใช้ได้ภายใน">
              <Select value={days} onChange={(e) => setDays(e.target.value)}>
                {SIGNUP_KEY_DAYS.map((d) => <option key={d} value={String(d)}>{d} วัน</option>)}
              </Select>
            </Field>
          </div>

          {issued && (
            <div className="grid gap-3 rounded-2xl border border-primary/50 bg-primary/[0.07] p-4" role="status">
              <span className="break-all font-mono text-[clamp(20px,6vw,28px)] font-medium tracking-[0.12em]">{issued.key}</span>
              <span className="break-all font-mono text-[13.5px] text-muted-foreground">{link}</span>
              <span className="flex items-start gap-2 text-[13px] leading-relaxed text-warm">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                จด key ไว้ตอนนี้ — ปิดหน้าต่างแล้วดูอีกไม่ได้ · หมดอายุ {formatDateTime(issued.expiresAt)} น. · ใช้ได้ครั้งเดียว
              </span>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => copy(issued.key, " key ")}><Copy aria-hidden="true" />คัดลอก key</Button>
                <Button type="button" variant="outline" onClick={() => copy(`สมัครเป็นผู้ใช้ระบบ Nexus: ${link}\nKey สมัคร: ${issued.key}`, "ลิงก์และ key ")}><Copy aria-hidden="true" />คัดลอกลิงก์ + key</Button>
              </div>
              {copyErr && <p className="m-0 text-[13px] text-destructive" role="alert">คัดลอกไม่สำเร็จ — เลือกข้อความด้านบนแล้วคัดลอกเอง</p>}
            </div>
          )}

          <div className="grid gap-2">
            <p className="m-0 text-[13px] font-medium text-muted-foreground">key ที่ออกไว้</p>
            {keys == null ? (
              <p className="m-0 text-sm text-muted-foreground" role="status">กำลังโหลด…</p>
            ) : keys.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">ยังไม่เคยออก key</p>
            ) : (
              <ul className="m-0 grid max-h-[320px] list-none overflow-y-auto border-t border-border p-0">
                {keys.map((k) => {
                  const st = nowMs == null ? "waiting" : signupKeyStatus(k, nowMs);
                  return (
                    <li key={k.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-border py-3">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1">
                        <code className="font-mono text-sm tracking-[0.08em]">{k.prefix}-····</code>
                        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-px text-[13px] ${STATUS_CLS[st]}`}>
                          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />{STATUS_LABEL[st]}
                        </span>
                      </div>
                      {st === "waiting" && (
                        <Button type="button" variant="outline" className="row-span-2" disabled={pending} onClick={() => revoke(k)} aria-label={`ยกเลิก key ${k.prefix}`}>ยกเลิก</Button>
                      )}
                      <p className="col-start-1 m-0 break-words text-[13px] text-muted-foreground">{detail(k, st)}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>ปิด</Button>
          <Button type="button" onClick={issue} disabled={pending}>{pending ? "กำลังออก key…" : issued ? "ออก key อีกอัน" : "ออก key"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
