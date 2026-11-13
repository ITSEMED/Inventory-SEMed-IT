"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, Link2, Plus, Trash2, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { NX_DIALOG } from "@/components/design/design-actions";
import { cn } from "@/lib/utils";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/software/nx-software-dialogs.css";
import {
  addLicenseKeys, assignLicenseKey, unassignLicenseKey, deleteLicenseKey, revealLicenseKey,
} from "@/lib/actions/license-keys";
import { parseKeyLines } from "@/lib/software/key-lines.pure";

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
  const [syncPc, setSyncPc] = useState(false);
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
      const r = await addLicenseKeys(licenseId, paste, { syncToComputer: syncPc });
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

  const pasteLines = parseKeyLines(paste);
  const pasteCount = pasteLines.length;
  const pasteLinked = pasteLines.filter((l) => l.ref).length;
  // คีย์ว่างขึ้นก่อน (เป็นของที่หยิบไปใช้ต่อได้) แล้วตามด้วยคีย์ที่ผูกเครื่องแล้ว
  const ordered = [...available, ...assigned];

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
        <DialogContent className={cn(NX_DIALOG, "nxpw nxsf max-w-[560px]")}>
          <DialogHeader>
            <DialogTitle>คีย์ลิขสิทธิ์</DialogTitle>
            <DialogDescription>{softwareName ?? "-"} · คีย์ถูกเข้ารหัส AES-256 ก่อนเก็บ</DialogDescription>
          </DialogHeader>

          <div className="nxsf-count">
            <div><b>{keys.length}</b><span>คีย์ทั้งหมด</span></div>
            <div><b>{available.length}</b><span>ยังว่าง</span></div>
            <div><b>{assigned.length}</b><span>ผูกเครื่องแล้ว</span></div>
          </div>

          <section className="nxpw-sec">
            <div className="nxpw-sh"><h3>เพิ่มคีย์เข้าคลัง</h3><span>บรรทัดละ 1 คีย์ · ผูกเครื่อง: คีย์ Tab รหัสเครื่อง</span></div>
            <Textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={3}
              aria-label="คีย์ที่จะเพิ่ม บรรทัดละ 1 คีย์ ต่อท้ายด้วย Tab และรหัสทรัพย์สินหรือชื่อเครื่องเพื่อผูกเครื่อง"
              placeholder={"XXXXX-XXXXX-XXXXX-XXXXX-XXXXX\nYYYYY-YYYYY-YYYYY-YYYYY-YYYYY\tPC-11-01"} className="nxsf-mono" />
            <div className="nxsf-addrow">
              <span className="nxsf-hint">
                {pasteCount > 0
                  ? <>พบ <b>{pasteCount}</b> คีย์{pasteLinked > 0 && <> · ผูกเครื่อง <b>{pasteLinked}</b></>}</>
                  : "วางได้หลายคีย์ หรือคัดลอก 2 คอลัมน์ (คีย์ · เครื่อง) จาก Excel"}
              </span>
              <Button type="button" variant="outline" disabled={pending || pasteCount === 0} onClick={doAdd}>
                <Plus className="h-4 w-4" /> {pasteCount > 0 ? `เพิ่ม ${pasteCount} คีย์เข้าคลัง` : "เพิ่มเข้าคลัง"}
              </Button>
            </div>
            {pasteLinked > 0 && (
              <label className="nxsf-vat">
                <input type="checkbox" checked={syncPc} onChange={(e) => setSyncPc(e.target.checked)} />
                <span>บันทึกเป็น Windows Product Key ของเครื่องด้วย<small>เขียนทับค่าเดิมในหน้าอุปกรณ์ของเครื่องที่ผูก</small></span>
              </label>
            )}
          </section>

          <section className="nxpw-sec">
            <div className="nxpw-sh">
              <h3>คีย์ในคลัง</h3>
              {keys.length > 0 && <span>ว่าง <b>{available.length}</b> · ผูกเครื่อง <b>{assigned.length}</b></span>}
            </div>
            {keys.length === 0 ? (
              <p className="nxpw-empty nxsf-none">ยังไม่มีคีย์ในคลัง วางคีย์ในช่องด้านบนเพื่อเพิ่มคีย์แรก</p>
            ) : (
              <div className="nxsf-keys">
                {ordered.map((k) => {
                  const used = k.status === "assigned";
                  const shown = revealed[k.id];
                  return (
                    <div key={k.id} className="nxsf-key">
                      <div className="k">
                        <code>{shown ?? `••••• ${k.masked}`}</code>
                        <small className={used ? "used" : undefined}>{used ? `ผูกกับ ${k.assetId ?? "-"}${k.deviceName ? ` · ${k.deviceName}` : ""}` : "ยังว่าง"}</small>
                      </div>
                      <div className="a">
                        <button type="button" className="nxsf-tb" disabled={pending} onClick={() => doReveal(k.id)}>
                          {shown ? <EyeOff className="nxpw-ico" aria-hidden="true" /> : <Eye className="nxpw-ico" aria-hidden="true" />}{shown ? "ซ่อน" : "แสดง"}
                        </button>
                        {used ? (
                          <button type="button" className="nxsf-tb" disabled={pending} onClick={() => doUnassign(k.id)}><Unlink className="nxpw-ico" aria-hidden="true" />ถอดกลับคลัง</button>
                        ) : (
                          <>
                            <button type="button" className="nxsf-tb" aria-expanded={assigning === k.id} onClick={() => { setAssigning(assigning === k.id ? null : k.id); setPcQuery(""); }}>
                              <Link2 className="nxpw-ico" aria-hidden="true" />ผูกกับเครื่อง
                            </button>
                            <button type="button" className="nxsf-tb dng" disabled={pending} onClick={() => void doDelete(k.id)}><Trash2 className="nxpw-ico" aria-hidden="true" />ลบ</button>
                          </>
                        )}
                      </div>
                      {assigning === k.id && (
                        <div className="nxsf-pick">
                          <Input autoFocus value={pcQuery} onChange={(e) => setPcQuery(e.target.value)} placeholder="ค้นหาเครื่อง พิมพ์รหัสอุปกรณ์หรือชื่อเครื่อง" aria-label="ค้นหาเครื่องที่จะผูกคีย์" />
                          <div className="nxpw-list scroll" style={{ maxHeight: 220 }}>
                            {filteredPc.map((c) => (
                              <button key={c.id} type="button" className="nxsf-pcrow" disabled={pending} onClick={() => doAssign(k.id, c.id)}>
                                <code>{c.assetId}</code>
                                <span>{c.deviceName ?? "-"}</span>
                              </button>
                            ))}
                            {filteredPc.length === 0 && <p className="nxpw-empty">ไม่พบเครื่อง</p>}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="nxpw-foot">
            <div className="nxpw-out"><span>การเพิ่ม ผูก และลบคีย์มีผลทันที</span></div>
            <div className="nxpw-acts">
              <Button type="button" variant="primary" onClick={() => setOpen(false)}>เสร็จสิ้น</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
