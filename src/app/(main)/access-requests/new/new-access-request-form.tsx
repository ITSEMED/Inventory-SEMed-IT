"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { createAccessRequest, getEmployeeCurrentSystems, revealEmployeeNationalId } from "@/lib/actions/access-requests";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import { accessDocMetaForKind } from "@/lib/utils/access-request-doc-meta";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER, TITLE_PREFIXES, type DepartmentOption } from "@/lib/public-form-options";
import type { AccessApproverKind, AccessRequestKind, AccessSystemOption, AccessSystemOptionVariant, AccessStepMode } from "@prisma/client";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/access-requests/nx-access.css";

type EmployeeOption = { id: number; fullName: string; jobTitle: string | null; department: { id: number; name: string } | null };
type SystemOptionWithVariants = AccessSystemOption & { variants: AccessSystemOptionVariant[] };
type TemplateOption = { kind: AccessRequestKind; steps: { stepNo: number; label: string; mode: AccessStepMode; approverKind: AccessApproverKind; printedName: string | null }[] };

const KINDS: readonly AccessRequestKind[] = ["grant", "modify", "revoke"];
const KIND_WHEN: Record<AccessRequestKind, string> = {
  grant: "พนักงานที่ยังไม่เคยมีสิทธิ์ระบบใดเลย",
  modify: "คนที่มีสิทธิ์อยู่แล้ว ต้องการเพิ่มหรือลดระบบ",
  revoke: "พนักงานลาออกหรือย้ายออก ต้องปิดสิทธิ์ทั้งหมด",
};
/** รหัสฟอร์มไม่รวม revision (FM-IT-01) — ใช้เป็นป้ายบนตัวเลือกประเภท */
const formNoOf = (k: AccessRequestKind) => `FM-IT-${accessDocMetaForKind(k).formNo}`;

type Errors = Partial<Record<"employee" | "firstName" | "lastName" | "department" | "systems" | "reason", string>>;

/**
 * ฟอร์มสร้างคำขอสิทธิ์ (IT คีย์แทน) ในธีม nx — แบบแรกของ "ฟอร์มยาวหลายส่วน" ในธีมนี้:
 * หัวข้อ + คำอธิบายอยู่ซ้าย ช่องกรอกอยู่ขวา (.nxp-sec) · การ์ด "ใบที่จะสร้าง" ด้านข้างบอกเอกสารที่จะออก
 * สายอนุมัติที่ต้องผ่าน และถือปุ่มสร้าง · ข้อผิดพลาดอยู่ใต้ช่องที่ผิด (DESIGN.md §7)
 */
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
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState("");
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const errorCount = Object.values(errors).filter(Boolean).length;
  useEffect(() => { if (errorCount > 0 || serverError) summaryRef.current?.focus(); }, [errorCount, serverError]);
  const clear = (k: keyof Errors) => setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));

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
    setErrors((e) => ({ ...e, employee: undefined, firstName: undefined, lastName: undefined, department: deptId ? undefined : e.department }));
    if (!emp) return;
    // แก้ไข/ยกเลิกสิทธิ์ — ดึง "ระบบที่มีสิทธิ์อยู่ตอนนี้จริง" มาติ๊กให้ ไม่ต้องนั่งนึกเอง
    // ขอสิทธิ์ — เช็คแค่ว่ามีสิทธิ์อยู่แล้วหรือเปล่า เพื่อเตือนให้สลับไปใบแก้ไขสิทธิ์แทน
    getEmployeeCurrentSystems(emp.id).then((r) => {
      if (!r.ok) return;
      if (kind === "grant") setExistingAccessWarning(r.systemIds.length > 0);
      else setSystemIds(new Set(r.systemIds));
    });
    // เลขบัตรประชาชนที่เคยกรอกไว้ล่าสุด — เติมให้อัตโนมัติ (เงียบ ๆ ถ้าไม่มีสิทธิ์เปิดดู หรือยังไม่เคยมีเลขบันทึกไว้)
    revealEmployeeNationalId(emp.id).then((r) => {
      if (r.ok && r.value) setNationalId(r.value);
    });
  }

  /** ผู้ขอมีสิทธิ์อยู่แล้ว — สลับไปใบแก้ไขสิทธิ์โดยคงชื่อ/แผนกที่กรอกไว้ แล้วดึงระบบปัจจุบันมาติ๊กให้ทันที */
  function switchToModify() {
    setKind("modify");
    setExistingAccessWarning(false);
    setErrors({});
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
  const lockedToRegistry = kind === "modify";

  function toggleSystem(id: number) {
    setSystemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    clear("systems");
  }

  function validate(): Errors {
    const e: Errors = {};
    if (!firstName.trim()) e.firstName = "กรอกชื่อ";
    if (!lastName.trim()) e.lastName = "กรอกนามสกุล";
    if (!departmentId) e.department = "เลือกแผนก";
    if (kind === "modify" && !employeeId) e.employee = "ใบแก้ไขสิทธิ์ต้องเลือกพนักงานจากทะเบียน";
    if (systemIds.size === 0) {
      e.systems = kind === "modify" ? "เลือกอย่างน้อย 1 ระบบ ถ้าจะถอดสิทธิ์ทั้งหมดให้ใช้ใบยกเลิกสิทธิ์แทน" : "เลือกอย่างน้อย 1 ระบบ";
    } else {
      const missing = relevantSystems.find((s) => s.variants.length > 0 && systemIds.has(s.id) && !systemVariants[s.id]);
      if (missing) e.systems = `เลือกตัวเลือกย่อยของ "${missing.nameTh}"`;
    }
    if (kind === "modify" && !reason.trim()) e.reason = "กรอกวัตถุประสงค์ของการแก้ไขสิทธิ์";
    return e;
  }

  function submit() {
    setServerError("");
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) return;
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
      else setServerError(r.error ?? "สร้างคำขอไม่สำเร็จ ลองใหม่อีกครั้ง");
    });
  }

  const fullName = `${firstName} ${lastName}`.trim();
  const deptName = departments.find((d) => String(d.id) === departmentId);

  return (
    <div className="nxr nxp">
      <div className="nxr-wrap nx-enter nxr-detail">
        <div className="nxr-dhead">
          <Link href="/access-requests" className="nxr-link"><ArrowLeft aria-hidden="true" />กลับรายการคำขอ</Link>
        </div>
        <form className="nxp-form" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="nx-card nxp-secs">
            <section className="nxp-sec" aria-labelledby="nxp-s1">
              <header>
                <h2 id="nxp-s1">ประเภทคำขอ</h2>
                <p>เลือกตามว่าผู้ขอ<b>เคยมีสิทธิ์ระบบแล้วหรือยัง</b> แต่ละประเภทออกเอกสารและเดินสายอนุมัติต่างกัน</p>
              </header>
              <div className="nxp-body">
                <div className="nxp-kinds" role="radiogroup" aria-labelledby="nxp-s1">
                  {KINDS.map((k) => (
                    <button
                      key={k} type="button" role="radio" aria-checked={kind === k} className="nxp-kind"
                      onClick={() => { if (k !== kind) { setKind(k); setSystemIds(new Set()); setErrors({}); setExistingAccessWarning(false); } }}
                    >
                      <code>{formNoOf(k)}</code>
                      <b>{accessRequestKindLabel(k)}</b>
                      <span className="d">{KIND_WHEN[k]}</span>
                      <span className="r" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="nxp-sec" aria-labelledby="nxp-s2">
              <header>
                <h2 id="nxp-s2">ผู้ขอ</h2>
                <p>
                  {lockedToRegistry
                    ? <>ใบแก้ไขสิทธิ์ต้อง<b>เลือกจากทะเบียน</b>เท่านั้น เพราะเป็นการแก้สิทธิ์ที่มีอยู่แล้ว</>
                    : "เลือกจากทะเบียนถ้ามีชื่ออยู่แล้ว ระบบจะเติมตำแหน่งและแผนกให้ พนักงานใหม่พิมพ์ชื่อได้เลย"}
                </p>
              </header>
              <div className="nxp-body">
                <Field label="พนักงาน" required={lockedToRegistry} error={errors.employee}>
                  <Combobox
                    value={fullName}
                    onChange={pickEmployee}
                    options={employeeNames}
                    allowCreate={!lockedToRegistry}
                    placeholder={lockedToRegistry ? "เลือกจากทะเบียน" : "เลือกจากทะเบียน หรือพิมพ์ชื่อพนักงานใหม่"}
                    openDirection="down"
                  />
                </Field>
                {existingAccessWarning && (
                  <div className="nxp-warn" role="status">
                    <span><b>คนนี้มีสิทธิ์ระบบอยู่แล้ว</b> ใบขอสิทธิ์ใช้ได้เฉพาะคนที่ยังไม่เคยมีสิทธิ์ ควรใช้ใบแก้ไขสิทธิ์แทน</span>
                    <button type="button" className="nxr-btn nxp-btn44" onClick={switchToModify}>สลับไปใบแก้ไขสิทธิ์</button>
                  </div>
                )}
                <div className="nxp-g3">
                  <Field label="คำนำหน้า">
                    <Select value={titlePrefix} onChange={(e) => setTitlePrefix(e.target.value)} disabled={lockedToRegistry}>
                      {TITLE_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
                    </Select>
                  </Field>
                  <Field label="ชื่อ" required error={errors.firstName}>
                    <Input value={firstName} onChange={(e) => { setFirstName(e.target.value); clear("firstName"); }} readOnly={lockedToRegistry} autoComplete="off" />
                  </Field>
                  <Field label="นามสกุล" required error={errors.lastName}>
                    <Input value={lastName} onChange={(e) => { setLastName(e.target.value); clear("lastName"); }} readOnly={lockedToRegistry} autoComplete="off" />
                  </Field>
                </div>
                <div className="nxp-g2">
                  <Field label="ตำแหน่ง" hint="ไม่บังคับ">
                    <Combobox value={jobTitle} onChange={setJobTitle} options={positions} disabled={lockedToRegistry} placeholder="เลือกจากทะเบียน หรือพิมพ์ตำแหน่งใหม่" openDirection="down" />
                  </Field>
                  <Field label="แผนก" required error={errors.department}>
                    <Select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); clear("department"); }}>
                      <option value="">{DEPARTMENT_PLACEHOLDER}</option>
                      {departments.map((d) => <option key={d.id} value={String(d.id)}>{departmentLabel(d)}</option>)}
                    </Select>
                  </Field>
                </div>
                <div className="nxp-g2">
                  <Field label="เลขบัตรประจำตัวประชาชน" hint="ไม่บังคับ · เก็บแบบเข้ารหัส พิมพ์บนฟอร์มเฉพาะ 4 ตัวท้าย">
                    <Input
                      value={nationalId} onChange={(e) => setNationalId(e.target.value.replace(/[^0-9]/g, ""))}
                      inputMode="numeric" maxLength={13} placeholder="เลข 13 หลัก" autoComplete="off" spellCheck={false}
                    />
                  </Field>
                  {kind === "grant" && (
                    <Field label="ชื่อผู้ใช้งานที่ต้องการ" hint="ไม่บังคับ · ชื่อจริง.นามสกุล@semed.co.th">
                      <Input
                        value={requestedUsername} onChange={(e) => setRequestedUsername(e.target.value)}
                        placeholder="somchai.jaidee@semed.co.th" inputMode="email" autoComplete="off" spellCheck={false}
                      />
                    </Field>
                  )}
                </div>
              </div>
            </section>

            <section className="nxp-sec" aria-labelledby="nxp-s3">
              <header>
                <h2 id="nxp-s3">{kind === "revoke" ? "ระบบที่จะปิดสิทธิ์" : "ระบบที่ต้องการ"}</h2>
                <p>
                  {kind === "modify" ? <>ติ๊ก<b>รายการสุดท้ายที่ควรมีทั้งหมด</b> ไม่ใช่เฉพาะส่วนที่เปลี่ยน ระบบที่มีอยู่ตอนนี้ถูกติ๊กไว้ให้เมื่อเลือกพนักงาน</>
                    : kind === "revoke" ? "ระบบที่คนนี้มีสิทธิ์อยู่ถูกติ๊กไว้ให้เมื่อเลือกจากทะเบียน"
                    : "เลือกอย่างน้อย 1 ระบบ"}
                  {systemIds.size > 0 && <> · <b>เลือกแล้ว {systemIds.size}</b></>}
                </p>
              </header>
              <div className="nxp-body">
                {relevantSystems.length === 0 ? (
                  <p className="nx-note">ยังไม่มีระบบที่เปิดให้ขอสำหรับใบประเภทนี้ เพิ่มได้ที่ ตั้งค่า › สายอนุมัติสิทธิ์ › ระบบที่ขอได้</p>
                ) : (
                  <div className="nxp-opts" role="group" aria-labelledby="nxp-s3" aria-describedby={errors.systems ? "nxp-sys-err" : undefined}>
                    {relevantSystems.map((s) => {
                      const checked = systemIds.has(s.id);
                      return (
                        <div key={s.id} className={checked ? "nxp-opt on" : "nxp-opt"}>
                          <label>
                            <input type="checkbox" checked={checked} onChange={() => toggleSystem(s.id)} />
                            <span>{s.nameTh}</span>
                          </label>
                          {checked && s.variants.length > 0 && (
                            <div className="nxp-var">
                              <Select
                                aria-label={`ตัวเลือกย่อยของ ${s.nameTh}`} value={systemVariants[s.id] ?? ""}
                                onChange={(e) => { setSystemVariants((prev) => ({ ...prev, [s.id]: e.target.value })); clear("systems"); }}
                              >
                                <option value="">เลือกตัวเลือกย่อย</option>
                                {s.variants.map((v) => <option key={v.id} value={v.code}>{v.label}</option>)}
                              </Select>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {errors.systems && <p id="nxp-sys-err" role="alert" className="nxp-err">{errors.systems}</p>}
                {otherOption && systemIds.has(otherOption.id) && (
                  <Field label="ระบุระบบอื่น">
                    <Input value={otherText} onChange={(e) => setOtherText(e.target.value)} placeholder="เช่น ระบบบัญชี, กล้องวงจรปิด" />
                  </Field>
                )}
              </div>
            </section>

            <section className="nxp-sec" aria-labelledby="nxp-s4">
              <header>
                <h2 id="nxp-s4">{kind === "modify" ? "วัตถุประสงค์" : "เหตุผล"}</h2>
                <p>{kind === "modify" ? "จำเป็นต้องกรอก ข้อความนี้พิมพ์ลงในฟอร์ม FM-IT-09" : "ช่วยให้ผู้อนุมัติตัดสินใจได้เร็วขึ้น"}</p>
              </header>
              <div className="nxp-body">
                <Field
                  label={kind === "modify" ? "วัตถุประสงค์ของการแก้ไขสิทธิ์" : "เหตุผลหรือรายละเอียด"}
                  required={kind === "modify"} error={errors.reason} hint={kind === "modify" ? undefined : "ไม่บังคับ"}
                >
                  <Textarea value={reason} onChange={(e) => { setReason(e.target.value); clear("reason"); }} rows={3} />
                </Field>
              </div>
            </section>
          </div>

          {/* การ์ดสรุป: ตอบคำถามที่คนคีย์ใบต้องรู้ก่อนกดสร้าง — ใบนี้เป็นเอกสารอะไร และต้องผ่านใครบ้าง
              (สายอนุมัติมาจาก template จริงในฐานข้อมูล ไม่ได้พิมพ์ค้างไว้) */}
          <aside className="nx-card nxp-aside" aria-labelledby="nxp-as">
            <h2 id="nxp-as">ใบที่จะสร้าง</h2>
            <div className="nxp-doc"><b translate="no">{docMeta.formCode}</b><span>{accessRequestKindLabel(kind)}</span></div>
            <dl className="nxr-kv">
              <div><dt>ผู้ขอ</dt><dd>{fullName ? `${titlePrefix} ${fullName}` : <span className="nxp-none">ยังไม่ได้ระบุ</span>}</dd></div>
              <div><dt>แผนก</dt><dd>{deptName ? departmentLabel(deptName) : <span className="nxp-none">ยังไม่ได้เลือก</span>}</dd></div>
              <div><dt>ระบบ</dt><dd>{systemIds.size > 0 ? `${systemIds.size} ระบบ` : <span className="nxp-none">ยังไม่ได้เลือก</span>}</dd></div>
            </dl>
            <h2>สายอนุมัติ{chain.length > 0 ? ` ${chain.length} ขั้น` : ""}</h2>
            {chain.length === 0 ? (
              <p className="nxp-err">ยังไม่ได้ตั้งสายอนุมัติสำหรับใบประเภทนี้ สร้างใบไม่ได้จนกว่าจะตั้งที่ ตั้งค่า › สายอนุมัติสิทธิ์</p>
            ) : (
              <ol className="nxp-chain">
                {chain.map((s) => (
                  <li key={s.stepNo}>
                    <div>
                      {s.label}
                      <small>
                        {s.printedName ?? (s.approverKind === "department_head" ? "หัวหน้าแผนกของผู้ขอ" : s.approverKind === "capability" ? "ผู้มีสิทธิ์ในระบบ" : "ผู้อนุมัติที่กำหนดไว้")}
                        {s.mode === "sign_only" ? " · ลงนามรับทราบ" : ""}
                      </small>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {(errorCount > 0 || serverError) && (
              <p ref={summaryRef} role="alert" tabIndex={-1} className="nxp-err">
                {serverError || `ยังสร้างไม่ได้ มี ${errorCount} จุดที่ต้องแก้ ดูข้อความใต้ช่อง`}
              </p>
            )}
            <button type="submit" className="nxr-btn pri nxp-submit" disabled={pending}>{pending ? "กำลังสร้าง…" : "สร้างคำขอ"}</button>
            <p className="nx-note">เลขที่คำขอออกอัตโนมัติตอนกดสร้าง ใบจะเข้าสายอนุมัติขั้นที่ 1 ทันที</p>
          </aside>
        </form>
      </div>
    </div>
  );
}
