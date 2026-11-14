"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, Copy, Pencil, Plus, Power, Search } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn } from "@/lib/utils";
import { setPmTemplateActive } from "@/lib/actions/pm-templates";
import { PM_CYCLE_LABEL, PM_DEVICE_TYPE_LABEL } from "@/lib/pm-types";
import {
  countTemplate, fingerprint, matchTemplateFilter, matchTemplateSearch, realItems, TEMPLATE_FILTERS,
  type TemplateFilter, type TemplateView,
} from "@/lib/pm/pm-checklists-view.pure";
import { dot, TemplateFingerprint, TemplateSheet } from "./pm-template-sheet";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-pm.css";
import "./nx-pm-checklists.css";

const typeLabel = (t: string) => PM_DEVICE_TYPE_LABEL[t as keyof typeof PM_DEVICE_TYPE_LABEL] ?? t;
const cycleLabel = (c: string) => PM_CYCLE_LABEL[c] ?? c;

/**
 * หน้ารายการแม่แบบ Checklist (ธีม nx) — แบบที่อนุมัติ: docs/mockups/pm-checklists-nx-minimal.html ("ตู้ใบตรวจ")
 * ซ้าย = แม่แบบจัดกลุ่มตามชนิดอุปกรณ์ · ขวา = ใบตรวจของแม่แบบที่เลือก (แบบที่ช่างจะเห็น)
 * การนับ/กรอง/แถบช่องมาจาก lib/pm/pm-checklists-view.pure.ts ทั้งหมด ที่นี่ไม่คิดเอง
 */
export function PmChecklistsNx({ templates, canCreate, canUpdate }: { templates: TemplateView[]; canCreate: boolean; canUpdate: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TemplateFilter>("all");
  const [picked, setPicked] = useState<number | null>(null);
  const docRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLElement | null>(null);

  const rows = useMemo(
    () => templates.filter((t) => matchTemplateFilter(t, filter) && matchTemplateSearch(t, typeLabel(t.deviceType), query)),
    [templates, filter, query],
  );
  const current = rows.find((t) => t.id === picked) ?? rows[0] ?? null;
  const totalItems = useMemo(() => templates.reduce((s, t) => s + realItems(t.items).length, 0), [templates]);
  const typeCount = useMemo(() => new Set(templates.map((t) => t.deviceType)).size, [templates]);

  function pick(id: number) {
    setPicked(id);
    // จอแคบ: ใบตรวจอยู่ใต้รายการ (คอลัมน์เดียว) — พาไปที่ใบตรวจหลังเลือก จอกว้างใบตรวจอยู่ข้าง ๆ ไม่ต้องเลื่อน
    requestAnimationFrame(() => {
      const doc = docRef.current, list = listRef.current;
      if (!doc || !list || doc.getBoundingClientRect().top < list.getBoundingClientRect().bottom) return;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      doc.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    });
  }

  async function toggle(t: TemplateView) {
    if (t.isActive) {
      const ok = await confirm({
        title: `ปิดใช้งานแม่แบบ ${t.code}?`,
        description: "ปิดแล้วเลือกแม่แบบนี้ตอนสร้าง PM ใหม่ไม่ได้ งาน PM ที่สร้างไปแล้วไม่กระทบ เปิดกลับมาได้ภายหลัง",
        confirmLabel: "ปิดใช้งาน",
        tone: "destructive",
      });
      if (!ok) return;
    }
    start(async () => {
      const r = await setPmTemplateActive(t.id, !t.isActive);
      if (r.success) {
        toast.success(t.isActive ? "ปิดใช้งานแม่แบบแล้ว" : "เปิดใช้งานแม่แบบแล้ว");
        router.refresh();
      } else toast.error(r.error ?? "ทำรายการไม่สำเร็จ");
    });
  }

  return (
    <div className="nxr nxrp nxpm nxcl">
      {dialog}
      <div className="nxr-wrap">
        <div className="nxrp-title">
          <div>
            <h1>แม่แบบ Checklist</h1>
            <p><b>{templates.length}</b> แม่แบบ · <b>{totalItems}</b> ข้อตรวจ · <b>{typeCount}</b> ชนิดอุปกรณ์</p>
          </div>
          <div className="nxcl-acts">
            <Link className="nxr-btn" href="/pm"><ChevronLeft aria-hidden="true" />แผน PM</Link>
            {canCreate && <Link className="nxr-btn pri" href="/pm/checklists/new"><Plus aria-hidden="true" />สร้างแม่แบบ</Link>}
          </div>
        </div>

        <div className="nxcl-tools">
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหารหัส ชื่อ หรือชนิดอุปกรณ์" aria-label="ค้นหาแม่แบบ" />
          </label>
          <div className="nxcl-filt" role="group" aria-label="กรองแม่แบบ">
            {TEMPLATE_FILTERS.map((f) => {
              const n = templates.filter((t) => matchTemplateFilter(t, f.key)).length;
              return (
                <button key={f.key} type="button" aria-pressed={filter === f.key} disabled={n === 0 && f.key !== "all"} onClick={() => setFilter(f.key)}>
                  {f.label}<b>{n}</b>
                </button>
              );
            })}
          </div>
        </div>

        <div className="nxcl-cols">
          <section ref={listRef} className="nxpm-panel nx-still" aria-label="รายการแม่แบบ">
            {rows.length === 0 ? (
              <div className="nxcl-none">
                <b>{templates.length ? "ไม่พบแม่แบบที่ตรงกับตัวกรอง" : "ยังไม่มีแม่แบบ"}</b>
                {templates.length ? "ลองค้นด้วยรหัส เช่น CL-PC หรือชื่อชนิดอุปกรณ์" : "สร้างแม่แบบแรกจากปุ่มด้านบน แล้วเลือกใช้ตอนสร้างงาน PM"}
              </div>
            ) : (
              <>
                {rows.map((t, ix) => {
                  const head = ix === 0 || rows[ix - 1].deviceType !== t.deviceType;
                  const fp = fingerprint(t.items);
                  return (
                    <div key={t.id} style={{ display: "contents" }}>
                      {head && <div className="nxcl-grp"><span>{typeLabel(t.deviceType)}</span></div>}
                      <button type="button" className={cn("nxcl-row", !t.isActive && "off")} aria-pressed={current?.id === t.id} onClick={() => pick(t.id)}>
                        <span className="nm">
                          <b>{t.name}</b>
                          <span><code translate="no">{t.code}</code> · {cycleLabel(t.cycle)} · v{t.version}{t.isActive ? "" : " · ปิดใช้งาน"}</span>
                        </span>
                        <span className="ct">{realItems(t.items).length} ข้อ</span>
                        <span className="fp"><TemplateFingerprint cells={fp.cells} label={fp.label} /></span>
                      </button>
                    </div>
                  );
                })}
                <div className="nxcl-lgd">
                  <span><span className="nxcl-fp"><i /></span>ช่างตอบเอง</span>
                  <span><span className="nxcl-fp"><i className="ag" /></span>Agent ตรวจให้</span>
                  <span><span className="nxcl-fp"><i className="num" /></span>วัดค่า มีเกณฑ์</span>
                  <span><span className="nxcl-fp"><i className="txt opt" /></span>ข้อความ ไม่บังคับ</span>
                </div>
              </>
            )}
          </section>

          {current && <TemplateDoc ref={docRef} t={current} canCreate={canCreate} canUpdate={canUpdate} pending={pending} onToggle={() => void toggle(current)} />}
        </div>
      </div>
    </div>
  );
}

function TemplateDoc({ t, canCreate, canUpdate, pending, onToggle, ref }: {
  t: TemplateView; canCreate: boolean; canUpdate: boolean; pending: boolean; onToggle: () => void; ref: React.Ref<HTMLElement>;
}) {
  const c = countTemplate(t.items);
  return (
    <article ref={ref} className="nx-card nxcl-doc nx-still" aria-label={`ใบตรวจของ ${t.name}`}>
      <header className="nxcl-dh">
        <div>
          <h2>{t.name}</h2>
          <div className="nxcl-tags">
            <span className="nxr-tag strong"><code translate="no">{t.code}</code></span>
            <span className="nxr-tag">{typeLabel(t.deviceType)}</span>
            <span className="nxr-tag">{cycleLabel(t.cycle)}</span>
            <span className="nxr-tag">เวอร์ชัน {t.version}</span>
            <span className="nxr-tag">{dot(t.isActive ? "--nx-ok" : "--nx-muted")}{t.isActive ? "เปิดใช้งาน" : "ปิดใช้งาน"}</span>
          </div>
          {t.description && <p>{t.description}</p>}
        </div>
        {(canUpdate || canCreate) && (
          <div className="nxcl-acts">
            {canUpdate && <Link className="nxr-btn" href={`/pm/checklists/${t.id}/edit`}><Pencil aria-hidden="true" />แก้ไข</Link>}
            {canCreate && <Link className="nxr-btn" href={`/pm/checklists/new?from=${t.id}`}><Copy aria-hidden="true" />ทำสำเนา</Link>}
            {canUpdate && (
              <button type="button" className={cn("nxr-btn", t.isActive && "dng")} disabled={pending} onClick={onToggle}>
                <Power aria-hidden="true" />{t.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}
              </button>
            )}
          </div>
        )}
      </header>
      <div className="nxcl-facts">
        <div><span>ข้อตรวจ</span><b>{c.items}<small>บังคับ {c.required}</small></b></div>
        <div><span>หัวข้อกลุ่ม</span><b>{c.sections || "—"}</b></div>
        <div><span>Agent ตรวจให้</span><b>{c.agent || "—"}{c.agent > 0 && <small>ข้อ</small>}</b></div>
        <div><span>งาน PM ที่ใช้อยู่</span><b>{t.usage}<small>งาน</small></b></div>
      </div>
      <TemplateSheet items={t.items} />
      <p className="nxcl-foot">แก้ไขแล้วแม่แบบจะเป็น <b>เวอร์ชัน {t.version + 1}</b> และมีผลกับงาน PM ที่สร้างหลังจากนั้นเท่านั้น งานที่สร้างไปแล้วใช้รายการเดิม</p>
    </article>
  );
}
