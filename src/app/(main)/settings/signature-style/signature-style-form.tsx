"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eraser } from "lucide-react";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { saveSignatureStyle } from "@/lib/actions/signature-style";
import { DEFAULT_SIGNATURE_STYLE, smoothLabel, type SignatureStyle } from "@/lib/signature-ink.pure";
import { SignatureCanvas, type Stroke } from "@/components/repairs/signature-pad";
import { ConfigPage, OwnTag, ResetButton, SaveBar, Switch } from "@/components/settings/nx-config-parts";

const TICKS = [0, 25, 50, 75, 100];

/**
 * แถวความเนียน (แถบเลื่อน 0–100) + สวิตช์เส้นหนาบาง + กล่องลองเซ็นที่ใช้ค่าที่ยังไม่บันทึกทันที
 * กล่องลองเซ็นเป็นตัวเดียวกับกล่องเซ็นจริง (SignatureCanvas) — ที่เห็นที่นี่คือที่ผู้เซ็นจะได้
 */
export function SignatureStyleForm({ style }: { style: SignatureStyle }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [base, setBase] = useState<SignatureStyle>(style);
  const [smooth, setSmooth] = useState(style.smooth);
  const [pen, setPen] = useState(style.pen);
  const [strokes, setStrokes] = useState<Stroke[]>([]);

  const preview = useMemo<SignatureStyle>(() => ({ smooth, pen }), [smooth, pen]);
  const dirtyCount = (smooth !== base.smooth ? 1 : 0) + (pen !== base.pen ? 1 : 0);
  const dialog = usePageExitGuard(dirtyCount > 0);
  const D = DEFAULT_SIGNATURE_STYLE;

  function save() {
    start(async () => {
      const r = await saveSignatureStyle({ smooth, pen });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      setBase({ smooth, pen });
      toast.success("บันทึกการปรับเส้นลายเซ็นแล้ว");
      router.refresh();
    });
  }

  return (
    <ConfigPage title="การปรับเส้นลายเซ็น" sub="ใช้กับกล่องเซ็นชื่อทุกจุด: ส่งมอบ/รับคืนใบยืม · ใบซ่อม · PM · ฟอร์มสาธารณะ · ลายเซ็นในโปรไฟล์ · เครื่องมือ PDF">
      <div className="nxcfg-sec">
        <h2>ระหว่างลาก เส้นตามนิ้วตรง ๆ — ยกนิ้วแล้วเส้นนั้นจัดตัวเป็นเส้นเนียนเอง · ผู้เซ็นปรับค่าเองไม่ได้</h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxcfg-row">
            <div className="nxcfg-lab">
              <b>ความเนียนของเส้น <OwnTag show={smooth !== D.smooth} /></b>
              <small>ค่าเริ่มต้น {smoothLabel(D.smooth)} ({D.smooth}%) · ปิด = วาดเส้นตามจุดที่เซ็นจริงเหมือนเดิม · สูงมากทำให้มุมแหลมของตัวอักษรมนลง</small>
            </div>
            <ResetButton show={smooth !== D.smooth} label="ความเนียนของเส้น" onClick={() => setSmooth(D.smooth)} />
            <div className="nxcfg-ink-range">
              <input
                type="range" min={0} max={100} step={1} value={smooth} disabled={pending}
                aria-label="ความเนียนของเส้น" aria-valuetext={`${smoothLabel(smooth)} ${smooth}%`}
                onChange={(e) => setSmooth(Number(e.target.value))}
              />
              <output aria-hidden="true">{smooth === 0 ? "ปิด" : `${smoothLabel(smooth)} · ${smooth}%`}</output>
              <div className="ticks" aria-hidden="true">
                {TICKS.map((t) => <span key={t}>{smoothLabel(t)}</span>)}
              </div>
            </div>
          </div>
          <div className="nxcfg-row">
            <div className="nxcfg-lab">
              <b>เส้นหนาบางตามความเร็ว <OwnTag show={pen !== D.pen} /></b>
              <small>ลากเร็ว = เส้นบาง ลากช้า = เส้นหนา เหมือนปากกาหมึกซึม · ค่าเริ่มต้น {D.pen ? "เปิดใช้" : "ปิด"}</small>
            </div>
            <Switch checked={pen} disabled={pending} label="เส้นหนาบางตามความเร็ว" onChange={setPen} />
          </div>
        </section>
      </div>

      <div className="nxcfg-sec">
        <h2>ลองเซ็น — ใช้ค่าที่ตั้งอยู่ตอนนี้ทันที (ยังไม่บันทึกก็ลองได้) · เปลี่ยนค่าแล้วเส้นที่เซ็นไว้ปรับตามให้เห็น</h2>
        <section className="nx-card nx-still nxcfg-card nxcfg-ink-try">
          <div className="pad">
            <SignatureCanvas strokes={strokes} onStrokesChange={setStrokes} styleOverride={preview} />
            {strokes.length === 0 && <p>เซ็นชื่อในกรอบนี้เพื่อลอง</p>}
          </div>
          <button type="button" className="nxr-btn" disabled={strokes.length === 0} onClick={() => setStrokes([])}>
            <Eraser aria-hidden="true" />ล้างกล่องลองเซ็น
          </button>
        </section>
      </div>

      <SaveBar dirtyCount={dirtyCount} saving={pending} onSave={save} onUndo={() => { setSmooth(base.smooth); setPen(base.pen); }} />
      {dialog}
    </ConfigPage>
  );
}
