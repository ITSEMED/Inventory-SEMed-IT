"use client";

import { IMPACT_META, type PriorityLevel } from "@/lib/request-priority";
import { Fragment, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Site, TicketFieldType } from "@prisma/client";
import { AlertCircle, Loader2, Copy, Check, ImagePlus, X, Camera } from "lucide-react";
import { ServiceSuccessIcon } from "@/components/public/service-success-panel";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { RequiredProgress } from "@/components/public/required-progress";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { formatTrackToken } from "@/lib/track-token";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER, type DepartmentOption, type EmployeeOption } from "@/lib/public-form-options";

type FieldDTO = {
  key: string; label: string; type: TicketFieldType; placeholder: string | null;
  options: string[]; source: string | null; mapsTo: string | null; required: boolean;
};
interface ReportFormProps {
  departments: DepartmentOption[]; sites: Site[]; fields: FieldDTO[]; maxFiles: number;
  priorityLabels: Record<string, string>;
  /** ประโยค SLA ตอบรับที่คำนวณจาก stream นี้แล้วโดย page.tsx (ผู้รับผิดชอบ+เวลาต่อระดับความเร่งด่วน) —
   *  ต้องคำนวณที่ server เพราะ SLA ผูกกับ stream (นาที) ไม่ใช่ค่ากลางของ IT เสมอ (บั๊กเดิม) */
  slaNote: string;
  /** พิมพ์ค้นหา/เลือกชื่อผู้แจ้งจากทะเบียนพนักงาน แล้วดึงแผนกให้อัตโนมัติ (เหมือน procurement-request) —
   *  ยังพิมพ์ชื่อเองได้เสมอถ้าไม่เจอในลิสต์ (คนละกรณีกับฟอร์มขอเบิกที่บังคับเลือกจากลิสต์เท่านั้น เพราะ
   *  หน้านี้เปิดให้ใครก็แจ้งปัญหาได้ ไม่จำกัดแค่พนักงานในทะเบียน) */
  employees: EmployeeOption[];
  /** ประเภทคำร้องปลายทาง (RequestStream.code) — เลือกจาก ?stream= หรือ default "it_support" ที่หน้า page.tsx */
  streamCode: string;
  /** มีให้เลือกเองก็ต่อเมื่อมี stream active มากกว่า 1 (ตอนนี้ยังมีแค่ it_support) */
  streamOptions?: { code: string; name: string }[];
  /** เครื่องที่ผู้แจ้งสแกนสติ๊กเกอร์มา (จาก /pm/[token]) — ส่งรหัสสติ๊กเกอร์ไปกับคำร้อง ฝั่ง server หาเครื่องและแนบชื่อเอง */
  scannedDevice?: { token: string; label: string } | null;
}

const OTHER = "__OTHER__";
/** เก็บเฉพาะข้อความ (ไม่รวมรูป — File/blob URL คืนชีพจาก localStorage ไม่ได้) กันข้อมูลหายถ้าแท็บถูก
 *  ระบบปฏิบัติการ reclaim ระหว่างที่ผู้แจ้งออกไปทำอย่างอื่นกลางคัน (สถานการณ์จริงบนมือถือที่ใช้ร่วมกันในตึก) */
const DRAFT_KEY = "report-issue-draft-v1";

/** จัดฟิลด์เป็นกลุ่มตาม mapsTo — ฟอร์มยาวเรียงเดี่ยว 9 ฟิลด์อ่านยากว่าเหลืออีกเท่าไหร่
 *  mapsTo คือ vocabulary คงที่ (คอลัมน์ RepairRequest) แม้ admin จะสลับลำดับ/เปิดปิดฟิลด์ได้เองจาก /settings */
const SECTION_LABEL = { reporter: "ข้อมูลผู้แจ้ง", problem: "รายละเอียดปัญหา", other: "ข้อมูลเพิ่มเติม" } as const;
type SectionKey = keyof typeof SECTION_LABEL;
const REPORTER_FIELDS = new Set(["reporterName", "reporterSurname", "reporterPhone", "departmentId"]);
const PROBLEM_FIELDS = new Set(["problemTypes", "description", "incidentDate", "location", "priority"]);
function sectionOf(f: FieldDTO): SectionKey {
  if (REPORTER_FIELDS.has(f.mapsTo ?? "")) return "reporter";
  if (PROBLEM_FIELDS.has(f.mapsTo ?? "")) return "problem";
  return "other";
}

/** จำนวนรูปที่อัปโหลดพร้อมกันได้ — ดู uploadFiles() ว่าทำไมไม่ใช่ 1 และไม่ใช่ทั้งหมด */
const UPLOAD_CONCURRENCY = 3;

/** "วันที่เริ่มมีปัญหา" ย้อนหลังได้อย่างเดียว — เลือกวันอนาคตไม่ได้ */
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ReportForm({ departments, sites, fields, maxFiles, priorityLabels, slaNote, employees, streamCode, streamOptions, scannedDevice = null }: ReportFormProps) {
  const MAX_FILES = maxFiles;
  const router = useRouter();
  // เปลี่ยน stream → router.push ไป searchParams ใหม่ (ไม่ใช่ window.location.href) เพราะ:
  //  1. fields/SLA ผูกกับ stream ต่างกัน page.tsx (Server Component เดียวกัน) จะ fetch ใหม่ให้เองเมื่อ
  //     searchParams เปลี่ยน — ไม่ต้องรีโหลดทั้งเอกสารเพื่อ sync props เหมือนที่เข้าใจกันมาก่อน
  //  2. window.location.href เดิมเป็น hard navigation ชนกับ usePageExitGuard ที่ผูก beforeunload
  //     ไว้ (dirty=true ตลอดตอนกำลังกรอก) ทำให้เจอกล่อง native "Leave site?" ที่น่ากลัวของเบราว์เซอร์
  //     เอง (ไม่ใช่กล่องสวยของแอป) ทั้งที่แค่จะสลับประเภทคำร้อง — router.push เป็น client-side
  //     transition ไม่ trigger beforeunload เลย ผลพลอยได้: ข้อความ/รูปที่กรอกไว้ก่อนสลับไม่หายด้วย
  const [pendingStream, setPendingStream] = useState(streamCode);
  // ผู้แจ้งกดเอาออกได้ (สแกนผิดเครื่อง หรือจะแจ้งเรื่องอื่น) — เอาออกแล้วคำร้องไม่ผูกกับเครื่อง
  const [device, setDevice] = useState(scannedDevice);
  const [values, setValues] = useState<Record<string, string | string[]>>({});
  const [others, setOthers] = useState<Record<string, string>>({}); // ค่า "อื่นๆ" ต่อ field
  const [files, setFiles] = useState<{ path: string; sizeKB: number; preview: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [requestNo, setRequestNo] = useState<string | null>(null);
  const [trackToken, setTrackToken] = useState<string>("");
  const [copied, setCopied] = useState<"no" | "code" | null>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  // ย้ายโฟกัสไปหัวข้อ "ส่งคำร้องเรียบร้อยแล้ว" ตอนส่งสำเร็จ — ไม่งั้นผลลัพธ์ทั้งหมด (เลขคำร้อง+รหัสติดตาม)
  // อยู่นอกจุดโฟกัสปัจจุบัน (ปุ่ม "ส่งคำร้อง") ผู้ใช้ screen reader ไม่รู้ว่าเกิดอะไรขึ้นหลังกดส่ง
  useEffect(() => {
    if (requestNo) successHeadingRef.current?.focus();
  }, [requestNo]);

  // กู้ draft ตอน mount — ทำใน useEffect (ไม่ใช่ lazy initial state) เพื่อให้ render แรกตรงกับฝั่ง server เสมอ
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as { values?: typeof values; others?: typeof others };
      if (draft.values) setValues(draft.values);
      if (draft.others) setOthers(draft.others);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // เซฟ draft ทุกครั้งที่ข้อความเปลี่ยน (ไม่รวมรูป) — ล้างทิ้งถ้าฟอร์มว่างหรือส่งสำเร็จแล้ว
  useEffect(() => {
    if (requestNo) return;
    try {
      const hasContent = Object.values(values).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));
      if (hasContent) localStorage.setItem(DRAFT_KEY, JSON.stringify({ values, others }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* ignore */ }
  }, [values, others, requestNo]);

  // เตือนก่อนออกถ้ากรอก/แนบรูปไว้แล้วแต่ยังไม่ส่ง — ปุ่ม "กลับหน้าบริการ" ที่เพิ่งเพิ่มทำให้ออกจากหน้านี้ได้ง่ายขึ้น
  // จนเสี่ยงข้อมูลหายโดยไม่รู้ตัว ปิดเงื่อนไขทันทีที่ส่งสำเร็จ (มี trackToken) ไม่งั้นกดลิงก์ในการ์ดผลลัพธ์จะโดนถามซ้ำ
  const dirty = !trackToken && (files.length > 0 || Object.values(values).some((v) => (Array.isArray(v) ? v.length > 0 : !!v)));
  const guardDialog = usePageExitGuard(dirty);

  const getStr = (k: string) => (typeof values[k] === "string" ? (values[k] as string) : "");
  const getArr = (k: string) => (Array.isArray(values[k]) ? (values[k] as string[]) : []);
  const setStr = (k: string, v: string) => setValues((p) => ({ ...p, [k]: v }));
  const toggleArr = (k: string, v: string) => setValues((p) => { const cur = Array.isArray(p[k]) ? (p[k] as string[]) : []; return { ...p, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] }; });

  // เลือกชื่อจาก Combobox แล้วดึงแผนกอัตโนมัติ — เหมือน procurement-request/loan-request (ผู้ใช้ขอ
  // 2569-09-02) หา field แผนกจาก mapsTo แทน hardcode key เพราะ admin ตั้งชื่อ key เองได้จาก /settings
  const employeeNames = employees.map((e) => e.fullName);
  const departmentFieldKey = fields.find((f) => f.mapsTo === "departmentId")?.key;
  function pickReporterName(nameKey: string, v: string) {
    setStr(nameKey, v);
    if (!departmentFieldKey) return;
    const emp = employees.find((e) => e.fullName === v);
    const deptId = departmentIdForEmployee(emp, departments);
    if (deptId) setStr(departmentFieldKey, deptId);
  }

  function optionsFor(f: FieldDTO): { value: string; label: string; hint?: string }[] {
    if (f.source === "department") return departments.map((d) => ({ value: String(d.id), label: departmentLabel(d) }));
    if (f.source === "site") return [...sites.map((s) => ({ value: s.name, label: `${s.code} — ${s.name}` })), { value: OTHER, label: "อื่นๆ (ระบุสถานที่)" }];
    // ช่องนี้ถาม "ผลกระทบต่องานของผู้แจ้ง" ไม่ใช่ "ด่วนแค่ไหน" (docs/adr/0018) — ผู้แจ้งตอบคำถามแรกได้
    // ถูกเสมอเพราะเป็นข้อเท็จจริงของตัวเอง ส่วนคำถามหลังเขาไม่มีทางรู้ (ไม่เห็นคิวงานของทีม)
    // ป้าย priorityLabels ที่แอดมินตั้งเองยังใช้กับ *ผลลัพธ์* (badge ความสำคัญ) เหมือนเดิมทุกจุด
    return f.options.map((o) => ({
      value: o,
      label: f.mapsTo === "priority" ? (IMPACT_META[o as PriorityLevel]?.label ?? priorityLabels[o] ?? o) : o,
      hint: f.mapsTo === "priority" ? IMPACT_META[o as PriorityLevel]?.hint : undefined,
    }));
  }

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    for (const f of fields) {
      if (!f.required) continue;
      // ข้อความเจาะจงต่อฟิลด์ — เดิมทุกฟิลด์ขึ้น "กรุณากรอกข้อมูลนี้" เหมือนกันหมด ผู้แจ้งที่รีบส่งฟอร์มยาว
      // ต้องไล่อ่านทีละบรรทัดว่าอันไหนพลาด แทนที่จะรู้ทันทีจากข้อความว่าขาดอะไร
      if (f.type === "checkbox") { if (getArr(f.key).length === 0) next[f.key] = `กรุณาเลือก${f.label}อย่างน้อย 1 รายการ`; }
      else if (f.type === "select" || f.type === "radio") { if (getStr(f.key) === "" || (getStr(f.key) === OTHER && !others[f.key]?.trim())) next[f.key] = `กรุณาเลือก${f.label}`; }
      else if (getStr(f.key) === "") next[f.key] = `กรุณากรอก${f.label}`;
    }
    return next;
  }

  async function uploadFiles(list: FileList) {
    const room = MAX_FILES - files.length;
    if (room <= 0) return;
    const chosen = Array.from(list).filter((f) => f.type.startsWith("image/")).slice(0, room);
    if (chosen.length === 0) return;
    setUploading(true);
    // อัปโหลดทีละชุด ชุดละ 3 — คนแจ้งซ่อมถ่ายรูปจากมือถือบนไวไฟโรงพยาบาล
    // ทีละใบจะช้าเป็นผลรวมของทุกใบ ส่วนยิงพร้อมกันหมดจะแย่งแบนด์วิดท์กันเองจนพังทั้งชุด
    // แบ่งชุดยังคงลำดับรูปตามที่เลือก และให้ thumbnail ทยอยขึ้นระหว่างรอ
    const uploadOne = async (file: File) => {
      const preview = URL.createObjectURL(file); // thumbnail จริง (ฝั่ง client)
      try {
        const fd = new FormData(); fd.append("file", file); fd.append("streamCode", streamCode);
        const res = await fetch("/api/report-issue/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (res.ok && data.path) return { path: data.path as string, sizeKB: data.sizeKB as number, preview };
        URL.revokeObjectURL(preview); setSubmitError(data.error ?? "อัปโหลดรูปไม่สำเร็จ"); return null;
      } catch { URL.revokeObjectURL(preview); setSubmitError("อัปโหลดรูปไม่สำเร็จ"); return null; }
    };
    for (let i = 0; i < chosen.length; i += UPLOAD_CONCURRENCY) {
      const batch = await Promise.all(chosen.slice(i, i + UPLOAD_CONCURRENCY).map(uploadOne));
      const ok = batch.filter((x): x is NonNullable<typeof x> => x !== null);
      if (ok.length) setFiles((p) => [...p, ...ok]);
    }
    setUploading(false);
  }
  function removeFile(path: string) {
    setFiles((p) => { const t = p.find((x) => x.path === path); if (t) URL.revokeObjectURL(t.preview); return p.filter((x) => x.path !== path); });
  }
  function onDropFiles(e: React.DragEvent) { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files?.length) uploadFiles(e.dataTransfer.files); }
  function onPasteFiles(e: React.ClipboardEvent) { if (e.clipboardData.files?.length) { e.preventDefault(); uploadFiles(e.clipboardData.files); } }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = validate(); setErrors(v);
    // focus ด้วย ไม่ใช่แค่ scrollIntoView — บนมือถือการเลื่อนจออย่างเดียวไม่บอกว่า "ช่องไหนผิด"
    // และ screen reader ไม่ประกาศอะไรเลย (preventScroll กัน scroll ซ้อนกับ smooth scroll ด้านบน)
    if (Object.keys(v).length > 0) {
      focusFirstError(v, { summaryRef });
      return;
    }
    setLoading(true); setSubmitError("");

    // แยก core (mapsTo) กับ custom (→ extra)
    const core: Record<string, unknown> = {};
    const extra: Record<string, unknown> = {};
    for (const f of fields) {
      let val: unknown = f.type === "checkbox" ? getArr(f.key) : getStr(f.key);
      if (val === OTHER) val = others[f.key]?.trim() ?? "";
      if (f.mapsTo) core[f.mapsTo] = val;
      else extra[f.key] = { label: f.label, value: val };
    }

    try {
      const res = await fetch("/api/report-issue", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reporterName: String(core.reporterName ?? "").trim(),
          reporterSurname: String(core.reporterSurname ?? "").trim() || undefined,
          reporterPhone: String(core.reporterPhone ?? "").trim() || undefined,
          departmentId: core.departmentId ? Number(core.departmentId) : undefined,
          problemTypes: Array.isArray(core.problemTypes) ? core.problemTypes : [],
          description: String(core.description ?? "").trim(),
          incidentDate: core.incidentDate || undefined,
          location: String(core.location ?? "").trim(),
          priority: core.priority || "medium",
          extraData: Object.keys(extra).length ? extra : undefined,
          attachments: files.map((f) => f.path),
          website: honeypot,
          streamCode,
          assetToken: device?.token,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) { setSubmitError(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่"); setLoading(false); return; }
      setTrackToken(data.trackToken ?? "");
      setRequestNo(data.requestNo);
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    } catch { setSubmitError("ส่งข้อมูลไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่"); setLoading(false); }
  }

  async function copy(text: string, which: "no" | "code") {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopied(which); setTimeout(() => setCopied(null), 1500); } catch { /* ignore */ }
  }

  /** เดินสำรวจตึกรอบเดียวแล้วเจอของเสียหลายจุด — แจ้งซ้ำได้จากหน้าเดิมโดยไม่ต้องย้อนกลับ /service เอง */
  function resetForm() {
    setValues({}); setOthers({}); setFiles([]); setErrors({}); setSubmitError("");
    setRequestNo(null); setTrackToken(""); setDevice(null); // ปัญหาถัดไปมักเป็นคนละเครื่อง
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  }

  if (requestNo) {
    return (
      // role="status" + focus ที่หัวข้อ — ไม่งั้นการยืนยัน+รหัสติดตาม (ผลลัพธ์เดียวของทั้งฟอร์ม) เงียบสำหรับ screen reader
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-5 py-6 text-center">
        <ServiceSuccessIcon service="repair" />
        <div>
          <h2 ref={successHeadingRef} tabIndex={-1} className="font-manrope text-lg font-semibold text-foreground outline-none">ส่งคำร้องเรียบร้อยแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">ขอบคุณครับ ฝ่าย IT จะดำเนินการโดยเร็วที่สุด</p>
        </div>

        <div className="w-full max-w-sm space-y-2">
          {/* เลขคำร้อง — ไว้อ้างอิงเวลาคุยกับเจ้าหน้าที่ */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-4 py-2.5">
            <span className="text-sm text-muted-foreground">เลขที่คำร้อง</span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-sm font-semibold text-foreground">{requestNo}</span>
              <button type="button" onClick={() => copy(requestNo, "no")} aria-label="คัดลอกเลขที่คำร้อง" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">{copied === "no" ? <Check className="h-3.5 w-3.5 text-[hsl(var(--svc))]" /> : <Copy className="h-3.5 w-3.5" />}</button>
            </span>
          </div>

          {/* รหัสติดตาม — กุญแจสำหรับเปิดดูสถานะ */}
          {trackToken && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.06)] px-4 py-2.5 dark:shadow-[0_0_24px_-8px_hsl(var(--svc)/0.6)]">
              <span className="text-sm text-muted-foreground">รหัสติดตาม</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-base font-bold tracking-widest text-[hsl(var(--svc))]">{formatTrackToken(trackToken)}</span>
                <button type="button" onClick={() => copy(trackToken, "code")} aria-label="คัดลอกรหัสติดตาม" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">{copied === "code" ? <Check className="h-3.5 w-3.5 text-[hsl(var(--svc))]" /> : <Copy className="h-3.5 w-3.5" />}</button>
              </span>
            </div>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-warm/25 bg-warm/[0.08] px-4 py-3 text-left text-sm leading-relaxed text-warm">
          <Camera className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            <b>แคปหน้าจอเก็บรหัสติดตามไว้</b> ใช้เปิดดูสถานะได้ตลอดโดยไม่ต้องเข้าสู่ระบบ —
            ถ้าทำรหัสหาย แจ้งเลขคำร้อง <span className="font-mono">{requestNo}</span> กับฝ่าย IT ทางไลน์ได้
          </span>
        </div>

        {trackToken && (
          <a href={`/track/${trackToken}`} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-1.5 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.1)] px-4 py-2.5 text-sm font-medium text-[hsl(var(--svc))] transition-colors hover:bg-[hsl(var(--svc)/0.15)]">ติดตามสถานะคำร้อง</a>
        )}

        {/* เดินสำรวจตึกรอบเดียวแล้วเจอของเสียหลายจุด ต้องแจ้งซ้ำได้โดยไม่ต้องกลับไปหน้า /service เอง */}
        <button type="button" onClick={resetForm} className="mt-1 text-sm font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline">
          แจ้งปัญหาอื่นเพิ่ม →
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <input type="text" name="website" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      <RequiredProgress total={fields.filter((f) => f.required).length} missing={Object.keys(validate()).length} />
      <FormErrorSummary ref={summaryRef} errors={errors} />

      {device && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.06)] py-1.5 pl-4 pr-1.5">
          <p className="min-w-0 break-words text-sm text-foreground">
            <span className="block text-xs text-muted-foreground">แจ้งปัญหาของเครื่อง</span>
            <span className="font-medium">{device.label}</span>
          </p>
          <button type="button" onClick={() => setDevice(null)} aria-label={`ไม่ผูกคำร้องนี้กับเครื่อง ${device.label}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      {/* เลือกประเภทคำร้อง — โผล่เฉพาะตอนมี stream เปิดใช้งานมากกว่า 1 ตัว (ตอนนี้ยังมีแค่ it_support) */}
      {streamOptions && streamOptions.length > 1 && (
        <Field size="lg" id="f-stream" label="ประเภทคำร้อง" required>
          <Select id="f-stream" aria-label="ประเภทคำร้อง" value={pendingStream}
            onChange={(e) => { setPendingStream(e.target.value); router.push(`/report-issue?stream=${e.target.value}`); }}
            className={inputClass(false)}>
            {streamOptions.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </Select>
        </Field>
      )}

      {fields.map((f, i) => {
        const hasError = !!errors[f.key];
        const describedBy = hasError ? fieldErrorId(`f-${f.key}`) : undefined;
        // ขึ้นหัวข้อกลุ่มเฉพาะตอนเปลี่ยนกลุ่มจากฟิลด์ก่อนหน้า — แบ่งฟอร์มยาวให้เห็นว่าเหลืออีกกี่ช่วง
        const section = sectionOf(f);
        const showHeading = i === 0 || sectionOf(fields[i - 1]) !== section;
        return (
        <Fragment key={f.key}>
        {showHeading && (
          <h2 className={cn("text-xs font-semibold uppercase tracking-wider text-muted-foreground", i > 0 && "pt-2")}>
            {SECTION_LABEL[section]}
          </h2>
        )}
        <Field size="lg" id={`f-${f.key}`} label={f.label} required={f.required} error={errors[f.key]} group={f.type === "checkbox" || f.type === "radio"}>
          {f.type === "text" && f.mapsTo === "reporterName" ? (
            // พิมพ์ค้นหา/เลือกจากทะเบียนพนักงานได้ (เลือกแล้วดึงแผนกให้อัตโนมัติ) แต่ยังพิมพ์ชื่อเองได้เสมอ
            // ถ้าหาไม่เจอในลิสต์ — allowCreate เปิดไว้ ต่างจาก procurement-request ที่บังคับเลือกจากลิสต์
            <Combobox id={`f-${f.key}`} value={getStr(f.key)} onChange={(v) => pickReporterName(f.key, v)}
              options={employeeNames} placeholder={f.placeholder || "พิมพ์ค้นหา หรือเลือกชื่อ…"} openDirection="down" />
          ) : (f.type === "text" || f.type === "tel") && (
            <input id={`f-${f.key}`} type={f.type === "tel" ? "tel" : "text"} inputMode={f.type === "tel" ? "tel" : undefined}
              aria-invalid={hasError} aria-describedby={describedBy}
              value={getStr(f.key)} onChange={(e) => setStr(f.key, e.target.value)} placeholder={f.placeholder ?? ""} className={inputClass(hasError)} />
          )}
          {f.type === "date" && (
            <DatePicker
              id={`f-${f.key}`}
              value={getStr(f.key)}
              onChange={(v) => setStr(f.key, v)}
              max={todayISO()}
              placeholder={f.placeholder || "เลือกวันที่"}
              className={cn("h-auto py-3 text-base", hasError && "border-destructive/60")}
            />
          )}
          {f.type === "textarea" && (
            <textarea id={`f-${f.key}`} aria-invalid={hasError} aria-describedby={describedBy}
              value={getStr(f.key)} onChange={(e) => setStr(f.key, e.target.value)} placeholder={f.placeholder ?? ""} rows={4} className={inputClass(hasError)} />
          )}
          {f.type === "select" && (
            <>
              {/* aria-label ชัดเจนต่อฟิลด์ — ไม่งั้น Select ใช้ placeholder "— เลือก —" เป็นชื่อสำรอง
                  ซึ่งซ้ำกันทุกฟิลด์แบบ select ทำให้ screen reader แยกแผนกกับสถานที่ไม่ออก */}
              <Select id={`f-${f.key}`} aria-label={f.label} aria-invalid={hasError} value={getStr(f.key)} onChange={(e) => setStr(f.key, e.target.value)} className={inputClass(hasError)}>
                <option value="">{f.source === "department" ? DEPARTMENT_PLACEHOLDER : "— เลือก —"}</option>
                {optionsFor(f).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
              {getStr(f.key) === OTHER && (
                <input type="text" value={others[f.key] ?? ""} onChange={(e) => setOthers((p) => ({ ...p, [f.key]: e.target.value }))} placeholder="ระบุ…" className={cn(inputClass(hasError), "mt-2")} />
              )}
            </>
          )}
          {(f.type === "checkbox" || f.type === "radio") && (
            <>
              <div className={cn("grid grid-cols-1 gap-2", f.type === "radio" ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2")}>
                {optionsFor(f).map((o) => {
                  const on = f.type === "checkbox" ? getArr(f.key).includes(o.value) : getStr(f.key) === o.value;
                  return (
                    <label key={o.value} className={cn("flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-colors", on ? "border-[hsl(var(--svc)/0.4)] bg-[hsl(var(--svc)/0.1)] text-foreground" : "border-border bg-background/60 text-muted-foreground hover:bg-muted/40")}>
                      <input type={f.type} name={f.key} checked={on} onChange={() => (f.type === "checkbox" ? toggleArr(f.key, o.value) : setStr(f.key, o.value))} className="h-4 w-4 accent-[hsl(var(--svc))]" />
                      <span className="min-w-0">
                        {o.label}
                        {o.hint && <span className="block text-2xs text-muted-foreground">{o.hint}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
              {/* ระดับความเร่งด่วนไม่มีทางรู้ได้เองว่า "ปานกลาง" ต่างจาก "สูง" ยังไง — ใช้ SLA ตอบรับจริง
                  (ค่าเดียวกับที่ทีม IT ผูกพันไว้ใน /settings) แทนคำอธิบายที่แต่งขึ้นเอง จะได้ไม่โกหกผู้แจ้ง */}
              {f.mapsTo === "priority" && (
                <p className="mt-1.5 text-xs text-muted-foreground">{slaNote}</p>
              )}
            </>
          )}
        </Field>
        </Fragment>
        );
      })}

      {/* แนบรูป (ไม่บังคับ) — ลาก-วาง / วางจาก clipboard / คลิกเลือก */}
      <Field size="lg" id="f-attach" label={`แนบรูปหน้าจอ/รูปปัญหา (ไม่บังคับ · สูงสุด ${MAX_FILES} รูป)`}>
        <div
          onDragOver={(e) => { e.preventDefault(); if (files.length < MAX_FILES) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDropFiles}
          onPaste={onPasteFiles}
          id="f-attach"
          tabIndex={0}
          aria-label="แนบรูปภาพ — ถ่ายรูป เลือกไฟล์ ลากมาวาง หรือวางจากคลิปบอร์ด"
          className={cn(
            "rounded-2xl border border-dashed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]",
            dragOver ? "border-[hsl(var(--svc)/0.7)] bg-[hsl(var(--svc)/0.08)]" : "border-border hover:border-[hsl(var(--svc)/0.35)]"
          )}
        >
          {files.length === 0 ? (
            /* ยังไม่มีรูป — empty state เต็มกล่อง กดตรงไหนก็เลือกไฟล์ได้ */
            <label className={cn("flex cursor-pointer flex-col items-center justify-center gap-2 px-4 py-7 text-center", uploading && "pointer-events-none opacity-60")}>
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[hsl(var(--svc)/0.25)] bg-[hsl(var(--svc)/0.1)] text-[hsl(var(--svc))]">
                {uploading ? <Loader2 className="h-7 w-7 animate-spin" /> : <ImagePlus className="h-7 w-7" />}
              </span>
              <span className="text-sm font-medium text-foreground">{uploading ? "กำลังอัปโหลด…" : "เพิ่มรูปภาพ"}</span>
              <span className="text-sm text-muted-foreground"><span className="sm:hidden">แตะเพื่อถ่ายรูป หรือเลือกจากคลังรูปในเครื่อง</span><span className="hidden sm:inline">ลากรูปมาวาง · วางจากคลิปบอร์ด (Ctrl+V) · หรือคลิกเพื่อเลือกไฟล์</span></span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) uploadFiles(e.target.files); e.target.value = ""; }} />
            </label>
          ) : (
            <div className="p-3">
              <div className="flex flex-wrap gap-2.5">
                {files.map((f, i) => (
                  <div key={f.path} className="group relative h-24 w-24 overflow-hidden rounded-xl border border-[hsl(var(--svc)/0.25)] bg-[hsl(var(--svc)/0.05)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.preview} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-2xs tabular-nums text-white">{f.sizeKB}KB</span>
                    <button type="button" aria-label={`ลบรูปที่ ${i + 1}`} onClick={() => removeFile(f.path)} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background/90 text-muted-foreground shadow-sm backdrop-blur-sm transition-colors hover:border-destructive/50 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                {files.length < MAX_FILES && (
                  <label className={cn("flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-xs text-muted-foreground transition-colors hover:border-[hsl(var(--svc)/0.45)] hover:bg-[hsl(var(--svc)/0.06)] hover:text-[hsl(var(--svc))]", uploading && "pointer-events-none opacity-60")}>
                    {uploading ? <Loader2 className="h-7 w-7 animate-spin" /> : <ImagePlus className="h-7 w-7" />}
                    {uploading ? "กำลังอัป…" : "เพิ่มรูป"}
                    <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) uploadFiles(e.target.files); e.target.value = ""; }} />
                  </label>
                )}
              </div>
              <p className="mt-2.5 text-sm text-muted-foreground">
                {files.length}/{MAX_FILES} รูป<span className="hidden sm:inline"> · ลากมาวางหรือกด Ctrl+V เพื่อเพิ่ม</span>
              </p>
            </div>
          )}
        </div>
      </Field>

      {submitError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" /><p className="text-sm text-destructive">{submitError}</p>
        </div>
      )}

      <button type="submit" disabled={loading || uploading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--svc))] py-3.5 text-base font-semibold tracking-tight text-[hsl(var(--svc-ink))] transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}{loading ? "กำลังส่ง…" : "ส่งคำร้อง"}
      </button>
      {guardDialog}
    </form>
  );
}

/* input ขนาด ≥16px กัน iOS zoom + touch target ใหญ่ (mobile-first) */
function inputClass(hasError: boolean) {
  return cn(
    "w-full rounded-xl border bg-background/60 px-3.5 py-3 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-[hsl(var(--svc)/0.2)]",
    hasError ? "border-destructive/50 focus:border-destructive/60" : "border-border focus:border-[hsl(var(--svc)/0.4)]"
  );
}

/** id ของ error message ต่อฟิลด์ — ใช้ผูก aria-describedby จาก input/select เข้ากับข้อความ error จริง
 *  (เดิมมี <p> error ลอยอยู่โดยไม่มี id ผูกกับอะไรเลย screen reader จึงข้ามไปเงียบๆ) */
function fieldErrorId(id: string) {
  return `${id}-error`;
}
