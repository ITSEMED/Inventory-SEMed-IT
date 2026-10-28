"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { NX_DIALOG } from "@/components/design/design-actions";
import { cn } from "@/lib/utils";

export interface RequestRating {
  value: number;
  comment: string | null;
}

/**
 * หน้าต่าง QR ให้คะแนน — เจ้าหน้าที่ยื่นจอให้ผู้แจ้งสแกนตอนปิดงาน (แบบที่ผู้ใช้เลือก: docs/mockups/request-rating-qr.html)
 *
 * ทำไมต้องมี: ผู้แจ้งไม่ได้ทิ้งอีเมล/LINE ไว้ ช่องทางให้คะแนนเดิมมีแค่ลิงก์ติดตามที่เห็นครั้งเดียวตอนส่งฟอร์ม —
 * ณ 2569-10-18 คำร้องที่ปิดแล้ว 20 ใบ ได้คะแนน 0 ใบ
 *
 * QR ชี้ไป /track/<token>#rate (หน้าติดตามเลื่อนมาที่ดาวเอง) · เมื่อผู้แจ้งส่งคะแนน API ยิงสัญญาณ realtime
 * หน้าคำร้องรีเฟรช → `rating` เปลี่ยนจาก null → หน้าต่างนี้สลับเป็น "ได้รับคะแนนแล้ว" เอง
 */
export function RequestRatingQrDialog({ open, onOpenChange, requestNo, trackToken, reporterFirstName, rating, trackPath = "/track" }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  requestNo: string;
  trackToken: string;
  reporterFirstName: string;
  rating: RequestRating | null;
  /** หน้าติดตามที่ QR ชี้ไป — งานกราฟิกใช้ "/track-design" (หน้านั้นมี section id="rate" เหมือนกัน) */
  trackPath?: string;
}) {
  const [qr, setQr] = useState<string | null>(null);
  // เนื้อหาของ Dialog วาดเฉพาะตอนเปิด (ฝั่ง client เสมอ) — อ่าน window/navigator ตอน render ได้ ไม่กระทบ hydration
  const url = typeof window === "undefined" ? "" : `${window.location.origin}${trackPath}/${trackToken}#rate`;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  // ผลของปุ่มที่ทำไม่สำเร็จ — ขึ้นใต้แถวปุ่ม ไม่ใช้ toast (DESIGN.md §7)
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !url || qr) return;
    let cancelled = false;
    void (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const png = await QRCode.toDataURL(url, { width: 560, margin: 1, errorCorrectionLevel: "M" });
        if (!cancelled) setQr(png);
      } catch (e) {
        if (!cancelled) setNote("สร้าง QR ไม่สำเร็จ: " + (e as Error).message);
      }
    })();
    return () => { cancelled = true; };
  }, [open, url, qr]);

  async function share() {
    try {
      await navigator.share({ title: `ให้คะแนนงาน ${requestNo}`, text: `ให้คะแนนงานแจ้งปัญหา ${requestNo}`, url });
    } catch (e) {
      // ผู้ใช้กดยกเลิกเมนูแชร์ = AbortError ไม่ต้องแจ้งอะไร
      if ((e as Error).name !== "AbortError") setNote("แชร์ไม่สำเร็จ ใช้ปุ่มคัดลอกลิงก์แทน");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("คัดลอกลิงก์ให้คะแนนแล้ว");
    } catch {
      setNote(`คัดลอกไม่สำเร็จ ลิงก์คือ ${url}`);
    }
  }

  /** PNG มีเลขที่ใบกำกับใต้ QR — ผู้แจ้งเปิดแอปสแกน (LINE, Google Lens) แล้วเลือกรูปจากคลังภาพได้ */
  async function save() {
    if (!qr) return;
    try {
      const img = new Image();
      img.src = qr;
      await img.decode();
      const pad = 40, size = 560, textH = 96;
      const c = document.createElement("canvas");
      c.width = size + pad * 2; c.height = size + pad * 2 + textH;
      const g = c.getContext("2d")!;
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, pad, pad, size, size);
      g.fillStyle = "#0f1419"; g.textAlign = "center";
      g.font = "600 30px 'Noto Sans Thai', sans-serif";
      g.fillText("สแกนเพื่อให้คะแนนงาน", c.width / 2, size + pad + 46);
      g.font = "500 26px 'Geist Mono', monospace";
      g.fillText(requestNo, c.width / 2, size + pad + 86);
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = `ให้คะแนน-${requestNo}.png`;
      a.click();
    } catch (e) {
      setNote("บันทึกรูปไม่สำเร็จ: " + (e as Error).message);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(NX_DIALOG, "max-w-[460px] text-center")}>
        {rating ? (
          <div className="grid justify-items-center gap-3 py-2">
            <small className="font-mono text-xs text-muted-foreground" translate="no">{requestNo}</small>
            <Stars value={rating.value} size="lg" />
            <DialogTitle>ได้รับคะแนน {rating.value}/5 แล้ว</DialogTitle>
            {rating.comment
              ? <DialogDescription className="max-w-[36ch] text-sm text-muted-foreground">“{rating.comment}”</DialogDescription>
              : <DialogDescription className="sr-only">ผู้แจ้งไม่ได้เขียนความเห็น</DialogDescription>}
            <Button onClick={() => onOpenChange(false)} className="mt-1 min-h-11 px-6">เสร็จ</Button>
          </div>
        ) : (
          <div className="grid justify-items-center gap-4">
            <small className="font-mono text-xs text-muted-foreground" translate="no">{requestNo} · ปิดงานแล้ว</small>
            <DialogTitle className="text-balance text-xl font-normal">ให้คุณ{reporterFirstName}สแกนเพื่อให้คะแนน</DialogTitle>
            {/* พื้นขาวตายตัวทั้งสองโหมดสี — QR ต้องมีขอบสว่างรอบ ๆ ให้กล้องจับได้ */}
            <div className="aspect-square w-[min(280px,72vw)] max-w-full rounded-[22px] p-3.5 shadow-lg" style={{ background: "#ffffff" }}>
              {qr
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={qr} alt={`QR ลิงก์ให้คะแนนคำร้อง ${requestNo}`} className="block h-full w-full" />
                : <div className="grid h-full w-full place-items-center text-sm" style={{ color: "#566070" }}>กำลังสร้าง QR…</div>}
            </div>
            <DialogDescription className="max-w-[36ch] text-sm leading-relaxed text-muted-foreground">
              เปิดกล้องมือถือแล้วสแกน จะเข้าหน้าให้ดาวของงานนี้ทันที ไม่ต้องล็อกอิน
            </DialogDescription>
            <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <i className="h-2 w-2 rounded-full bg-teal motion-safe:animate-pulse" aria-hidden="true" />
              รอคะแนน… หน้าต่างนี้จะเปลี่ยนเองเมื่อผู้แจ้งส่ง
            </span>
            <div className="flex w-full flex-wrap justify-center gap-2.5">
              {canShare && <Button variant="outline" className="min-h-11" onClick={share} disabled={!url}>แชร์ลิงก์</Button>}
              <Button variant="outline" className="min-h-11" onClick={save} disabled={!qr}>บันทึกรูป QR</Button>
              <Button variant="outline" className="min-h-11" onClick={copy} disabled={!url}>คัดลอกลิงก์</Button>
              <Button variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>ไว้ทีหลัง</Button>
            </div>
            {note && <p role="status" className="break-all text-sm text-destructive">{note}</p>}
            <p className="w-full border-t border-border pt-3.5 text-xs leading-relaxed text-muted-foreground">
              ทำงานบนมือถือ: กด &quot;แชร์ลิงก์&quot; ส่งเข้า LINE ของผู้แจ้งได้เลย · ปิดหน้าต่างไปก่อนได้ เปิด QR นี้อีกครั้งได้จากปุ่มในหน้าคำร้อง และผู้แจ้งสแกน QR บนใบรับแจ้งได้เหมือนกัน
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** ดาว 5 ดวง — ใช้ทั้งในหน้าต่างและแผง "งานนี้ปิดแล้ว" · role=img + aria-label (ไม่สื่อด้วยสีอย่างเดียว) */
export function Stars({ value, size = "md" }: { value: number; size?: "md" | "lg" }) {
  return (
    <span className="inline-flex gap-[3px]" role="img" aria-label={`${value} จาก 5 ดาว`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden="true"
          className={cn(size === "lg" ? "h-8 w-8" : "h-[22px] w-[22px]", n <= value ? "fill-warm text-warm" : "text-muted-foreground/40")} />
      ))}
    </span>
  );
}
