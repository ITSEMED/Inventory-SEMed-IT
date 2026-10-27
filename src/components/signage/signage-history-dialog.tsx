"use client";

import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NX_DLG } from "@/styles/nx-fonts";
import type { SignagePageData } from "@/lib/signage/signage-load";
import { addDaysISO, playCount, thMonthYear, thRange, toLite } from "@/lib/signage/signage-view.pure";
import { targetText } from "./signage-shared";

type Row = { key: string; name: string; startsOn: string; endsOn: string | null; targets: string; screens: number; state: "live" | "ended" | "gone" };

/** เดือน yyyy-mm ย้อนหลัง n เดือนจากเดือนของวันนี้ (รวมเดือนนี้) — ใหม่ไปเก่า */
function monthsBack(todayISO: string, n: number): string[] {
  const [y, m] = todayISO.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

/**
 * ประวัติการออกอากาศรายเดือน — สื่อที่หยุด/หมดอายุแล้ว (ตาราง SignageHistory เก็บแค่ชื่อ ช่วงวัน ปลายทาง จำนวนจอ)
 * รวมกับสื่อที่ยังอยู่ในระบบ (ยังออกอากาศ) · ย้อนได้ 3 เดือนตามที่ตัวโหลดข้อมูลดึงมา
 */
export function SignageHistoryDialog({ open, data, onClose }: { open: boolean; data: SignagePageData; onClose: () => void }) {
  const months = useMemo(() => monthsBack(data.todayISO, 4).reverse(), [data.todayISO]);
  const [month, setMonth] = useState(months[months.length - 1]);
  useEffect(() => { if (open) setMonth(months[months.length - 1]); }, [open, months]);

  const rows = useMemo(() => {
    const first = `${month}-01`;
    const [y, m] = month.split("-").map(Number);
    const last = addDaysISO(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10), -1);
    const overlaps = (s: string, e: string | null) => s <= last && (e === null || e >= first);
    const out: Row[] = [];
    const seen = new Set<string>();
    for (const h of data.history) {
      if (!overlaps(h.startsOn, h.endsOn)) continue;
      seen.add(`${h.name}|${h.startsOn}`);
      out.push({ key: `h${h.id}`, name: h.name, startsOn: h.startsOn, endsOn: h.endsOn, targets: h.targetsLabel, screens: h.screenCount, state: "gone" });
    }
    for (const md of data.media) {
      if (md.startsOn > data.todayISO || !overlaps(md.startsOn, md.endsOn) || seen.has(`${md.name}|${md.startsOn}`)) continue;
      const live = md.endsOn === null || md.endsOn >= data.todayISO;
      out.push({
        key: `m${md.id}`, name: md.name, startsOn: md.startsOn, endsOn: md.endsOn, targets: targetText(md, data),
        screens: playCount(toLite(md), data.screens).plays, state: live ? "live" : "ended",
      });
    }
    return out.sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.name.localeCompare(b.name, "th"));
  }, [month, data]);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className={`${NX_DLG} nxsn-dc`}>
        <DialogHeader><DialogTitle>ประวัติการออกอากาศ</DialogTitle></DialogHeader>
        <div className="nxsn-dl">
          <div className="nxsn-segs">
            <div className="nx-seg" role="group" aria-label="เดือน">
              {months.map((k) => <button key={k} type="button" aria-pressed={k === month} onClick={() => setMonth(k)}>{thMonthYear(`${k}-01`)}</button>)}
            </div>
          </div>
          <p className="nxsn-foot">เดือน {thMonthYear(`${month}-01`)} ขึ้นจอ {rows.length} สื่อ · เรียงตามวันเริ่ม</p>
          <div className="nxsn-care">
            {rows.length === 0 && <p className="nxsn-foot">ไม่มีสื่อขึ้นจอในเดือนนี้</p>}
            {rows.map((r) => (
              <div key={r.key} className="nxsn-pastrow">
                <span><b>{r.name}</b><em>{thRange(r.startsOn, r.endsOn)} · {r.targets} · {r.screens} จอ</em></span>
                {r.state === "live"
                  ? <span className="nxsn-st"><i className="nxsn-dot" style={{ "--t": "var(--nx-ok)" } as React.CSSProperties} />ยังออกอากาศ</span>
                  : <span className="nxsn-st" style={{ color: "var(--nx-muted)" }}>{r.state === "gone" ? "ไฟล์ลบแล้ว" : "หมดอายุ รอลบไฟล์"}</span>}
              </div>
            ))}
          </div>
          <p className="nxsn-foot">ไฟล์ถูกลบเมื่อสื่อหมดอายุเพื่อคืนพื้นที่ — ประวัติเก็บแค่ชื่อ ช่วงวันที่ และปลายทาง</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
