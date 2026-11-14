"use client";

import { Select } from "@/components/ui/select";
import { Fragment, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Plus } from "lucide-react";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { ConfigPage, SaveBar } from "@/components/settings/nx-config-parts";
import { saveChangeSettings } from "@/lib/actions/changes";
import { approvalChain, dropRepeatApprovers, type ApprovalRole, type ChangeType, type Level } from "@/lib/changes";
import type { ChangeSystemRow, PersonOption } from "@/lib/changes-server";
import "@/components/settings/nx-settings-forms.css";
import "@/components/settings/nx-settings-change-approval.css";

type Sys = { key: string; id?: number; code: string; name: string; description: string; owner: string; isActive: boolean; sortOrder: number };
type State = { it: string; dir: string; systems: Sys[] };

/** คอลัมน์ของผัง "ใบไปถึงใคร" — ประเภท × ความเสี่ยง (มาตรฐาน/ฉุกเฉินไม่ขึ้นกับความเสี่ยง) */
const COLS: { key: string; label: string; sub?: string; type: ChangeType; risk: Level }[] = [
  { key: "std", label: "มาตรฐาน", sub: "อนุมัติไว้ล่วงหน้า", type: "standard", risk: 1 },
  { key: "emer", label: "ฉุกเฉิน", sub: "ลงมือก่อน", type: "emergency", risk: 3 },
  { key: "r1", label: "ปกติ · ความเสี่ยงต่ำ", type: "normal", risk: 1 },
  { key: "r2", label: "ปกติ · ความเสี่ยงกลาง", type: "normal", risk: 2 },
  { key: "r3", label: "ปกติ · ความเสี่ยงสูง", type: "normal", risk: 3 },
];
const ROLE_TH: Record<ApprovalRole, string> = { it_head: "หัวหน้า IT", owner: "เจ้าของระบบ", director: "ผู้อำนวยการ" };

const toState = (systems: ChangeSystemRow[], it: number | null, dir: number | null): State => ({
  it: it ? String(it) : "",
  dir: dir ? String(dir) : "",
  systems: systems.map((s) => ({
    key: `s${s.id}`, id: s.id, code: s.code, name: s.name, description: s.description ?? "", owner: s.ownerEmployeeId ? String(s.ownerEmployeeId) : "",
    isActive: s.isActive, sortOrder: s.sortOrder,
  })),
});

/**
 * สายอนุมัติการเปลี่ยนแปลงระบบ — แบบ A: docs/mockups/settings-change-approval-nx-a.html
 * ผู้อนุมัติประจำตำแหน่ง (+ สถานะ LINE) → ระบบและเจ้าของระบบ → ผังว่าใบแต่ละแบบไปถึงใคร (คิดสดจากค่าที่เลือก
 * ด้วย approvalChain + dropRepeatApprovers ตัวเดียวกับ server) → แถบบันทึก · บันทึกผ่าน saveChangeSettings (requireAdmin)
 */
export function ChangeApprovalForm({ systems, employees, itHeadEmployeeId, directorEmployeeId }: {
  systems: ChangeSystemRow[]; employees: PersonOption[]; itHeadEmployeeId: number | null; directorEmployeeId: number | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [base, setBase] = useState(() => toState(systems, itHeadEmployeeId, directorEmployeeId));
  const [s, setS] = useState(base);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [addErr, setAddErr] = useState<{ field: "code" | "name"; msg: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const emp = (id: string) => employees.find((e) => String(e.id) === id) ?? null;
  const dirty = (s.it !== base.it ? 1 : 0) + (s.dir !== base.dir ? 1 : 0) + s.systems.reduce((n, x) => {
    const o = base.systems.find((b) => b.key === x.key);
    if (!o) return n + 1;
    return n + (["name", "description", "owner", "isActive"] as const).filter((k) => x[k] !== o[k]).length;
  }, 0);
  const exitDialog = usePageExitGuard(dirty > 0);
  const setSys = (key: string, patch: Partial<Sys>) => {
    setS((st) => ({ ...st, systems: st.systems.map((x) => (x.key === key ? { ...x, ...patch } : x)) }));
    setErrors({});
  };

  function addSystem() {
    const code = newCode.trim().toUpperCase(), name = newName.trim();
    if (!/^[A-Z0-9_]{2,30}$/.test(code)) { setAddErr({ field: "code", msg: "รหัสใช้ A–Z 0–9 _ ยาว 2–30 ตัว เช่น LIS" }); document.getElementById("nxca-nc")?.focus(); return; }
    if (s.systems.some((x) => x.code === code)) { setAddErr({ field: "code", msg: `รหัส ${code} มีอยู่แล้ว` }); document.getElementById("nxca-nc")?.focus(); return; }
    if (!name) { setAddErr({ field: "name", msg: "กรอกชื่อระบบ" }); document.getElementById("nxca-nn")?.focus(); return; }
    setAddErr(null);
    setS((st) => ({ ...st, systems: [...st.systems, { key: `n${Date.now()}`, code, name, description: "", owner: "", isActive: true, sortOrder: (st.systems.at(-1)?.sortOrder ?? 0) + 10 }] }));
    setNewCode(""); setNewName("");
  }

  function save() {
    const errs: Record<string, string> = {};
    s.systems.forEach((x) => { if (!x.name.trim()) errs[x.key] = "กรอกชื่อระบบ"; });
    setErrors(errs);
    if (Object.keys(errs).length) { document.getElementById(`nxca-name-${Object.keys(errs)[0]}`)?.focus(); return; }
    start(async () => {
      const r = await saveChangeSettings({
        itHeadEmployeeId: s.it ? Number(s.it) : null,
        directorEmployeeId: s.dir ? Number(s.dir) : null,
        systems: s.systems.map((x) => ({ id: x.id, code: x.code, name: x.name, description: x.description || null, ownerEmployeeId: x.owner ? Number(x.owner) : null, sortOrder: x.sortOrder, isActive: x.isActive })),
      });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      setBase(s);
      toast.success("บันทึกสายอนุมัติแล้ว มีผลกับใบที่ส่งหลังจากนี้");
      router.refresh();
    });
  }

  const lineChip = (id: string) => {
    const e = emp(id);
    if (!e) return <span className="nxca-line warn"><i />ยังไม่ได้ตั้ง — ผู้ดูแลระบบอนุมัติแทน</span>;
    return e.hasLine
      ? <span className="nxca-line ok"><i />ผูก LINE แล้ว — ได้การ์ดอนุมัติทาง LINE</span>
      : <span className="nxca-line"><i />ยังไม่ผูก LINE — ต้องเข้ามาอนุมัติในระบบ</span>;
  };
  const personSelect = (value: string, onChange: (v: string) => void, empty: string, label: string, id: string) => (
    <Select id={id} className="nxca-sel" value={value} aria-label={label} disabled={pending} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {employees.map((e) => <option key={e.id} value={String(e.id)}>{e.name}{e.hasLine ? "" : " · ยังไม่ผูก LINE"}</option>)}
    </Select>
  );

  const active = s.systems.filter((x) => x.isActive);
  const idOf = (sys: Sys, role: ApprovalRole) => (role === "owner" ? sys.owner : role === "it_head" ? s.it : s.dir) || null;
  const chainOf = (sys: Sys, col: (typeof COLS)[number]) =>
    dropRepeatApprovers(approvalChain(col.type, col.risk, !!sys.owner).map((st) => ({ ...st, approverEmployeeId: idOf(sys, st.role) ? Number(idOf(sys, st.role)) : null })));
  const chainView = (sys: Sys, col: (typeof COLS)[number]) => {
    const c = chainOf(sys, col);
    if (!c.length) return <span className="nxca-none">ไม่ต้องรออนุมัติ</span>;
    return (
      <ol className="nxca-chain">
        {c.map((st, i) => {
          const e = st.approverEmployeeId != null ? emp(String(st.approverEmployeeId)) : null;
          return <li key={st.role} data-n={i + 1} className={[e ? "" : "miss", st.retroactive ? "retro" : ""].join(" ").trim() || undefined}>{e ? e.name : `${ROLE_TH[st.role]} (ยังไม่ตั้ง)`}</li>;
        })}
      </ol>
    );
  };
  const missing = [!s.it && "หัวหน้า IT", !s.dir && "ผู้อำนวยการ"].filter(Boolean) as string[];
  const dupOwners = active.filter((x) => x.owner && (x.owner === s.it || x.owner === s.dir)).map((x) => x.name);
  const noOwner = active.filter((x) => !x.owner).map((x) => x.name);

  return (
    <ConfigPage title="สายอนุมัติการเปลี่ยนแปลงระบบ" sub="ใครอนุมัติใบขอเปลี่ยนแปลง · มีผลกับใบที่ส่งหลังบันทึก ใบที่ส่งไปแล้วใช้ผู้อนุมัติเดิม"
      actions={<Link className="nxr-btn" href="/changes"><ExternalLink aria-hidden="true" />หน้าการเปลี่ยนแปลงระบบ</Link>}>
      <div className="nxcfg-sec">
        <h2>ผู้อนุมัติประจำตำแหน่ง</h2>
        <section className="nx-card nx-still nxcfg-card">
          {([["it", "หัวหน้า IT", "ขั้นแรกของทุกใบ (ยกเว้นงานมาตรฐาน) · อนุมัติย้อนหลังงานฉุกเฉิน"], ["dir", "ผู้อำนวยการ", "ขั้นสุดท้ายของงานปกติที่ความเสี่ยงสูง"]] as const).map(([k, label, sub]) => (
            <div key={k} className="nxca-who">
              <div className="nxcfg-lab">
                <b>{label}{s[k] !== base[k] && <span className="nxcfg-own"><i />แก้แล้ว</span>}</b>
                <small>{sub}</small>
              </div>
              <div className="ctl">
                {personSelect(s[k], (v) => setS((st) => ({ ...st, [k]: v })), "— ยังไม่ได้ตั้ง —", label, `nxca-${k}`)}
                {lineChip(s[k])}
              </div>
            </div>
          ))}
        </section>
      </div>

      <div className="nxcfg-sec">
        <h2>ระบบและเจ้าของระบบ · {active.length} ระบบที่ใช้งาน</h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxca-sys hd" aria-hidden="true"><span>รหัส</span><span>ชื่อ</span><span>คำอธิบาย</span><span>เจ้าของระบบ (อนุมัติงานความเสี่ยงกลาง/สูง)</span><span>ใช้งาน</span></div>
          {s.systems.map((x) => (
            <div key={x.key} className={x.isActive ? "nxca-sys" : "nxca-sys off"}>
              <code>{x.code}</code>
              <label className="nm">
                <span className="k">ชื่อ</span>
                <input id={`nxca-name-${x.key}`} className="nxcfg-in" value={x.name} maxLength={80} disabled={pending} aria-label={`ชื่อระบบ ${x.code}`}
                  aria-invalid={errors[x.key] ? true : undefined} onChange={(e) => setSys(x.key, { name: e.target.value })} />
                {errors[x.key] && <small className="nxca-line crit" role="alert">{errors[x.key]}</small>}
              </label>
              <label className="ds">
                <span className="k">คำอธิบาย</span>
                <input className="nxcfg-in" value={x.description} maxLength={150} disabled={pending} aria-label={`คำอธิบายระบบ ${x.code}`} onChange={(e) => setSys(x.key, { description: e.target.value })} />
              </label>
              <div className="own">
                <span className="k">เจ้าของระบบ</span>
                {personSelect(x.owner, (v) => setSys(x.key, { owner: v }), "— ไม่มีขั้นเจ้าของระบบ —", `เจ้าของระบบ ${x.name}`, `nxca-own-${x.key}`)}
                {x.owner ? lineChip(x.owner) : <span className="nxca-line"><i />ใบของระบบนี้ข้ามขั้นเจ้าของระบบ</span>}
              </div>
              <button type="button" role="switch" className="nxcfg-sw sw" aria-checked={x.isActive} aria-label={`ใช้งานระบบ ${x.name}`} disabled={pending}
                onClick={() => setSys(x.key, { isActive: !x.isActive })}><i />{x.isActive ? "ใช้งาน" : "ปิดอยู่"}</button>
            </div>
          ))}
          <div className="nxca-add">
            <input id="nxca-nc" className="nxcfg-in" value={newCode} maxLength={30} placeholder="รหัส เช่น LIS" aria-label="รหัสระบบใหม่" disabled={pending}
              aria-invalid={addErr?.field === "code" ? true : undefined} onChange={(e) => { setNewCode(e.target.value); setAddErr(null); }} />
            <input id="nxca-nn" className="nxcfg-in" value={newName} maxLength={80} placeholder="ชื่อระบบ" aria-label="ชื่อระบบใหม่" disabled={pending}
              aria-invalid={addErr?.field === "name" ? true : undefined} onChange={(e) => { setNewName(e.target.value); setAddErr(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSystem(); } }} />
            <button type="button" className="nxr-btn" disabled={pending} onClick={addSystem}><Plus aria-hidden="true" />เพิ่มระบบ</button>
            {addErr && <p className="err" role="alert">{addErr.msg}</p>}
          </div>
          <div className="nxcfg-lab" style={{ paddingBottom: 16 }}>
            <small>ระบบที่เพิ่มยังไม่ถูกบันทึกจนกว่าจะกดบันทึก · ระบบที่มีใบอยู่แล้วลบไม่ได้ ปิดใช้งานแทน (ไม่ขึ้นเป็นตัวเลือกในใบใหม่ ใบเดิมยังอยู่)</small>
          </div>
        </section>
      </div>

      <div className="nxcfg-sec">
        <h2>ใบแต่ละแบบไปถึงใคร (ตามที่เลือกด้านบน ยังไม่บันทึกก็เห็น)</h2>
        <section className="nx-card nx-still nxcfg-card">
          <table className="nxca-map">
            <thead>
              <tr>
                <th scope="col" style={{ width: 120 }}>ระบบ</th>
                {COLS.map((c) => <th key={c.key} scope="col">{c.label}{c.sub && <small>{c.sub}</small>}</th>)}
              </tr>
            </thead>
            <tbody>
              {active.map((x) => (
                <tr key={x.key}>
                  <th scope="row">{x.name}<small>{x.owner ? "มีเจ้าของระบบ" : "ไม่มีเจ้าของระบบ"}</small></th>
                  {COLS.map((c) => <td key={c.key}>{chainView(x, c)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="nxca-cards">
            {active.map((x) => (
              <div key={x.key} className="nxca-cardsys">
                <h3>{x.name}</h3>
                <dl>{COLS.map((c) => <Fragment key={c.key}><div><dt>{c.label}</dt><dd>{chainView(x, c)}</dd></div></Fragment>)}</dl>
              </div>
            ))}
          </div>
          <ul className="nxca-legend">
            <li>ผู้ลงมืออนุมัติใบของตัวเองไม่ได้</li>
            {missing.length > 0 && <li><b>{missing.join(" และ ")} ยังไม่ได้ตั้ง</b> — ผู้ดูแลระบบอนุมัติแทนไปก่อน</li>}
            {dupOwners.length > 0 && <li>{dupOwners.join(", ")} — เจ้าของระบบเป็นคนเดียวกับผู้อนุมัติขั้นอื่น อนุมัติครั้งเดียว ไม่ซ้ำขั้น</li>}
            {noOwner.length > 0 && <li>{noOwner.join(", ")} ไม่มีเจ้าของระบบ — งานความเสี่ยงกลางผ่านแค่หัวหน้า IT</li>}
          </ul>
        </section>
      </div>

      <SaveBar dirtyCount={dirty} saving={pending} onSave={save} onUndo={() => { setS(base); setErrors({}); setAddErr(null); }} />
      {exitDialog}
    </ConfigPage>
  );
}
