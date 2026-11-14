"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type MouseEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { BarChart3, ExternalLink, Presentation, Search } from "lucide-react";
import type { IdeaStatus, IdeaSystemTag } from "@prisma/client";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { formatDate, formatDateTime } from "@/lib/utils";
import { IDEA_STATUS_META, IDEA_STATUS_ORDER, IDEA_SYSTEM_TAG_LABEL, IDEA_TERMINAL_STATUSES } from "@/lib/idea/status";
import {
  IDEA_SORTS, SUPPORTER_HIGHLIGHT_THRESHOLD, ageLabel, filterIdeas, ideaMatchesQuery, isHotIdea, isVoteClosed, sortIdeas, supportersByDepartment,
  type IdeaSortKey, type IdeaView,
} from "@/lib/idea/idea-view.pure";
import { deleteIdea, promoteIdeaToProject, setIdeaStatus, toggleIdeaPublished } from "@/lib/actions/improvement-ideas";
import "@/styles/nx-theme.css";
import "./nx-ideas.css";

/**
 * กระดานพิจารณาไอเดีย /ideas — แบบ B "กล่องอ่าน" (docs/mockups/ideas-nx-minimal-b.html)
 * รายการซ้าย ใบที่เลือกขึ้นแผงขวา อ่านแล้วตัดสินได้ในหน้าเดียว · เนื้อหาแคบกว่า 860px เหลือช่องเดียว:
 * มี ?id= ใน URL = แสดงเฉพาะใบนั้น (แทนหน้า /ideas/[id] เดิม ซึ่งตอนนี้ส่งต่อมาที่นี่)
 * ตัวกรอง การเรียง หน้า และใบที่เปิด เก็บใน URL ทั้งหมด · ตรรกะกรอง/เรียงอยู่ที่ lib/idea/idea-view.pure.ts
 */

const PER_PAGE = 20;
const TONE: Record<IdeaStatus, string> = { new: "info", reviewing: "ok", parked: "warn", rejected: "crit", promoted: "text" };
const tone = (s: IdeaStatus) => ({ "--c": `var(--nx-${TONE[s]})` }) as CSSProperties;

type ActionKey = "review" | "back" | "promote" | "park" | "reject";
/** ปุ่ม "ทำอะไรต่อ" — ข้อความบรรทัดสองบอกผลของการกด · ตัวแรกของแต่ละสถานะคือขั้นถัดไป (ปุ่มสีทึบ) */
const ACTIONS: Record<ActionKey, [string, string]> = {
  review: ["เริ่มพิจารณา", 'ผู้เสนอจะเห็นสถานะ "กำลังพิจารณา" ที่หน้าติดตามของตัวเอง'],
  back: ["กลับมาพิจารณา", 'ย้ายกลับเป็น "กำลังพิจารณา" เมื่อมีโอกาสหรืองบประมาณแล้ว'],
  promote: ["ยกเป็นโครงการ", "สร้างโครงการชื่อเดียวกันในงบประมาณทันที (งบ 0 บาท เริ่มวันนี้ จบใน 90 วัน) ย้อนกลับไม่ได้"],
  park: ["พักไว้", "ควรทำ แต่ยังไม่มีโอกาสหรืองบ กลับมาพิจารณาได้เสมอ"],
  reject: ["ไม่ผ่าน", "ปิดเรื่อง ซ่อนจากหน้าคลังอัตโนมัติ ใส่เหตุผลให้ผู้เสนออ่านได้ (ไม่บังคับ)"],
};
const ACTIONS_BY_STATUS: Partial<Record<IdeaStatus, ActionKey[]>> = {
  new: ["review", "promote", "park", "reject"],
  reviewing: ["promote", "park", "reject"],
  parked: ["back", "promote", "reject"],
};

const isStatus = (v: string | null): v is IdeaStatus => !!v && (IDEA_STATUS_ORDER as string[]).includes(v);
const isTag = (v: string | null): v is IdeaSystemTag => !!v && v in IDEA_SYSTEM_TAG_LABEL;
const isSort = (v: string | null): v is IdeaSortKey => !!v && v in IDEA_SORTS;

type Result = { ok: boolean; error?: string };

export function NxIdeas({ ideas }: { ideas: IdeaView[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState(() => sp.get("q") ?? "");
  const { prompt, dialog: promptDialog } = usePrompt();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const splitRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const findRef = useRef<HTMLInputElement>(null);

  const statusF = isStatus(sp.get("st")) ? (sp.get("st") as IdeaStatus) : "all";
  const tagF = isTag(sp.get("tag")) ? (sp.get("tag") as IdeaSystemTag) : "";
  const pubRaw = sp.get("pub");
  const pubF = pubRaw === "y" || pubRaw === "n" ? pubRaw : "";
  const sortKey = isSort(sp.get("sort")) ? (sp.get("sort") as IdeaSortKey) : "pri";
  const pageParam = Math.max(0, (Number(sp.get("page")) || 1) - 1);
  const idParam = Number(sp.get("id"));

  /** เขียนสถานะของหน้าลง URL — Next เชื่อม history API กับ useSearchParams ให้เอง ไม่วิ่งไป server */
  function setParams(patch: Record<string, string>, push = false) {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    const qs = next.toString();
    window.history[push ? "pushState" : "replaceState"](null, "", qs ? `?${qs}` : window.location.pathname);
  }

  // ปุ่มลัด "/" ไปช่องค้นหา
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = document.activeElement;
      if (e.key !== "/" || (el && /INPUT|SELECT|TEXTAREA/.test(el.tagName)) || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      findRef.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const base = useMemo(() => ideas.filter((i) => ideaMatchesQuery(i, q)), [ideas, q]);
  const rows = useMemo(
    () => sortIdeas(filterIdeas(ideas, { q, status: statusF, tag: tagF, pub: pubF }), sortKey),
    [ideas, q, statusF, tagF, pubF, sortKey]
  );
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const page = Math.min(pageParam, pages - 1);
  const pageRows = rows.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);

  // ใบที่เปิดจาก URL แสดงเสมอแม้ไม่ตรงตัวกรอง · ไม่มี ?id= = ใบแรกของรายการ (จอกว้าง)
  const pinned = ideas.find((i) => i.id === idParam) ?? null;
  const current = pinned ?? pageRows[0] ?? null;

  function openIdea(e: MouseEvent, id: number) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    // จอแคบ (ช่องเดียว) การเปิดใบคือการเปลี่ยนหน้า จึง push ให้ปุ่มย้อนกลับของเบราว์เซอร์พากลับรายการ
    const single = splitRef.current ? getComputedStyle(splitRef.current).gridTemplateColumns.trim().split(/\s+/).length === 1 : false;
    setParams({ id: String(id) }, single);
    if (single) requestAnimationFrame(() => paneRef.current?.scrollIntoView({ block: "start" }));
  }

  function run(key: string, fn: () => Promise<Result>, okMessage: string, after?: () => void) {
    setBusy(key);
    start(async () => {
      const res = await fn();
      setBusy(null);
      if (!res.ok) { toast.error(res.error ?? "เกิดข้อผิดพลาด"); return; }
      toast.success(okMessage);
      after?.();
      router.refresh();
    });
  }

  function togglePublish(i: IdeaView) {
    run(`pub-${i.id}`, () => toggleIdeaPublished(i.id, !i.published), i.published ? "ซ่อนจากหน้าคลังสาธารณะแล้ว" : "เผยแพร่บนหน้าคลังสาธารณะแล้ว");
  }

  // ถามยืนยันให้เสร็จก่อน แล้วค่อยเปิด transition (ห้าม await confirm ใน startTransition — ดู use-confirm.tsx)
  async function act(i: IdeaView, key: ActionKey) {
    // ตรึงใบนี้ไว้ใน URL ก่อน — เปลี่ยนสถานะแล้วลำดับในรายการขยับ แผงขวาต้องไม่กระโดดไปใบอื่น
    setParams({ id: String(i.id) });
    const k = `${key}-${i.id}`;
    if (key === "review" || key === "back") return run(k, () => setIdeaStatus(i.id, "reviewing"), 'เปลี่ยนเป็น "กำลังพิจารณา" แล้ว');
    if (key === "park") return run(k, () => setIdeaStatus(i.id, "parked"), "พักไว้แล้ว กลับมาพิจารณาได้เสมอ");
    if (key === "promote") {
      const ok = await confirm({
        title: "ยกเป็นโครงการ?",
        description: `จะสร้างโครงการใหม่ชื่อ "${i.title}" ในงบประมาณทันที (งบ 0 บาท เริ่มวันนี้ จบใน 90 วัน แก้รายละเอียดต่อที่หน้าโครงการ) ไอเดียนี้จะเปลี่ยนเป็น "ยกเป็นโครงการแล้ว" และย้อนกลับไม่ได้`,
        confirmLabel: "ยืนยันยกเป็นโครงการ", tone: "default",
      });
      if (!ok) return;
      return run(k, () => promoteIdeaToProject(i.id), "สร้างโครงการแล้ว");
    }
    const reason = await prompt({
      title: "ไม่ผ่านไอเดียนี้",
      description: "ไอเดียจะปิดเรื่อง ถูกซ่อนจากหน้าคลังสาธารณะ และเปลี่ยนสถานะต่อไม่ได้",
      label: "เหตุผล (ไม่บังคับ — ผู้เสนอเห็นได้จากหน้าติดตาม)", placeholder: "เช่น ซ้ำกับของที่ทำอยู่แล้ว", confirmLabel: "ยืนยันไม่ผ่าน", optional: true,
    });
    if (reason == null) return;
    run(k, () => setIdeaStatus(i.id, "rejected", reason || null), "บันทึกผลแล้ว");
  }

  async function remove(i: IdeaView) {
    const ok = await confirm({
      title: "ลบไอเดียนี้?",
      description: `"${i.title}" จะถูกย้ายไปถังขยะ กู้คืนได้จากหน้าถังขยะ ใช้กับไอเดียที่ซ้ำหรือทดสอบระบบเท่านั้น`,
      confirmLabel: "ลบ", tone: "destructive",
    });
    if (!ok) return;
    run(`delete-${i.id}`, () => deleteIdea(i.id), "ย้ายไปถังขยะแล้ว", () => setParams({ id: "" }));
  }

  function clearFilters() {
    setQ("");
    setParams({ q: "", st: "", tag: "", pub: "", page: "" });
  }

  const publishSwitch = (i: IdeaView) => (
    <button type="button" className="nxid-sw" role="switch" aria-checked={i.published} disabled={pending} aria-busy={busy === `pub-${i.id}`}
      aria-label={`เผยแพร่ ${i.title} บนหน้าคลังสาธารณะ`} title={i.published ? "กดเพื่อซ่อนจากหน้าคลังสาธารณะ" : "กดเพื่อเผยแพร่บนหน้าคลังสาธารณะ"}
      onClick={() => togglePublish(i)}>
      <i />{i.published ? "เผยแพร่แล้ว" : "ซ่อนอยู่"}
    </button>
  );

  if (!ideas.length) {
    return (
      <div className="nxid nx-enter">
        <div className="nxid-box">
          <div className="nxid-empty">
            <b>ยังไม่มีไอเดียเสนอเข้ามา</b>
            พนักงานเสนอได้จากการ์ด &quot;เสนอไอเดียปรับปรุงพัฒนาระบบ&quot; ในหน้าบริการ IT<br />
            ใบที่เข้ามาใหม่จะขึ้นที่นี่ในสถานะ &quot;ใหม่&quot; และยังไม่เผยแพร่
            <div>
              <a className="nxid-btn" href="/improvement-ideas" target="_blank" rel="noreferrer">เปิดหน้าเสนอไอเดีย <ExternalLink aria-hidden="true" /></a>
              <a className="nxid-btn" href="/service" target="_blank" rel="noreferrer">เปิดหน้าบริการ IT <ExternalLink aria-hidden="true" /></a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const countOf = (s: IdeaStatus) => base.filter((i) => i.status === s).length;

  return (
    <div className={`nxid nx-enter${pinned ? " is-open" : ""}`}>
      <div className="nxid-top">
        <div className="nxid-tabs" role="group" aria-label="กรองตามสถานะ">
          <button type="button" className="nxid-tab" aria-pressed={statusF === "all"} onClick={() => setParams({ st: "", page: "" })}>ทั้งหมด <b>{base.length}</b></button>
          {IDEA_STATUS_ORDER.map((s) => (
            <button key={s} type="button" className="nxid-tab" style={tone(s)} aria-pressed={statusF === s}
              onClick={() => setParams({ st: statusF === s ? "" : s, page: "" })}>
              {IDEA_STATUS_META[s].label} <b>{countOf(s)}</b>
            </button>
          ))}
        </div>
        <div className="nxid-topacts">
          <Link className="nxid-btn" href="/reports/ideas">รายงาน <BarChart3 aria-hidden="true" /></Link>
          <Link className="nxid-btn" href="/reports/ideas/present?from=ideas">นำเสนอ <Presentation aria-hidden="true" /></Link>
          <a className="nxid-btn" href="/improvement-ideas" target="_blank" rel="noreferrer">หน้าคลังสาธารณะ <ExternalLink aria-hidden="true" /></a>
        </div>
      </div>

      <div className="nxid-split" ref={splitRef}>
        <div className="nxid-box nxid-lbox nx-still">
          <div className="nxid-ltools">
            <label className="nxid-find">
              <span className="nx-sr">ค้นหาไอเดีย</span>
              <Search aria-hidden="true" />
              <input ref={findRef} type="search" value={q} placeholder="ค้นหาเลขที่ หัวข้อ ผู้เสนอ แผนก" autoComplete="off"
                onChange={(e) => { setQ(e.target.value); setParams({ q: e.target.value.trim(), page: "" }); }} />
            </label>
            <div className="nxid-lrow">
              <Select className="nxid-sel" aria-label="เรียงตาม" value={sortKey} onChange={(e) => setParams({ sort: e.target.value === "pri" ? "" : e.target.value, page: "" })}>
                {(Object.keys(IDEA_SORTS) as IdeaSortKey[]).map((k) => <option key={k} value={k}>เรียง: {IDEA_SORTS[k]}</option>)}
              </Select>
              <Select className="nxid-sel" aria-label="ระบบ" value={tagF} onChange={(e) => setParams({ tag: e.target.value, page: "" })}>
                <option value="">ทุกระบบ</option>
                {(Object.keys(IDEA_SYSTEM_TAG_LABEL) as IdeaSystemTag[]).map((k) => <option key={k} value={k}>{IDEA_SYSTEM_TAG_LABEL[k]}</option>)}
              </Select>
              <Select className="nxid-sel" aria-label="การเผยแพร่" value={pubF} onChange={(e) => setParams({ pub: e.target.value, page: "" })}>
                <option value="">เผยแพร่และซ่อน</option>
                <option value="y">เผยแพร่แล้ว</option>
                <option value="n">ซ่อนอยู่</option>
              </Select>
            </div>
          </div>

          {rows.length ? (
            <>
              <div className="nxid-count">{rows.length} ใบ</div>
              <ul className="nxid-list">
                {pageRows.map((i) => {
                  const hot = isHotIdea(i);
                  return (
                    <li key={i.id} className="nxid-item" aria-current={i.id === current?.id ? "true" : undefined}>
                      {isVoteClosed(i) ? (
                        <div className="nxid-n shut" title="ยังไม่เผยแพร่ คนอื่นยังกดเจอปัญหาเดียวกันไม่ได้"><b>–</b>ยังไม่เปิดให้กด</div>
                      ) : (
                        <div className={`nxid-n${hot ? " hot" : ""}`} title={hot ? `เจอปัญหาเดียวกันตั้งแต่ ${SUPPORTER_HIGHLIGHT_THRESHOLD} คนขึ้นไป ควรพิจารณาก่อน` : undefined}>
                          <b>{i.supporters.length}</b>คนเจอ
                        </div>
                      )}
                      <a className="nxid-ttl" href={`/ideas?id=${i.id}`} onClick={(e) => openIdea(e, i.id)}>{i.title}</a>
                      <div className="nxid-meta">{[i.department, IDEA_SYSTEM_TAG_LABEL[i.systemTag], ageLabel(i.ageDays)].filter(Boolean).join(" · ")}</div>
                      <div className="nxid-irow">
                        <span className={`nxid-st ${i.status}`}>{IDEA_STATUS_META[i.status].label}</span>
                        {i.status === "rejected"
                          ? <span className="nxid-nil" title="ไอเดียที่ไม่ผ่าน เผยแพร่ไม่ได้">เผยแพร่ไม่ได้</span>
                          : publishSwitch(i)}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {rows.length > PER_PAGE && (
                <div className="nxid-pg">
                  <span>{page * PER_PAGE + 1}–{Math.min(rows.length, page * PER_PAGE + PER_PAGE)} จาก {rows.length}</span>
                  <div>
                    <button type="button" className="nxid-btn sm" disabled={page === 0} onClick={() => setParams({ page: page <= 1 ? "" : String(page) })}>ก่อนหน้า</button>
                    <button type="button" className="nxid-btn sm" disabled={page >= pages - 1} onClick={() => setParams({ page: String(page + 2) })}>ถัดไป</button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="nxid-empty line">
              <b>ไม่พบไอเดียที่ตรงกับตัวกรอง</b>
              ลองพิมพ์คำอื่น หรือล้างตัวกรอง
              <div><button type="button" className="nxid-btn sm" onClick={clearFilters}>ล้างตัวกรอง</button></div>
            </div>
          )}
        </div>

        <article className="nxid-box nxid-pane nx-still" ref={paneRef} aria-live="polite">
          {current ? renderPane(current) : (
            <div className="nxid-empty"><b>เลือกไอเดียจากรายการ</b>รายละเอียดและปุ่มตัดสินจะขึ้นที่นี่</div>
          )}
        </article>
      </div>

      {promptDialog}
      {confirmDialog}
    </div>
  );

  /** แผงอ่าน — ลำดับ: อ่าน → ตัดสิน → คนที่เจอปัญหาเดียวกัน → เผยแพร่ → ผู้เสนอ */
  function renderPane(i: IdeaView) {
    const terminal = IDEA_TERMINAL_STATUSES.includes(i.status);
    const depts = supportersByDepartment(i.supporters);
    const max = depts[0]?.count ?? 1;
    const actions = ACTIONS_BY_STATUS[i.status] ?? [];
    return (
      <>
        <a className="nxid-back" href="/ideas" onClick={(e) => { e.preventDefault(); setParams({ id: "" }); }}>← กลับรายการไอเดีย</a>
        <header className="nxid-dh">
          <div className="top">
            <span className="no">{i.ideaNo}</span>
            <span className={`nxid-st ${i.status}`}>{IDEA_STATUS_META[i.status].label}</span>
            {isHotIdea(i) && <span className="nxid-hot">ควรพิจารณาก่อน</span>}
          </div>
          <h1>{i.title}</h1>
          <p>เสนอโดย <b>{i.reporterName}</b>{i.department ? ` · ${i.department}` : ""} · ระบบ {IDEA_SYSTEM_TAG_LABEL[i.systemTag]} · {formatDate(i.createdAt)} ({ageLabel(i.ageDays)})</p>
        </header>

        <section style={{ borderTop: 0, paddingTop: 0 }}>
          <p className="nxid-desc">{i.description}</p>
          {(i.frequency || i.workaround) && (
            <dl className="nxid-qa">
              {i.frequency && <div><dt>เจอบ่อยแค่ไหน</dt><dd>{i.frequency}</dd></div>}
              {i.workaround && <div><dt>ตอนนี้ทำอย่างไรแทน</dt><dd>{i.workaround}</dd></div>}
            </dl>
          )}
        </section>

        <section>
          <h2>{terminal ? "ผลการพิจารณา" : "ทำอะไรต่อ"}</h2>
          {i.status === "promoted" ? (
            <div className="nxid-result" style={{ "--c": "var(--nx-ok)" } as CSSProperties}>
              <b>ยกเป็นโครงการแล้ว{i.decidedAt ? ` เมื่อ ${formatDate(i.decidedAt)}` : ""}</b>
              {i.projectId ? <>โครงการ: {i.projectName}<Link className="nxid-btn solid" href={`/budget/projects/${i.projectId}`}>เปิดโครงการ →</Link></> : "ไม่พบโครงการที่ผูกอยู่"}
            </div>
          ) : i.status === "rejected" ? (
            <div className="nxid-result" style={{ "--c": "var(--nx-crit)" } as CSSProperties}>
              <b>ไม่ผ่าน{i.decidedAt ? ` เมื่อ ${formatDate(i.decidedAt)}` : ""}</b>
              {i.rejectionReason ? `เหตุผลที่ผู้เสนอเห็น: ${i.rejectionReason}` : "ไม่ได้ระบุเหตุผล"}
            </div>
          ) : (
            <div className="nxid-acts">
              {actions.map((k, n) => (
                <button key={k} type="button" className={`nxid-act${n === 0 ? " solid" : ""}${k === "reject" ? " danger" : ""}`}
                  disabled={pending} aria-busy={busy === `${k}-${i.id}`} onClick={() => act(i, k)}>
                  <b>{ACTIONS[k][0]}</b><span>{ACTIONS[k][1]}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2>เจอปัญหาเดียวกัน</h2>
          {i.supporters.length ? (
            <>
              <div className="nxid-supg">
                <div className="nxid-supn"><b>{i.supporters.length}</b><span>คน จาก {depts.length} แผนก</span></div>
                <ul className="nxid-depts">
                  {depts.map((d) => (
                    <li key={d.department}><span>{d.department}</span><b>{d.count} คน</b><i style={{ "--p": `${Math.round((d.count / max) * 100)}%` } as CSSProperties} /></li>
                  ))}
                </ul>
              </div>
              <details className="nxid-names" key={i.id}>
                <summary>ดูรายชื่อทั้ง {i.supporters.length} คน</summary>
                <ul className="nxid-sups">
                  {i.supporters.map((s) => (
                    <li key={s.id}><span>{s.name}{s.department && <small>{s.department}</small>}</span><time dateTime={s.createdAt}>{formatDateTime(s.createdAt)}</time></li>
                  ))}
                </ul>
              </details>
            </>
          ) : (
            <p className="nxid-note">
              {i.published ? 'เผยแพร่อยู่ แต่ยังไม่มีใครกด "เจอปัญหาเดียวกัน"'
                : i.status === "rejected" ? "ไอเดียนี้ไม่ได้เผยแพร่ จึงไม่มีคนกด"
                : "ยังไม่เผยแพร่ คนอื่นจึงยังมองไม่เห็นและกดไม่ได้ เปิดเผยแพร่ด้านล่างเพื่อดูว่ามีคนเจอปัญหาเดียวกันกี่คน"}
            </p>
          )}
        </section>

        <section>
          <h2>หน้าคลังสาธารณะ</h2>
          <div className="nxid-set">
            <div>
              แสดงให้คนทั้งองค์กรเห็น
              <p className="nxid-note">
                {i.status === "rejected" ? "ไอเดียที่ไม่ผ่านไม่แสดงในหน้าคลัง ผู้เสนอยังเห็นผลที่หน้าติดตามของตัวเอง"
                  : 'แสดงชื่อแผนก ไม่แสดงชื่อผู้เสนอ · เผยแพร่แล้วคนอื่นกด "เจอปัญหาเดียวกัน" ได้'}
              </p>
            </div>
            {i.status === "rejected" ? <span className="nxid-nil">เผยแพร่ไม่ได้</span> : publishSwitch(i)}
          </div>
        </section>

        <section>
          <h2>ผู้เสนอ</h2>
          <dl className="nxid-kv">
            <div><dt>ชื่อ-นามสกุล</dt><dd>{i.reporterName}</dd></div>
            {i.department && <div><dt>แผนก</dt><dd>{i.department}</dd></div>}
            <div><dt>เสนอเมื่อ</dt><dd>{formatDate(i.createdAt)}</dd></div>
            {i.trackToken && <div><dt>รหัสติดตาม</dt><dd style={{ fontFamily: "var(--nx-mono)" }} translate="no">{i.trackToken}</dd></div>}
          </dl>
          <div className="nxid-links">
            {i.trackToken
              ? <a className="nxid-lnk" href={`/track-idea/${i.trackToken}`} target="_blank" rel="noreferrer">เปิดหน้าติดตามที่ผู้เสนอเห็น <ExternalLink size={16} aria-hidden="true" /></a>
              : <span />}
            <button type="button" className="nxid-text" disabled={pending} onClick={() => remove(i)}>ลบไอเดียนี้ (ซ้ำหรือทดสอบ)</button>
          </div>
        </section>
      </>
    );
  }
}
