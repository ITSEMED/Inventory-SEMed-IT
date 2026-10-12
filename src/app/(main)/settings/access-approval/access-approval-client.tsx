"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronDown, ChevronRight, ChevronUp, Copy, Link2, Pencil, Plus, Search, Trash2, Undo2 } from "lucide-react";
import { AccessFormLayoutTabs } from "@/components/settings/access-form-layout-editor";
import { NxFx } from "@/components/nx/nx-fx";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/settings/nx-settings-access.css";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import {
  saveApprovalTemplate, upsertSystemOption, deleteSystemOption,
  upsertSystemOptionVariant, deleteSystemOptionVariant,
  upsertProvisionTaskTemplate, deleteProvisionTaskTemplate, setDepartmentHead, type TemplateStepInput,
} from "@/lib/actions/access-approval-templates";
import { generateLineLinkCode, unlinkLine } from "@/lib/actions/line-link";
import type { AccessApprovalTemplate, AccessApprovalTemplateStep, AccessSystemOption, AccessSystemOptionVariant, AccessProvisionTaskTemplate, AccessRequestKind, AccessApproverKind, AccessStepMode } from "@prisma/client";

type SystemOptionRow = AccessSystemOption & { variants: AccessSystemOptionVariant[] };
type DepartmentRow = { id: number; name: string; headEmployeeId: number | null };
type Template = AccessApprovalTemplate & { steps: AccessApprovalTemplateStep[] };
type Capability = { key: string; label: string };
type PersonOption = { id: number; fullName: string; email?: string; jobTitle?: string | null; lineUserId?: string | null };

const KINDS: { key: AccessRequestKind; label: string; short: string }[] = [
  { key: "grant", label: "ขอสิทธิ์ (FM-IT-01)", short: "ขอสิทธิ์" },
  { key: "modify", label: "แก้ไขสิทธิ์ (FM-IT-09)", short: "แก้ไขสิทธิ์" },
  { key: "revoke", label: "ยกเลิกสิทธิ์ (FM-IT-10)", short: "ยกเลิกสิทธิ์" },
];
const APPROVER_KIND_TH: Record<AccessApproverKind, string> = {
  department_head: "หัวหน้าแผนกของผู้ขอ",
  capability: "ใครก็ได้ที่มีสิทธิ์นี้",
  app_user: "เจาะจงผู้ใช้งาน",
  employee: "เจาะจงพนักงาน (ไม่มีบัญชี)",
};
type TabKey = "steps" | "systems" | "tasks" | "heads" | "line" | "forms";

const toInputs = (t: Template | undefined): TemplateStepInput[] => (t?.steps ?? []).map((s) => ({
  stepNo: s.stepNo, label: s.label, approverKind: s.approverKind, capability: s.capability,
  appUserId: s.appUserId, employeeId: s.employeeId, printedName: s.printedName, printedTitle: s.printedTitle,
  mode: s.mode, allowMagicLink: s.allowMagicLink, isActive: s.isActive,
}));
const renumber = (list: TemplateStepInput[]) => list.map((s, i) => ({ ...s, stepNo: i + 1 }));
const stepNeedsPerson = (s: TemplateStepInput) => s.isActive && ((s.approverKind === "app_user" && !s.appUserId) || (s.approverKind === "employee" && !s.employeeId));

// ───────────────────────── สายอนุมัติ ─────────────────────────

/**
 * เส้นทางของคำขอทีละขั้น อ่านเป็นประโยค กดแก้ทีละขั้น · ร่างของทั้ง 3 ฟอร์มเก็บแยกกัน (สลับฟอร์มแล้วร่างไม่หาย และบันทึกไม่ข้ามฟอร์ม)
 * คำเตือนด้านบนคือจุดที่คำขอจะค้างจริง: แผนกที่ยังไม่มีหัวหน้า และขั้นเจาะจงตัวบุคคลที่ยังไม่ได้เลือกคน
 */
function StepsTab({ templates, capabilities, appUsers, employees, departments, onGoHeads }: {
  templates: Template[]; capabilities: Capability[]; appUsers: PersonOption[]; employees: PersonOption[]; departments: DepartmentRow[]; onGoHeads: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [kind, setKind] = useState<AccessRequestKind>("grant");
  const initial = () => Object.fromEntries(KINDS.map((k) => [k.key, toInputs(templates.find((t) => t.kind === k.key))])) as Record<AccessRequestKind, TemplateStepInput[]>;
  const [base, setBase] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");

  const isDirty = (k: AccessRequestKind) => JSON.stringify(draft[k]) !== JSON.stringify(base[k]);
  const exitDialog = usePageExitGuard(KINDS.some((k) => isDirty(k.key)));
  const list = draft[kind];
  const setList = (fn: (l: TemplateStepInput[]) => TemplateStepInput[]) => { setError(""); setDraft((d) => ({ ...d, [kind]: renumber(fn(d[kind])) })); };
  const update = (i: number, patch: Partial<TemplateStepInput>) => setList((l) => l.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  const noHead = departments.filter((d) => !d.headEmployeeId).length;
  const headStep = list.find((s) => s.isActive && s.approverKind === "department_head");

  const say = (s: TemplateStepInput) =>
    s.approverKind === "department_head" ? "หัวหน้าแผนกของผู้ขอ"
    : s.approverKind === "capability" ? (s.capability ? `ใครก็ได้ที่มีสิทธิ์ “${capabilities.find((c) => c.key === s.capability)?.label ?? s.capability}”` : "ยังไม่ได้เลือกสิทธิ์")
    : s.approverKind === "app_user" ? (s.appUserId ? `ผู้ใช้งาน ${appUsers.find((u) => u.id === s.appUserId)?.fullName ?? `#${s.appUserId} (ไม่พบในบัญชีที่เปิดใช้งาน)`}` : "ยังไม่ได้เลือกผู้ใช้งาน")
    : (s.employeeId ? `พนักงาน ${employees.find((e) => e.id === s.employeeId)?.fullName ?? `#${s.employeeId} (ไม่พบในทะเบียน)`}` : "ยังไม่ได้เลือกพนักงาน");

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    setList((l) => { const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n; });
    setEditing((e) => (e === i ? j : e === j ? i : e));
  }
  function addStep() {
    setList((l) => [...l, { stepNo: l.length + 1, label: "", approverKind: "capability", capability: null, appUserId: null, employeeId: null, printedName: null, printedTitle: null, mode: "approve_reject", allowMagicLink: false, isActive: true }]);
    setEditing(list.length);
  }
  async function removeStep(i: number) {
    const ok = await confirm({ title: `ลบขั้น “${list[i].label || `ขั้น ${i + 1}`}”?`, description: "ขั้นนี้จะหายจากสายอนุมัติของคำขอใบใหม่ มีผลเมื่อกดบันทึกสายอนุมัติ", confirmLabel: "ลบขั้น", tone: "destructive" });
    if (!ok) return;
    setList((l) => l.filter((_, idx) => idx !== i));
    setEditing(null);
  }
  function save() {
    // ตรวจในหน้าก่อน (ข้อความเดียวกับที่ server ตอบ) แล้วเปิดขั้นแรกที่ผิดให้แก้ทันที
    const bad = list.findIndex((s) => !s.label.trim() || (s.approverKind === "capability" && !s.capability) || (s.approverKind === "app_user" && !s.appUserId) || (s.approverKind === "employee" && !s.employeeId));
    if (bad >= 0) {
      const s = list[bad];
      setEditing(bad);
      setError(!s.label.trim() ? `ขั้น ${bad + 1}: ตั้งชื่อขั้นก่อนบันทึก` : `ขั้น ${bad + 1} “${s.label}”: เลือก${s.approverKind === "capability" ? "สิทธิ์" : s.approverKind === "app_user" ? "ผู้ใช้งาน" : "พนักงาน"}ที่อนุมัติก่อนบันทึก`);
      return;
    }
    if (!list.some((s) => s.isActive)) { setError("ต้องเปิดใช้งานอย่างน้อย 1 ขั้น"); return; }
    start(async () => {
      const r = await saveApprovalTemplate(kind, list);
      if (!r.ok) { setError(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      setBase((b) => ({ ...b, [kind]: list }));
      setEditing(null);
      toast.success(`บันทึกสายอนุมัติของ${KINDS.find((k) => k.key === kind)!.short}แล้ว`);
      router.refresh();
    });
  }

  return (
    <>
      <div className="nx-seg nxac-seg" role="group" aria-label="ฟอร์ม">
        {KINDS.map((k) => (
          <button key={k.key} type="button" aria-pressed={kind === k.key} onClick={() => { setKind(k.key); setEditing(null); setError(""); }}>
            {k.label}{isDirty(k.key) ? " •" : ""}
          </button>
        ))}
      </div>

      {(headStep && noHead > 0) || list.some(stepNeedsPerson) ? (
        <div className="nxac-warns">
          {headStep && noHead > 0 && (
            <div className="nxdm-box warn">
              <b>{noHead} จาก {departments.length} แผนกยังไม่มีหัวหน้าแผนก</b>
              <span>
                คำขอจากแผนกเหล่านี้จะค้างที่ขั้น “{headStep.label}” จนกว่าจะออกลิงก์อนุมัติเฉพาะกิจ{" "}
                <button type="button" className="nxr-btn" style={{ marginLeft: 6 }} onClick={onGoHeads}>ตั้งหัวหน้าแผนก<ChevronRight aria-hidden="true" /></button>
              </span>
            </div>
          )}
          {list.map((s, i) => stepNeedsPerson(s) && (
            <div key={i} className="nxdm-box bad">
              <b>ขั้น {i + 1} “{s.label}” ยังไม่ได้เลือกคนอนุมัติ</b>
              <span>
                คำขอจะค้างที่ขั้นนี้ทุกใบ{" "}
                <button type="button" className="nxr-btn" style={{ marginLeft: 6 }} onClick={() => setEditing(i)}>เลือกตอนนี้<ChevronRight aria-hidden="true" /></button>
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {list.length === 0 && (
        <section className="nx-card nx-still nxdm-card"><div className="nxdm-empty"><b>ฟอร์มนี้ยังไม่มีสายอนุมัติ</b>กด “เพิ่มขั้น” เพื่อเริ่ม คำขอของฟอร์มนี้ต้องมีอย่างน้อย 1 ขั้น</div></section>
      )}
      <div className="nxac-flow">
        {list.map((s, i) => {
          const ed = editing === i;
          return (
            <div key={i} className={`nxac-stp${s.isActive ? "" : " off"}`}>
              <i>{i + 1}</i>
              <div>
                <section className={`nx-card nx-still nxac-stpc${s.isActive ? "" : " off"}`}>
                  <h3>
                    <span>{s.label || "(ยังไม่ตั้งชื่อขั้น)"}</span>
                    <span className="nxdm-acts">
                      <button type="button" className="nxr-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`เลื่อนขั้น ${i + 1} ขึ้น`}><ChevronUp aria-hidden="true" /></button>
                      <button type="button" className="nxr-btn" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label={`เลื่อนขั้น ${i + 1} ลง`}><ChevronDown aria-hidden="true" /></button>
                      <button type="button" className="nxr-btn" aria-expanded={ed} onClick={() => setEditing(ed ? null : i)}><Pencil aria-hidden="true" />{ed ? "พับ" : "แก้ไข"}</button>
                    </span>
                  </h3>
                  <p>{say(s)} · {s.mode === "approve_reject" ? "กดอนุมัติหรือไม่อนุมัติ" : "ลงนามรับทราบเท่านั้น"}</p>
                  <div className="nxac-opts">
                    {s.isActive ? <Tag tone="ok">เปิดใช้งาน</Tag> : <Tag>ปิดอยู่ คำขอข้ามขั้นนี้</Tag>}
                    {s.allowMagicLink && <Tag tone="info">ออกลิงก์อนุมัติได้</Tag>}
                    {(s.printedName || s.printedTitle) && <Tag>พิมพ์ชื่อบนฟอร์ม</Tag>}
                  </div>
                  {ed && (
                    <div className="nxac-edit">
                      <label className="nxdm-fld w2">
                        ชื่อขั้น
                        <input className="nxdm-in" value={s.label} onChange={(e) => update(i, { label: e.target.value })} placeholder="เช่น ผู้บังคับบัญชา" />
                      </label>
                      <label className="nxdm-fld">
                        ใครอนุมัติ
                        <select className="nxdm-in" style={{ width: "100%" }} value={s.approverKind}
                          onChange={(e) => update(i, { approverKind: e.target.value as AccessApproverKind, capability: null, appUserId: null, employeeId: null })}>
                          {(Object.keys(APPROVER_KIND_TH) as AccessApproverKind[]).map((k) => <option key={k} value={k}>{APPROVER_KIND_TH[k]}</option>)}
                        </select>
                      </label>
                      {s.approverKind === "department_head" && (
                        <div className="nxdm-fld"><span>&nbsp;</span><p className="nxdm-note" style={{ minHeight: 44, display: "flex", alignItems: "center" }}>ระบบหาหัวหน้าจากแผนกของผู้ขอเอง</p></div>
                      )}
                      {s.approverKind === "capability" && (
                        <label className="nxdm-fld">
                          สิทธิ์
                          <select className="nxdm-in" style={{ width: "100%" }} value={s.capability ?? ""} onChange={(e) => update(i, { capability: e.target.value || null })}>
                            <option value="">— เลือกสิทธิ์ —</option>
                            {capabilities.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                          </select>
                        </label>
                      )}
                      {s.approverKind === "app_user" && (
                        <label className="nxdm-fld">
                          ผู้ใช้งาน
                          <select className="nxdm-in" style={{ width: "100%" }} value={s.appUserId ?? ""} onChange={(e) => update(i, { appUserId: e.target.value ? Number(e.target.value) : null })}>
                            <option value="">— เลือกผู้ใช้งาน —</option>
                            {appUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName || u.email}</option>)}
                          </select>
                        </label>
                      )}
                      {s.approverKind === "employee" && (
                        <label className="nxdm-fld">
                          พนักงาน
                          <select className="nxdm-in" style={{ width: "100%" }} value={s.employeeId ?? ""} onChange={(e) => update(i, { employeeId: e.target.value ? Number(e.target.value) : null })}>
                            <option value="">— เลือกพนักงาน —</option>
                            {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="nxdm-fld">
                        ชื่อที่พิมพ์บนฟอร์ม (ไม่บังคับ)
                        <input className="nxdm-in" value={s.printedName ?? ""} onChange={(e) => update(i, { printedName: e.target.value })} />
                      </label>
                      <label className="nxdm-fld">
                        ตำแหน่งที่พิมพ์บนฟอร์ม (ไม่บังคับ)
                        <input className="nxdm-in" value={s.printedTitle ?? ""} onChange={(e) => update(i, { printedTitle: e.target.value })} />
                      </label>
                      <div className="nxdm-fld w2">
                        <span>ขั้นนี้ทำอะไร</span>
                        <div className="nxac-opts">
                          <div className="nx-seg nxac-seg" role="group" aria-label="โหมดของขั้น">
                            <button type="button" aria-pressed={s.mode === "approve_reject"} onClick={() => update(i, { mode: "approve_reject" as AccessStepMode })}>อนุมัติ / ไม่อนุมัติ</button>
                            <button type="button" aria-pressed={s.mode === "sign_only"} onClick={() => update(i, { mode: "sign_only" as AccessStepMode })}>ลงนามรับทราบเท่านั้น</button>
                          </div>
                          <button type="button" className="nxdm-scope" aria-pressed={s.allowMagicLink} onClick={() => update(i, { allowMagicLink: !s.allowMagicLink })}>{s.allowMagicLink && <Check aria-hidden="true" />}ออกลิงก์อนุมัติได้</button>
                          <button type="button" className="nxdm-scope" aria-pressed={s.isActive} onClick={() => update(i, { isActive: !s.isActive })}>{s.isActive && <Check aria-hidden="true" />}เปิดใช้งาน</button>
                          <button type="button" className="nxr-btn dng" onClick={() => removeStep(i)}><Trash2 aria-hidden="true" />ลบขั้นนี้</button>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          );
        })}
      </div>
      <div className="nxdm-acts" style={{ justifyContent: "flex-start" }}>
        <button type="button" className="nxr-btn" onClick={addStep}><Plus aria-hidden="true" />เพิ่มขั้น</button>
      </div>

      {isDirty(kind) ? (
        <div className="nxdm-foot">
          <p role={error ? "alert" : "status"} style={error ? { color: "var(--nx-crit)" } : undefined}>
            {error || `สายอนุมัติของ${KINDS.find((k) => k.key === kind)!.label} มีการแก้ไขที่ยังไม่ได้บันทึก`}
          </p>
          <div>
            <button type="button" className="nxr-btn" disabled={pending} onClick={() => { setDraft((d) => ({ ...d, [kind]: base[kind] })); setEditing(null); setError(""); }}><Undo2 aria-hidden="true" />เลิกทำ</button>
            <button type="button" className="nxr-btn pri" disabled={pending} onClick={save}><Check aria-hidden="true" />{pending ? "กำลังบันทึก…" : "บันทึกสายอนุมัติ"}</button>
          </div>
        </div>
      ) : (
        <p className="nxdm-note">แก้แล้วมีผลกับคำขอใบใหม่เท่านั้น ใบที่ยื่นไปแล้วเดินตามสายอนุมัติเดิมของมัน</p>
      )}
      {dialog}
      {exitDialog}
    </>
  );
}

// ───────────────────────── ระบบที่ขอได้ ─────────────────────────

/** ตัวเลือกย่อยของระบบหนึ่ง (เช่น M365 → Basic/Standard) — เพิ่ม/แก้ชื่อ/ปิด/ลบได้ทุกระบบ */
function VariantsEditor({ systemOptionId, variants }: { systemOptionId: number; variants: AccessSystemOptionVariant[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const [draft, setDraft] = useState({ code: "", label: "" });
  const [error, setError] = useState("");
  const done = (r: { ok: boolean; error?: string }) => { if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด"); };

  function add() {
    if (!draft.code.trim() || !draft.label.trim()) { setError("กรอกรหัสและชื่อที่แสดงของตัวเลือกย่อยก่อน"); return; }
    setError("");
    start(async () => {
      const r = await upsertSystemOptionVariant({ systemOptionId, code: draft.code, label: draft.label, sortOrder: variants.length + 1 });
      if (r.ok) { setDraft({ code: "", label: "" }); router.refresh(); } else setError(r.error ?? "เพิ่มไม่สำเร็จ");
    });
  }
  async function rename(v: AccessSystemOptionVariant) {
    const label = await prompt({ title: "แก้ชื่อตัวเลือกย่อย", label: "ชื่อที่แสดง", defaultValue: v.label });
    if (label == null || label === v.label) return;
    start(async () => done(await upsertSystemOptionVariant({ id: v.id, systemOptionId, code: v.code, label, sortOrder: v.sortOrder, isActive: v.isActive })));
  }
  async function remove(v: AccessSystemOptionVariant) {
    const ok = await confirm({ title: `ลบตัวเลือกย่อย “${v.label}”?`, description: "ลบไม่ได้ถ้ามีคำขออ้างถึงตัวเลือกนี้แล้ว (ปิดใช้งานแทนได้)", confirmLabel: "ลบ", tone: "destructive" });
    if (!ok) return;
    start(async () => done(await deleteSystemOptionVariant(v.id)));
  }

  return (
    <details>
      <summary>ตัวเลือกย่อย · {variants.length ? variants.map((v) => v.label).join(", ") : "ไม่มี"}<ChevronRight aria-hidden="true" /></summary>
      {variants.map((v) => (
        <div key={v.id} className="nxdm-row">
          <div className="nxdm-main"><b>{v.label}{!v.isActive && <Tag>ปิดอยู่</Tag>}</b><small><code>{v.code}</code></small></div>
          <div className="nxdm-acts">
            <button type="button" className="nxdm-scope" aria-pressed={v.isActive} disabled={pending}
              onClick={() => start(async () => done(await upsertSystemOptionVariant({ id: v.id, systemOptionId, code: v.code, label: v.label, sortOrder: v.sortOrder, isActive: !v.isActive })))}>
              {v.isActive && <Check aria-hidden="true" />}เปิดใช้งาน
            </button>
            <button type="button" className="nxr-btn" disabled={pending} onClick={() => rename(v)} aria-label={`แก้ชื่อ ${v.label}`}><Pencil aria-hidden="true" /></button>
            <button type="button" className="nxr-btn dng" disabled={pending} onClick={() => remove(v)} aria-label={`ลบ ${v.label}`}><Trash2 aria-hidden="true" /></button>
          </div>
        </div>
      ))}
      <div className="nxdm-issue" style={{ borderTop: "1px solid var(--nx-line)" }}>
        <label className="nxdm-fld">รหัส<input className="nxdm-in" value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} placeholder="เช่น basic" /></label>
        <label className="nxdm-fld">ชื่อที่แสดง<input className="nxdm-in" value={draft.label} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))} placeholder="เช่น Basic" />{error && <p className="nxdm-err" role="alert">{error}</p>}</label>
        <button type="button" className="nxr-btn" disabled={pending} onClick={add}><Plus aria-hidden="true" />เพิ่มตัวเลือกย่อย</button>
      </div>
      {dialog}
      {promptDialog}
    </details>
  );
}

function SystemsTab({ options }: { options: SystemOptionRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const [draft, setDraft] = useState({ code: "", nameTh: "" });
  const [error, setError] = useState("");
  const done = (r: { ok: boolean; error?: string }) => { if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด"); };
  const fields = (o: AccessSystemOption) => ({ id: o.id, code: o.code, nameTh: o.nameTh, isOther: o.isOther, forGrant: o.forGrant, forModify: o.forModify, forRevoke: o.forRevoke, isActive: o.isActive });

  function add() {
    if (!draft.code.trim() || !draft.nameTh.trim()) { setError("กรอกรหัสและชื่อระบบก่อน"); return; }
    setError("");
    start(async () => {
      const r = await upsertSystemOption({ code: draft.code, nameTh: draft.nameTh, sortOrder: options.length + 1 });
      if (r.ok) { setDraft({ code: "", nameTh: "" }); router.refresh(); } else setError(r.error ?? "เพิ่มไม่สำเร็จ");
    });
  }
  const toggle = (o: AccessSystemOption, field: "forGrant" | "forModify" | "forRevoke" | "isActive") =>
    start(async () => done(await upsertSystemOption({ ...fields(o), [field]: !o[field] })));
  async function rename(o: AccessSystemOption) {
    const nameTh = await prompt({ title: "แก้ชื่อระบบ", label: "ชื่อระบบ", defaultValue: o.nameTh, description: `รหัส ${o.code} แก้ไม่ได้ — คำขอเก่าอ้างถึงรหัสนี้` });
    if (nameTh == null || nameTh === o.nameTh) return;
    start(async () => done(await upsertSystemOption({ ...fields(o), nameTh })));
  }
  async function remove(o: AccessSystemOption) {
    const ok = await confirm({ title: `ลบระบบ “${o.nameTh}”?`, description: "ลบไม่ได้ถ้ามีคำขออ้างถึงระบบนี้แล้ว (ปิดใช้งานแทนได้)", confirmLabel: "ลบระบบ", tone: "destructive" });
    if (!ok) return;
    start(async () => done(await deleteSystemOption(o.id)));
  }
  const KIND_FIELD = [["forGrant", "ขอสิทธิ์"], ["forModify", "แก้ไขสิทธิ์"], ["forRevoke", "ยกเลิกสิทธิ์"]] as const;

  return (
    <>
      <section className="nx-card nx-still nxdm-card">
        {options.length === 0 && <div className="nxdm-empty"><b>ยังไม่มีระบบที่ขอได้</b>เพิ่มระบบแรกจากแถบด้านล่าง ฟอร์มขอสิทธิ์จะยังไม่มีตัวเลือกให้ผู้ขอ</div>}
        {options.map((o) => (
          <div key={o.id} className="nxdm-grp" style={{ padding: "4px 0 8px" }}>
            <div className="nxdm-row" style={{ borderTop: 0 }}>
              <div className="nxdm-main">
                <b>{o.nameTh}{!o.isActive && <Tag>ปิดอยู่</Tag>}</b>
                <small><code>{o.code}</code></small>
                <div className="nxac-opts" style={{ paddingTop: 6 }}>
                  {KIND_FIELD.map(([f, label]) => (
                    <button key={f} type="button" className="nxdm-scope" aria-pressed={o[f]} disabled={pending} onClick={() => toggle(o, f)} aria-label={`${o.nameTh} ขึ้นในฟอร์ม${label}`}>
                      {o[f] && <Check aria-hidden="true" />}{label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="nxdm-acts">
                <button type="button" className="nxdm-scope" aria-pressed={o.isActive} disabled={pending} onClick={() => toggle(o, "isActive")}>{o.isActive && <Check aria-hidden="true" />}เปิดใช้งาน</button>
                <button type="button" className="nxr-btn" disabled={pending} onClick={() => rename(o)}><Pencil aria-hidden="true" />แก้ชื่อ</button>
                <button type="button" className="nxr-btn dng" disabled={pending} onClick={() => remove(o)} aria-label={`ลบ ${o.nameTh}`}><Trash2 aria-hidden="true" /></button>
              </div>
            </div>
            <VariantsEditor systemOptionId={o.id} variants={o.variants} />
          </div>
        ))}
        <div className="nxdm-issue" style={{ borderTop: "1px solid var(--nx-line)" }}>
          <label className="nxdm-fld">รหัส<input className="nxdm-in" value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} placeholder="เช่น erp" /></label>
          <label className="nxdm-fld">ชื่อระบบ<input className="nxdm-in" value={draft.nameTh} onChange={(e) => setDraft((d) => ({ ...d, nameTh: e.target.value }))} placeholder="เช่น ระบบบัญชี ERP" />{error && <p className="nxdm-err" role="alert">{error}</p>}</label>
          <button type="button" className="nxr-btn" disabled={pending} onClick={add}><Plus aria-hidden="true" />เพิ่มระบบ</button>
        </div>
      </section>
      <p className="nxdm-note">ระบบที่เปิดใช้งานขึ้นเป็นตัวเลือกในฟอร์มของชนิดคำขอที่ติ๊กไว้ · รหัสแก้ไม่ได้หลังสร้าง เพราะคำขอเก่าอ้างถึงรหัสนี้</p>
      {dialog}
      {promptDialog}
    </>
  );
}

// ───────────────────────── เช็กลิสต์งาน IT ─────────────────────────

function TasksTab({ tasks }: { tasks: AccessProvisionTaskTemplate[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const [draft, setDraft] = useState<{ code: string; label: string; kind: AccessRequestKind }>({ code: "", label: "", kind: "grant" });
  const [error, setError] = useState("");
  const done = (r: { ok: boolean; error?: string }) => { if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด"); };

  function add() {
    if (!draft.code.trim() || !draft.label.trim()) { setError("กรอกรหัสและชื่องานก่อน"); return; }
    setError("");
    start(async () => {
      const r = await upsertProvisionTaskTemplate({ code: draft.code, label: draft.label, kind: draft.kind, sortOrder: tasks.length + 1 });
      if (r.ok) { setDraft((d) => ({ ...d, code: "", label: "" })); router.refresh(); } else setError(r.error ?? "เพิ่มไม่สำเร็จ");
    });
  }
  const base = (t: AccessProvisionTaskTemplate) => ({ id: t.id, code: t.code, label: t.label, kind: t.kind, writesBackTo: t.writesBackTo, isActive: t.isActive });
  async function rename(t: AccessProvisionTaskTemplate) {
    const label = await prompt({ title: "แก้ชื่องานในเช็กลิสต์", label: "ชื่องาน", defaultValue: t.label });
    if (label == null || label === t.label) return;
    start(async () => done(await upsertProvisionTaskTemplate({ ...base(t), label })));
  }
  async function remove(t: AccessProvisionTaskTemplate) {
    const ok = await confirm({ title: `ลบงาน “${t.label}”?`, description: "งานนี้จะไม่ขึ้นในเช็กลิสต์ของคำขอใบใหม่ (ปิดใช้งานแทนได้ถ้าจะใช้อีก)", confirmLabel: "ลบงาน", tone: "destructive" });
    if (!ok) return;
    start(async () => done(await deleteProvisionTaskTemplate(t.id)));
  }

  return (
    <>
      {KINDS.map((k) => {
        const rows = tasks.filter((t) => t.kind === k.key);
        return (
          <div key={k.key} className="nxdm-sec">
            <h2><span>{k.label} · {rows.length} งาน</span></h2>
            <section className="nx-card nx-still nxdm-card">
              {rows.length === 0 ? (
                <div className="nxdm-empty"><b>ยังไม่มีงานในเช็กลิสต์ของฟอร์มนี้</b>IT จะไม่มีรายการให้ติ๊กหลังคำขออนุมัติครบ</div>
              ) : rows.map((t) => (
                <div key={t.id} className="nxdm-row">
                  <div className="nxdm-main">
                    <b>{t.label}{!t.isActive && <Tag>ปิดอยู่</Tag>}{t.writesBackTo && <Tag tone="warn">ทำแล้วเขียนกลับ {t.writesBackTo}</Tag>}</b>
                    <small><code>{t.code}</code></small>
                  </div>
                  <div className="nxdm-acts">
                    <button type="button" className="nxdm-scope" aria-pressed={t.isActive} disabled={pending} onClick={() => start(async () => done(await upsertProvisionTaskTemplate({ ...base(t), isActive: !t.isActive })))}>{t.isActive && <Check aria-hidden="true" />}เปิดใช้งาน</button>
                    <button type="button" className="nxr-btn" disabled={pending} onClick={() => rename(t)} aria-label={`แก้ชื่อ ${t.label}`}><Pencil aria-hidden="true" /></button>
                    <button type="button" className="nxr-btn dng" disabled={pending} onClick={() => remove(t)} aria-label={`ลบ ${t.label}`}><Trash2 aria-hidden="true" /></button>
                  </div>
                </div>
              ))}
            </section>
          </div>
        );
      })}
      <section className="nx-card nx-still nxdm-card">
        <div className="nxdm-issue" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, .7fr) minmax(0, 1.4fr) max-content" }}>
          <label className="nxdm-fld">ฟอร์ม
            <select className="nxdm-in" style={{ width: "100%" }} value={draft.kind} onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as AccessRequestKind }))}>
              {KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
          </label>
          <label className="nxdm-fld">รหัส<input className="nxdm-in" value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} placeholder="เช่น his_access" /></label>
          <label className="nxdm-fld">ชื่องาน<input className="nxdm-in" value={draft.label} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))} placeholder="เช่น เปิดสิทธิ์ระบบ HIS" />{error && <p className="nxdm-err" role="alert">{error}</p>}</label>
          <button type="button" className="nxr-btn" disabled={pending} onClick={add}><Plus aria-hidden="true" />เพิ่มงาน</button>
        </div>
      </section>
      {dialog}
      {promptDialog}
    </>
  );
}

// ───────────────────────── หัวหน้าแผนก ─────────────────────────

function HeadsTab({ departments, employees }: { departments: DepartmentRow[]; employees: PersonOption[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"" | "un" | "set">("");
  const un = departments.filter((d) => !d.headEmployeeId).length;
  const q = query.trim().toLowerCase();
  const rows = departments.filter((d) => (filter === "un" ? !d.headEmployeeId : filter === "set" ? !!d.headEmployeeId : true) && (!q || d.name.toLowerCase().includes(q)));

  function update(d: DepartmentRow, employeeId: number | null) {
    start(async () => {
      const r = await setDepartmentHead(d.id, employeeId);
      if (r.ok) { toast.success(employeeId ? `ตั้งหัวหน้าแผนก${d.name}แล้ว` : `ยกเลิกหัวหน้าแผนก${d.name}แล้ว`); router.refresh(); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }
  const chips: ["" | "un" | "set", string, number][] = [["", "ทุกแผนก", departments.length], ["un", "ยังไม่มีหัวหน้า", un], ["set", "ตั้งแล้ว", departments.length - un]];

  return (
    <>
      <div className="nxdm-sum" role="group" aria-label="กรองแผนก">
        {chips.map(([k, label, n]) => (
          <button key={k} type="button" className="nxdm-chip" aria-pressed={filter === k} onClick={() => setFilter(filter === k ? "" : k)}>
            <b style={k === "un" && n > 0 ? { color: "var(--nx-warn)" } : undefined}>{n}</b>{label}
          </button>
        ))}
      </div>
      <div className="nxdm-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาแผนก" aria-label="ค้นหาแผนก" />
        </label>
      </div>
      <section className="nx-card nx-still nxdm-card">
        {rows.length === 0 ? <div className="nxdm-empty"><b>ไม่พบแผนก</b>ลองคำอื่น หรือกด “ทุกแผนก”</div> : rows.map((d) => (
          <div key={d.id} className="nxdm-row">
            <div className="nxdm-main"><b>{d.name}{!d.headEmployeeId && <Tag tone="warn">ยังไม่มีหัวหน้า</Tag>}</b></div>
            <div className="nxdm-acts">
              <select className="nxdm-in" aria-label={`หัวหน้าแผนก ${d.name}`} value={d.headEmployeeId ?? ""} disabled={pending}
                onChange={(e) => update(d, e.target.value ? Number(e.target.value) : null)}>
                <option value="">— ยังไม่ตั้ง —</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
              </select>
            </div>
          </div>
        ))}
      </section>
      <p className="nxdm-note">เลือกแล้วบันทึกทันที · หัวหน้าแผนกคือผู้อนุมัติของขั้น “หัวหน้าแผนกของผู้ขอ” แผนกที่ยังไม่ตั้ง คำขอจะค้างที่ขั้นนั้นจนกว่าจะออกลิงก์อนุมัติเฉพาะกิจ</p>
    </>
  );
}

// ───────────────────────── ผูกบัญชี LINE ─────────────────────────

type LinkTarget = { kind: "employee"; id: number } | { kind: "appUser"; id: number };

function PersonLineRow({ person, target, role }: { person: PersonOption; target: LinkTarget; role: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [issued, setIssued] = useState<{ code: string; expiresAt: string } | null>(null);
  const { confirm, dialog } = useConfirm();
  const arg = target.kind === "employee" ? { employeeId: target.id } : { appUserId: target.id };

  const generate = () => start(async () => {
    const r = await generateLineLinkCode(arg);
    if (r.ok && r.code) setIssued({ code: r.code, expiresAt: r.expiresAt! });
    else toast.error(r.error ?? "สร้างรหัสไม่สำเร็จ");
  });
  const copyCode = () => {
    if (!issued) return;
    navigator.clipboard.writeText(issued.code).then(() => toast.success("คัดลอกรหัสแล้ว"), () => toast.message("เบราว์เซอร์ไม่ให้คัดลอกอัตโนมัติ เลือกรหัสแล้วคัดลอกเอง"));
  };
  async function unlink() {
    const ok = await confirm({ title: `เลิกผูกบัญชี LINE ของ ${person.fullName}?`, description: `${person.fullName} จะไม่ได้รับการ์ดอนุมัติผ่าน LINE อีกจนกว่าจะผูกใหม่`, confirmLabel: "เลิกผูก", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await unlinkLine(arg);
      if (r.ok) { toast.success("เลิกผูกบัญชีแล้ว"); router.refresh(); } else toast.error(r.error ?? "เลิกผูกไม่สำเร็จ");
    });
  }

  return (
    <div className="nxdm-row">
      <div className="nxdm-main">
        <b>{person.fullName}{person.lineUserId ? <Tag tone="ok">ผูกบัญชี LINE แล้ว</Tag> : <Tag>ยังไม่ผูก รับการ์ดอนุมัติทาง LINE ไม่ได้</Tag>}</b>
        <small>{role}</small>
        {issued && (
          <div className="nxdm-box" role="status" aria-live="polite" style={{ marginTop: 8 }}>
            <span>ส่งรหัสนี้ให้ {person.fullName} พิมพ์คุยกับบอท LINE (หมดอายุใน 10 นาที)</span>
            <b style={{ fontFamily: "var(--nx-mono)", fontSize: 22, letterSpacing: ".2em" }}>{issued.code}</b>
            <span><button type="button" className="nxr-btn" onClick={copyCode}><Copy aria-hidden="true" />คัดลอกรหัส</button></span>
          </div>
        )}
      </div>
      <div className="nxdm-acts">
        {person.lineUserId
          ? <button type="button" className="nxr-btn dng" disabled={pending} onClick={unlink}>เลิกผูก</button>
          : <button type="button" className="nxr-btn" disabled={pending} onClick={generate}><Link2 aria-hidden="true" />สร้างรหัสผูกบัญชี</button>}
      </div>
      {dialog}
    </div>
  );
}

function LineTab({ departments, employees, appUsers, templates }: { departments: DepartmentRow[]; employees: PersonOption[]; appUsers: PersonOption[]; templates: Template[] }) {
  const heads = useMemo(() => {
    const m = new Map<number, PersonOption>();
    for (const d of departments) { const e = d.headEmployeeId ? employees.find((x) => x.id === d.headEmployeeId) : undefined; if (e) m.set(e.id, e); }
    return [...m.values()];
  }, [departments, employees]);
  const namedIds = new Set(templates.flatMap((t) => t.steps).filter((s) => s.approverKind === "app_user" && s.appUserId != null).map((s) => s.appUserId!));
  const named = appUsers.filter((u) => namedIds.has(u.id));

  return (
    <>
      <div className="nxdm-sec">
        <h2><span>หัวหน้าแผนก · {heads.length} คน</span></h2>
        <section className="nx-card nx-still nxdm-card">
          {heads.length === 0
            ? <div className="nxdm-empty"><b>ยังไม่มีการตั้งหัวหน้าแผนก</b>ตั้งที่แท็บ “หัวหน้าแผนก” ก่อน แล้วรายชื่อจะขึ้นตรงนี้</div>
            : heads.map((e) => <PersonLineRow key={e.id} person={e} target={{ kind: "employee", id: e.id }} role="หัวหน้าแผนก" />)}
        </section>
      </div>
      <div className="nxdm-sec">
        <h2><span>ผู้อนุมัติที่เจาะจงตัวบุคคล · {named.length} คน</span></h2>
        <section className="nx-card nx-still nxdm-card">
          {named.length === 0
            ? <div className="nxdm-empty"><b>ยังไม่มีขั้นที่เลือกผู้ใช้งานไว้</b>เลือกคนในขั้นแบบ “เจาะจงผู้ใช้งาน” ที่แท็บสายอนุมัติก่อน</div>
            : named.map((u) => <PersonLineRow key={u.id} person={u} target={{ kind: "appUser", id: u.id }} role="ผู้อนุมัติในสายอนุมัติ" />)}
        </section>
      </div>
      <p className="nxdm-note">คนที่ผูกแล้วได้การ์ดอนุมัติ/ไม่อนุมัติทาง LINE ทันทีที่ถึงคิว · ปุ่มออกลิงก์อนุมัติในหน้าคำขอยังใช้ได้เสมอเป็นทางสำรอง · สร้างรหัสแล้วส่งให้เจ้าตัวพิมพ์คุยกับบอท LINE ครั้งเดียว</p>
    </>
  );
}

// ───────────────────────── โครงหน้า ─────────────────────────

/**
 * สายอนุมัติสิทธิ์ใช้งานระบบ (แบบ A, ธีม nx) — 6 แท็บเดิมครบ
 * แท็บ "แบบฟอร์ม PDF" ยังเป็นตัวแก้ไขลากวางธีมเดิม จึงวาดนอก .nasx (ปุ่ม Tailwind ใต้ .nasx เสียพื้นและขอบ — ดู CLAUDE.md)
 * ทุกแท็บนอกจากแบบฟอร์ม PDF อยู่ใน DOM ตลอด ซ่อนด้วย hidden — ร่างสายอนุมัติและช่องที่พิมพ์ค้างไม่หายตอนสลับแท็บ
 */
export function AccessApprovalClient({ templates, systemOptions, taskTemplates, appUsers, employees, departments, capabilities }: {
  templates: Template[]; systemOptions: SystemOptionRow[]; taskTemplates: AccessProvisionTaskTemplate[];
  appUsers: PersonOption[]; employees: PersonOption[]; departments: DepartmentRow[]; capabilities: Capability[];
}) {
  const [tab, setTab] = useState<TabKey>("steps");
  const headed = departments.filter((d) => d.headEmployeeId).length;
  const tabs: [TabKey, string][] = [
    ["steps", "สายอนุมัติ"], ["systems", `ระบบที่ขอได้ · ${systemOptions.length}`], ["tasks", `เช็กลิสต์งาน IT · ${taskTemplates.length}`],
    ["heads", `หัวหน้าแผนก · ${headed}/${departments.length}`], ["line", "ผูกบัญชี LINE"], ["forms", "แบบฟอร์ม PDF"],
  ];

  return (
    <>
      <div className="nasx">
        <NxFx />
        <DataPage className="nxac" title="สายอนุมัติสิทธิ์ใช้งานระบบ" sub="คำขอสิทธิ์เดินผ่านใครบ้าง ขอระบบอะไรได้ และ IT ต้องทำอะไรหลังอนุมัติ (FM-IT-01 / 09 / 10)">
          <div className="nx-seg nxac-seg" role="group" aria-label="หมวด">
            {tabs.map(([k, label]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}
          </div>
          <div hidden={tab !== "steps"} style={{ display: tab === "steps" ? "contents" : undefined }}>
            <StepsTab templates={templates} capabilities={capabilities} appUsers={appUsers} employees={employees} departments={departments} onGoHeads={() => setTab("heads")} />
          </div>
          <div hidden={tab !== "systems"} style={{ display: tab === "systems" ? "contents" : undefined }}><SystemsTab options={systemOptions} /></div>
          <div hidden={tab !== "tasks"} style={{ display: tab === "tasks" ? "contents" : undefined }}><TasksTab tasks={taskTemplates} /></div>
          <div hidden={tab !== "heads"} style={{ display: tab === "heads" ? "contents" : undefined }}><HeadsTab departments={departments} employees={employees} /></div>
          <div hidden={tab !== "line"} style={{ display: tab === "line" ? "contents" : undefined }}><LineTab departments={departments} employees={employees} appUsers={appUsers} templates={templates} /></div>
          {tab === "forms" && <p className="nxdm-note">ตัวจัดตำแหน่งช่องบนแบบฟอร์ม PDF อยู่ด้านล่าง ยังเป็นหน้าตาเดิม จะย้ายเข้าธีมพร้อมตัวแก้ไขลากวางของหน้า KPI</p>}
        </DataPage>
      </div>
      {tab === "forms" && <div className="mx-auto w-full max-w-[1560px] px-4 pb-10"><AccessFormLayoutTabs /></div>}
    </>
  );
}
