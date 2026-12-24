"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Camera, CheckCircle2, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/ui/section-card";
import { scanTabletPhotos } from "@/lib/actions/tablets";
import { tabletDisplayName } from "@/lib/tablet/status.pure";
import { declaredTotal, matchTabletNames, type PhotoReading } from "@/lib/tablet/vision.pure";
import type { TabletCardRow } from "@/lib/tablet/view-types";

const MAX_PHOTOS = 6;

export type PhotoApply = { company: string | null; date: string | null; assetIds: number[] };

/**
 * เบิกจากรูปถ่าย: อัปโหลดรูป → AI อ่านเลขป้าย/บริษัท/วันที่ → กรอกฟอร์มเบิกให้ + สรุปข้อควรตรวจ
 * ไม่เบิกให้เอง — ผู้ใช้ตรวจแล้วกด "บันทึกการเบิก" ที่ฟอร์มเดิม
 */
export function TabletPhotoScan({ cards, onApply }: { cards: TabletCardRow[]; onApply: (a: PhotoApply) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<PhotoReading | null>(null);

  // สร้าง/คืน blob URL ของรูปตัวอย่างตามรายการไฟล์ (คืนเมื่อเปลี่ยนรายการหรือออกจากหน้า กันรั่ว)
  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  function pick(list: FileList | null) {
    if (!list) return;
    const next = [...files, ...Array.from(list)].slice(0, MAX_PHOTOS);
    if (files.length + list.length > MAX_PHOTOS) toast.error(`เลือกได้ไม่เกิน ${MAX_PHOTOS} รูป`);
    setFiles(next); setReading(null); setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function scan() {
    if (files.length === 0) return;
    setBusy(true); setError(null);
    const fd = new FormData();
    for (const f of files) fd.append("photos", f);
    const r = await scanTabletPhotos(fd);
    setBusy(false);
    if (!r.success) { setError(r.error); return; }
    setReading(r.reading);
    const m = matchTabletNames(r.reading.tabletNumbers, cards);
    onApply({ company: r.reading.company, date: r.reading.date, assetIds: m.matched.map((c) => c.id) });
    toast.success(`อ่านรูปแล้ว ติ๊กเครื่องให้ ${m.matched.length} เครื่อง — โปรดตรวจก่อนบันทึก`);
  }

  function clear() { setFiles([]); setReading(null); setError(null); }

  const match = reading ? matchTabletNames(reading.tabletNumbers, cards) : null;
  const warnings: string[] = [];
  if (reading && match) {
    const read = match.matched.length + match.unavailable.length + match.notFound.length;
    const declared = declaredTotal(reading.papers);
    if (!reading.company) warnings.push("อ่านชื่อบริษัทจากกระดาษไม่ได้ — กรอกเอง");
    if (!reading.date) warnings.push(reading.dateText ? `แปลงวันที่ “${reading.dateText}” ไม่ได้ — ใช้วันนี้แทน ตรวจวันที่อีกครั้ง` : "ไม่พบวันที่บนกระดาษ — ใช้วันนี้แทน");
    if (match.notFound.length) warnings.push(`ไม่มีเครื่องหมายเลข (NO) เหล่านี้ในระบบ: ${match.notFound.join(", ")} (อ่านผิด หรือยังไม่ได้กรอก NO ของเครื่อง?)`);
    if (match.unavailable.length) warnings.push(`เบิกไม่ได้เพราะไม่ว่าง: ${match.unavailable.map((c) => `${tabletDisplayName(c.name, c.number)} (${c.status === "PENDING" ? "ใช้งานอยู่" : "รอตรวจสอบ"})`).join(", ")}`);
    if (match.duplicates.length) warnings.push(`เลขที่อ่านซ้ำ (นับครั้งเดียว): ${match.duplicates.join(", ")}`);
    if (reading.unreadable > 0) warnings.push(`มีป้ายที่อ่านเลขไม่ออก/ถูกบัง ${reading.unreadable} เครื่อง — ติ๊กเพิ่มเองจากรายการด้านล่าง`);
    if (declared != null && declared !== read + reading.unreadable) warnings.push(`กระดาษเขียนรวม ${declared} เครื่อง แต่อ่านเลขได้ ${read}${reading.unreadable ? ` + อ่านไม่ออก ${reading.unreadable}` : ""} เครื่อง — เทียบกับรูปอีกครั้ง`);
    if (reading.notes) warnings.push(`หมายเหตุจาก AI: ${reading.notes}`);
  }

  return (
    <SectionCard title="เบิกจากรูปถ่าย" className="min-w-0">
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">ถ่ายรูปเครื่องที่เตรียมเบิกพร้อมกระดาษชื่อบริษัท/วันที่ (หลายรูปได้ รวมเป็นรายการเบิกเดียว) ระบบจะอ่านแล้วกรอกฟอร์มให้ ผู้ใช้ตรวจแล้วกดบันทึกเอง · รูปถูกส่งให้ AI (Claude) อ่านชั่วคราว ไม่ถูกเก็บในระบบ</p>
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} aria-label="เลือกรูปถ่ายเพื่อเบิก" onChange={(e) => pick(e.target.files)} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={busy || files.length >= MAX_PHOTOS} onClick={() => inputRef.current?.click()}>
            <Camera className="h-4 w-4" aria-hidden="true" />{files.length ? "เพิ่มรูป" : "เลือกรูป"}
          </Button>
          {files.length > 0 && (
            <>
              <Button type="button" variant="primary" size="sm" loading={busy} onClick={() => void scan()}>อ่านรูปและกรอกฟอร์ม</Button>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={clear}>ล้างรูป</Button>
            </>
          )}
          {busy && <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />กำลังอ่านรูป อาจใช้เวลาสักครู่…</span>}
        </div>

        {previews.length > 0 && (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {previews.map((src, i) => (
              <li key={src} className="relative min-w-0 overflow-hidden rounded-xl border border-border bg-muted/30">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`รูปที่ ${i + 1}: ${files[i]?.name ?? ""}`} className="h-40 w-full object-contain" />
                <button type="button" disabled={busy} aria-label={`เอารูปที่ ${i + 1} ออก`} onClick={() => { setFiles(files.filter((_, k) => k !== i)); setReading(null); }}
                  className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-background/90 text-foreground shadow hover:bg-background"><X className="h-4 w-4" aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}

        {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        {reading && match && (
          <div className="space-y-2 rounded-xl border border-border px-3 py-3 text-sm" role="status">
            <div className="flex items-center gap-2 font-medium"><CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />ผลที่อ่านได้ (กรอกในฟอร์มด้านล่างแล้ว)</div>
            <dl className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">บริษัท</dt><dd className="min-w-0 break-words">{reading.company ?? "-"}</dd>
              <dt className="text-muted-foreground">วันที่</dt><dd>{reading.date ? `${reading.date}${reading.dateText ? ` (กระดาษ: ${reading.dateText})` : ""}` : "-"}</dd>
              <dt className="text-muted-foreground">เครื่อง</dt><dd className="min-w-0 break-words">{match.matched.length ? match.matched.map((c) => tabletDisplayName(c.name, c.number)).join(", ") : "-"}</dd>
              {reading.papers.length > 0 && <><dt className="text-muted-foreground">กระดาษ</dt><dd className="min-w-0 break-words">{reading.papers.map((p) => p.text).join(" | ")}</dd></>}
            </dl>
            {warnings.length > 0 && (
              <ul className="space-y-1 rounded-lg bg-warm/10 px-3 py-2 text-xs">
                {warnings.map((w) => <li key={w} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warm" aria-hidden="true" /><span className="min-w-0 break-words">{w}</span></li>)}
              </ul>
            )}
          </div>
        )}
      </div>
    </SectionCard>
  );
}
