"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { PenLine, Trash2, ImageUp } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { saveMySignature, deleteMySignature, setShowSignatureImage } from "@/lib/actions/media";
import { NxSwitchRow } from "./nx-switch-row";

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
 * ลายเซ็นประจำตัวสำหรับแปะบล็อกอนุมัติอิเล็กทรอนิกส์บนเอกสาร PDF (ใบเบิก/ใบยืม/ใบซ่อม) — ธีม nx
 * ต่างจากลายเซ็นสดตอนยืม-คืน (เซ็นครั้งเดียวใช้ครั้งเดียว) — ภาพนี้เก็บไว้ใช้ซ้ำทุกครั้งที่กดอนุมัติ
 * จึงมีสวิตช์แยกให้เลือกเองว่าจะให้ภาพจริงไปโผล่บนเอกสารหรือไม่ (ปิดโดย default) — ปิดแล้วเอกสาร
 * ยังมีบล็อก "อนุมัติอิเล็กทรอนิกส์" (ชื่อ+ตำแหน่ง+เวลา+QR ตรวจสอบย้อนหลังได้) แสดงอยู่เสมอ
 *
 * กระดาษตัวอย่างด้านซ้ายเปลี่ยนตามสวิตช์ทันที · ช่องวาดเปิดในหน้าต่าง (อยู่นอก .nasx — SignaturePad ยังเขียนด้วย Tailwind)
 */
export function SignatureCard({ signatureUrl, showSignatureImage, name, jobTitle, sampleTime }: {
  signatureUrl: string | null;
  showSignatureImage: boolean;
  name: string;
  jobTitle: string | null;
  /** วันเวลาตัวอย่างบนกระดาษ — จัดรูปฝั่ง server ตามเวลาไทย */
  sampleTime: string;
}) {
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
    if (pending) return;
    const next = !localShow;
    setLocalShow(next); // optimistic — เอกสารที่พิมพ์ครั้งถัดไปจะสะท้อนค่านี้ทันที
    startTransition(async () => {
      const r = await setShowSignatureImage(next);
      if (!r.ok) { setLocalShow(!next); toast.error(r.error ?? "บันทึกไม่สำเร็จ"); }
    });
  }

  const pickFile = () => fileInputRef.current?.click();

  return (
    <section className="nx-card nx-still nxme-sec" aria-label="ลายเซ็น">
      <div className="nxme-sh">
        <h2>ลายเซ็นบนเอกสารที่คุณอนุมัติ</h2>
        <p className="nxme-note">ใบเบิก ใบยืม และใบซ่อม มีบล็อกอนุมัติอิเล็กทรอนิกส์เสมอ จะตั้งลายเซ็นหรือไม่ก็ได้</p>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleFilePicked} />

      <div className="nxme-sig">
        <div className="nxme-paper" aria-label="ตัวอย่างบนเอกสาร">
          <b>ผู้อนุมัติ</b>
          <div className="nxme-ink">
            {signatureUrl && localShow ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={signatureUrl} alt="ลายเซ็นของคุณ" />
            ) : signatureUrl ? "ไม่แสดงรูปลายเซ็น" : "ยังไม่มีลายเซ็น"}
          </div>
          <div className="nxme-ea">
            <div>
              <b>อนุมัติอิเล็กทรอนิกส์</b>
              <span>{name}</span>
              {jobTitle && <span>{jobTitle}</span>}
              <span>{sampleTime}</span>
            </div>
            <i aria-hidden="true" />
          </div>
        </div>

        <div className="nxme-sigr">
          <h3>ตัวอย่างบนเอกสาร</h3>
          {signatureUrl ? (
            <>
              <div className="nxme-rows one">
                <NxSwitchRow
                  checked={localShow}
                  onToggle={toggleShow}
                  label="แสดงรูปลายเซ็นบนเอกสาร"
                  desc="ปิดไว้ เอกสารยังมีชื่อ ตำแหน่ง เวลา และ QR ตรวจสอบย้อนหลัง"
                />
              </div>
              <div className="nxme-acts">
                <button type="button" className="nxr-btn" onClick={() => setSigning(true)} disabled={pending}><PenLine aria-hidden="true" />เซ็นใหม่</button>
                <button type="button" className="nxr-btn" onClick={pickFile} disabled={pending}><ImageUp aria-hidden="true" />อัปโหลดรูปแทน</button>
                <button type="button" className="nxr-btn crit" onClick={handleDelete} disabled={pending}><Trash2 aria-hidden="true" />ลบลายเซ็น</button>
              </div>
            </>
          ) : (
            <>
              <p className="nxme-note">ยังไม่ได้ตั้งลายเซ็น เอกสารจะมีเฉพาะบล็อกด้านซ้าย</p>
              <div className="nxme-acts">
                <button type="button" className="nxr-btn" onClick={() => setSigning(true)} disabled={pending}><PenLine aria-hidden="true" />วาดลายเซ็น</button>
                <button type="button" className="nxr-btn" onClick={pickFile} disabled={pending}><ImageUp aria-hidden="true" />อัปโหลดรูปลายเซ็น</button>
              </div>
            </>
          )}
        </div>
      </div>

      <Dialog open={signing} onOpenChange={setSigning}>
        <DialogContent className="nx-dlg sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>วาดลายเซ็น</DialogTitle>
            <DialogDescription>ใช้แปะบนเอกสารที่คุณกดอนุมัติ เมื่อเปิดสวิตช์แสดงรูปลายเซ็น</DialogDescription>
          </DialogHeader>
          <SignaturePad onSave={handleSave} />
        </DialogContent>
      </Dialog>
    </section>
  );
}
