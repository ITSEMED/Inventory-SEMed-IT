"use client";

import { useState, useTransition, useRef, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus, Pencil, UserMinus, IdCard, KeyRound, MessageSquareText, FileText, AlertCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { createAccessRequest, getEmployeeCurrentSystems, revealEmployeeNationalId } from "@/lib/actions/access-requests";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import { accessDocMetaForKind } from "@/lib/utils/access-request-doc-meta";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER, type DepartmentOption } from "@/lib/public-form-options";
import type { AccessRequestKind, AccessSystemOption, AccessSystemOptionVariant, AccessStepMode } from "@prisma/client";

type EmployeeOption = { id: number; fullName: string; jobTitle: string | null; department: { id: number; name: string } | null };
type SystemOptionWithVariants = AccessSystemOption & { variants: AccessSystemOptionVariant[] };
type TemplateOption = { kind: AccessRequestKind; steps: { stepNo: number; label: string; mode: AccessStepMode }[] };

const TITLE_PREFIXES = ["นาย", "นาง", "นางสาว"] as const;

/**
 * ป้าย/ไอคอน/สีประจำประเภทคำขอ — ชุดเดียวกับหน้ารายละเอียดคำขอ (access-request-detail-view.tsx)
 * โดยตั้งใจ: ผู้ใช้เห็นสีเขียว/ม่วง/ส้ม + ไอคอนเดิมตั้งแต่ตอนสร้างจนถึงตอนเปิดดูใบ จำได้ทันทีว่ากำลังดูใบประเภทไหน
 */
const KIND_META: Record<AccessRequestKind, { icon: typeof UserPlus; when: string; ring: string; chip: string }> = {
  grant: {
    icon: UserPlus,
    when: "พนักงานที่ยังไม่เคยมีสิทธิ์ระบบใด ๆ",
    ring: "border-primary/45 bg-primary/[0.07]",
    chip: "bg-primary/12 text-primary",
  },
  modify: {
    icon: Pencil,
    when: "คนที่มีสิทธิ์อยู่แล้ว ต้องการเพิ่ม/ลดระบบ",
    ring: "border-violet/45 bg-violet/[0.07]",
    chip: "bg-violet/12 text-violet",
  },
  revoke: {
    icon: UserMinus,
    when: "พนักงานลาออก/ย้ายออก ต้องปิดสิทธิ์ทั้งหมด",
    ring: "border-warm/45 bg-warm/[0.07]",
    chip: "bg-warm/12 text-warm",
  },
};

export function NewAccessRequestForm({ departments, systemOptions, employees, templates, positions }: {
  departments: DepartmentOption[];
  systemOptions: SystemOptionWithVariants[];
  employees: EmployeeOption[];
  templates: TemplateOption[];
  positions: string[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<AccessRequestKind>("grant");
  const [titlePrefix, setTitlePrefix] = useState<string>("นาย");
  const [employeeId, setEmployeeId] = useState<number | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [requestedUsername, setRequestedUsername] = useState("");
  const [systemIds, setSystemIds] = useState<Set<number>>(new Set());
  // ตัวเลือกย่อยต่อระบบ (เช่น M365 → Basic/Standard) — เก็บเป็น systemOptionId → รหัส variant ที่เลือก
  const [systemVariants, setSystemVariants] = useState<Record<number, string>>({});
  const [otherText, setOtherText] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  // เตือนก่อนออกจากหน้าถ้ากรอกอะไรไว้แล้ว — กันพลาดปิดแท็บ/กดปุ่มย้อนกลับแล้วข้อมูลที่คีย์ไปหายหมด
  const dirty = !!(firstName || lastName || jobTitle || departmentId || nationalId || requestedUsername || reason || systemIds.size > 0);
  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) { e.preventDefault(); }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
  // เกณฑ์เลือกใบคือ "เคยมีสิทธิ์ระบบหรือยัง" ไม่ใช่ "อยู่ในทะเบียนหรือยัง" (ตกลงกับผู้ใช้แล้ว) — ถ้าเลือก
  // คนที่มีสิทธิ์อยู่แล้วในใบขอสิทธิ์ ต้องเตือนว่าควรใช้ใบแก้ไขสิทธิ์แทน ไม่ปล่อยให้ยื่นใบผิดประเภทเงียบ ๆ
  const [existingAccessWarning, setExistingAccessWarning] = useState(false);

  const employeeNames = employees.map((e) => e.fullName);
  function pickEmployee(name: string) {
    const emp = employees.find((e) => e.fullName === name);
    setEmployeeId(emp?.id ?? null);
    setFirstName(name.split(" ")[0] ?? name);
    setLastName(name.split(" ").slice(1).join(" "));
    setJobTitle(emp?.jobTitle ?? "");
    const deptId = departmentIdForEmployee(emp ? { id: emp.id, fullName: emp.fullName, department: emp.department?.name ?? null } : undefined, departments);
    if (deptId) setDepartmentId(deptId);
    setExistingAccessWarning(false);
    setNationalId("");
    if (!emp) return;
    // แก้ไข/ยกเลิกสิทธิ์ — ดึง "ระบบที่มีสิทธิ์อยู่ตอนนี้จริง" มาติ๊กให้ ไม่ต้องนั่งนึกเอง
    // ขอสิทธิ์ — เช็คแค่ว่ามีสิทธิ์อยู่แล้วหรือเปล่า เพื่อเตือนให้สลับไปใบแก้ไขสิทธิ์แทน
    getEmployeeCurrentSystems(emp.id).then((r) => {
      if (!r.ok) return;
      if (kind === "grant") setExistingAccessWarning(r.systemIds.length > 0);
      else setSystemIds(new Set(r.systemIds));
    });
    // เลขบัตรประชาชนที่เคยกรอกไว้ล่าสุด — เติมให้อัตโนมัติ ไม่ต้องพิมพ์ซ้ำ (เงียบ ๆ ถ้าไม่มีสิทธิ์เปิดดู
    // หรือคนนี้ยังไม่เคยมีเลขบัตรบันทึกไว้ — ไม่ใช่ error ที่ต้องเด้งแจ้งผู้ใช้)
    revealEmployeeNationalId(emp.id).then((r) => {
      if (r.ok && r.value) setNationalId(r.value);
    });
  }

  /** ผู้ขอมีสิทธิ์อยู่แล้ว — สลับไปใบแก้ไขสิทธิ์โดยคงชื่อ/แผนกที่กรอกไว้ แล้วดึงระบบปัจจุบันมาติ๊กให้ทันที */
  function switchToModify() {
    setKind("modify");
    setExistingAccessWarning(false);
    if (employeeId) {
      getEmployeeCurrentSystems(employeeId).then((r) => {
        if (r.ok) setSystemIds(new Set(r.systemIds));
      });
    }
  }

  const relevantSystems = systemOptions.filter((s) => (kind === "grant" ? s.forGrant : kind === "modify" ? s.forModify : s.forRevoke));
  const otherOption = relevantSystems.find((s) => s.isOther);
  const chain = templates.find((t) => t.kind === kind)?.steps ?? [];
  const docMeta = accessDocMetaForKind(kind);

  function toggleSystem(id: number) {
    setSystemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function setSystemVariant(systemId: number, code: string) {
    setSystemVariants((prev) => ({ ...prev, [systemId]: code }));
  }

  function submit() {
    setError("");
    if (!firstName.trim() || !lastName.trim()) { setError("กรุณาระบุชื่อ-นามสกุล"); return; }
    if (!departmentId) { setError("กรุณาเลือกแผนก"); return; }
    if (systemIds.size === 0) {
      setError(kind === "modify" ? "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ — ถ้าจะถอดสิทธิ์ออกทั้งหมด ให้ใช้ใบยกเลิกสิทธิ์แทน" : "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ");
      return;
    }
    if (kind === "modify" && !employeeId) { setError("ใบแก้ไขสิทธิ์ต้องเลือกพนักงานจากทะเบียนเท่านั้น"); return; }
    if (kind === "modify" && !reason.trim()) { setError("กรุณาระบุวัตถุประสงค์ของการแก้ไขสิทธิ์"); return; }
    for (const s of relevantSystems) {
      if (s.variants.length > 0 && systemIds.has(s.id) && !systemVariants[s.id]) {
        setError(`กรุณาเลือกตัวเลือกย่อยของ "${s.nameTh}" ด้วย`);
        return;
      }
    }
    start(async () => {
      const r = await createAccessRequest({
        kind,
        employeeId,
        titlePrefix,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        jobTitle: jobTitle.trim() || null,
        departmentId: Number(departmentId),
        nationalId: nationalId.trim() || null,
        requestedUsername: kind === "grant" ? requestedUsername.trim() || null : null,
        systemOptionIds: [...systemIds],
        systemVariants,
        otherSystemText: otherText.trim() || null,
        reason: reason.trim() || null,
      });
      if (r.ok && r.id) { toast.success(`สร้างคำขอ ${r.requestNo} แล้ว`); router.push(`/access-requests/${r.id}`); }
      else setError(r.error ?? "ผิดพลาด");
    });
  }

  const lockedToRegistry = kind === "modify";

  return (
    <form
      className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]"
      onSubmit={(e) => { e.preventDefault(); submit(); }}
    >
      {/* ── คอลัมน์ฟอร์ม ─────────────────────────────────────────────────────
          จัดกลุ่มด้วยระยะห่าง + หัวข้อ ไม่ซ้อนการ์ดในการ์ด: ภายในกลุ่มชิด (gap 3-4)
          ระหว่างกลุ่มห่างชัด (เส้นคั่น + pt-6) ให้สายตาแยกออกว่าอะไรอยู่ด้วยกัน */}
      <Card className="p-5 sm:p-6">
        <Section icon={FileText} title="ประเภทคำขอ" first>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="ประเภทคำขอ">
            {(["grant", "modify", "revoke"] as const).map((k) => {
              const meta = KIND_META[k];
              const Icon = meta.icon;
              const active = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => { setKind(k); setSystemIds(new Set()); }}
                  className={`flex min-h-[44px] flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                    active ? meta.ring : "border-border bg-background/40 hover:bg-muted/30"
                  }`}
                >
                  <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-2xs font-semibold ${active ? meta.chip : "bg-muted text-muted-foreground"}`}>
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    {accessDocMetaForKind(k).formCode}
                  </span>
                  <span className={`text-sm font-medium ${active ? "text-foreground" : "text-muted-foreground"}`}>
                    {accessRequestKindLabel(k)}
                  </span>
                  <span className="text-2xs leading-snug text-muted-foreground">{meta.when}</span>
                </button>
              );
            })}
          </div>
        </Section>

        <Section icon={IdCard} title="ข้อมูลผู้ขอ">
          <div className="space-y-1.5">
            <label htmlFor="new-access-employee" className="block text-sm font-medium text-foreground">
              พนักงาน
            </label>
            <Combobox
              id="new-access-employee"
              value={firstName ? `${firstName} ${lastName}`.trim() : ""}
              onChange={pickEmployee}
              options={employeeNames}
              allowCreate={!lockedToRegistry}
              placeholder={lockedToRegistry ? "เลือกจากทะเบียน…" : "เลือกจากทะเบียน หรือพิมพ์ชื่อพนักงานใหม่…"}
              openDirection="down"
            />
            <p className="text-xs text-muted-foreground">
              {lockedToRegistry
                ? "ใบแก้ไขสิทธิ์ต้องเลือกจากทะเบียนเท่านั้น เพราะเป็นการแก้สิทธิ์ที่มีอยู่แล้ว"
                : "เลือกจากทะเบียนถ้ามีชื่ออยู่แล้ว หรือพิมพ์ชื่อใหม่ได้เลยถ้าเป็นพนักงานใหม่"}
            </p>
            {existingAccessWarning && (
              <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-warm/30 bg-warm/[0.08] px-3.5 py-2.5 text-sm text-warm">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">คนนี้มีสิทธิ์ระบบอยู่แล้ว — ใบขอสิทธิ์ใช้ได้เฉพาะคนที่ยังไม่เคยมีสิทธิ์เลย ควรใช้ใบแก้ไขสิทธิ์แทน</span>
                <Button type="button" size="sm" variant="outline" onClick={switchToModify}>สลับไปใบแก้ไขสิทธิ์</Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="คำนำหน้า">
              <Select value={titlePrefix} onChange={(e) => setTitlePrefix(e.target.value)} disabled={lockedToRegistry}>
                {TITLE_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
            </Field>
            <Field label="ชื่อ">
              <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} readOnly={lockedToRegistry} autoComplete="given-name" />
            </Field>
            <Field label="นามสกุล">
              <Input value={lastName} onChange={(e) => setLastName(e.target.value)} readOnly={lockedToRegistry} autoComplete="family-name" />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="ตำแหน่ง">
              <Combobox
                value={jobTitle}
                onChange={setJobTitle}
                options={positions}
                disabled={lockedToRegistry}
                placeholder="เลือกจากทะเบียน หรือพิมพ์ตำแหน่งใหม่…"
                openDirection="down"
              />
            </Field>
            <Field label="แผนก">
              <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">{DEPARTMENT_PLACEHOLDER}</option>
                {departments.map((d) => <option key={d.id} value={String(d.id)}>{departmentLabel(d)}</option>)}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="เลขบัตรประจำตัวประชาชน" hint="ไม่บังคับ · เก็บแบบเข้ารหัส พิมพ์บนฟอร์มเฉพาะ 4 ตัวท้าย">
              <Input
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value.replace(/[^0-9]/g, ""))}
                inputMode="numeric"
                maxLength={13}
                placeholder="เลข 13 หลัก"
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            {kind === "grant" && (
              <Field label="ชื่อผู้ใช้งานที่ต้องการ" hint="ไม่บังคับ · ชื่อจริง.นามสกุล@semed.co.th">
                <Input
                  value={requestedUsername}
                  onChange={(e) => setRequestedUsername(e.target.value)}
                  placeholder="somchai.jaidee@semed.co.th"
                  inputMode="email"
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
            )}
          </div>
        </Section>

        <Section icon={KeyRound} title="ระบบที่ต้องการ" count={systemIds.size}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {relevantSystems.map((s) => {
              const checked = systemIds.has(s.id);
              return (
                <div
                  key={s.id}
                  className={`flex min-h-[44px] flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                    checked ? "border-primary/40 bg-primary/[0.06] text-foreground" : "border-border bg-background/40 text-muted-foreground hover:bg-muted/30"
                  }`}
                >
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSystem(s.id)}
                      className="h-4 w-4 shrink-0 rounded border-border accent-primary"
                    />
                    <span className="min-w-0 truncate">{s.nameTh}</span>
                  </label>
                  {checked && s.variants.length > 0 && (
                    <Select
                      aria-label={`ตัวเลือกย่อยของ ${s.nameTh}`}
                      value={systemVariants[s.id] ?? ""}
                      onChange={(e) => setSystemVariant(s.id, e.target.value)}
                      className="ml-6"
                    >
                      <option value="">— เลือกตัวเลือกย่อย —</option>
                      {s.variants.map((v) => <option key={v.id} value={v.code}>{v.label}</option>)}
                    </Select>
                  )}
                </div>
              );
            })}
          </div>
          {relevantSystems.length === 0 && (
            <p className="text-sm text-muted-foreground">ยังไม่มีระบบที่เปิดให้ขอสำหรับใบประเภทนี้ — เพิ่มได้ที่ ตั้งค่า › สายอนุมัติสิทธิ์ › ระบบที่ขอได้</p>
          )}
          {otherOption && systemIds.has(otherOption.id) && (
            <Field label="ระบุระบบอื่น ๆ">
              <Input value={otherText} onChange={(e) => setOtherText(e.target.value)} placeholder="เช่น ระบบบัญชี, กล้องวงจรปิด" />
            </Field>
          )}
        </Section>

        <Section icon={MessageSquareText} title={kind === "modify" ? "วัตถุประสงค์ของการแก้ไขสิทธิ์" : "เหตุผล / รายละเอียด"}>
          <Field
            label={kind === "modify" ? "วัตถุประสงค์" : "เหตุผล"}
            hint={kind === "modify" ? "จำเป็น · จะพิมพ์ลงในฟอร์ม FM-IT-09" : "ไม่บังคับ · ช่วยให้ผู้อนุมัติตัดสินใจได้เร็วขึ้น"}
          >
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
          </Field>
        </Section>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
          {error && (
            <p ref={errorRef} role="alert" tabIndex={-1} className="mr-auto flex items-center gap-1.5 text-sm text-destructive focus:outline-none">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" loading={pending}>สร้างคำขอ</Button>
        </div>
      </Card>

      {/* ── แถบข้าง: ผลลัพธ์ของสิ่งที่กำลังจะกด ────────────────────────────────
          ไม่ใช่ของตกแต่งเติมที่ว่าง — ตอบคำถามที่คนคีย์ใบต้องรู้ก่อนกดสร้าง: ใบนี้จะเป็นเอกสารอะไร
          และต้องผ่านใครบ้าง (สายอนุมัติมาจาก template จริงใน DB ไม่ได้พิมพ์ค้างไว้) */}
      <aside className="space-y-4 lg:sticky lg:top-4">
        <Card className="space-y-4 p-5">
          <div>
            <h2 className="font-manrope text-sm font-semibold text-foreground">เอกสารที่จะออก</h2>
            <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs font-semibold ${KIND_META[kind].chip}`}>
              {docMeta.formCode}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {accessRequestKindLabel(kind)} · เลขที่คำขอออกอัตโนมัติตอนกดสร้าง
            </p>
          </div>

          <div className="border-t border-border pt-4">
            <h2 className="font-manrope text-sm font-semibold text-foreground">
              สายอนุมัติ {chain.length > 0 && <span className="font-normal text-muted-foreground">({chain.length} ขั้น)</span>}
            </h2>
            {chain.length === 0 ? (
              <p className="mt-2 text-xs leading-relaxed text-warm">
                ยังไม่ได้ตั้งสายอนุมัติสำหรับใบประเภทนี้ — สร้างใบไม่ได้จนกว่าจะตั้งที่ ตั้งค่า › สายอนุมัติสิทธิ์
              </p>
            ) : (
              <ol className="mt-3 space-y-2.5">
                {chain.map((s) => (
                  <li key={s.stepNo} className="flex gap-2.5 text-xs">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-2xs font-semibold text-muted-foreground">
                      {s.stepNo}
                    </span>
                    <span className="min-w-0 leading-snug text-foreground">
                      {s.label}
                      {s.mode === "sign_only" && <span className="text-muted-foreground"> · ลงนามรับทราบ</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </Card>
      </aside>
    </form>
  );
}

/** กลุ่มฟิลด์ 1 กลุ่ม — เส้นคั่น + ระยะห่างเหนือหัวข้อมากกว่าใต้หัวข้อ ให้หัวข้อเกาะกับเนื้อหาของตัวเอง */
function Section({ icon: Icon, title, count, first, children }: {
  icon: typeof UserPlus; title: string; count?: number; first?: boolean; children: ReactNode;
}) {
  return (
    <section className={first ? "" : "mt-7 border-t border-border pt-6"}>
      <h2 className="mb-3.5 flex items-center gap-2 font-manrope text-sm font-semibold text-foreground">
        <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        {title}
        {count != null && count > 0 && (
          <span className="rounded-full bg-primary/12 px-2 py-0.5 text-2xs font-medium text-primary">เลือกแล้ว {count}</span>
        )}
      </h2>
      <div className="space-y-3.5">{children}</div>
    </section>
  );
}
