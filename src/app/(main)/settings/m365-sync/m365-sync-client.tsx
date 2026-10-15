"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Check, ChevronRight, Plus, RefreshCw, Trash2, Undo2, UserMinus } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/settings/nx-settings-forms.css";
import "@/components/settings/nx-settings-kpi.css";
import { runM365SyncNow, saveM365SkuMapping } from "@/lib/actions/m365";
import { bulkCreateEmployeesFromM365, bulkDeactivateVanishedEmployees, bulkDeleteVanishedEmployees, createEmployeeFromM365Unmatched, type BulkResult } from "@/lib/actions/masterdata";
import { M365BulkDialog, type BulkItem, type BulkKind } from "./m365-bulk-dialog";
import type { M365DashboardData } from "@/lib/m365-sync";
import type { M365PlanValue, SkuMapping } from "@/lib/m365-plan";
import { formatDateTime } from "@/lib/utils";

const PLAN_TH: Record<M365PlanValue, string> = { ignore: "ไม่นับ", basic: "Basic", standard: "Standard" };
const PLANS: M365PlanValue[] = ["ignore", "basic", "standard"];
type IssueKind = "unmatched" | "orphan" | "vanished";
const ISSUE: Record<IssueKind, { label: string; tone: "info" | "warn" | "bad"; hint: string }> = {
  unmatched: { label: "ไม่เจอคนในระบบ", tone: "info", hint: "อาจเป็นพนักงานที่ยังไม่ได้เพิ่ม หรืออีเมลในทะเบียนไม่ตรงกับที่ใช้จริง · ถ้าเป็นอีเมลกลางหรืออีเมลของระบบ ข้ามได้" },
  orphan: { label: "พ้นสภาพแล้วยังมี license", tone: "warn", hint: "ถอด license ที่ Microsoft 365 admin center เพื่อลดค่าใช้จ่ายรายเดือน" },
  vanished: { label: "บัญชีถูกลบจาก M365 แล้ว", tone: "bad", hint: "sync แล้วไม่พบบัญชีนี้ใน Microsoft 365 แต่พนักงานยังเปิดใช้งานอยู่ในทะเบียน" },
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
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkKind, setBulkKind] = useState<BulkKind | null>(null);
  const [bulking, startBulk] = useTransition();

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

  type Issue = { kind: IssueKind; key: string; name: string; mail: string; plan: string; employeeId?: number; assetCount?: number };
  const issues: Issue[] = [
    ...data.unmatched.map((u): Issue => ({ kind: "unmatched", key: `u:${u.mail}`, name: u.displayName || u.mail, mail: u.mail, plan: u.plan })),
    ...data.orphans.map((o): Issue => ({ kind: "orphan", key: `o:${o.employeeId}`, name: o.fullName, mail: "", plan: o.plan })),
    ...data.vanished.map((v): Issue => ({ kind: "vanished", key: `v:${v.employeeId}`, name: v.fullName, mail: v.m365Mail, plan: "", employeeId: v.employeeId, assetCount: v.assetCount })),
  ];
  const openCount = issues.filter((i) => !(i.kind === "unmatched" && createdMails.has(i.mail))).length;
  const countOf = (k: IssueKind) => issues.filter((i) => i.kind === k).length;
  const shown = issues.filter((i) => !filter || i.kind === filter);

  // ติ๊กเลือกได้เฉพาะ "ไม่เจอคนในระบบ" (ที่ยังไม่ได้สร้าง) กับ "บัญชีถูกลบ" · เลือกข้ามชนิดไม่ได้ — ติ๊กชนิดหนึ่งแล้วอีกชนิดถูกล้าง
  // เพื่อให้ปุ่มบนแถบล่างมีความหมายเดียวเสมอ
  const pickable = (i: Issue) => (i.kind === "unmatched" && !createdMails.has(i.mail)) || i.kind === "vanished";
  const selIssues = issues.filter((i) => selected.has(i.key) && pickable(i));
  const selKind = selIssues[0]?.kind ?? null;
  function togglePick(i: Issue, on: boolean) {
    setSelected((prev) => {
      const next = new Set([...prev].filter((k) => issues.find((x) => x.key === k)?.kind === i.kind));
      if (on) next.add(i.key); else next.delete(i.key);
      return next;
    });
  }
  const groupRows = shown.filter(pickable);
  const groupAllOn = groupRows.length > 0 && groupRows.every((i) => selected.has(i.key));
  function toggleGroup(on: boolean) {
    setSelected(on ? new Set(groupRows.map((i) => i.key)) : new Set());
  }
  const syncedLabel = data.lastSyncAt ? `sync ล่าสุด ${formatDateTime(data.lastSyncAt)}` : "ยังไม่เคย sync";
  const bulkItems: BulkItem[] = selIssues.map((i) => ({ key: i.key, name: i.name, mail: i.mail, assetCount: i.assetCount ?? 0 }));

  function reportBulk(r: BulkResult, doneMsg: string) {
    if (r.error) { toast.error(r.error); return; }
    if (r.done > 0) toast.success(`${doneMsg} ${r.done} คน`);
    if (r.failed.length > 0) {
      toast.error(`ไม่สำเร็จ ${r.failed.length} คน: ${r.failed.slice(0, 3).map((f) => `${f.name} (${f.error})`).join(" · ")}${r.failed.length > 3 ? " …" : ""}`, { duration: 12000 });
    }
  }
  function runBulk(resignDate: string) {
    const kind = bulkKind;
    if (!kind) return;
    const picked = selIssues;
    startBulk(async () => {
      if (kind === "create") {
        const r = await bulkCreateEmployeesFromM365(picked.map((i) => i.mail));
        reportBulk(r, "สร้างโปรไฟล์แล้ว");
        const bad = new Set(r.failed.map((f) => f.key));
        setCreatedMails((prev) => new Set([...prev, ...picked.map((i) => i.mail).filter((m) => !bad.has(m))]));
      } else {
        const ids = picked.map((i) => i.employeeId).filter((n): n is number => n != null);
        const r = kind === "off" ? await bulkDeactivateVanishedEmployees(ids, resignDate) : await bulkDeleteVanishedEmployees(ids);
        reportBulk(r, kind === "off" ? "ปิดใช้งานแล้ว" : "ลบลงถังขยะแล้ว");
      }
      setBulkKind(null);
      setSelected(new Set());
      router.refresh();
    });
  }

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
          ) : <>
            {(filter === "unmatched" || filter === "vanished") && groupRows.length > 0 && (
              <div className="nxbk-head">
                <label><input type="checkbox" checked={groupAllOn} onChange={(e) => toggleGroup(e.target.checked)} />เลือกทั้งหมด {th(groupRows.length)} รายการในหมวดนี้</label>
                <span>{filter === "unmatched" ? "ตรวจชื่อและอีเมลก่อนติ๊ก อีเมลกลางหรืออีเมลของระบบไม่ต้องสร้าง" : "ตรวจหลักฐานใต้ชื่อแต่ละคนก่อนติ๊ก"}</span>
              </div>
            )}
            {shown.map((x) => (
            <div key={x.key} className={`nxbk-iss${selected.has(x.key) && pickable(x) ? " sel" : ""}`}>
              {pickable(x)
                ? <label className="nxbk-pick"><input type="checkbox" checked={selected.has(x.key)} aria-label={`เลือก ${x.name}`} onChange={(e) => togglePick(x, e.target.checked)} /></label>
                : <span className="nxbk-pick off" aria-hidden="true" />}
              <Tag tone={ISSUE[x.kind].tone}>{ISSUE[x.kind].label}</Tag>
              <div className="nxdm-main">
                <b>{x.name}{x.plan && <span style={{ fontWeight: 400, color: "var(--nx-muted)" }}>{PLAN_TH[x.plan as M365PlanValue] ?? x.plan}</span>}</b>
                {x.kind === "vanished" ? (
                  <div className="nxbk-proof">
                    <span><b>ไม่พบ</b> <code>{x.mail}</code> ใน Microsoft 365</span>
                    <span>{syncedLabel}</span>
                    <span>{x.assetCount ? `ถืออุปกรณ์อยู่ ${th(x.assetCount)} ชิ้น` : "ไม่มีอุปกรณ์ในมือ"}</span>
                  </div>
                ) : (
                  <small>{x.mail && x.mail !== x.name && <><code>{x.mail}</code> · </>}{ISSUE[x.kind].hint}</small>
                )}
              </div>
              <div className="nxdm-acts">
                {x.kind === "unmatched" && (createdMails.has(x.mail)
                  ? <Tag tone="ok">สร้างโปรไฟล์แล้ว</Tag>
                  : <button type="button" className="nxr-btn" disabled={creating} onClick={() => createEmployee(x.mail)}><Plus aria-hidden="true" />{creating && creatingMail === x.mail ? "กำลังสร้าง…" : "สร้างโปรไฟล์พนักงาน"}</button>)}
                {x.kind === "vanished" && <Link className="nxr-btn" href="/settings?tab=emp">เปิดทะเบียนพนักงาน<ChevronRight aria-hidden="true" /></Link>}
              </div>
            </div>
            ))}
            {selIssues.length > 0 && (
              <div className="nxbk-bar" role="region" aria-label="ทำกับรายการที่เลือก">
                <div><b>เลือกไว้ {th(selIssues.length)} รายการ</b> <span>· {selKind === "unmatched" ? "สร้างโปรไฟล์พนักงานจากบัญชี M365" : "พนักงานที่บัญชี M365 ถูกลบแล้ว"}</span></div>
                <div className="nxdm-acts">
                  <button type="button" className="nxr-btn" onClick={() => setSelected(new Set())}>ล้างที่เลือก</button>
                  {selKind === "unmatched"
                    ? <button type="button" className="nxr-btn pri" onClick={() => setBulkKind("create")}><Plus aria-hidden="true" />สร้างโปรไฟล์ {th(selIssues.length)} คน</button>
                    : <>
                        <button type="button" className="nxr-btn" onClick={() => setBulkKind("off")}><UserMinus aria-hidden="true" />ปิดใช้งาน {th(selIssues.length)} คน</button>
                        <button type="button" className="nxr-btn dng" onClick={() => setBulkKind("del")}><Trash2 aria-hidden="true" />ลบลงถังขยะ {th(selIssues.length)} คน</button>
                      </>}
                </div>
              </div>
            )}
          </>}
        </section>
        {filter === "" && issues.some(pickable) && <p className="nxdm-note">กรองเป็น “ไม่เจอคนในระบบ” หรือ “บัญชีถูกลบจาก M365 แล้ว” เพื่อติ๊กทั้งหมวดในครั้งเดียว</p>}
      </div>
      {dialog}
      {bulkKind && <M365BulkDialog kind={bulkKind} items={bulkItems} syncedLabel={syncedLabel} busy={bulking} onClose={() => setBulkKind(null)} onConfirm={runBulk} />}
    </DataPage>
  );
}
