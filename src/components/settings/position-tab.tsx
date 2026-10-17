"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Merge, Search, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";
import { createPosition, renamePosition, deletePosition, mergePosition } from "@/lib/actions/position";
import { NX_DLG } from "@/styles/nx-fonts";

export type PositionRow = { id: number; name: string; usageCount: number };
/** คนที่ใช้ตำแหน่งนี้อยู่ — พนักงาน หรือผู้ใช้งานที่ไม่ได้ผูกกับพนักงานที่ใช้ตำแหน่งเดียวกัน (ไม่นับซ้ำคนเดียวกัน) */
export type PositionMember = { id: string; title: string; name: string; sub: string | null; kind: "employee" | "user"; isActive: boolean };

const PAGE_SIZE = 25;

/**
 * จัดการรายการตำแหน่งงาน (master list) — จำกัดตัวเลือกใน dropdown ตำแหน่งของฟอร์มพนักงาน/ผู้ใช้ · ธีม nx (nxset-) วาดใต้ .nasx ของหน้าตั้งค่า
 * กดชื่อตำแหน่งเพื่อกางรายชื่อคนที่ใช้ตำแหน่งนั้น (รูปแบบเดียวกับแท็บแผนก) · จำนวนคนนับจากรายชื่อที่กางได้ ให้ตรงกันเสมอ
 */
export function PositionTab({ positions, members }: { positions: PositionRow[]; members: PositionMember[] }) {
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [sort, setSort] = useState<"name" | "usage">("name");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<PositionRow | null>(null);
  const [del, setDel] = useState<PositionRow | null>(null);
  const [from, setFrom] = useState<PositionRow | null>(null);
  const [toId, setToId] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();

  const byTitle = useMemo(() => {
    const map = new Map<string, PositionMember[]>();
    for (const m of members) {
      const list = map.get(m.title) ?? [];
      list.push(m);
      map.set(m.title, list);
    }
    for (const list of map.values()) list.sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, "th"));
    return map;
  }, [members]);
  const usage = (p: PositionRow) => byTitle.get(p.name)?.length ?? 0;

  const filtered = positions
    .filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()))
    .filter((p) => !unusedOnly || usage(p) === 0)
    .sort((a, b) => (sort === "usage" ? usage(b) - usage(a) : 0) || a.name.localeCompare(b.name, "th"));
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const shown = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const openAdd = () => { setName(""); setAdding(true); };
  const openEdit = (p: PositionRow) => { setName(p.name); setEdit(p); };
  const closeForm = () => { setAdding(false); setEdit(null); };

  const isFormDirty = (adding || !!edit) && name !== (edit?.name ?? "");
  const guardFormClose = useUnsavedChangesGuard(isFormDirty, confirm);

  const isMergeDirty = !!from && toId !== "";
  const guardMergeClose = useUnsavedChangesGuard(isMergeDirty, confirm);

  function submitForm(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = edit ? await renamePosition({ id: edit.id, name }) : await createPosition({ name });
      if (r.ok) { toast.success(edit ? "บันทึกแล้ว" : "เพิ่มตำแหน่งแล้ว"); closeForm(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function submitMerge(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await mergePosition({ fromId: from!.id, toId: Number(toId) });
      if (r.ok) { toast.success("รวมเรียบร้อย"); setFrom(null); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="nxset-main">
      <div className="nxset-head">
        <div className="nxset-sum" role="group" aria-label="กรองตำแหน่งงาน">
          <button type="button" className="nxset-chip" aria-pressed={!unusedOnly} onClick={() => { setUnusedOnly(false); setPage(0); }}><b>{positions.length}</b>ทั้งหมด</button>
          <button type="button" className="nxset-chip" aria-pressed={unusedOnly} onClick={() => { setUnusedOnly((v) => !v); setPage(0); }}>
            <b>{positions.filter((p) => usage(p) === 0).length}</b>ยังไม่มีใครใช้
          </button>
        </div>
        <div className="nxset-acts">
          <button type="button" className="nxr-btn pri" onClick={openAdd}><Plus aria-hidden="true" />เพิ่มตำแหน่ง</button>
        </div>
      </div>
      <div className="nxset-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="ค้นหาตำแหน่งงาน" aria-label="ค้นหาตำแหน่งงาน" />
        </label>
        <select className="nxset-sel" aria-label="เรียงตาม" value={sort} onChange={(e) => setSort(e.target.value as "name" | "usage")}>
          <option value="name">เรียง: ชื่อตำแหน่ง</option>
          <option value="usage">เรียง: คนใช้มากสุด</option>
        </select>
      </div>
      <p className="nxset-note">กดชื่อตำแหน่งเพื่อดูว่าใครอยู่ในตำแหน่งนี้ · ฟอร์มพนักงานและผู้ใช้เลือกตำแหน่งได้เฉพาะรายการในหน้านี้ · ตำแหน่งที่สะกดต่างกันให้ใช้ “รวม”</p>

      {shown.length > 0 ? (
        <section className="nx-card nx-still nxset-list">
          {shown.map((p) => {
            const list = byTitle.get(p.name) ?? [];
            const isOpen = openId === p.id;
            return (
              <div key={p.id} className="nxset-dwrap">
                <div className="nxset-prow">
                  <button type="button" className="nxset-dbt" aria-expanded={isOpen} aria-controls={`pos-members-${p.id}`} onClick={() => setOpenId(isOpen ? null : p.id)}>
                    <ChevronRight aria-hidden="true" />
                    <span><b>{p.name}</b><small>{list.length > 0 ? `ใช้อยู่ ${list.length} คน` : "ยังไม่มีใครใช้"}</small></span>
                  </button>
                  <div className="nxset-ra">
                    <button type="button" className="nxset-ic" aria-label={`แก้ไข ${p.name}`} title="แก้ไข" onClick={() => openEdit(p)}><Pencil aria-hidden="true" /></button>
                    <button type="button" className="nxset-ic" aria-label={`รวม ${p.name} เข้ากับตำแหน่งอื่น`} title="รวมเข้ากับตำแหน่งอื่น" onClick={() => { setFrom(p); setToId(""); }}><Merge aria-hidden="true" /></button>
                    <button type="button" className="nxset-ic dng" aria-label={`ลบ ${p.name}`} title="ลบ" onClick={() => setDel(p)}><Trash2 aria-hidden="true" /></button>
                  </div>
                </div>
                {isOpen && (
                  <div className="nxset-dem" id={`pos-members-${p.id}`}>
                    <div className="nxset-demh"><span>คนที่อยู่ในตำแหน่ง {p.name} · {list.length} คน</span></div>
                    {list.length > 0 ? (
                      <ul>
                        {list.map((m) => (
                          <li key={m.id} className={cn(!m.isActive && "off")}>
                            <i aria-hidden="true">{m.name.trim().charAt(0)}</i>
                            <b>{m.name}</b>
                            <small>{[m.kind === "user" ? "ผู้ใช้งาน" : "พนักงาน", m.sub, m.isActive ? null : "ปิดใช้งาน"].filter(Boolean).join(" · ")}</small>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="nxset-empty" style={{ padding: "8px 0" }}>ยังไม่มีใครอยู่ในตำแหน่งนี้</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ) : (
        <section className="nx-card nx-still"><p className="nxset-empty">ไม่พบตำแหน่งที่ตรงกับคำค้น<br />ลองแก้คำค้น หรือกด “ทั้งหมด” เพื่อล้างตัวกรอง</p></section>
      )}

      {filtered.length > PAGE_SIZE && (
        <div className="nxset-pg">
          <span>แสดง {safePage * PAGE_SIZE + 1}–{Math.min(filtered.length, (safePage + 1) * PAGE_SIZE)} จาก {filtered.length} ตำแหน่ง</span>
          <div className="nxset-acts">
            <button type="button" className="nxr-btn" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>ก่อนหน้า</button>
            <button type="button" className="nxr-btn" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>ถัดไป</button>
          </div>
        </div>
      )}

      {/* เพิ่ม / แก้ไข */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => { if (!pending) guardFormClose(o, (v) => !v && closeForm()); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>{edit ? `แก้ไขตำแหน่ง "${edit.name}"` : "เพิ่มตำแหน่งใหม่"}</DialogTitle></DialogHeader>
          <form onSubmit={submitForm} className="contents">
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">ชื่อตำแหน่ง</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น เจ้าหน้าที่สารสนเทศ" />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardFormClose(false, (v) => !v && closeForm())} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={pending || !name.trim()}>{edit ? "บันทึก" : "เพิ่ม"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ยืนยันลบ */}
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>ลบตำแหน่ง &quot;{del?.name}&quot;?</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            {del && usage(del) > 0
              ? `ตำแหน่งนี้มี ${usage(del)} คนใช้อยู่ — ต้องรวมเข้ากับตำแหน่งอื่นก่อนจึงจะลบได้`
              : "การลบนี้ย้อนกลับไม่ได้"}
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" disabled={pending || (del ? usage(del) : 0) > 0} onClick={() => start(async () => {
              const r = await deletePosition(del!.id);
              if (r.ok) { toast.success("ลบแล้ว"); setDel(null); } else toast.error(r.error ?? "ผิดพลาด");
            })}>ยืนยันลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* รวมตำแหน่งซ้ำ */}
      <Dialog open={!!from} onOpenChange={(o) => { if (!pending) guardMergeClose(o, (v) => !v && setFrom(null)); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>รวม &quot;{from?.name}&quot; เข้ากับ</DialogTitle></DialogHeader>
          <form onSubmit={submitMerge} className="contents">
            <Select value={toId} onChange={(e) => setToId(e.target.value)}>
              <option value="">— เลือกปลายทาง —</option>
              {positions.filter((p) => p.id !== from?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <p className="text-xs text-muted-foreground">&quot;{from?.name}&quot; จะถูกลบ และทุกคนที่ใช้ตำแหน่งนี้จะย้ายไปใช้ตำแหน่งปลายทาง</p>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardMergeClose(false, (v) => !v && setFrom(null))} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="destructive" disabled={pending || !toId}>ยืนยันรวม</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
