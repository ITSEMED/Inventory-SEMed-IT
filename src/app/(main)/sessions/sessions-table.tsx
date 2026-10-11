"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, LogOut, Search } from "lucide-react";
import { revokeUserSession } from "@/lib/actions/sessions";
import { useConfirm } from "@/components/ui/use-confirm";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/settings/nx-settings-access.css";

export interface SessionUser {
  id: string;
  email: string;
  /** ชื่อจากบัญชีผู้ใช้ในระบบ (ไม่มี = อีเมล) */
  name: string;
  provider: string;
  lastText: string;
  lastExact: string;
  lastMs: number;
  in24h: boolean;
  never: boolean;
  /** จำนวนเซสชันที่ยังใช้ได้ · null = อ่านจากฐานข้อมูลไม่ได้ */
  sessions: number | null;
}

type Filter = "" | "live" | "none";

/**
 * เซสชันผู้ใช้ (แบบ A): บอกจำนวนเซสชันที่ยังใช้ได้ของแต่ละบัญชี (เดิมเดาจากเวลาเข้าสู่ระบบล่าสุด) ปุ่มตัดอยู่ในแถว
 * countsKnown=false (อ่าน auth.sessions ไม่ได้) → ไม่มีชิ้นกรองตามเซสชัน และปุ่มตัดกดได้ทุกบัญชี
 */
export function SessionsTable({ users, currentUserId, countsKnown }: { users: SessionUser[]; currentUserId: string; countsKnown: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, start] = useTransition();
  const { confirm, dialog } = useConfirm();

  const live = users.filter((u) => (u.sessions ?? 0) > 0).length;
  const q = query.trim().toLowerCase();
  const rows = users.filter((u) =>
    (filter === "live" ? (u.sessions ?? 0) > 0 : filter === "none" ? u.sessions === 0 : true)
    && (!q || `${u.name} ${u.email}`.toLowerCase().includes(q)));

  async function revoke(u: SessionUser) {
    if (u.id === currentUserId) return;
    // ถามให้เสร็จก่อนค่อยเปิด transition (ดู use-confirm.tsx)
    const ok = await confirm({
      title: `ตัดเซสชันของ ${u.name}?`,
      description: `${u.sessions ? `${u.name} มี ${u.sessions} เซสชันที่ยังใช้ได้ ` : ""}บัญชีนี้จะหลุดจากทุกอุปกรณ์และต้องเข้าสู่ระบบใหม่ งานที่กรอกค้างและยังไม่ได้บันทึกจะหาย`,
      confirmLabel: u.sessions ? `ตัด ${u.sessions} เซสชัน` : "ตัดเซสชัน",
      tone: "destructive",
    });
    if (!ok) return;
    setPendingId(u.id);
    start(async () => {
      const res = await revokeUserSession(u.id);
      setPendingId(null);
      if (res.success) {
        toast.success(res.revoked ? `ตัด ${res.revoked} เซสชันของ ${u.name} แล้ว` : `${u.name} ไม่มีเซสชันค้างอยู่`);
        router.refresh();
      } else toast.error(res.error ?? "ตัดเซสชันไม่สำเร็จ");
    });
  }

  const chips: [Filter, string, number][] = [["", "บัญชีทั้งหมด", users.length], ["live", "ยังมีเซสชันใช้ได้", live], ["none", "ไม่มีเซสชัน", users.length - live]];

  return (
    <DataPage className="nxac" title="เซสชันผู้ใช้" sub="บัญชีไหนยังเข้าระบบค้างอยู่ และตัดออกได้ทันที">
      {countsKnown && (
        <div className="nxdm-sum" role="group" aria-label="กรองบัญชี">
          {chips.map(([k, label, n]) => (
            <button key={k} type="button" className="nxdm-chip" aria-pressed={filter === k} onClick={() => setFilter(filter === k ? "" : k)}><b>{n}</b>{label}</button>
          ))}
        </div>
      )}
      <div className="nxdm-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาชื่อหรืออีเมล" aria-label="ค้นหาบัญชี" />
        </label>
        <span className="nxdm-note">
          เข้าสู่ระบบใน 24 ชม. {users.filter((u) => u.in24h).length} บัญชี · ไม่เคยเข้าสู่ระบบ {users.filter((u) => u.never).length} บัญชี
        </span>
      </div>

      <section className="nx-card nx-still nxdm-card">
        {rows.length === 0 ? (
          <div className="nxdm-empty"><b>ไม่พบบัญชีที่ตรงกับตัวกรอง</b>ลองคำอื่น หรือกด “บัญชีทั้งหมด”</div>
        ) : rows.map((u) => {
          const me = u.id === currentUserId;
          return (
            <div key={u.id} className="nxdm-row">
              <div className="nxac-who">
                <span className="nxac-av" aria-hidden="true">{u.name.slice(0, 1).toUpperCase()}</span>
                <div className="nxdm-main">
                  <b>
                    {u.name}
                    {me && <Tag tone="info">คุณ</Tag>}
                    {u.sessions != null && (u.sessions > 0 ? <Tag tone="ok">{u.sessions} เซสชันยังใช้ได้</Tag> : <Tag>ไม่มีเซสชัน</Tag>)}
                  </b>
                  <small title={u.lastExact || undefined}>{u.name !== u.email ? `${u.email} · ` : ""}เข้าด้วย {u.provider} · เข้าสู่ระบบล่าสุด {u.lastText}</small>
                </div>
              </div>
              <div className="nxdm-acts">
                {me ? (
                  <span className="nxdm-note">ออกจากระบบของตัวเองจากเมนูโปรไฟล์</span>
                ) : (
                  <button type="button" className="nxr-btn dng" disabled={pendingId != null || u.sessions === 0} onClick={() => revoke(u)}>
                    {pendingId === u.id ? <Loader2 className="animate-spin" aria-hidden="true" /> : <LogOut aria-hidden="true" />}ตัดเซสชัน
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <p className="nxdm-note">
        {!countsKnown && <>อ่านจำนวนเซสชันจากฐานข้อมูลไม่ได้ จึงแสดงเฉพาะเวลาเข้าสู่ระบบล่าสุด · </>}
        ตัดเซสชัน = บัญชีนั้นหลุดจากทุกอุปกรณ์และต้องเข้าสู่ระบบใหม่ · ไม่ได้ปิดบัญชี (ปิดบัญชีทำที่ ตั้งค่า › ผู้ใช้งาน) · ทุกครั้งที่ตัดถูกบันทึกในบันทึกการใช้งาน
      </p>
      {dialog}
    </DataPage>
  );
}
