"use client";

import { useMemo, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, Check, ChevronLeft, Loader2, Save, Undo2 } from "lucide-react";
import { saveNotifyScopes, type NotifyScopeRow } from "@/lib/actions/notify-scope";
import { BELL_SCOPE_KEYS, BELL_SCOPE_META, type BellScopeKey } from "@/lib/notify-scope";
import { cn } from "@/lib/utils";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-notify-scope.css";

type Draft = Record<string, BellScopeKey[]>;
const toDraft = (rows: NotifyScopeRow[]): Draft => Object.fromEntries(rows.map((r) => [r.email, r.scope]));

/**
 * แจ้งเตือนรายคน (ธีม nx) — แบบที่อนุมัติ: docs/mockups/notify-scope-nx-minimal.html
 * แถว = กลุ่มงาน (src/lib/notify-scope.ts) · คอลัมน์ = คน · กดชื่อคนเพื่อดูว่ากระดิ่งของเขามีอะไร
 * จอแคบแสดงทีละคน (คอลัมน์ที่เลือกคอลัมน์เดียว) ด้วย CSS ล้วน ข้อมูลชุดเดียวกัน
 */
export function NotifyScopeEditor({ rows }: { rows: NotifyScopeRow[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => toDraft(rows));
  const [picked, setPicked] = useState<string>(() => (rows.find((r) => !r.isAdmin) ?? rows[0])?.email ?? "");
  const [pending, startTransition] = useTransition();

  const changedCount = useMemo(
    () => rows.reduce((n, r) => n + BELL_SCOPE_KEYS.filter((k) => r.scope.includes(k) !== draft[r.email].includes(k)).length, 0),
    [rows, draft],
  );

  function toggle(email: string, key: BellScopeKey) {
    setPicked(email);
    setDraft((cur) => {
      const has = cur[email].includes(key);
      return { ...cur, [email]: BELL_SCOPE_KEYS.filter((k) => (k === key ? !has : cur[email].includes(k))) };
    });
  }

  function save() {
    startTransition(async () => {
      try {
        const res = await saveNotifyScopes(rows.filter((r) => !r.isAdmin).map((r) => ({ email: r.email, scope: draft[r.email] })));
        toast.success(res.changed ? `บันทึกแล้ว ${res.changed} คน` : "ไม่มีอะไรเปลี่ยน");
        router.refresh();
      } catch {
        toast.error("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
      }
    });
  }

  const person = rows.find((r) => r.email === picked);
  const mine = person ? BELL_SCOPE_META.filter((m) => draft[person.email].includes(m.key)) : [];
  const menus = mine.flatMap((m) => m.menus);
  const hidden = BELL_SCOPE_META.length - mine.length;

  return (
    <div className="nxr nxrp nxnb">
      <div className="nxr-wrap">
        <div className="nxrp-title">
          <div>
            <h1>แจ้งเตือนรายคน</h1>
            <p>กำหนดว่ากระดิ่ง จุดแดงที่เมนู และป๊อปอัปของแต่ละคน นับงานหมวดไหน</p>
          </div>
          <div className="nxnb-acts">
            {changedCount > 0 && <span className="nxnb-dirty"><i />แก้ไข {changedCount} ช่อง ยังไม่ได้บันทึก</span>}
            <Link className="nxr-btn" href="/settings?tab=system"><ChevronLeft aria-hidden="true" />ตั้งค่า</Link>
            <button type="button" className="nxr-btn" onClick={() => setDraft(toDraft(rows))} disabled={pending || changedCount === 0}>
              <Undo2 aria-hidden="true" />เลิกทำ
            </button>
            <button type="button" className="nxr-btn pri" onClick={save} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}บันทึก
            </button>
          </div>
        </div>

        <div className="nxnb-cols">
          <section className="nx-card nx-still nxnb-tbl" aria-label="ตารางหมวดแจ้งเตือนของแต่ละคน" style={{ "--n": rows.length } as CSSProperties}>
            <div className="nxnb-row head">
              <div className="nxnb-lab"><h2>หมวดงาน</h2></div>
              {rows.map((r) => (
                <div key={r.email} className={cn("nxnb-c", picked === r.email && "sel")}>
                  <button type="button" className="nxnb-who" aria-pressed={picked === r.email} onClick={() => setPicked(r.email)}>
                    <i aria-hidden="true">{r.name.trim().charAt(0)}</i>
                    <b>{r.name}</b>
                    <small>{r.jobTitle || (r.isAdmin ? "ผู้ดูแลระบบ" : "ไม่ระบุตำแหน่ง")}</small>
                  </button>
                </div>
              ))}
            </div>
            {BELL_SCOPE_META.map((g) => {
              const adminOnly = !rows.some((r) => !r.isAdmin && draft[r.email].includes(g.key));
              return (
                <div key={g.key} className="nxnb-row">
                  <div className="nxnb-lab">
                    <b>{g.title}{adminOnly && <span className="nxnb-only"><i />เฉพาะผู้ดูแลระบบ</span>}</b>
                    <small>{g.desc}</small>
                  </div>
                  {rows.map((r) => (
                    <div key={r.email} className={cn("nxnb-c", picked === r.email && "sel")}>
                      <button
                        type="button"
                        role="checkbox"
                        className="nxnb-x"
                        aria-checked={draft[r.email].includes(g.key)}
                        aria-label={`${g.title} ของ ${r.name}${r.isAdmin ? " (ผู้ดูแลระบบ เห็นเสมอ)" : ""}`}
                        disabled={r.isAdmin || pending}
                        onClick={() => toggle(r.email, g.key)}
                      >
                        <Check aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}
            <p className="nxnb-hint">
              ช่องเส้นประ = ผู้ดูแลระบบ เห็นทุกหมวดเสมอ ปิดไม่ได้ · แต่ละคนปรับของตัวเองได้ที่หน้าโปรไฟล์ · หน้าแจ้งเตือนและหน้างานวันนี้ยังแสดงครบทุกหมวดสำหรับทุกคน
            </p>
          </section>

          {person && (
            <section className="nx-card nx-still nxnb-pv" aria-live="polite" aria-label={`กระดิ่งของ ${person.name}`}>
              <div className="nxnb-pvh">
                <div>
                  <h2>กระดิ่งของ</h2>
                  <b>{person.name}</b>
                  <span>{person.jobTitle || (person.isAdmin ? "ผู้ดูแลระบบ" : "ไม่ระบุตำแหน่ง")}</span>
                </div>
                <div className="nxnb-bell" aria-hidden="true"><Bell /></div>
              </div>
              {mine.length > 0 ? (
                <ul className="nxnb-list">{mine.map((m) => <li key={m.key}>{m.title}</li>)}</ul>
              ) : (
                <p className="nxnb-note">ไม่ได้เปิดหมวดใดเลย กระดิ่งจะว่างเสมอ</p>
              )}
              <div>
                <h2>จุดแดงที่เมนู</h2>
                {menus.length > 0 ? (
                  <div className="nxnb-dots">{menus.map((m) => <span key={m}><i />{m}</span>)}</div>
                ) : (
                  <p className="nxnb-note">ไม่มีเมนูที่ขึ้นจุดแดง</p>
                )}
              </div>
              <p className="nxnb-note">
                {person.isAdmin ? <>ผู้ดูแลระบบเห็น<b>ทุกหมวด</b>เสมอ</> : hidden > 0 ? <>ไม่แสดงอีก <b>{hidden} หมวด</b> ในกระดิ่ง เมนู และป๊อปอัปของคนนี้</> : <>เห็น<b>ทุกหมวด</b></>}
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
