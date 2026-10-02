"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { Timer, Paperclip, Archive, Bell, Tags, Save, ShieldCheck, Layers } from "lucide-react";
import { saveTicketConfig } from "@/lib/actions/app-settings";
import { SLA_MAX_MINUTES, TICKET_DEFAULTS, type TicketConfig } from "@/lib/ticket-config";

type PriorityKey = "low" | "medium" | "high";
type StatusKey = "new" | "reviewing" | "waiting_parts" | "converted" | "closed";

const PRIORITY_ORDER: PriorityKey[] = ["high", "medium", "low"];
const STATUS_ORDER: StatusKey[] = ["new", "reviewing", "waiting_parts", "converted", "closed"];
const PRIORITY_HINT: Record<PriorityKey, string> = { high: "ด่วนสูง", medium: "ปานกลาง (ค่ากลาง)", low: "ไม่เร่ง" };

/** นาที → "X วัน Y ชม. Z นาที" อ่านง่าย (นาทีทำการ ไม่ใช่นาทีปฏิทิน) */
function humanMinutes(m: number): string {
  if (!Number.isFinite(m) || m <= 0) return "—";
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const min = m % 60;
  return [d ? `${d} วัน` : "", h ? `${h} ชม.` : "", min ? `${min} นาที` : ""].filter(Boolean).join(" ") || "0 นาที";
}

/**
 * ฟอร์มตั้งค่าระบบ Ticket — แยก 2 ส่วนเพื่อฝังเป็นแท็บของ /settings/service-desk (แต่ละส่วนมีปุ่มบันทึกของตัวเอง
 * และบันทึกเฉพาะ key ของส่วนนั้น): `sla` = SLA ค่ากลางเป็นนาที · `general` = ไฟล์แนบ/การเก็บข้อมูล/วงเงินอนุมัติ/Discord/ป้ายชื่อ
 */
export function TicketSystemClient({ config, section, centralUsedBy }: {
  config: TicketConfig; section: "sla" | "general";
  /** ชื่อประเภทคำร้องที่ยังสืบทอดค่ากลางอยู่ (ไม่ได้ตั้ง SLA ทับ) — ใช้บอกผู้ดูแลว่าค่ากลางมีผลกับใคร */
  centralUsedBy?: string[];
}) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  // เก็บทุกค่าเป็น string ในฟอร์ม (ตัวเลขค่อย parse ตอนแสดง/บันทึก)
  const [sla, setSla] = useState<Record<PriorityKey, string>>({
    high: String(config.slaResolveMinutes.high), medium: String(config.slaResolveMinutes.medium), low: String(config.slaResolveMinutes.low),
  });
  const [slaResponse, setSlaResponse] = useState<Record<PriorityKey, string>>({
    high: String(config.slaRespondMinutes.high), medium: String(config.slaRespondMinutes.medium), low: String(config.slaRespondMinutes.low),
  });
  const [slaDefault, setSlaDefault] = useState(String(config.slaDefaultMinutes));
  const [maxFiles, setMaxFiles] = useState(String(config.maxFiles));
  const [retentionDays, setRetentionDays] = useState(String(config.retentionDays));
  const [discordEnabled, setDiscordEnabled] = useState(config.discordEnabled);
  const [repairApprovalThreshold, setRepairApprovalThreshold] = useState(String(config.repairApprovalThreshold));
  const [prioLabels, setPrioLabels] = useState<Record<PriorityKey, string>>({ ...config.priorityLabels });
  const [statusLabels, setStatusLabels] = useState<Record<StatusKey, string>>({ ...config.statusLabels });

  function reset() {
    if (section === "sla") {
    setSla({ high: String(TICKET_DEFAULTS.slaResolveMinutes.high), medium: String(TICKET_DEFAULTS.slaResolveMinutes.medium), low: String(TICKET_DEFAULTS.slaResolveMinutes.low) });
    setSlaResponse({ high: String(TICKET_DEFAULTS.slaRespondMinutes.high), medium: String(TICKET_DEFAULTS.slaRespondMinutes.medium), low: String(TICKET_DEFAULTS.slaRespondMinutes.low) });
    setSlaDefault(String(TICKET_DEFAULTS.slaDefaultMinutes));
    } else {
    setMaxFiles(String(TICKET_DEFAULTS.maxFiles));
    setRetentionDays(String(TICKET_DEFAULTS.retentionDays));
    setDiscordEnabled(TICKET_DEFAULTS.discordEnabled);
    setRepairApprovalThreshold(String(TICKET_DEFAULTS.repairApprovalThreshold));
    setPrioLabels({ ...TICKET_DEFAULTS.priorityLabels });
    setStatusLabels({ ...TICKET_DEFAULTS.statusLabels });
    }
    toast.info("คืนค่าเริ่มต้นแล้ว — อย่าลืมกดบันทึก");
  }

  /** SLA ต้องเป็นจำนวนเต็ม 1…เพดาน — เดิมค่าว่าง/0 ถูกปัดเงียบ ๆ ตอนอ่านกลับ ผู้ใช้เห็น "บันทึกแล้ว" แต่ได้ค่าอื่น */
  function validateSla(): Record<string, string> {
    const e: Record<string, string> = {};
    const check = (key: string, raw: string) => {
      const n = Number(raw);
      if (raw.trim() === "" || !Number.isInteger(n) || n < 1 || n > SLA_MAX_MINUTES) e[key] = `กรอกจำนวนเต็ม 1–${SLA_MAX_MINUTES.toLocaleString("th-TH")} นาที`;
    };
    for (const k of PRIORITY_ORDER) { check(`respond_${k}`, slaResponse[k]); check(`resolve_${k}`, sla[k]); }
    check("default", slaDefault);
    return e;
  }

  function save() {
    if (section === "sla") {
      const e = validateSla();
      setErrors(e);
      if (Object.keys(e).length > 0) { toast.error("ยังมีช่อง SLA ที่กรอกไม่ถูกต้อง"); return; }
    }
    const values: Record<string, string> = section === "sla"
      ? {
        ticket_sla_resolve_high_min: sla.high, ticket_sla_resolve_medium_min: sla.medium, ticket_sla_resolve_low_min: sla.low,
        ticket_sla_respond_high_min: slaResponse.high, ticket_sla_respond_medium_min: slaResponse.medium, ticket_sla_respond_low_min: slaResponse.low,
        ticket_sla_default_min: slaDefault,
      }
      : {
        ticket_max_files: maxFiles,
        ticket_retention_days: retentionDays,
        ticket_discord_enabled: discordEnabled ? "1" : "0",
        repair_approval_threshold: repairApprovalThreshold,
        ...Object.fromEntries(PRIORITY_ORDER.map((k) => [`ticket_prio_label_${k}`, prioLabels[k]])),
        ...Object.fromEntries(STATUS_ORDER.map((k) => [`ticket_status_label_${k}`, statusLabels[k]])),
      };
    start(async () => {
      const r = await saveTicketConfig(values);
      if (r.ok) toast.success("บันทึกการตั้งค่าแล้ว");
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-4">
      {/* ---------- SLA ---------- */}
      {section === "sla" && (
      <Section icon={<Timer className="h-4 w-4" />} title="SLA — เวลาที่ต้องดำเนินการ"
        desc="นับจากเวลาที่ผู้แจ้งส่งคำร้อง ถ้าเกินกำหนดจะขึ้นธง “เกินกำหนด” บนบอร์ดคำร้อง">
        {/* คนตั้งค่าเจอ SLA อยู่ 2 หน้า (ที่นี่ + /settings/service-desk) แล้วงงว่าต้องตั้งตรงไหนกันแน่ —
            บอกความสัมพันธ์ตรงๆ ในหน้าแรกที่เจอ (เดิมอธิบายไว้แค่ฝั่ง request-streams หน้าเดียว) */}
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-2 text-xs text-muted-foreground">
          <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
          <p>
            ค่าตรงนี้คือ <b>ค่ากลาง</b> — ใช้กับประเภทคำร้องที่ไม่ได้ตั้ง SLA เฉพาะทับไว้{" "}
            {centralUsedBy == null ? null : centralUsedBy.length > 0
              ? <>ตอนนี้มีผลกับ: <b>{centralUsedBy.join(", ")}</b></>
              : <b>ตอนนี้ทุกประเภทตั้งค่าเฉพาะทับไว้แล้ว ค่ากลางจึงยังไม่มีผลกับประเภทใด</b>}
            {" "}· ตั้ง SLA แยกรายประเภทได้ที่{" "}
            <Link href="/settings/service-desk?tab=streams" className="font-medium text-primary underline-offset-2 hover:underline">
              แท็บ “ประเภทคำร้อง”
            </Link>{" "}
            (ดูผลรวมจริงในตารางท้ายแท็บนี้)
          </p>
        </div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">กำหนดตอบรับ (First Response) — นับถึงตอนเปลี่ยนสถานะออกจาก “ใหม่” ครั้งแรก</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {PRIORITY_ORDER.map((k) => (
            <Field key={k} label={prioLabels[k]} hint={`= ${humanMinutes(parseInt(slaResponse[k], 10))}`} error={errors[`respond_${k}`]}>
              <div className="flex items-center gap-2">
                <Input type="number" min={1} inputMode="numeric" value={slaResponse[k]} onChange={(e) => setSlaResponse((p) => ({ ...p, [k]: e.target.value }))} className="w-24" />
                <span className="text-sm text-muted-foreground">นาที</span>
              </div>
            </Field>
          ))}
        </div>
        <p className="mb-1.5 mt-4 text-xs font-medium text-muted-foreground">กำหนดแก้ไขเสร็จ (Resolve)</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {PRIORITY_ORDER.map((k) => (
            <Field key={k} label={prioLabels[k]} hint={`= ${humanMinutes(parseInt(sla[k], 10))}`} error={errors[`resolve_${k}`]}>
              <div className="flex items-center gap-2">
                <Input type="number" min={1} inputMode="numeric" value={sla[k]} onChange={(e) => setSla((p) => ({ ...p, [k]: e.target.value }))} className="w-24" />
                <span className="text-sm text-muted-foreground">นาที</span>
              </div>
            </Field>
          ))}
        </div>
        <Field label="ค่าเริ่มต้น (เมื่อไม่ระบุความเร่งด่วน)" hint={`= ${humanMinutes(parseInt(slaDefault, 10))}`} error={errors.default} className="mt-3 max-w-xs">
          <div className="flex items-center gap-2">
            <Input type="number" min={1} inputMode="numeric" value={slaDefault} onChange={(e) => setSlaDefault(e.target.value)} className="w-24" />
            <span className="text-sm text-muted-foreground">นาที</span>
          </div>
        </Field>
      </Section>
      )}

      {section === "general" && (<>
      {/* ---------- ไฟล์แนบ + retention ---------- */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Section icon={<Paperclip className="h-4 w-4" />} title="ไฟล์แนบ" desc="จำนวนรูปสูงสุดที่ผู้แจ้งแนบได้ต่อ 1 คำร้อง">
          <Field label="จำนวนไฟล์สูงสุด" hint="1–10 ไฟล์" className="max-w-[10rem]">
            <Input type="number" min={1} max={10} inputMode="numeric" value={maxFiles} onChange={(e) => setMaxFiles(e.target.value)} />
          </Field>
        </Section>
        <Section icon={<Archive className="h-4 w-4" />} title="การเก็บข้อมูล" desc="งานที่ปิด/แปลงใบซ่อมแล้ว จะแสดงบนบอร์ดย้อนหลังกี่วัน (ข้อมูลไม่ถูกลบ แค่ไม่ดึงมาแสดง)">
          <Field label="แสดงงานที่ปิดแล้วย้อนหลัง" hint="7–3650 วัน" className="max-w-[10rem]">
            <div className="flex items-center gap-2">
              <Input type="number" min={7} max={3650} inputMode="numeric" value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} />
              <span className="text-sm text-muted-foreground">วัน</span>
            </div>
          </Field>
        </Section>
      </div>

      {/* ---------- อนุมัติค่าซ่อม ---------- */}
      <Section icon={<ShieldCheck className="h-4 w-4" />} title="การอนุมัติค่าซ่อม" desc="ใบซ่อม/เคลม/ช่างเข้าซ่อม ที่ค่าใช้จ่ายเกินวงเงินนี้ จะปิดงานไม่ได้จนกว่าผู้มีสิทธิ์จะกดอนุมัติ (ทำงานระหว่างซ่อมได้ตามปกติ ไม่ถูกบล็อก)">
        <Field label="วงเงินอนุมัติ" hint="0 = ต้องอนุมัติทุกใบ" className="max-w-[12rem]">
          <div className="flex items-center gap-2">
            <Input type="number" min={0} inputMode="numeric" value={repairApprovalThreshold} onChange={(e) => setRepairApprovalThreshold(e.target.value)} />
            <span className="text-sm text-muted-foreground">บาท</span>
          </div>
        </Field>
      </Section>

      {/* ---------- แจ้งเตือน ---------- */}
      <Section icon={<Bell className="h-4 w-4" />} title="การแจ้งเตือน" desc="ส่งข้อความเข้า Discord ทุกครั้งที่มีคำร้องใหม่เข้ามา">
        <button type="button" role="switch" aria-checked={discordEnabled} onClick={() => setDiscordEnabled((v) => !v)}
          className={cn("flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            discordEnabled ? "border-primary/40 bg-primary/10 text-foreground" : "border-border text-muted-foreground")}>
          <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", discordEnabled ? "bg-primary" : "bg-muted-foreground/30")}>
            <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-background transition-all", discordEnabled ? "left-[1.125rem]" : "left-0.5")} />
          </span>
          แจ้งเตือน Discord เมื่อมีคำร้องใหม่ · {discordEnabled ? "เปิด" : "ปิด"}
        </button>
      </Section>

      {/* ---------- ป้ายชื่อ ---------- */}
      <Section icon={<Tags className="h-4 w-4" />} title="ป้ายชื่อ ความเร่งด่วน & สถานะ" desc="ข้อความที่แสดงบนบอร์ด/แบดจ์/ตัวเลือก (สีจะยังคงเดิมตามระบบดีไซน์)">
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">ความเร่งด่วน</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {PRIORITY_ORDER.map((k) => (
            <Field key={k} label={PRIORITY_HINT[k]}>
              <Input value={prioLabels[k]} onChange={(e) => setPrioLabels((p) => ({ ...p, [k]: e.target.value }))} />
            </Field>
          ))}
        </div>
        <p className="mb-1.5 mt-4 text-xs font-medium text-muted-foreground">สถานะคำร้อง</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STATUS_ORDER.map((k) => (
            <Field key={k} label={TICKET_DEFAULTS.statusLabels[k]}>
              <Input value={statusLabels[k]} onChange={(e) => setStatusLabels((p) => ({ ...p, [k]: e.target.value }))} />
            </Field>
          ))}
        </div>
      </Section>
      </>)}

      {/* ---------- action bar ---------- */}
      {/* ไม่ sticky: หน้านี้มีหลายส่วนที่บันทึกแยกกัน (เวลาทำการ/วันหยุด/ประเภทคำร้อง) แถบลอยจะดูเหมือนบันทึกทั้งหน้า */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={reset} disabled={pending}>คืนค่าเริ่มต้น</Button>
        <Button variant="primary" size="sm" className="gap-1.5" loading={pending} onClick={save}><Save className="h-4 w-4" /> {section === "sla" ? "บันทึก SLA" : "บันทึกการตั้งค่าทั่วไป"}</Button>
      </div>
    </div>
  );
}

function Section({ icon, title, desc, children }: { icon: React.ReactNode; title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">{icon}</span>
        <div className="min-w-0">
          <p className="font-manrope text-sm font-semibold text-foreground">{title}</p>
          {desc && <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>}
        </div>
      </div>
      {children}
    </Card>
  );
}
