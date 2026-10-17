"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronRight, Pencil, Plus, Search, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { CAPABILITIES, CAPABILITY_CATEGORY_LABEL, CAPABILITY_CATEGORY_ORDER } from "@/lib/permissions";
import { createRole, deleteRole, setRoleCapabilities, updateRole, type RoleRow } from "@/lib/actions/permissions";
import { DataPage, Tag } from "./nx-data-parts";
import { NX_DLG } from "@/styles/nx-fonts";
import "./nx-settings-access.css";

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((v) => b.has(v));
const diffCount = (a: Set<string>, b: Set<string>) => [...a].filter((v) => !b.has(v)).length + [...b].filter((v) => !a.has(v)).length;

const STD = ["view", "create", "update", "delete"] as const;
const STD_TH: Record<(typeof STD)[number], string> = { view: "ดู", create: "เพิ่ม", update: "แก้", delete: "ลบ" };

/**
 * จัดสิทธิ์ของแต่ละกลุ่มเป็น โมดูล × ดู/เพิ่ม/แก้/ลบ — สิทธิ์ของโมดูลมีป้ายรูป "<ชื่อโมดูล> — <การกระทำ>" และคีย์ "<โมดูล>:<การกระทำ>"
 * สิทธิ์ที่ไม่เข้ารูปนี้ (อนุมัติ เปิดดูรหัส ฯลฯ) เป็นแถวเดี่ยว · คิดจาก CAPABILITIES ที่เดียว เพิ่มสิทธิ์ใหม่แล้วขึ้นเองไม่ต้องแก้ไฟล์นี้
 */
const GROUPS = CAPABILITY_CATEGORY_ORDER.map((cat) => {
  const list = CAPABILITIES.filter((c) => c.category === cat);
  const mods = new Map<string, { name: string; acts: Partial<Record<(typeof STD)[number], string>> }>();
  const one: { key: string; label: string }[] = [];
  for (const c of list) {
    const [m, a] = (c.key as string).split(":");
    if ((STD as readonly string[]).includes(a) && c.label.includes(" — ")) {
      if (!mods.has(m)) mods.set(m, { name: c.label.split(" — ")[0], acts: {} });
      mods.get(m)!.acts[a as (typeof STD)[number]] = c.key;
    } else one.push({ key: c.key, label: c.label });
  }
  return { cat, label: CAPABILITY_CATEGORY_LABEL[cat], keys: list.map((c) => c.key as string), mods: [...mods.values()], one };
}).filter((g) => g.keys.length > 0);
const TOTAL_CAPS = GROUPS.reduce((n, g) => n + g.keys.length, 0);

/**
 * สิทธิ์การใช้งาน (แบบ A): ด้านบนเทียบทุกบทบาทต่อกลุ่มสิทธิ์ (กดชื่อบทบาทเพื่อแก้) ด้านล่างสิทธิ์ของบทบาทที่เลือก
 * การแก้ของทุกบทบาทค้างไว้ในหน้าจนกดบันทึกครั้งเดียว (เหมือนเดิม — setRoleCapabilities ทีละบทบาท)
 */
export function RoleManager({ roles }: { roles: RoleRow[] }) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  const [selectedId, setSelectedId] = useState(roles.find((r) => !r.isSystemAdmin)?.id ?? roles[0]?.id ?? 0);
  const [q, setQ] = useState("");
  const [openCats, setOpenCats] = useState<Set<string>>(new Set(GROUPS[0] ? [GROUPS[0].cat] : []));
  const [saved, setSaved] = useState<Record<number, Set<string>>>(() => Object.fromEntries(roles.map((r) => [r.id, new Set(r.caps)])));
  const [edits, setEdits] = useState<Record<number, Set<string>>>(() => Object.fromEntries(roles.map((r) => [r.id, new Set(r.caps)])));
  const [dialog, setDialog] = useState<"create" | "edit" | null>(null);

  const role = roles.find((r) => r.id === selectedId) ?? roles[0];
  // บทบาทที่เพิ่งสร้าง (มาจาก props หลัง refresh) ยังไม่อยู่ใน state — ใช้สิทธิ์จาก server เป็นค่าตั้งต้น
  const savedOf = (r: RoleRow) => saved[r.id] ?? new Set(r.caps);
  const editOf = (r: RoleRow) => edits[r.id] ?? savedOf(r);
  /** ผู้ดูแลระบบได้ทุกสิทธิ์เสมอ ไม่ว่าในตารางจะเก็บไว้กี่แถว */
  const has = (r: RoleRow, key: string) => r.isSystemAdmin || editOf(r).has(key);
  const dirtyRoles = roles.filter((r) => !r.isSystemAdmin && !sameSet(editOf(r), savedOf(r)));
  const totalChanges = dirtyRoles.reduce((n, r) => n + diffCount(editOf(r), savedOf(r)), 0);
  const exitDialog = usePageExitGuard(dirtyRoles.length > 0);

  const needle = q.trim().toLowerCase();
  const shownGroups = useMemo(() => GROUPS.map((g) => ({
    ...g,
    mods: needle ? g.mods.filter((m) => m.name.toLowerCase().includes(needle) || Object.values(m.acts).some((k) => k.toLowerCase().includes(needle))) : g.mods,
    one: needle ? g.one.filter((o) => o.label.toLowerCase().includes(needle) || o.key.toLowerCase().includes(needle)) : g.one,
  })).filter((g) => g.mods.length + g.one.length > 0), [needle]);

  if (!role) {
    return <DataPage className="nxac" title="สิทธิ์การใช้งาน" sub="แต่ละบทบาททำอะไรได้"><p className="nxdm-note">ยังไม่มีบทบาทในระบบ</p></DataPage>;
  }
  const locked = role.isSystemAdmin;

  const setCaps = (fn: (s: Set<string>) => Set<string>) => setEdits((e) => ({ ...e, [role.id]: fn(new Set(e[role.id] ?? savedOf(role))) }));
  const toggle = (key: string) => setCaps((s) => { if (s.has(key)) s.delete(key); else s.add(key); return s; });
  const setGroup = (keys: string[], on: boolean) => setCaps((s) => { for (const k of keys) { if (on) s.add(k); else s.delete(k); } return s; });
  const toggleCat = (cat: string) => setOpenCats((prev) => { const n = new Set(prev); if (n.has(cat)) n.delete(cat); else n.add(cat); return n; });

  function saveAll() {
    start(async () => {
      for (const r of dirtyRoles) {
        const res = await setRoleCapabilities(r.id, [...editOf(r)]);
        if (!res.ok) { toast.error(`${r.name}: ${res.error}`); router.refresh(); return; }
        setSaved((s) => ({ ...s, [r.id]: new Set(editOf(r)) }));
      }
      toast.success(`บันทึกสิทธิ์แล้ว (${dirtyRoles.length} บทบาท)`);
      router.refresh();
    });
  }
  const resetAll = () => setEdits(() => Object.fromEntries(roles.map((r) => [r.id, new Set(savedOf(r))])));

  async function remove() {
    const ok = await confirm({ title: `ลบบทบาท “${role.name}”?`, description: "ลบได้เฉพาะบทบาทที่ไม่มีผู้ใช้ผูกอยู่ การแก้สิทธิ์ของบทบาทนี้ที่ยังไม่บันทึกจะหายไปด้วย", confirmLabel: "ลบบทบาท", tone: "destructive" });
    if (!ok) return;
    const res = await deleteRole(role.id);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("ลบบทบาทแล้ว");
    // เลือกบทบาทที่แก้ได้ก่อน (เหมือนตอนเปิดหน้า) — ผู้ดูแลระบบแก้สิทธิ์ไม่ได้
    const rest = roles.filter((r) => r.id !== role.id);
    setSelectedId((rest.find((r) => !r.isSystemAdmin) ?? rest[0])?.id ?? 0);
    router.refresh();
  }

  const box = (key: string | undefined, label: string, act?: (typeof STD)[number]) => {
    if (!key) return <span className="nxac-box na" aria-hidden="true">–</span>;
    if (locked) return <span className="nxac-box lock" title="ได้ทุกสิทธิ์เสมอ"><Check aria-hidden="true" /><em>{act ? STD_TH[act] : ""}</em></span>;
    return (
      <label className="nxac-box">
        <input type="checkbox" checked={editOf(role).has(key)} onChange={() => toggle(key)} aria-label={label} />
        <em>{act ? STD_TH[act] : ""}</em>
      </label>
    );
  };

  return (
    <DataPage className="nxac" title="สิทธิ์การใช้งาน" sub={`แต่ละบทบาททำอะไรได้ · ${roles.length} บทบาท · สิทธิ์ทั้งหมด ${TOTAL_CAPS} รายการ · ผู้ใช้ 1 คนมีได้หลายบทบาท สิทธิ์เป็นผลรวม`}
      actions={<button type="button" className="nxr-btn" onClick={() => setDialog("create")}><Plus aria-hidden="true" />สร้างบทบาทใหม่</button>}>
      <div className="nxdm-sec">
        <h2><span>เทียบบทบาท</span></h2>
        <section className="nx-card nx-still nxdm-card">
          <div className="nxac-cmp hd" style={{ ["--r" as string]: roles.length }}>
            <span className="nxdm-note">กลุ่มสิทธิ์ · กดชื่อบทบาทเพื่อแก้สิทธิ์ของบทบาทนั้น</span>
            {roles.map((r) => (
              <button key={r.id} type="button" className="nxac-role" aria-pressed={r.id === role.id} onClick={() => setSelectedId(r.id)}>
                <b>{r.name}{dirtyRoles.some((d) => d.id === r.id) && <span style={{ color: "var(--nx-warn)" }} title="มีการแก้ไขที่ยังไม่บันทึก"> •</span>}</b>
                <small>{r.userCount} คน · {r.isSystemAdmin ? "ได้ทุกสิทธิ์" : r.isSystem ? "บทบาทตั้งต้น" : "สร้างเอง"}</small>
              </button>
            ))}
          </div>
          {GROUPS.map((g) => (
            <div key={g.cat} className="nxac-cmp" style={{ ["--r" as string]: roles.length }}>
              <span>{g.label}</span>
              {roles.map((r) => {
                const n = g.keys.filter((k) => has(r, k)).length;
                const was = r.isSystemAdmin ? g.keys.length : g.keys.filter((k) => savedOf(r).has(k)).length;
                return (
                  <span key={r.id} className={`nxac-cnt${n !== was ? " dif" : ""}`} data-role={r.name}>
                    {n} จาก {g.keys.length}
                    <i style={{ ["--p" as string]: `${(n / g.keys.length) * 100}%` }} />
                  </span>
                );
              })}
            </div>
          ))}
        </section>
      </div>

      <div className="nxdm-sec">
        <h2>
          <span>สิทธิ์ของ “{role.name}”{role.description ? ` · ${role.description}` : ""} · {role.userCount} คนใช้บทบาทนี้</span>
          <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button type="button" className="nxr-btn" onClick={() => setDialog("edit")}><Pencil aria-hidden="true" />แก้ชื่อ</button>
            {!role.isSystem && <button type="button" className="nxr-btn dng" onClick={remove}><Trash2 aria-hidden="true" />ลบบทบาท</button>}
          </span>
        </h2>
        <div className="nxdm-tools">
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาโมดูลหรือสิทธิ์" aria-label="ค้นหาสิทธิ์" />
          </label>
          {locked ? <Tag tone="ok">ผู้ดูแลระบบได้ทุกสิทธิ์เสมอ แก้ไม่ได้</Tag> : <span className="nxdm-note">ติ๊กแล้วยังไม่มีผลจนกว่าจะกดบันทึก</span>}
        </div>
        <section className="nx-card nx-still nxdm-card">
          {shownGroups.length === 0 ? (
            <div className="nxdm-empty"><b>ไม่พบสิทธิ์ที่ตรงกับ “{q}”</b>ลองคำอื่น</div>
          ) : shownGroups.map((g) => {
            const on = g.keys.filter((k) => has(role, k)).length;
            const open = needle ? true : openCats.has(g.cat);
            return (
              <div key={g.cat} className="nxdm-grp">
                <button type="button" className="nxdm-grph" aria-expanded={open} onClick={() => toggleCat(g.cat)}>
                  <ChevronRight aria-hidden="true" />
                  <b>{g.label}<small>{role.name} ได้ {on} จาก {g.keys.length}</small></b>
                  <strong>{on}</strong>
                </button>
                {open && (
                  <div className="nxdm-grpb">
                    {!locked && (
                      <div className="nxdm-acts" style={{ justifyContent: "flex-start", paddingBottom: 8 }}>
                        <button type="button" className="nxr-btn" onClick={() => setGroup(g.keys, true)}>เลือกทั้งกลุ่ม</button>
                        <button type="button" className="nxr-btn" onClick={() => setGroup(g.keys, false)}>ล้างทั้งกลุ่ม</button>
                      </div>
                    )}
                    {g.mods.length > 0 && (
                      <div className="nxac-mx hd"><span>โมดูล</span>{STD.map((a) => <span key={a}>{STD_TH[a]}</span>)}</div>
                    )}
                    {g.mods.map((m) => (
                      <div key={m.name} className="nxac-mx">
                        <span>{m.name}</span>
                        {STD.map((a) => <span key={a} style={{ display: "contents" }}>{box(m.acts[a], `${m.name} — ${STD_TH[a]}`, a)}</span>)}
                      </div>
                    ))}
                    {g.one.map((o) => (
                      <div key={o.key} className="nxac-mx one">
                        <span>{o.label}<small><code>{o.key}</code></small></span>
                        {box(o.key, o.label)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>

      {dirtyRoles.length > 0 ? (
        <div className="nxdm-foot">
          <p role="status">แก้ {totalChanges} สิทธิ์ ใน {dirtyRoles.length} บทบาท ({dirtyRoles.map((r) => r.name).join(", ")}) ยังไม่ได้บันทึก</p>
          <div>
            <button type="button" className="nxr-btn" disabled={pending} onClick={resetAll}><Undo2 aria-hidden="true" />เลิกทำ</button>
            <button type="button" className="nxr-btn pri" disabled={pending} onClick={saveAll}><Check aria-hidden="true" />{pending ? "กำลังบันทึก…" : "บันทึกสิทธิ์"}</button>
          </div>
        </div>
      ) : (
        <p className="nxdm-note">สิทธิ์ใหม่ที่เพิ่มเข้าระบบภายหลังจะไม่ติดให้บทบาทใดอัตโนมัติ ต้องกลับมาติ๊กเอง · ผู้ดูแลระบบได้ทุกสิทธิ์เสมอ</p>
      )}

      <RoleFormDialog mode={dialog} role={role} roles={roles} onClose={() => setDialog(null)} onCreated={(id) => { setSelectedId(id); router.refresh(); }} />
      {confirmDialog}
      {exitDialog}
    </DataPage>
  );
}

function RoleFormDialog({ mode, role, roles, onClose, onCreated }: { mode: "create" | "edit" | null; role: RoleRow; roles: RoleRow[]; onClose: () => void; onCreated: (id: number) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [seeded, setSeeded] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const dirty = mode !== null && (name !== (mode === "edit" ? role.name : "") || desc !== (mode === "edit" ? role.description ?? "" : "") || copyFrom !== "");
  const guardClose = useUnsavedChangesGuard(dirty, confirm);
  const key = mode ? `${mode}:${role.id}` : null;
  if (key !== seeded) {
    setSeeded(key);
    setName(mode === "edit" ? role.name : "");
    setDesc(mode === "edit" ? role.description ?? "" : "");
    setCopyFrom("");
    setErrors({});
  }

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim()) { const errs = { name: "กรอกชื่อบทบาท" }; setErrors(errs); focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = mode === "create"
        ? await createRole({ name, description: desc, copyFromRoleId: copyFrom ? Number(copyFrom) : null })
        : await updateRole(role.id, { name, description: desc });
      if (!r.ok) { setErrors({ name: r.error }); return; }
      toast.success(mode === "create" ? "สร้างบทบาทแล้ว" : "บันทึกแล้ว");
      onClose();
      if (mode === "create" && "id" in r) onCreated(Number(r.id)); else router.refresh();
    });
  }

  return (
    <>
    <Dialog open={mode !== null} onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
      <DialogContent className={NX_DLG}>
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "สร้างบทบาทใหม่" : "แก้ชื่อ/คำอธิบายบทบาท"}</DialogTitle>
          <DialogDescription>{mode === "create" ? "สร้างแล้วไปติ๊กสิทธิ์ที่ต้องการ แล้วกดบันทึก" : "สิทธิ์ของบทบาทแก้ที่หน้าหลัก"}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <Field id="f-name" label="ชื่อบทบาท" required error={errors.name}>
              <Input value={name} maxLength={100} onChange={(e) => { setName(e.target.value); setErrors({}); }} placeholder="เช่น ผู้จัดการ IT" />
            </Field>
            <Field id="f-desc" label="คำอธิบาย" hint="ไม่บังคับ">
              <Textarea value={desc} rows={2} onChange={(e) => setDesc(e.target.value)} />
            </Field>
            {mode === "create" && (
              <Field id="f-copy" label="คัดลอกสิทธิ์จาก" hint="ไม่บังคับ — เริ่มจากสิทธิ์ของบทบาทที่มีอยู่แล้วแล้วแก้ต่อ">
                <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                  <option value="">เริ่มจากไม่มีสิทธิ์เลย</option>
                  {roles.filter((r) => !r.isSystemAdmin).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
              </Field>
            )}
          </div>
          <DialogFooter className="mt-4">
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (x) => { if (!x) onClose(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>{mode === "create" ? "สร้างบทบาท" : "บันทึก"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
