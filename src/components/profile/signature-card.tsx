"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { PenLine, Trash2, ImageUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { saveMySignature, deleteMySignature, setShowSignatureImage } from "@/lib/actions/media";

/**
 * แปลงรูปที่อัปโหลดเป็น PNG พื้นขาวขนาดเดียวกับที่ SignaturePad วาดออกมาเสมอ (1000×400 — ดู
 * strokesToDataUrl ใน signature-pad.tsx) เพื่อให้ saveMySignature() ใช้ path เดียวกันได้เป๊ะ ไม่ต้อง
 * แก้ backend เลย — คนที่มีลายเซ็นสแกน/ถ่ายรูปจริงอยู่แล้ว (เช่นผู้บริหารที่ไม่สะดวกลากเมาส์วาด) ใช้อันนี้แทนได้
 */
function fileToSignatureDataUrl(file: File): Promise<string> {
  const WIDTH = 1000, HEIGHT = 400;
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx) { reject(new Error("วาดรูปไม่สำเร็จ")); return; }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      // object-contain: ย่อรูปให้พอดีกรอบโดยไม่บิดสัดส่วน แล้ววางกึ่งกลาง
      const scale = Math.min(WIDTH / img.width, HEIGHT / img.height);
      const w = img.width * scale, h = img.height * scale;
      ctx.drawImage(img, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("เปิดไฟล์รูปไม่สำเร็จ")); };
    img.src = url;
  });
}

/**
 * ลายเซ็นประจำตัวสำหรับแปะบล็อกอนุมัติอิเล็กทรอนิกส์บนเอกสาร PDF (ใบเบิก/ใบยืม/ใบซ่อม)
 * ต่างจากลายเซ็นสดตอนยืม-คืน (เซ็นครั้งเดียวใช้ครั้งเดียว) — ภาพนี้เก็บไว้ใช้ซ้ำทุกครั้งที่กดอนุมัติ
 * จึงมีสวิตช์แยกให้เลือกเองว่าจะให้ภาพจริงไปโผล่บนเอกสารหรือไม่ (ปิดโดย default) — ปิดแล้วเอกสาร
 * ยังมีบล็อก "อนุมัติอิเล็กทรอนิกส์" (ชื่อ+ตำแหน่ง+เวลา+QR ตรวจสอบย้อนหลังได้) แสดงอยู่เสมอ
 */
export function SignatureCard({ signatureUrl, showSignatureImage }: { signatureUrl: string | null; showSignatureImage: boolean }) {
  const [signing, setSigning] = useState(false);
  const [pending, startTransition] = useTransition();
  const [localShow, setLocalShow] = useState(showSignatureImage);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleSave(dataUrl: string) {
    startTransition(async () => {
      const r = await saveMySignature(dataUrl);
      if (r.ok) { toast.success("บันทึกลายเซ็นแล้ว"); setSigning(false); }
      else toast.error(r.error ?? "บันทึกลายเซ็นไม่สำเร็จ");
    });
  }

  async function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = ""; // เลือกไฟล์เดิมซ้ำได้ (onChange ยิงใหม่ทุกครั้ง)
    if (!file) return;
    try {
      const dataUrl = await fileToSignatureDataUrl(file);
      handleSave(dataUrl);
    } catch (err) {
      toast.error((err as Error).message || "อ่านไฟล์รูปไม่สำเร็จ");
    }
  }

  function handleDelete() {
    startTransition(async () => {
      const r = await deleteMySignature();
      if (r.ok) { toast.success("ลบลายเซ็นแล้ว"); setLocalShow(false); }
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  function toggleShow() {
    const next = !localShow;
    setLocalShow(next); // optimistic — เอกสารที่พิมพ์ครั้งถัดไปจะสะท้อนค่านี้ทันที
    startTransition(async () => {
      const r = await setShowSignatureImage(next);
      if (!r.ok) { setLocalShow(!next); toast.error(r.error ?? "บันทึกไม่สำเร็จ"); }
    });
  }

  return (
    <Card className="space-y-3 p-5">
      <div>
        <p className="font-manrope text-sm font-semibold text-foreground">ลายเซ็นสำหรับอนุมัติเอกสาร</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          ใช้แปะบนใบเบิก/ใบยืม/ใบซ่อมที่คุณกดอนุมัติ — เอกสารจะมีบล็อก &ldquo;อนุมัติอิเล็กทรอนิกส์&rdquo;
          (ชื่อ ตำแหน่ง เวลา และ QR ตรวจสอบย้อนหลัง) แสดงอยู่เสมอ ไม่ว่าจะตั้งลายเซ็นไว้หรือไม่
        </p>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFilePicked} />

      {signing ? (
        <SignaturePad onSave={handleSave} />
      ) : signatureUrl ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={signatureUrl} alt="ลายเซ็นของคุณ" className="h-14 w-32 rounded-lg border border-border bg-white object-contain" />
          <div className="flex-1">
            <p className="text-xs font-medium text-primary">ตั้งลายเซ็นไว้แล้ว</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setSigning(true)} disabled={pending}>
            <PenLine className="h-3.5 w-3.5" /> เซ็นใหม่
          </Button>
          <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()} disabled={pending}>
            <ImageUp className="h-3.5 w-3.5" /> อัปโหลดรูปแทน
          </Button>
          <Button size="sm" variant="ghost" onClick={handleDelete} loading={pending}>
            <Trash2 className="h-3.5 w-3.5" /> ลบ
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setSigning(true)}>
            <PenLine className="h-3.5 w-3.5" /> วาดลายเซ็น
          </Button>
          <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
            <ImageUp className="h-3.5 w-3.5" /> อัปโหลดรูปลายเซ็น
          </Button>
        </div>
      )}

      {signatureUrl && !signing ? (
        <button
          type="button"
          role="switch"
          aria-checked={localShow}
          onClick={toggleShow}
          disabled={pending}
          className="flex min-h-[44px] items-center gap-3 rounded-xl border border-border px-3.5 py-2.5 text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
        >
          <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${localShow ? "bg-primary" : "bg-muted-foreground/30"}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${localShow ? "left-[1.125rem]" : "left-0.5"}`} />
          </span>
          แสดงรูปลายเซ็นนี้บนเอกสารที่อนุมัติ · {localShow ? "เปิด" : "ปิด"}
        </button>
      ) : null}
    </Card>
  );
}
