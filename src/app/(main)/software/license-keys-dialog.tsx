"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Plus, Eye, EyeOff, Trash2, Link2, Unlink, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import {
  addLicenseKeys, assignLicenseKey, unassignLicenseKey, deleteLicenseKey, revealLicenseKey,
} from "@/lib/actions/license-keys";

export type KeyLite = {
  id: number;
  masked: string;
  status: "available" | "assigned";
  assetId: string | null;
  deviceName: string | null;
};
type Computer = { id: number; assetId: string; deviceName: string | null };

export function LicenseKeysDialog({
  licenseId, softwareName, keys, computers, open: openProp, onOpenChange,
}: {
  licenseId: number;
  softwareName: string | null;
  keys: KeyLite[];
  computers: Computer[];
  /** ส่งมา = ผู้เรียกคุมการเปิดปิดเอง (เปิดจากเมนูของใบสิทธิ์ในหน้า /software) และไม่วาดปุ่มเปิดของตัวเอง */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const [openState, setOpenState] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const setOpen = (v: boolean) => { if (!controlled) setOpenState(v); onOpenChange?.(v); };
  const [pending, start] = useTransition();
  const [paste, setPaste] = useState("");
  const [revealed, setRevealed] = useState<Record<number, string>>({});
  const [assigning, setAssigning] = useState<number | null>(null); // keyId being assigned
  const [pcQuery, setPcQuery] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();

  const available = keys.filter((k) => k.status === "available");
  const assigned = keys.filter((k) => k.status === "assigned");

  const filteredPc = useMemo(() => {
    const q = pcQuery.trim().toLowerCase();
    const list = q ? computers.filter((c) => [c.assetId, c.deviceName].some((v) => (v ?? "").toLowerCase().includes(q))) : computers;
    return list.slice(0, 40);
  }, [computers, pcQuery]);

  const doAdd = () => {
    start(async () => {
      const r = await addLicenseKeys(licenseId, paste);
      if (r.ok) { toast.success(`เพิ่ม ${r.added} คีย์เข้าคลัง`); setPaste(""); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const doReveal = (id: number) => {
    if (revealed[id]) { setRevealed((s) => { const n = { ...s }; delete n[id]; return n; }); return; }
    start(async () => {
      const r = await revealLicenseKey(id);
      if (r.ok) setRevealed((s) => ({ ...s, [id]: r.key ?? "" })); else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const doAssign = (keyId: number, assetDbId: number) => {
    start(async () => {
      const r = await assignLicenseKey(keyId, assetDbId);
      if (r.ok) { toast.success("ผูกคีย์กับเครื่องแล้ว"); setAssigning(null); setPcQuery(""); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const doUnassign = (id: number) => start(async () => { const r = await unassignLicenseKey(id); if (r.ok) { toast.success("ถอดคีย์กลับคลังแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  const doDelete = async (id: number) => {
    if (!(await confirm({ title: "ลบคีย์นี้ออกจากคลัง?", description: "คีย์จะหายจากคลังถาวร", tone: "destructive" }))) return;
    start(async () => { const r = await deleteLicenseKey(id); if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  };

  return (
    <>
      {confirmDialog}
      {!controlled && (
        <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
          <KeyRound className="h-3.5 w-3.5" /> คีย์
          {keys.length > 0 && <span className="ml-0.5 rounded bg-primary/15 px-1 text-2xs text-primary">{available.length}/{keys.length}</span>}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-primary" /> คลังคีย์ — {softwareName ?? "-"}</DialogTitle>
          </DialogHeader>

          {/* เพิ่มคีย์ */}
          <div className="rounded-xl border border-border p-3">
            <p className="mb-1.5 text-xs font-semibold text-foreground">เพิ่มคีย์เข้าคลัง</p>
            <Textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={3}
              placeholder={"วางคีย์ได้หลายอัน — บรรทัดละ 1 คีย์\nXXXXX-XXXXX-XXXXX-XXXXX-XXXXX\nYYYYY-YYYYY-YYYYY-YYYYY-YYYYY"}
              className="font-mono text-xs" />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-2xs text-muted-foreground">คีย์จะถูกเข้ารหัส AES-256 ก่อนเก็บ</span>
              <Button variant="primary" size="sm" className="gap-1 text-xs" disabled={pending || !paste.trim()} onClick={doAdd}>
                <Plus className="h-3 w-3" /> เพิ่มเข้าคลัง
              </Button>
            </div>
          </div>

          {/* คลัง (ว่าง) */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-primary">ในคลัง · ว่าง ({available.length})</p>
            <div className="space-y-1">
              {available.length === 0 && <p className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">ยังไม่มีคีย์ว่างในคลัง</p>}
              {available.map((k) => (
                <div key={k.id} className="rounded-lg border border-border bg-card px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 font-mono text-xs text-foreground">{revealed[k.id] ?? `••••• ${k.masked}`}</span>
                    <button onClick={() => doReveal(k.id)} className="rounded p-1 text-muted-foreground hover:text-foreground" title="ดูคีย์">
                      {revealed[k.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button onClick={() => { setAssigning(assigning === k.id ? null : k.id); setPcQuery(""); }} className="rounded p-1 text-primary hover:bg-primary/10" title="ผูกกับเครื่อง">
                      <Link2 className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => doDelete(k.id)} className="rounded p-1 text-destructive hover:bg-destructive/10" title="ลบ"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  {assigning === k.id && (
                    <div className="mt-2 border-t border-border pt-2">
                      <div className="relative mb-1.5">
                        <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <input autoFocus value={pcQuery} onChange={(e) => setPcQuery(e.target.value)} placeholder="ค้นหาเครื่อง (Asset ID / ชื่อ)..."
                          className="h-8 w-full rounded-lg border border-border bg-background pl-8 pr-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/50" />
                      </div>
                      <div className="max-h-40 space-y-0.5 overflow-y-auto">
                        {filteredPc.map((c) => (
                          <button key={c.id} onClick={() => doAssign(k.id, c.id)} disabled={pending}
                            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-foreground/[0.04]">
                            <span className="font-mono text-primary">{c.assetId}</span>
                            <span className="truncate text-muted-foreground">{c.deviceName ?? "-"}</span>
                          </button>
                        ))}
                        {filteredPc.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">ไม่พบเครื่อง</p>}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* ใช้แล้ว (ผูกเครื่อง) */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">ใช้แล้ว · ผูกเครื่อง ({assigned.length})</p>
            <div className="space-y-1">
              {assigned.length === 0 && <p className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">ยังไม่มีคีย์ที่ผูกกับเครื่อง</p>}
              {assigned.map((k) => (
                <div key={k.id} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                  <span className="font-mono text-xs text-foreground">{revealed[k.id] ?? `••••• ${k.masked}`}</span>
                  <button onClick={() => doReveal(k.id)} className="rounded p-1 text-muted-foreground hover:text-foreground">
                    {revealed[k.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <span className="ml-auto flex items-center gap-1 text-xs">
                    <span className="font-mono text-primary">{k.assetId}</span>
                    <span className="max-w-[110px] truncate text-muted-foreground">{k.deviceName ?? ""}</span>
                  </span>
                  <button onClick={() => doUnassign(k.id)} className="rounded p-1 text-warm hover:bg-warm/10" title="ถอดกลับคลัง"><Unlink className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          </div>

          <button onClick={() => setOpen(false)} className="mt-1 flex items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs text-muted-foreground hover:bg-foreground/[0.03]">
            <X className="h-3.5 w-3.5" /> ปิด
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}
