"use client";

import { useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Search, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createStockGroup, renameStockGroup, deleteStockGroup } from "@/lib/actions/stock-groups";
import { NX_DLG } from "@/styles/nx-fonts";

export type StockGroupItem = {
  id: number; name: string; brand: string | null; model: string | null; variantLabel: string | null;
  sku: string | null; unit: string; onHand: number; isActive: boolean;
};
export type StockGroupRow = { id: number; name: string; itemCount: number; sessionCount: number; items: StockGroupItem[] };

const itemTitle = (i: StockGroupItem) => [i.name, [i.brand, i.model].filter(Boolean).join(" "), i.variantLabel].filter(Boolean).join(" · ");

/**
 * กลุ่มคลังสต็อก (mockup: docs/mockups/stock-groups-nx-a.html) — เฉพาะ admin (gate ที่ settings-client.tsx)
 * แยกจากหมวดทรัพย์สิน 17 หมวด: กลุ่มใช้จัดของในหน้าคลัง ตัวกรอง และรอบนับสต็อก · ธีม nx (nxset-) ใต้ .nasx ของหน้าตั้งค่า
 */
export function StockGroupTab({ groups }: { groups: StockGroupRow[] }) {
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<StockGroupRow | null>(null);
  const [del, setDel] = useState<StockGroupRow | null>(null);

  const [openId, setOpenId] = useState<number | null>(null);

  const needle = q.trim().toLowerCase();
  // ค้นได้ทั้งชื่อกลุ่มและชื่อรายการที่อยู่ข้างใน (หาว่าของชิ้นนี้อยู่กลุ่มไหน)
  const filtered = groups.filter((g) => !needle || g.name.toLowerCase().includes(needle)
    || g.items.some((i) => itemTitle(i).toLowerCase().includes(needle) || (i.sku ?? "").toLowerCase().includes(needle)));
  const maxItems = Math.max(1, ...groups.map((g) => g.itemCount));
  const blockedOf = (g: StockGroupRow) => g.itemCount > 0 || g.sessionCount > 0;

  const openAdd = () => { setName(""); setNameError(""); setAdding(true); };
  const openEdit = (g: StockGroupRow) => { setName(g.name); setNameError(""); setEdit(g); };
  const closeForm = () => { setAdding(false); setEdit(null); };

  const isDirty = (adding || !!edit) && name !== (edit?.name ?? "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardCloseForm = useUnsavedChangesGuard(isDirty, confirm);

  function submitForm(e: React.SyntheticEvent) {
    e.preventDefault();
    if (!name.trim()) { setNameError("กรอกชื่อกลุ่มก่อน"); return; }
    start(async () => {
      const r = edit ? await renameStockGroup({ id: edit.id, name }) : await createStockGroup({ name });
      if (r.ok) { toast.success(edit ? "บันทึกแล้ว" : "เพิ่มกลุ่มแล้ว"); closeForm(); }
      else setNameError(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <div className="nxset-main">
      <div className="nxset-head">
        <div className="nxset-sum">
          <span className="nxset-chip"><b>{groups.length}</b>กลุ่มทั้งหมด</span>
          <span className="nxset-chip"><b>{groups.filter((g) => g.itemCount === 0).length}</b>ยังไม่มีรายการ</span>
        </div>
        <div className="nxset-acts">
          <button type="button" className="nxr-btn pri" onClick={openAdd}><Plus aria-hidden="true" />เพิ่มกลุ่ม</button>
        </div>
      </div>
      <div className="nxset-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อกลุ่มหรือชื่อรายการ" aria-label="ค้นหาชื่อกลุ่มหรือชื่อรายการ" />
        </label>
      </div>
      <p className="nxset-note">กลุ่มที่ใช้จัดของในหน้าคลัง ตัวกรอง และรอบนับสต็อก · แยกจากหมวดทรัพย์สิน 17 หมวดของทะเบียนอุปกรณ์ · ลบไม่ได้ถ้ายังมีรายการหรือรอบนับผูกอยู่</p>

      {filtered.length > 0 ? (
        <section className="nx-card nx-still nxset-list">
          {filtered.map((g) => {
            const isOpen = openId === g.id;
            return (
              <div key={g.id} className="nxset-dwrap">
                <div className="nxset-drow">
                  <button type="button" className="nxset-dbt" aria-expanded={isOpen} aria-controls={`stock-group-items-${g.id}`} onClick={() => setOpenId(isOpen ? null : g.id)}>
                    <ChevronRight aria-hidden="true" />
                    <span><b>{g.name}</b><small>{g.itemCount > 0 ? `${g.itemCount} รายการ` : "ยังไม่มีรายการ"}</small></span>
                  </button>
                  <div className="nxset-bar"><i style={{ "--p": `${Math.round((g.itemCount / maxItems) * 100)}%` } as CSSProperties} />{g.itemCount} รายการ</div>
                  <span className="num">{g.sessionCount > 0 ? `นับ ${g.sessionCount} รอบ` : "ยังไม่เคยนับ"}</span>
                  <div className="nxset-ra">
                    <button type="button" className="nxset-ic" aria-label={`แก้ไขชื่อกลุ่ม ${g.name}`} title="แก้ไข" onClick={() => openEdit(g)}><Pencil aria-hidden="true" /></button>
                    <button type="button" className="nxset-ic dng" aria-label={`ลบกลุ่ม ${g.name}`} title="ลบ" onClick={() => setDel(g)}><Trash2 aria-hidden="true" /></button>
                  </div>
                </div>
                {isOpen && (
                  <div className="nxset-dem" id={`stock-group-items-${g.id}`}>
                    <div className="nxset-demh">
                      <span>รายการในกลุ่ม {g.name} · {g.itemCount} รายการ</span>
                      {g.itemCount > 0 && <Link className="nxr-btn" href="/stock">เปิดหน้าคลังสต็อก<ChevronRight aria-hidden="true" /></Link>}
                    </div>
                    {g.items.length > 0 ? (
                      <ul>
                        {g.items.map((i) => (
                          <li key={i.id} className={cn(!i.isActive && "off")}>
                            <i aria-hidden="true">{i.name.trim().charAt(0)}</i>
                            <b><Link href={`/stock/${i.id}`}>{itemTitle(i)}</Link></b>
                            <small>{[`คงเหลือ ${i.onHand.toLocaleString("th-TH")} ${i.unit}`, i.sku, i.isActive ? null : "ปิดใช้งาน"].filter(Boolean).join(" · ")}</small>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="nxset-empty" style={{ padding: "8px 0" }}>ยังไม่มีรายการในกลุ่มนี้</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ) : (
        <section className="nx-card nx-still"><p className="nxset-empty">{groups.length === 0 ? "ยังไม่มีกลุ่ม — กดเพิ่มกลุ่มเพื่อเริ่ม" : "ไม่พบกลุ่มที่ตรงกับคำค้น"}</p></section>
      )}

      {/* เพิ่ม / แก้ชื่อ */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => { if (!pending) guardCloseForm(o, (v) => !v && closeForm()); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>{edit ? `แก้ไข “${edit.name}”` : "เพิ่มกลุ่มคลังสต็อก"}</DialogTitle>
            <DialogDescription>{edit && edit.itemCount > 0 ? `เปลี่ยนชื่อแล้ว ${edit.itemCount} รายการที่ผูกอยู่เปลี่ยนตามทันที` : "ชื่อนี้จะโผล่ในตัวกรองหน้าคลังและหน้าต่างเพิ่มรายการ"}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitForm} className="contents" noValidate>
            <Field label="ชื่อกลุ่ม" required error={nameError} id="f-stock-group-name">
              <Input value={name} maxLength={100} onChange={(e) => { setName(e.target.value); if (nameError) setNameError(""); }} placeholder="เช่น หมึกพิมพ์และโทนเนอร์" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardCloseForm(false, (v) => !v && closeForm())} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{edit ? "บันทึก" : "เพิ่มกลุ่ม"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ยืนยันลบ */}
      <Dialog open={!!del} onOpenChange={(o) => { if (!o && !pending) setDel(null); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>ลบกลุ่ม “{del?.name}”?</DialogTitle>
            <DialogDescription>
              {del && del.itemCount > 0
                ? `กลุ่มนี้ยังมี ${del.itemCount} รายการผูกอยู่ — ลบไม่ได้ ย้ายรายการไปกลุ่มอื่นก่อน (แก้ที่หน้าต่างแก้ไขรายการในหน้าคลัง)`
                : del && del.sessionCount > 0
                  ? `กลุ่มนี้มีรอบนับสต็อก ${del.sessionCount} รอบเก็บเป็นประวัติ — ลบไม่ได้`
                  : "การลบนี้ย้อนกลับไม่ได้"}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDel(null)} disabled={pending}>{del && blockedOf(del) ? "ปิด" : "ยกเลิก"}</Button>
            {del && !blockedOf(del) && (
              <Button variant="destructive" loading={pending} onClick={() => start(async () => {
                const r = await deleteStockGroup(del.id);
                if (r.ok) { toast.success("ลบกลุ่มแล้ว"); setDel(null); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
              })}>ยืนยันลบ</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
