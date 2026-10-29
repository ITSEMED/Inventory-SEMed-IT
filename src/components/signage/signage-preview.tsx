"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NX_DLG } from "@/styles/nx-fonts";
import type { FileMeta } from "@/lib/signage/signage-validate";
import { metaLabel } from "@/lib/signage/signage-view.pure";
import type { CrossFit } from "@/lib/signage/signage.pure";

/** fit = ไฟล์ของอีกแนวที่เอามาเล่นบนจอนี้ (ขอบดำ/หมุน/เต็มจอ) · ไม่มี = ไฟล์ตรงแนวของจอ */
export type PreviewFile = { url: string; name: string; meta: FileMeta; fit?: CrossFit };
const FIT_LABEL: Record<CrossFit, string> = { contain: "ขอบดำ", cw: "หมุนขวา 90°", ccw: "หมุนซ้าย 90°", cover: "เต็มจอ ตัดส่วนเกิน" };
type Ori = "land" | "port";

/**
 * ภาพขยาย "แบบที่จะขึ้นจอจริง" ของหน้าต่างลงสื่อ — เป็นหน้าต่างซ้อน (Radix ดูแลโฟกัส/Esc ให้ชั้นบนสุดเอง
 * ไม่ต้อง portal เองแล้วไปชนกับกับดักโฟกัสของหน้าต่างลงสื่อ) · คลิปเล่นวนแบบปิดเสียงเหมือนบนจอ
 */
export function SignagePreview({
  open, initial, files, title, imageSec, onClose,
}: {
  open: boolean;
  initial: Ori;
  files: Partial<Record<Ori, PreviewFile>>;
  title: string;
  imageSec: number | null;
  onClose: () => void;
}) {
  const [ori, setOri] = useState<Ori>(initial);
  const [play, setPlay] = useState(true);
  const [prog, setProg] = useState(0);
  const vid = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (open) { setOri(initial); setPlay(true); setProg(0); } }, [open, initial]);

  const f = files[ori];
  const isVideo = !!f && f.meta.mime.startsWith("video/");
  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    if (play) void v.play().catch(() => {}); else v.pause();
  }, [play, ori, f?.url]);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className={`${NX_DLG} nxsn-lbdc`} hideClose aria-describedby={undefined}>
        <DialogTitle className="sr-only">ตัวอย่างบนจอ — {title}</DialogTitle>
        <div className="nxsn-dl nxsn-lbbox">
          <div className="nxsn-lbh">
            <div className="nx-seg" role="group" aria-label="แนวจอ">
              {(["land", "port"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={ori === k} disabled={!files[k]} onClick={() => setOri(k)}>
                  {k === "land" ? "จอแนวนอน" : "จอแนวตั้ง"}{files[k] ? "" : " (ไม่ขึ้นจอนี้)"}
                </button>
              ))}
            </div>
            <button type="button" className="nxsn-x" aria-label="ปิดตัวอย่าง" onClick={onClose}>✕</button>
          </div>
          <div className={`nxsn-lbtv${ori === "port" ? " port" : ""}`}>
            <div className="nxsn-lbscr">
              {f && (isVideo ? (
                <video
                  key={f.url} ref={vid} src={f.url} muted loop playsInline autoPlay data-fit={f.fit}
                  onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration) setProg(v.currentTime / v.duration); }}
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- blob: ของไฟล์ในเครื่อง ใช้ next/image ไม่ได้
                <img src={f.url} alt={`ตัวอย่าง ${title}`} data-fit={f.fit} />
              ))}
              <span className="nxsn-lbbar" aria-hidden="true">
                {isVideo
                  ? <i style={{ width: `${(prog * 100).toFixed(1)}%` }} />
                  : <i className={play && imageSec ? "run" : ""} style={{ "--dur": `${imageSec ?? 10}s` } as React.CSSProperties} />}
              </span>
            </div>
          </div>
          <div className="nxsn-lbf">
            <button type="button" className="nx-chip" onClick={() => setPlay((p) => !p)}>{play ? "หยุดชั่วคราว" : "เล่น"}</button>
            {f && <span>{f.name} · {metaLabel(f.meta)}{f.fit ? ` · ใช้ไฟล์${ori === "land" ? "แนวตั้ง" : "แนวนอน"} แบบ${FIT_LABEL[f.fit]}` : ""} · ปิดเสียง วนเล่นเหมือนบนจอ</span>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
