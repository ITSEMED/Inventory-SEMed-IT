"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Bell, ChevronRight, Inbox, Wrench, CalendarClock, CalendarRange, Clock, PackageX, ShieldAlert, ShieldOff, UserX, Check, Eraser } from "lucide-react";
import { cn } from "@/lib/utils";
import { AnimatedList } from "@/components/ui/animated-list";
import { usePathname } from "next/navigation";
import { getAlertSummary, type AlertGroup } from "@/lib/actions/alerts";
import { clearNotifications } from "@/lib/actions/notify-popup";
import { useAlertPulse, useAlertPulseRefresh } from "@/components/layout/alert-pulse-provider";

const HOVER_DELAY = 120;

// key ต้องตรงกับที่ getAlertSummary() สร้าง — ไม่ตรงจะตกไปใช้ไอคอนกระดิ่งกลาง ๆ แทน
const ICON: Record<string, typeof Inbox> = {
  requests: Inbox, repair: Wrench, repairToday: Clock, loan: CalendarRange,
  pm: CalendarClock, pmToday: Clock, outofstock: PackageX, expirySoon: ShieldAlert,
  noowner: UserX, warrantyExpired: ShieldOff, lowstock: PackageX, expiryLater: ShieldAlert,
};

export function AlertBell() {
  const pathname = usePathname();
  // ชีพจรย้ายไป poll ที่ <AlertPulseProvider> ตัวเดียวแล้ว (2569-09-02) — เดิมกระดิ่ง poll เองที่นี่
  // แต่พอเมนูข้างต้องใช้เลขเดียวกันทำจุดแดง การ poll สองที่จะยิง query ซ้ำเป็นสองเท่าและเลขไม่ตรงกัน
  const pulse = useAlertPulse();
  const refreshPulse = useAlertPulseRefresh();
  const [groups, setGroups] = useState<AlertGroup[] | null>(null); // null = ยังไม่เคยโหลด
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [open, setOpen] = useState(false);
  const [ring, setRing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const prevNew = useRef<number | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // มีคำร้องใหม่เข้ามาระหว่างเปิดหน้าอยู่ → สั่นกระดิ่ง + toast (ไม่เตือนรอบแรกที่โหลด)
  // เดิม logic นี้อยู่ในตัว poll เอง ตอนนี้ poll ย้ายไป provider แล้ว จึงเฝ้าค่าที่ context ส่งมาแทน
  useEffect(() => {
    const n = pulse.newRequests;
    if (prevNew.current !== null && n > prevNew.current) {
      const diff = n - prevNew.current;
      setRing(true);
      const t = setTimeout(() => setRing(false), 2500);
      toast.info(`มีคำร้องแจ้งปัญหาใหม่ ${diff} รายการ`, {
        action: { label: "ดูคำร้อง", onClick: () => { window.location.href = "/repairs/requests"; } },
      });
      setGroups(null); // ข้อมูลใน popover เก่าแล้ว บังคับโหลดใหม่ตอนเปิดครั้งหน้า
      prevNew.current = n;
      return () => clearTimeout(t);
    }
    prevNew.current = n;
  }, [pulse.newRequests]);

  // โหลดรายละเอียด 6 กลุ่มเฉพาะตอนผู้ใช้เปิด popover จริง ๆ
  useEffect(() => {
    if (!open || groups !== null || loadingGroups) return;
    setLoadingGroups(true);
    getAlertSummary()
      .then((s) => setGroups(s.groups))
      .catch(() => setGroups([]))
      .finally(() => setLoadingGroups(false));
  }, [open, groups, loadingGroups]);

  // จำนวนคำร้องใหม่บน title ของแท็บ — ผูกกับ pathname ด้วย
  // เพราะ Next เขียน title ใหม่ทุกครั้งที่เปลี่ยนหน้า prefix เดิมจะหายไป
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = pulse.newRequests > 0 ? `(${pulse.newRequests}) ${base}` : base;
  }, [pulse.newRequests, pathname]);

  // ปิดเมื่อคลิกนอก / กด Esc
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const hoverOpen = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setOpen(true), HOVER_DELAY); };
  const hoverClose = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setOpen(false), 180); };

  // "ล้างการแจ้งเตือน" — sync ทุกเครื่องที่ล็อกอินบัญชีเดียวกัน (เขียนลง DB ไม่ใช่ localStorage)
  // รีเซ็ตแค่จุดตัด "อะไรถือว่าใหม่" สำหรับป๊อปอัปกลางจอ/Web Push เท่านั้น — รายการค้างจริง (เกินกำหนด/
  // ของหมด ฯลฯ) ในกลุ่มด้านล่างยังอยู่ครบเหมือนเดิม ไม่ได้ถูกลบ/ปิดงานอะไรทั้งสิ้น
  const handleClear = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      await clearNotifications();
      // ล้างรายคนแล้ว (ผู้ใช้สั่ง 2569-10-16): โหลดรายการใหม่ (รายการที่ล้างไว้ไม่แสดง) และเลขแดงใหม่ทันที — เดิมกดแล้วจอไม่เปลี่ยนเลยจนดูเหมือนปุ่มเสีย
      setGroups(null);
      await refreshPulse();
    } finally {
      setClearing(false);
    }
  };

  // badge = "ต้องลงมือวันนี้" เท่านั้น (ดู getAlertPulse) — กองงานสะสมอย่างของที่ตามหาตัวไม่เจอ
  // หรือประกันที่หมดไปแล้ว ยังเห็นได้ใน popover/กระดาน แต่ไม่บวกเลข ไม่งั้นเลขค้างหลักร้อยจนคนเมิน
  const count = pulse.redCount;

  return (
    <div ref={rootRef} className="relative" onMouseEnter={hoverOpen} onMouseLeave={hoverClose}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count > 0 ? `การแจ้งเตือน ${count} รายการ` : "การแจ้งเตือน"}
        className="nxs-ico"
      >
        <Bell className={cn(ring && "animate-bell-ring")} aria-hidden="true" />
        {count > 0 && <span className="nxs-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="สรุปการแจ้งเตือน"
          // ความกว้าง min(23rem, จอ − 2rem) อยู่ใน .nxs-bell-pop — ค่าคงที่ล้นจอ 375px เมื่อรวม padding ของแถบบน
          className="nxs-pop nxs-bell-pop"
        >
          <div className="nxs-bell-h">
            <b>การแจ้งเตือน</b>
            <div className="flex items-center gap-2">
              {/* บอกให้ชัดว่าเลขนี้คืออะไร — "N รายการ" ลอย ๆ ทำให้เข้าใจผิดว่าเป็นยอดรวมทุกอย่าง */}
              {count > 0 && <span>ต้องทำวันนี้ {count}</span>}
              <button
                type="button"
                onClick={handleClear}
                disabled={clearing}
                title="ล้างรายการทั้งหมดในกระดิ่งของคุณ — กลับมาเองเมื่อมีรายการใหม่หรือสถานะเปลี่ยน · ไม่ปิดงานจริง และไม่กระทบคนอื่น (ดูครบที่หน้าแจ้งเตือน)"
                className="nxs-bell-clear"
              >
                <Eraser aria-hidden="true" /> ล้าง
              </button>
            </div>
          </div>

          {groups === null ? (
            <div className="nxs-bell-sk" aria-busy="true" aria-label="กำลังโหลดการแจ้งเตือน">
              {[0, 1, 2].map((i) => <span key={i} />)}
            </div>
          ) : groups.length === 0 ? (
            <div className="nxs-bell-empty">
              <i><Check aria-hidden="true" /></i>
              <b>ไม่มีเรื่องค้าง</b>
              <small>ทุกอย่างเรียบร้อยดี</small>
            </div>
          ) : (
            // ไล่เข้ามาทีละแถว (stagger สั้นกว่าดีฟอลต์ เพราะเมนูนี้เปิดด้วย hover ได้ ต้องไม่รู้สึกอืด)
            // ส่งเป็น array ชุดเดียวรวมเส้นแบ่ง เพื่อให้ลำดับการไล่ต่อเนื่องทั้งก้อน
            <AnimatedList stagger={0.03} className="nxs-bell-list">
              {[
                /* สองชั้น: "ต้องทำวันนี้" คือสิ่งที่เลขแดงนับ ส่วนกองงานสะสมเห็นได้แต่ไม่บวกเลข
                   ถ้าไม่แยก กองที่มีเป็นร้อยจะกลบงานจริงไม่กี่รายการจนหาไม่เจอ */
                // ใน "ต้องทำวันนี้" แยกส่วน "ด่วน" (หมวด critical — เสียหาย/เลยกำหนด) ไว้บนสุด ป้ายเป็นข้อความไม่ใช่สีอย่างเดียว
                // ส่วนหัวโชว์เฉพาะเมื่อมีทั้งสองแบบ — มีแต่งานรอรับอย่างเดียวไม่ต้องมีเส้นแบ่ง
                ...(groups.some((g) => g.tier === "today" && g.urgent) && groups.some((g) => g.tier === "today" && !g.urgent)
                  ? [<p key="__urgent-divider" className="nxs-bell-div urgent">ด่วน · ทำก่อน</p>]
                  : []),
                ...groups.filter((g) => g.tier === "today" && g.urgent).map((g) => (
                  <GroupRow key={g.key} g={g} onNavigate={() => setOpen(false)} />
                )),
                ...(groups.some((g) => g.tier === "today" && g.urgent) && groups.some((g) => g.tier === "today" && !g.urgent)
                  ? [<p key="__today-divider" className="nxs-bell-div">งานรอรับ · ครบกำหนดวันนี้</p>]
                  : []),
                ...groups.filter((g) => g.tier === "today" && !g.urgent).map((g) => (
                  <GroupRow key={g.key} g={g} onNavigate={() => setOpen(false)} />
                )),
                ...(groups.some((g) => g.tier === "backlog")
                  ? [
                      <p key="__backlog-divider" className="nxs-bell-div">ค้างสะสม · ไม่ต้องรีบวันนี้</p>,
                      ...groups.filter((g) => g.tier === "backlog").map((g) => (
                        <GroupRow key={g.key} g={g} onNavigate={() => setOpen(false)} />
                      )),
                    ]
                  : []),
              ]}
            </AnimatedList>
          )}

          <Link href="/alerts" onClick={() => setOpen(false)} className="nxs-bell-all">
            ดูการแจ้งเตือนทั้งหมด <ChevronRight aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}

/** สีของแต่ละระดับมาจาก data-t → --t ใน nx-shell.css (แดง = ด่วน · เหลือง = ใกล้ถึง · ฟ้า = ข้อมูล · เทา = สะสม) */
function GroupRow({ g, onNavigate }: { g: AlertGroup; onNavigate: () => void }) {
  const Icon = ICON[g.key] ?? Bell;
  return (
    <Link href={g.href} onClick={onNavigate} className="nxs-bell-g" data-t={g.tone}>
      <div className="nxs-bell-gh">
        <span className="nxs-bell-ic"><Icon aria-hidden="true" /></span>
        <b>{g.label}</b>
        <span className="nxs-bell-n">{g.count}</span>
      </div>
      <ul>
        {g.items.map((it, i) => (
          <li key={i}>{it.name} · {it.sub}</li>
        ))}
        {g.count > g.items.length && <li>และอีก {g.count - g.items.length} รายการ</li>}
      </ul>
    </Link>
  );
}
