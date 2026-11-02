"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import React, { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Paperclip, X } from "lucide-react";
import { uploadAssetAttachment, removeAssetAttachment } from "@/lib/actions/media";

export type AssetDoc = { id: number; fileName: string | null; contentType: string | null; url: string | null; kind: string | null };

const KINDS: { key: string; label: string }[] = [
  { key: "receipt", label: "ใบเสร็จ" },
  { key: "po", label: "PO" },
  { key: "warranty", label: "ใบประกัน" },
  { key: "doc", label: "เอกสารอื่น" },
];

export function AssetDocuments({ assetId, docs }: { assetId: number; docs: AssetDoc[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const kindRef = useRef<string>("doc");

  function pick(kind: string) {
    kindRef.current = kind;
    inputRef.current?.click();
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadAssetAttachment(assetId, fd, kindRef.current);
      if (r.ok) { toast.success("แนบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      if (inputRef.current) inputRef.current.value = "";
    });
  }

  function remove(id: number) {
    start(async () => {
      const r = await removeAssetAttachment(id);
      if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  // ธีม nx (หน้ารายละเอียดอุปกรณ์เป็นที่เดียวที่ใช้) — ปุ่มลบเห็นตลอด (เดิมโผล่เฉพาะตอน hover จอสัมผัสกดไม่ได้)
  return (
    <section className="nx-card nxai-sec" aria-label="เอกสารแนบ">
      <div className="nxai-sech">
        <h2>เอกสารแนบ</h2>
        <small>{pending ? "กำลังบันทึก…" : docs.length === 0 ? "ยังไม่มี" : `${docs.length} ไฟล์`}</small>
      </div>
      <input ref={inputRef} type="file" accept="image/*,application/pdf" hidden onChange={onFile} />
      {docs.length === 0 ? (
        <p className="nxai-empty">ยังไม่มีใบเสร็จ PO ใบรับประกัน หรือเอกสารอื่นของเครื่องนี้</p>
      ) : (
        <ul className="nxai-items">
          {docs.map((d) => {
            const isImg = (d.contentType ?? "").startsWith("image/");
            return (
              <li key={d.id}>
                <ImagePopupLink className="nxai-doc" href={d.url} images={viewerImages(docs)}>
                  <span className="nxai-thumb">
                    {isImg && d.url
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={d.url} alt="" />
                      : <FileText aria-hidden="true" />}
                  </span>
                  <span className="nxai-item-m">
                    <p>{d.fileName ?? "ไฟล์ไม่มีชื่อ"}</p>
                    <span>{KINDS.find((k) => k.key === d.kind)?.label ?? "เอกสารอื่น"}</span>
                  </span>
                </ImagePopupLink>
                <div className="nxai-row">
                  <button type="button" className="nxai-btn sm" onClick={() => remove(d.id)} disabled={pending} aria-label={`ลบไฟล์ ${d.fileName ?? ""}`}>
                    <X aria-hidden="true" />ลบ
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="nxai-row" role="group" aria-label="แนบเอกสาร">
        {KINDS.map((k) => (
          <button key={k.key} type="button" className="nxai-btn sm" onClick={() => pick(k.key)} disabled={pending}>
            <Paperclip aria-hidden="true" />แนบ{k.label}
          </button>
        ))}
      </div>
    </section>
  );
}
