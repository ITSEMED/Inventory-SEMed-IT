"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Check, ChevronRight, Plus, RefreshCw, Undo2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/settings/nx-settings-forms.css";
import "@/components/settings/nx-settings-kpi.css";
import { runM365SyncNow, saveM365SkuMapping } from "@/lib/actions/m365";
import { createEmployeeFromM365Unmatched } from "@/lib/actions/masterdata";
import type { M365DashboardData } from "@/lib/m365-sync";
import type { M365PlanValue, SkuMapping } from "@/lib/m365-plan";
import { formatDateTime } from "@/lib/utils";

const PLAN_TH: Record<M365PlanValue, string> = { ignore: "ไม่นับ", basic: "Basic", standard: "Standard" };
const PLANS: M365PlanValue[] = ["ignore", "basic", "standard"];
type IssueKind = "unmatched" | "orphan" | "vanished";
const ISSUE: Record<IssueKind, { label: string; tone: "info" | "warn" | "bad"; hint: string }> = {
  unmatched: { label: "ไม่เจอคนในระบบ", tone: "info", hint: "อาจเป็นพนักงานที่ยังไม่ได้เพิ่ม หรืออีเมลในทะเบียนไม่ตรงกับที่ใช้จริง · ถ้าเป็นอีเมลกลางหรืออีเมลของระบบ ข้ามได้" },
  orphan: { label: "พ้นสภาพแล้วยังมี license", tone: "warn", hint: "ถอด license ที่ Microsoft 365 admin center เพื่อลดค่าใช้จ่ายรายเดือน" },
  vanished: { label: "บัญชีถูกลบ แต่ยังใช้งานอยู่ในระบบ", tone: "bad", hint: "บัญชีหายจาก Microsoft 365 แล้ว ไปปิดใช้งานพนักงานคนนี้ที่ทะเบียนพนักงาน" },
};
const th = (n: number) => n.toLocaleString("th-TH");
const head = { title: "เชื่อม Microsoft 365", sub: "ที่นั่งที่จ่ายเงินอยู่มีใครใช้ และมีอะไรต้องจัดการ" };
const employeesLink = <Link className="nxr-btn" href="/settings?tab=emp">ทะเบียนพนักงาน<ChevronRight aria-hidden="true" /></Link>;

/**
 * เชื่อม Microsoft 365 (แบบ A "ใบเช็กที่นั่ง", ธีม nx): ป้ายสรุป (sync · ที่นั่ง Basic/Standard · เรื่องที่ต้องจัดการ)
 * → ตารางจับคู่ license (ปุ่มเลือก 3 ทาง บันทึกครั้งเดียว) → เรื่องที่ต้องจัดการรวมรายการเดียว กรองตามชนิด
 * จับคู่ได้ license เดียวต่อแพ็กเกจ (assignM365License หยิบตัวแรกที่จับคู่ไว้ — server ปฏิเสธถ้าซ้ำ หน้าจอย้ายตัวเดิมเป็น "ไม่นับ" ให้ทันที)
 */
export function M365SyncClient({ data }: { data: M365DashboardData }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [syncing, startSync] = useTransition();
  const [saving, startSave] = useTransition();
  const [creating, startCreate] = useTransition();
  const [savedMapping, setSavedMapping] = useState<SkuMapping>(data.mapping);
  const [mapping, setMapping] = useState<SkuMapping>(data.mapping);
  const [creatingMail, setCreatingMail] = useState<string | null>(null);
  const [createdMails, setCreatedMails] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<"" | IssueKind>("");

  if (!data.configured) {
    return (
      <DataPage className="nxcfg nxks" title={head.title} sub={head.sub} actions={employeesLink}>
        <section className="nx-card nx-still nxdm-card">
          <div className="nxdm-empty"><b>ยังไม่ได้ตั้งค่าการเชื่อมต่อ</b>ต้องตั้งค่า AZURE_TENANT_ID, AZURE_CLIENT_ID และ AZURE_CLIENT_SECRET บนเซิร์ฟเวอร์ก่อน หน้านี้จึงจะดึงข้อมูลจาก Microsoft 365 ได้</div>
        </section>
      </DataPage>
    );
  }

  const planOf = (skuId: string): M365PlanValue => mapping[skuId] ?? "ignore";
  const savedPlanOf = (skuId: string): M365PlanValue => savedMapping[skuId] ?? "ignore";
  const dirtyCount = data.skus.filter((s) => planOf(s.skuId) !== savedPlanOf(s.skuId)).length;
  const mapped = data.skus.some((s) => planOf(s.skuId) !== "ignore");

  function choose(skuId: string, plan: M365PlanValue) {
    setMapping((m) => {
      const next = { ...m, [skuId]: plan };
      // เลือกได้ license เดียวต่อแพ็กเกจ — ตัวที่เคยถือแพ็กเกจนี้กลับไปเป็น "ไม่นับ"
      if (plan !== "ignore") for (const s of data.skus) if (s.skuId !== skuId && (next[s.skuId] ?? "ignore") === plan) next[s.skuId] = "ignore";
      return next;
    });
  }
  const doSync = () => startSync(async () => {
    const r = await runM365SyncNow();
    if (r.ok) { toast.success(`sync แล้ว อัปเดต ${r.updated ?? 0} คน`); router.refresh(); } else toast.error(r.error ?? "sync ไม่สำเร็จ");
  });
  const saveMapping = () => startSave(async () => {
    const r = await saveM365SkuMapping(mapping);
    if (r.ok) { setSavedMapping(mapping); toast.success("บันทึกการจับคู่ license แล้ว"); router.refresh(); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
  });
  // ถามก่อน — กดครั้งเดียวสร้างแถวพนักงานจริงในทะเบียน (อีเมลกลาง/อีเมลระบบไม่ควรกลายเป็นพนักงาน)
  async function createEmployee(mail: string) {
    const ok = await confirm({ title: "สร้างโปรไฟล์พนักงานจากบัญชีนี้?", description: `จะเพิ่ม ${mail} เข้าทะเบียนพนักงาน พร้อมรหัสพนักงานใหม่ ถ้าเป็นอีเมลกลางหรืออีเมลของระบบ ไม่ต้องสร้าง`, confirmLabel: "สร้างโปรไฟล์" });
    if (!ok) return;
    setCreatingMail(mail);
    startCreate(async () => {
      const r = await createEmployeeFromM365Unmatched(mail);
      setCreatingMail(null);
      if (!r.ok) { toast.error(r.error ?? "สร้างโปรไฟล์ไม่สำเร็จ"); return; }
      toast.success("สร้างโปรไฟล์พนักงานแล้ว แก้แผนกและตำแหน่งเพิ่มได้ที่ทะเบียนพนักงาน");
      setCreatedMails((prev) => new Set(prev).add(mail));
      router.refresh();
    });
  }

  type Issue = { kind: IssueKind; key: string; name: string; mail: string; plan: string };
  const issues: Issue[] = [
    ...data.unmatched.map((u): Issue => ({ kind: "unmatched", key: `u:${u.mail}`, name: u.displayName || u.mail, mail: u.mail, plan: u.plan })),
    ...data.orphans.map((o): Issue => ({ kind: "orphan", key: `o:${o.employeeId}`, name: o.fullName, mail: "", plan: o.plan })),
    ...data.vanished.map((v): Issue => ({ kind: "vanished", key: `v:${v.employeeId}`, name: v.fullName, mail: v.m365Mail, plan: "" })),
  ];
  const openCount = issues.filter((i) => !(i.kind === "unmatched" && createdMails.has(i.mail))).length;
  const countOf = (k: IssueKind) => issues.filter((i) => i.kind === k).length;
  const shown = issues.filter((i) => !filter || i.kind === filter);

  const seatTile = (plan: "basic" | "standard") => {
    // ที่นั่งคิดจากการจับคู่ที่ "บันทึกไว้" — ตรงกับที่ระบบใช้จริง ไม่ขยับตามร่างที่ยังไม่บันทึก
    const list = data.skus.filter((s) => savedPlanOf(s.skuId) === plan);
    const used = list.reduce((a, s) => a + s.consumed, 0), total = list.reduce((a, s) => a + s.enabled, 0);
    return (
      <section className="nx-card nx-still nxdm-tile">
        <h3>ที่นั่ง {PLAN_TH[plan]}</h3>
        {list.length === 0 ? <><strong className="md">ยังไม่ได้จับคู่</strong><small>เลือก license ที่นับเป็น {PLAN_TH[plan]} ด้านล่าง</small></> : (
          <>
            <strong>{th(used)}<span>จาก {th(total)}</span></strong>
            <div className={`nxdm-meter${total > 0 && used >= total ? " warn" : ""}`}><i style={{ ["--p" as string]: `${total > 0 ? Math.min(100, (used / total) * 100) : 0}%` }} /></div>
            <small>{total > 0 && used >= total ? "ใช้ครบแล้ว เพิ่มคนใหม่ต้องซื้อที่นั่งเพิ่ม" : `เหลือ ${th(Math.max(0, total - used))} ที่นั่ง`}</small>
          </>
        )}
      </section>
    );
  };

  return (
    <DataPage className="nxcfg nxks" title={head.title} sub={head.sub} actions={employeesLink}>
      {data.syncError && <div className="nxdm-box bad"><b>ดึงข้อมูลจาก Microsoft 365 ไม่สำเร็จ</b><span>{data.syncError} · ตัวเลขด้านล่างเป็นข้อมูลจากการ sync ครั้งล่าสุด</span></div>}
      {!data.mappingConfigured && !mapped && <div className="nxdm-box warn"><b>ยังไม่ได้จับคู่ license เลย</b><span>ระบบจะยังไม่เขียนแพ็กเกจ M365 ของพนักงาน จนกว่าจะจับคู่อย่างน้อย 1 รายการเป็น Basic หรือ Standard</span></div>}

      <div className="nxdm-tiles" style={{ ["--n" as string]: 4 }}>
        <section className="nx-card nx-still nxdm-tile">
          <h3>sync ล่าสุด</h3>
          <strong className="md">{syncing ? "กำลัง sync…" : data.lastSyncAt ? formatDateTime(data.lastSyncAt) : "ยังไม่เคย sync"}</strong>
          <small>ระบบ sync เองเมื่อข้อมูลเก่าเกิน 24 ชม.</small>
          <button type="button" className="nxr-btn" disabled={syncing} onClick={doSync}><RefreshCw aria-hidden="true" />Sync ตอนนี้</button>
        </section>
        {seatTile("basic")}
        {seatTile("standard")}
        <section className="nx-card nx-still nxdm-tile">
          <h3>เรื่องที่ต้องจัดการ</h3>
          <strong>{th(openCount)}<span>เรื่อง</span></strong>
          <small>{openCount === 0 ? "ทุกบัญชีที่มี license จับคู่กับพนักงานได้ครบ" : (Object.keys(ISSUE) as IssueKind[]).filter((k) => countOf(k) > 0).map((k) => `${th(countOf(k))} ${ISSUE[k].label}`).join(" · ")}</small>
        </section>
      </div>

      <div className="nxdm-sec">
        <h2>
          <span>จับคู่ license กับแพ็กเกจในระบบ{data.skus.length > 0 ? ` · ${data.skus.length} รายการ` : ""}</span>
          {data.skus.length > 0 && (
            <span className="nxdm-acts">
              <button type="button" className="nxr-btn" disabled={saving || dirtyCount === 0} onClick={() => setMapping(savedMapping)}><Undo2 aria-hidden="true" />เลิกทำ</button>
              <button type="button" className="nxr-btn" disabled={saving || dirtyCount === 0} onClick={saveMapping}><Check aria-hidden="true" />{saving ? "กำลังบันทึก…" : `บันทึกการจับคู่${dirtyCount ? ` (${dirtyCount})` : ""}`}</button>
            </span>
          )}
        </h2>
        <section className="nx-card nx-still nxdm-card">
          {data.skuError ? <div className="nxdm-empty"><b>ดึงรายการ license ไม่สำเร็จ</b>{data.skuError}</div>
            : data.skus.length === 0 ? <div className="nxdm-empty"><b>ไม่พบ license ใน tenant นี้</b>ตรวจสิทธิ์ของแอปที่ใช้เชื่อมต่อ แล้วกด “Sync ตอนนี้”</div>
            : data.skus.map((s) => (
              <div key={s.skuId} className="nxks-sku">
                <b>{s.skuPartNumber}</b>
                <div className="nxks-use">
                  <span>ใช้ไป {th(s.consumed)} จาก {th(s.enabled)}</span>
                  <div className="nxdm-bar"><i style={{ ["--p" as string]: `${s.enabled > 0 ? Math.min(100, (s.consumed / s.enabled) * 100) : 0}%` }} /></div>
                </div>
                <div className="nx-seg" role="group" aria-label={`แพ็กเกจของ ${s.skuPartNumber}`}>
                  {PLANS.map((p) => <button key={p} type="button" aria-pressed={planOf(s.skuId) === p} onClick={() => choose(s.skuId, p)}>{PLAN_TH[p]}</button>)}
                </div>
              </div>
            ))}
        </section>
        <p className="nxdm-note">จับคู่ได้ license เดียวต่อแพ็กเกจ เลือกตัวใหม่แล้วตัวเดิมกลับเป็น “ไม่นับ” · license ที่ตั้งเป็น “ไม่นับ” ไม่ถูกนำมาคิดที่นั่ง และไม่เขียนแพ็กเกจให้พนักงาน</p>
      </div>

      <div className="nxdm-sec">
        <h2><span>เรื่องที่ต้องจัดการ</span></h2>
        <div className="nxdm-sum" role="group" aria-label="กรองเรื่อง">
          <button type="button" className="nxdm-chip" aria-pressed={filter === ""} onClick={() => setFilter("")}><b>{th(issues.length)}</b>ทั้งหมด</button>
          {(Object.keys(ISSUE) as IssueKind[]).map((k) => (
            <button key={k} type="button" className="nxdm-chip" aria-pressed={filter === k} onClick={() => setFilter(filter === k ? "" : k)}><b>{th(countOf(k))}</b>{ISSUE[k].label}</button>
          ))}
        </div>
        <section className="nx-card nx-still nxdm-card">
          {shown.length === 0 ? (
            <div className="nxdm-empty"><b>{filter ? "ไม่มีเรื่องในหมวดนี้" : "ไม่มีเรื่องที่ต้องจัดการ"}</b>{filter ? "กด “ทั้งหมด” เพื่อดูทุกเรื่อง" : "ทุกบัญชีที่มี license จับคู่กับพนักงานในระบบได้ครบ"}</div>
          ) : shown.map((x) => (
            <div key={x.key} className="nxks-iss">
              <Tag tone={ISSUE[x.kind].tone}>{ISSUE[x.kind].label}</Tag>
              <div className="nxdm-main">
                <b>{x.name}{x.plan && <span style={{ fontWeight: 400, color: "var(--nx-muted)" }}>{PLAN_TH[x.plan as M365PlanValue] ?? x.plan}</span>}</b>
                <small>{x.mail && x.mail !== x.name && <><code>{x.mail}</code> · </>}{ISSUE[x.kind].hint}</small>
              </div>
              <div className="nxdm-acts">
                {x.kind === "unmatched" && (createdMails.has(x.mail)
                  ? <Tag tone="ok">สร้างโปรไฟล์แล้ว</Tag>
                  : <button type="button" className="nxr-btn" disabled={creating} onClick={() => createEmployee(x.mail)}><Plus aria-hidden="true" />{creating && creatingMail === x.mail ? "กำลังสร้าง…" : "สร้างโปรไฟล์พนักงาน"}</button>)}
                {x.kind === "vanished" && <Link className="nxr-btn" href="/settings?tab=emp">เปิดทะเบียนพนักงาน<ChevronRight aria-hidden="true" /></Link>}
              </div>
            </div>
          ))}
        </section>
      </div>
      {dialog}
    </DataPage>
  );
}
