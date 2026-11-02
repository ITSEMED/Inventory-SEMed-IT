"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Paperclip, Trash2, Loader2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { uploadContractAttachment, removeContractAttachment } from "@/lib/actions/media";

export type ContractAttachmentItem = { id: number; fileName: string | null; contentType: string | null; url: string | null };

/** ไฟล์สัญญา PDF/รูปสแกน (ธีม nx, nxcn-) — ต้องอยู่ใต้ .nasx และหน้านั้น import nx-contracts.css
 *  ปุ่มลบแสดงตลอดและถามยืนยันก่อน (ของเดิมโผล่เมื่อชี้เมาส์ กดแล้วลบทันที) */
export function ContractAttachmentsPanel({ contractId, attachments }: { contractId: number; attachments: ContractAttachmentItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [removingId, setRemovingId] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadContractAttachment(contractId, fd);
      if (r.ok) { toast.success("แนบไฟล์เรียบร้อย"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
      if (inputRef.current) inputRef.current.value = "";
    });
  }
  async function onRemove(a: ContractAttachmentItem) {
    const ok = await confirm({ title: `ลบไฟล์ "${a.fileName ?? "ไฟล์แนบ"}"?`, description: "ลบแล้วกู้คืนไม่ได้", confirmLabel: "ลบไฟล์", tone: "destructive" });
    if (!ok) return;
    setRemovingId(a.id);
    start(async () => {
      const r = await removeContractAttachment(a.id);
      setRemovingId(null);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <section className="nxdm-sec">
      <h2>เอกสารสัญญา<span>{attachments.length} ไฟล์</span></h2>
      <div className="nx-card nx-still nxcn-pad">
        {attachments.length === 0 ? (
          <p className="nxdm-note">ยังไม่มีไฟล์สัญญา — แนบสำเนาสัญญาหรือใบเสนอราคา (PDF หรือรูปสแกน) ใช้เป็นหลักฐานตอนตรวจ ISO</p>
        ) : (
          <div className="nxcn-files">
            {attachments.map((a) => {
              const isPdf = a.contentType === "application/pdf";
              const name = a.fileName ?? "ไฟล์แนบ";
              return (
                <div key={a.id} className="nxcn-file">
                  <ImagePopupLink href={a.url} images={viewerImages(attachments)} aria-label={`เปิดไฟล์ ${name}`}>
                    {isPdf || !a.url
                      ? <span style={{ display: "grid", justifyItems: "center", gap: 4 }}><FileText aria-hidden="true" />{isPdf ? "PDF" : "ไฟล์"}</span>
                      // eslint-disable-next-line @next/next/no-img-element -- signed URL หมดอายุเร็ว
                      : <img src={a.url} alt={name} loading="lazy" />}
                  </ImagePopupLink>
                  <p title={name}>{name}</p>
                  <button type="button" onClick={() => onRemove(a)} disabled={pending} aria-label={`ลบไฟล์แนบ ${name}`} title="ลบไฟล์นี้">
                    {removingId === a.id ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <input ref={inputRef} type="file" accept="image/*,application/pdf" hidden onChange={onPick} />
        <div style={{ display: "flex" }}>
          <button type="button" className="nxr-btn" disabled={pending} onClick={() => inputRef.current?.click()}>
            {pending && removingId == null ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Paperclip aria-hidden="true" />}แนบไฟล์
          </button>
        </div>
      </div>
      {confirmDialog}
    </section>
  );
}
