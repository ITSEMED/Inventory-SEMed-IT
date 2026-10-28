"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { NX_DLG } from "@/styles/nx-fonts";
import type { SignageMediaRow, SignagePageData } from "@/lib/signage/signage-load";
import { playCount, thRange, toLite } from "@/lib/signage/signage-view.pure";
import { deleteMedia, stopMedia } from "@/lib/actions/signage";
import { type SignageCan, kindLabel, mediaColors, targetText, thumbVar } from "./signage-shared";
import { slideFontClass } from "@/lib/signage/slide-fonts";
import { SlideThumb } from "./slide-canvas";

/** รายละเอียดสื่อ (กดแถบในผัง) — ภาพสองแนว · ชนิด ช่วงวัน ปลายทาง จำนวนจอ · ลบ / หยุดออกอากาศ / แก้ไข */
export function SignageMediaDialog({
  media, data, can, onClose, onEdit, onDone,
}: {
  media: SignageMediaRow | null;
  data: SignagePageData;
  can: SignageCan;
  onClose: () => void;
  onEdit: (m: SignageMediaRow) => void;
  onDone: () => void;
}) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const m = media;
  const lite = m ? toLite(m) : null;
  const pc = lite ? playCount(lite, data.screens) : null;
  // จอที่ไม่มีไฟล์แนวของตัวเองแต่เล่นแบบมีขอบดำ = จำนวนที่จะถูกข้ามถ้าปิดขอบดำ
  const raw = m?.letterbox ? playCount(toLite({ ...m, letterbox: false }), data.screens) : null;
  const boxed = raw ? raw.skipLand + raw.skipPort : 0;
  const ended = !!m?.endsOn && m.endsOn < data.todayISO;
  const notStarted = !!m && m.startsOn > data.todayISO;

  // ถามก่อนแล้วค่อยเรียก action — confirm() ใน startTransition ทำให้กล่องยืนยันไม่ขึ้น (React 19)
  async function stop() {
    if (!m) return;
    const ok = await confirm({
      title: `หยุดออกอากาศ "${m.name}"?`,
      description: notStarted
        ? "สื่อนี้ยังไม่ถึงวันเริ่ม — หยุดแล้วจะถูกลบออกจากผังทันที (ไม่ลงประวัติ)"
        : "จอทุกเครื่องเลิกเล่นสื่อนี้ในรอบถัดไป ชื่อสื่อเก็บในประวัติการออกอากาศ และไฟล์จะถูกลบในงานรายวัน",
      confirmLabel: "หยุดออกอากาศ", tone: "destructive",
    });
    if (!ok) return;
    setBusy(true);
    const r = await stopMedia(m.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "หยุดไม่สำเร็จ"); return; }
    toast.success("หยุดออกอากาศแล้ว");
    onDone();
  }
  async function remove() {
    if (!m) return;
    const ok = await confirm({
      title: `ลบสื่อ "${m.name}"?`,
      description: "สื่อหายจากผังและจอทุกเครื่องในรอบถัดไป ไม่ลงประวัติการออกอากาศ — ถ้าเคยขึ้นจอแล้วและอยากเก็บชื่อไว้ ให้ใช้ \"หยุดออกอากาศ\" แทน",
      confirmLabel: "ลบสื่อ", tone: "destructive",
    });
    if (!ok) return;
    setBusy(true);
    const r = await deleteMedia(m.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success("ลบสื่อแล้ว");
    onDone();
  }

  const tv = m ? thumbVar(m) : null;
  const col = tv ?? (m ? mediaColors(m.id) : undefined);
  const img = tv ? " img" : "";
  const web = m?.kind === "web";
  return (
    <>
      <Dialog open={!!m} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
        <DialogContent className={`${NX_DLG} nxsn-dc`}>
          <DialogHeader><DialogTitle>{m?.name}</DialogTitle></DialogHeader>
          {m && pc && (
            <div className="nxsn-dl">
              {m.kind === "text" && m.doc ? (
                <div className={`nxsn-pv ${slideFontClass}`}>
                  <figure><SlideThumb doc={m.doc} ori="land" width={192} resolve={(s) => ("builtin" in s ? "/semed-logo.png" : m.docUrls[s.path] ?? null)} />แนวนอน</figure>
                  <figure><SlideThumb doc={m.doc} ori="port" width={61} resolve={(s) => ("builtin" in s ? "/semed-logo.png" : m.docUrls[s.path] ?? null)} />แนวตั้ง</figure>
                </div>
              ) : (
              <div className="nxsn-pv">
                <figure>
                  {web ? <i className="web" style={{ width: 192, height: 108 }} />
                    : m.landPath ? <i className={img.trim()} style={{ ...col, width: 192, height: 108 }} /> : <i className="miss" style={{ width: 192, height: 108 }}>ไม่มีไฟล์แนวนอน</i>}
                  แนวนอน
                </figure>
                <figure>
                  {web ? <i className="web" style={{ width: 61, height: 108 }} />
                    : m.portPath ? <i className={img.trim()} style={{ ...col, width: 61, height: 108 }} /> : <i className="miss" style={{ width: 61, height: 108 }}>ไม่มี</i>}
                  แนวตั้ง
                </figure>
              </div>
              )}
              <dl className="nxsn-kv">
                <dt>ชนิด</dt><dd>{kindLabel(m)}</dd>
                {web && <><dt>ลิงก์</dt><dd>{m.url}</dd></>}
                <dt>ช่วงที่ใช้</dt><dd>{thRange(m.startsOn, m.endsOn)}{ended ? " · หยุดแล้ว" : notStarted ? " (ตั้งเวลาไว้)" : ""}</dd>
                <dt>ปลายทาง</dt><dd>{targetText(m, data)}</dd>
                <dt>เล่นบน</dt>
                <dd>
                  {pc.plays} จอ
                  {boxed > 0 && <span> · {boxed} จอ{raw!.skipPort ? "แนวตั้ง" : "แนวนอน"}เล่นแบบมีขอบดำ</span>}
                  {pc.total > 0 && pc.plays === 0 && <span style={{ color: "var(--nx-crit)" }}> · ไม่ขึ้นจอไหนเลย</span>}
                  {pc.skipPort > 0 && <span style={{ color: "var(--nx-warn)" }}> · ข้าม {pc.skipPort} จอแนวตั้ง เพราะไม่มีไฟล์แนวนั้น</span>}
                  {pc.skipLand > 0 && <span style={{ color: "var(--nx-warn)" }}> · ข้าม {pc.skipLand} จอแนวนอน เพราะไม่มีไฟล์แนวนั้น</span>}
                </dd>
              </dl>
              <div className="nxsn-acts-end">
                {can.remove && <button type="button" className="nx-chip" disabled={busy} onClick={remove}>ลบ</button>}
                {can.update && !ended && <button type="button" className="nx-chip" disabled={busy} onClick={stop}>หยุดออกอากาศ</button>}
                {can.update && <button type="button" className="nxsn-go" disabled={busy} onClick={() => onEdit(m)}>แก้ไข</button>}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
