"use client";

import React, { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { FileText, Paperclip, X, Loader2 } from "lucide-react";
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

  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-manrope text-sm font-semibold">เอกสารแนบ (ใบเสร็จ/PO/ประกัน)</h2>
        {pending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />}
      </div>
      <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onFile} />
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.key}
            onClick={() => pick(k.key)}
            disabled={pending}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-foreground/[0.02] px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50"
          >
            <Paperclip className="h-3 w-3" aria-hidden="true" /> {k.label}
          </button>
        ))}
      </div>
      {docs.length === 0 ? (
        <p className="text-xs text-muted-foreground">ยังไม่มีเอกสารแนบ</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {docs.map((d) => {
            const isImg = (d.contentType ?? "").startsWith("image/");
            return (
              <div key={d.id} className="group relative">
                <a
                  href={d.url ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted"
                  title={d.fileName ?? ""}
                >
                  {isImg && d.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.url} alt={d.fileName ?? ""} className="h-full w-full object-cover" />
                  ) : (
                    <FileText className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                  )}
                </a>
                <button
                  onClick={() => remove(d.id)}
                  disabled={pending}
                  className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground group-hover:flex"
                  aria-label="ลบไฟล์"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
