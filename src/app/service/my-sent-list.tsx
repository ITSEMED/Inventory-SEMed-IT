"use client";

import { useEffect, useState } from "react";
import Link from "@/components/ui/link";
import { formatTrackToken } from "@/lib/track-token";
import { TH_TIME_ZONE } from "@/lib/utils";
import {
  applyMySentSnaps, mySentKey, parseMySent, pruneMySent,
  MY_SENT_KEY, MY_SENT_KIND_LABEL, MY_SENT_TRACK_PREFIX, type MySent,
} from "@/lib/my-sent.pure";
import { getMySentStatuses } from "@/lib/actions/my-sent";

const FIRST = 3;

function save(list: MySent[]) {
  try {
    if (list.length) localStorage.setItem(MY_SENT_KEY, JSON.stringify(list));
    else localStorage.removeItem(MY_SENT_KEY);
  } catch {
    /* เก็บไม่ได้ — แค่ไม่จำ */
  }
}

const dayFmt = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short" });
const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TH_TIME_ZONE });
const timeFmt = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, hour: "2-digit", minute: "2-digit" });

function when(ms: number, now: number): string {
  return keyFmt.format(ms) === keyFmt.format(now) ? `วันนี้ ${timeFmt.format(ms)}` : dayFmt.format(ms);
}

/**
 * "เรื่องที่ส่งจากเครื่องนี้" — แบบ A docs/mockups/service-my-requests-nx-a.html (ตัวย่อ nxmy-)
 * อ่านรายการจาก localStorage หลัง mount (ไม่มีฝั่ง server — ไม่มีรายการ = ไม่ render อะไรเลย) แล้วดึงสถานะสด
 * กติกาเก็บ/ตัดอยู่ที่ lib/my-sent.pure.ts ที่เดียว · กด × ลบออกจากเครื่องนี้เท่านั้น เรื่องจริงไม่ถูกลบ
 */
export function MySentList() {
  const [list, setList] = useState<MySent[] | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const now = Date.now();
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(MY_SENT_KEY);
    } catch {
      /* ที่เก็บถูกบล็อก */
    }
    const initial = pruneMySent(parseMySent(stored), now);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage/เวลาปัจจุบันอ่านได้หลัง mount เท่านั้น (กัน hydration mismatch)
    setNowMs(now);
    setList(initial);
    if (initial.length === 0) return;
    let alive = true;
    getMySentStatuses(initial.map(({ k, t }) => ({ k, t })))
      .then((res) => {
        if (!alive) return;
        if (!res.ok) return setStale(true);
        // อ่านใหม่อีกรอบ — ระหว่างรอ แท็บอื่นอาจส่งเรื่องเพิ่ม
        let latest: string | null = stored;
        try { latest = localStorage.getItem(MY_SENT_KEY); } catch { /* ใช้ค่าเดิม */ }
        const next = applyMySentSnaps(parseMySent(latest), res.snaps, Date.now());
        save(next);
        setList(next);
      })
      .catch(() => alive && setStale(true));
    return () => {
      alive = false;
    };
  }, []);

  if (!list || list.length === 0) return null;

  function forget(e: MySent) {
    const next = (list ?? []).filter((x) => mySentKey(x) !== mySentKey(e));
    save(next);
    setList(next);
  }

  const shown = showAll ? list : list.slice(0, FIRST);
  const hidden = list.length - shown.length;

  return (
    <section className="nxmy nx-rv" style={{ "--i": 3 } as React.CSSProperties} aria-labelledby="nxmy-h">
      <div className="nxmy-h">
        <h2 id="nxmy-h">
          เรื่องที่ส่งจากเครื่องนี้<span>{list.length}</span>
        </h2>
        <small>จำไว้ในเบราว์เซอร์นี้เท่านั้น</small>
      </div>
      <ul className="nxmy-list">
        {shown.map((e) => {
          const s = e.snap;
          const label = s?.no ?? formatTrackToken(e.t);
          return (
            <li key={mySentKey(e)} className="nxmy-it">
              <Link className="nxmy-a" data-s={s?.svc ?? e.k} href={`${MY_SENT_TRACK_PREFIX[e.k]}/${e.t}`} prefetch={false}>
                <span className="nxmy-t">{s?.title ?? `รหัส ${formatTrackToken(e.t)}`}</span>
                <span className="nxmy-m">
                  <b>{label}</b> · {s?.kindLabel ?? MY_SENT_KIND_LABEL[e.k]} · {when(s?.createdAt ?? e.at, nowMs)}
                </span>
                <span className={`nxmy-st ${s?.tone ?? "off"}`}>{s?.status ?? "กำลังโหลด…"}</span>
              </Link>
              <button className="nxmy-x" type="button" aria-label={`ลบ ${label} ออกจากเครื่องนี้`} onClick={() => forget(e)}>
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <div className="nxmy-f">
        {hidden > 0 ? (
          <button type="button" onClick={() => setShowAll(true)}>
            ดูอีก {hidden} เรื่อง
          </button>
        ) : showAll && list.length > FIRST ? (
          <button type="button" onClick={() => setShowAll(false)}>
            ย่อรายการ
          </button>
        ) : null}
        <span>
          {stale ? "ดึงสถานะล่าสุดไม่ได้ตอนนี้ — สถานะที่เห็นอาจไม่ใช่ล่าสุด · " : ""}
          กดรายการเพื่อดูรายละเอียด · × = ลบออกจากเครื่องนี้ (เรื่องจริงไม่ถูกลบ) · เรื่องที่ปิดแล้วหายเองหลัง 7 วัน
        </span>
      </div>
    </section>
  );
}
