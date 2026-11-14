"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, FileSpreadsheet, Plus, Printer, Search } from "lucide-react";
import { RegisterFormDialog } from "@/app/(main)/software/register/register-form-dialog";
import { printSoftwareRegister } from "@/app/(main)/software/register/register-print";
import type { RegisterLicenseOption, RegisterRow } from "@/app/(main)/software/register/register-types";
import { REGISTER_STATUS_LABEL, type DerivedRegisterStatus } from "@/lib/utils/software-register-status";
import {
  departmentsText, filterRegister, isFiltered, kindCounts, lacksProof, matchesFollow, platformsOf, sortRegister, splitRegistrationNo, termText, yearCounts,
  EMPTY_REGISTER_FILTER, REGISTER_CATEGORY_LABEL, REGISTER_FOLLOWS,
  type RegisterFilter, type RegisterFollow, type RegisterItem, type RegisterKind, type RegisterPlatform, type RegisterSort,
} from "@/lib/software/register-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-software.css";
import "./nx-software-register.css";

/** แถวของทะเบียน — ข้อมูลเต็มของรายการ (ใช้พิมพ์/ส่งออก) + สถานะและวันคงเหลือที่คิดฝั่ง server ตามเวลาไทย */
export type RegisterListRow = RegisterRow & RegisterItem;

const PAGE_SIZE = 20;
const vars = (v: Record<string, string | number>) => v as CSSProperties;
const STATUS_TONE: Record<DerivedRegisterStatus, string> = {
  active: "var(--nx-ok)", nearExpiry: "var(--nx-warn)", pendingRenewal: "var(--nxr-violet)", expired: "var(--nx-crit)", cancelled: "var(--nx-muted)",
};
const FOLLOW_TONE: Record<RegisterFollow, string> = {
  all: "var(--nx-muted)", expired: "var(--nx-crit)", nearExpiry: "var(--nx-warn)", pendingRenewal: "var(--nxr-violet)", noproof: "var(--nx-warn)", cancelled: "var(--nx-muted)",
};
/** ความเข้มของแต่ละกลุ่มในแถบสัดส่วน — เป็นสีกลางไล่เฉด (กลุ่มไม่ใช่สถานะ จึงไม่ใช้สีสด) */
const KIND_SHADE = [0.82, 0.56, 0.36, 0.2, 0.14, 0.1];
const PLATFORMS: { key: RegisterPlatform; label: string }[] = [{ key: "pc", label: "PC" }, { key: "cloud", label: "Cloud" }, { key: "server", label: "Server" }];

function termTone(r: RegisterItem): string | null {
  if (r.derived === "cancelled" || r.isPerpetual || r.daysToExpiry == null) return null;
  if (r.daysToExpiry <= 30) return "var(--nx-crit)";
  return r.daysToExpiry <= 90 ? "var(--nx-warn)" : null;
}

/** ทะเบียนซอฟต์แวร์ ISO `/software/register` — แบบ: docs/mockups/software-register-nx-minimal.html */
export function SoftwareRegisterNxView({ rows, departments, licenses, licenseTypes, doc, todayISO }: {
  rows: RegisterListRow[];
  departments: { id: number; name: string }[];
  licenses: RegisterLicenseOption[];
  licenseTypes: string[];
  /** เมทาดาทาเอกสารควบคุม FM-IT-14 (วันที่จัดรูปแล้วฝั่ง server) */
  doc: { formCode: string; revision: string; effectiveLabel: string };
  todayISO: string;
}) {
  const [filter, setFilter] = useState<RegisterFilter>(EMPTY_REGISTER_FILTER);
  const [sort, setSort] = useState<RegisterSort>("no");
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState<"print" | "excel" | null>(null);
  const yearsRef = useRef<HTMLDivElement>(null);

  const active = useMemo(() => rows.filter((r) => r.derived !== "cancelled"), [rows]);
  const kinds = useMemo(() => kindCounts(rows), [rows]);
  const years = useMemo(() => yearCounts(rows), [rows]);
  const yearMax = Math.max(1, ...years.map((y) => y.count));
  const usedDepartments = useMemo(() => [...new Set(rows.flatMap((r) => r.departmentNames))].sort((a, b) => a.localeCompare(b, "th")), [rows]);
  const list = useMemo(() => sortRegister(filterRegister(rows, filter), sort), [rows, filter, sort]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = list.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const filtered = isFiltered(filter);
  const expiredCount = rows.filter((r) => r.derived === "expired").length;

  // ปีล่าสุดอยู่ขวาสุด — จอแคบที่กราฟเลื่อนแนวนอนได้ให้เริ่มที่ปีล่าสุด
  useEffect(() => { const el = yearsRef.current; if (el) el.scrollLeft = el.scrollWidth; }, [years.length]);

  const patch = (p: Partial<RegisterFilter>) => { setFilter((f) => ({ ...f, ...p })); setPage(1); };

  async function handlePrint() {
    setBusy("print");
    try { await printSoftwareRegister(list); }
    catch (e) { toast.error(`พิมพ์ทะเบียนไม่สำเร็จ: ${(e as Error).message}`); }
    finally { setBusy(null); }
  }

  async function handleExcel() {
    setBusy("excel");
    try {
      const { downloadXlsxAoa } = await import("@/lib/export/xlsx");
      const head = ["เลขทะเบียน", "ชื่อโปรแกรม", "รายละเอียดการใช้งาน", "ประเภท", "หมวด", "ประเภทสิทธิ์การใช้งาน", "วันที่ติดตั้ง", "วันหมดอายุ", "ราคาค่าบริการ", "ใช้งานบน", "แผนกที่ใช้งาน", "สถานะ", "จำนวนไฟล์หลักฐาน", "License ที่ผูกไว้", "วันที่ยกเลิก", "เหตุผลที่ยกเลิก", "หมายเหตุ"];
      const body = list.map((r) => [
        r.registrationNo, r.name, r.description ?? "", r.type === "internal" ? "ภายใน" : "ภายนอก", REGISTER_CATEGORY_LABEL[r.category], r.licenseType ?? "",
        r.installedDate ? `${r.installedDate.slice(0, 10)}${r.installedDateApprox ? " (ทราบเฉพาะปี)" : ""}` : "",
        r.isPerpetual ? "ตลอดชีพ" : r.expiryISO ?? "", r.priceNote ?? "", platformsOf(r).join(", "), r.departmentNames.join(", "),
        REGISTER_STATUS_LABEL[r.derived], r.attachmentCount, r.softwareLicenseName ?? "", r.cancelledAt?.slice(0, 10) ?? "", r.cancelledReason ?? "", r.notes ?? "",
      ]);
      await downloadXlsxAoa(`software-register-${todayISO}`, [{
        name: doc.formCode,
        rows: [head, ...body],
        widths: [20, 34, 40, 10, 14, 22, 20, 14, 14, 16, 44, 14, 12, 24, 14, 28, 30],
      }]);
    } catch (e) { toast.error(`ส่งออก Excel ไม่สำเร็จ: ${(e as Error).message}`); }
    finally { setBusy(null); }
  }

  return (
    <div className="nxr nxrp nxsw">
      <div className="nxr-wrap nx-enter">
        <header className="nxrp-title">
          <div>
            <h1>ทะเบียนซอฟต์แวร์</h1>
            <p className="nxsg-doc">
              <span>เอกสารควบคุม ISO 9001</span>
              <span>เลขที่เอกสาร <b>{doc.formCode}</b></span>
              <span>แก้ไขครั้งที่ <b>{doc.revision}</b></span>
              <span>ประกาศใช้ <b>{doc.effectiveLabel}</b></span>
            </p>
          </div>
          <div className="nxsg-acts">
            <button type="button" className="nxr-btn" disabled={busy != null || list.length === 0} onClick={handleExcel}>
              <FileSpreadsheet aria-hidden="true" />{busy === "excel" ? "กำลังสร้าง…" : `Excel${filtered ? ` (${list.length})` : ""}`}
            </button>
            <button type="button" className="nxr-btn" disabled={busy != null || list.length === 0} onClick={handlePrint}>
              <Printer aria-hidden="true" />{busy === "print" ? "กำลังสร้าง…" : `พิมพ์ทะเบียน${filtered ? ` (${list.length})` : ""}`}
            </button>
            <button type="button" className="nxr-btn pri" onClick={() => setAddOpen(true)}><Plus aria-hidden="true" />ขึ้นทะเบียนโปรแกรม</button>
          </div>
        </header>

        <div className="nxsw-top">
          <section className="nx-hero" aria-label="สรุปทะเบียน">
            <p className="nx-k">โปรแกรมที่ใช้งานอยู่ในทะเบียน</p>
            <p className="nx-num"><b>{active.length}</b><span>รายการ</span></p>
            <p className="nx-sub">
              {expiredCount > 0 ? <span style={{ color: "var(--nx-crit)" }}>เลยวันหมดอายุ {expiredCount}</span> : <span>ไม่มีรายการที่เลยวันหมดอายุ</span>}
              <span>ยกเลิกใช้งานแล้ว {rows.length - active.length}</span>
            </p>
          </section>

          <section className="nx-card nxsg-make">
            <div className="nxsw-th">
              <h2>ทะเบียนประกอบด้วย</h2>
              <span>จัดกลุ่มตามเลขทะเบียน · กดเพื่อกรองตาราง</span>
            </div>
            <div>
              <div className="nxsg-prop" aria-hidden="true">
                {kinds.map((k, i) => <i key={k.kind} style={vars({ flex: k.count, "--o": KIND_SHADE[i] })} />)}
              </div>
              <div className="nxsg-kinds" role="group" aria-label="กรองตามกลุ่มของเลขทะเบียน">
                {kinds.map((k, i) => (
                  <button key={k.kind} type="button" className="nxsg-kind" style={vars({ "--o": KIND_SHADE[i] })} aria-pressed={filter.kind === k.kind}
                    onClick={() => patch({ kind: filter.kind === k.kind ? null : (k.kind as RegisterKind) })}>
                    <b>{k.count}</b><span>{k.label}</span>
                  </button>
                ))}
              </div>
            </div>
            {years.length > 0 && (
              <div>
                <div className="nxsg-yh"><span>จำนวนที่ขึ้นทะเบียนรายปี (ปี พ.ศ. ในเลขทะเบียน)</span><span>{years[0].year} ถึง {years[years.length - 1].year}</span></div>
                <div className="nxsg-years" ref={yearsRef} role="group" aria-label="กรองตามปีที่ขึ้นทะเบียน">
                  {years.map((y) => (
                    <button key={y.year} type="button" className={`nxsg-yr${y.count ? "" : " zero"}`} disabled={y.count === 0} aria-pressed={filter.year === y.year}
                      aria-label={`ขึ้นทะเบียนปี ${y.year} จำนวน ${y.count} รายการ`} onClick={() => patch({ year: filter.year === y.year ? null : y.year })}>
                      <b>{y.count}</b>
                      <i style={{ height: y.count ? Math.max(6, (y.count / yearMax) * 64) : 2 }} />
                      <span>{String(y.year).slice(2)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="nx-card nxsg-strip" role="group" aria-label="กรองตามสิ่งที่ต้องติดตาม">
          {REGISTER_FOLLOWS.map((s) => {
            const n = rows.filter((r) => matchesFollow(r, s.key)).length;
            return (
              <button key={s.key} type="button" aria-pressed={filter.follow === s.key} onClick={() => patch({ follow: filter.follow === s.key ? "all" : s.key })}>
                <b>{n}</b>
                <span style={vars({ "--c": n > 0 || s.key === "all" ? FOLLOW_TONE[s.key] : "var(--nx-muted)" })}>{s.label}</span>
              </button>
            );
          })}
        </div>

        <section className="nx-card nxsg-book" aria-label="ตารางทะเบียน">
          <div className="nxsg-tools">
            <label className="nxr-search">
              <Search aria-hidden="true" />
              <input type="search" value={filter.query} onChange={(e) => patch({ query: e.target.value })} placeholder="ค้นหาชื่อโปรแกรม หรือเลขทะเบียน" aria-label="ค้นหาในทะเบียน" />
            </label>
            <Select className="nxrp-sel" value={filter.platform} onChange={(e) => patch({ platform: e.target.value as RegisterPlatform })} aria-label="ใช้งานบน">
              <option value="">ใช้งานบน: ทั้งหมด</option>
              {PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </Select>
            <Select className="nxrp-sel" value={filter.department} onChange={(e) => patch({ department: e.target.value })} aria-label="แผนกที่ใช้">
              <option value="">แผนก: ทั้งหมด</option>
              {usedDepartments.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
            <Select className="nxrp-sel" value={sort} onChange={(e) => { setSort(e.target.value as RegisterSort); setPage(1); }} aria-label="เรียงตาม">
              <option value="no">เรียงตามเลขทะเบียน</option>
              <option value="name">เรียงตามชื่อ</option>
              <option value="expiry">เรียงตามวันหมดอายุ</option>
            </Select>
            {filtered && <button type="button" className="nxsg-clear" onClick={() => { setFilter(EMPTY_REGISTER_FILTER); setPage(1); }}>ล้างตัวกรอง</button>}
            <span className="cnt" aria-live="polite">พบ <b>{list.length}</b> จาก {rows.length} รายการ</span>
          </div>
          <div className="nxsg-hd" aria-hidden="true">
            <span>เลขทะเบียน</span><span>โปรแกรม</span><span>สิทธิ์การใช้งาน</span><span>ใช้งานบน</span><span>แผนกที่ใช้</span><span>สถานะ</span>
          </div>
          {shown.length === 0 ? (
            <p className="nxsg-none">{rows.length === 0 ? "ยังไม่มีรายการในทะเบียน กด “ขึ้นทะเบียนโปรแกรม” เพื่อเพิ่มรายการแรก" : "ไม่พบรายการที่ตรงกับตัวกรอง"}</p>
          ) : shown.map((r) => {
            const no = splitRegistrationNo(r.registrationNo);
            const tone = termTone(r);
            const on = platformsOf(r);
            return (
              <Link key={r.id} href={`/software/register/${encodeURIComponent(r.registrationNo)}`} className={`nxsg-row${r.derived === "cancelled" ? " off" : ""}`}
                aria-label={`เปิดทะเบียน ${r.registrationNo} ${r.name} สถานะ ${REGISTER_STATUS_LABEL[r.derived]}`}>
                <span className="nxsg-no">{no.head}<b>{no.tail}</b></span>
                <span className="st">
                  <span className="nxsg-st" style={vars({ "--c": STATUS_TONE[r.derived] })}>{REGISTER_STATUS_LABEL[r.derived]}</span>
                  {r.attachmentCount > 0 ? <small>หลักฐาน {r.attachmentCount} ไฟล์</small> : lacksProof(r) ? <small className="miss">ยังไม่แนบหลักฐาน</small> : null}
                </span>
                <span className="nxsg-nm">{r.name}{r.description && <small>{r.description}</small>}</span>
                <span className="nxsg-lt">{r.licenseType || "ไม่ได้ระบุประเภทสิทธิ์"}<small style={tone ? vars({ "--c": tone }) : undefined}>{termText(r)}</small></span>
                <span className="nxsg-on">{on.length ? on.map((o) => <span key={o}>{o}</span>) : <span>ไม่ได้ระบุ</span>}</span>
                <span className="nxsg-dp">{departmentsText(r.departmentNames)}</span>
              </Link>
            );
          })}
          <div className="nxsg-pager">
            <span>แสดง <b>{list.length ? (current - 1) * PAGE_SIZE + 1 : 0}–{Math.min(current * PAGE_SIZE, list.length)}</b> จาก {list.length} รายการ</span>
            <div>
              <button type="button" className="nxr-btn" disabled={current <= 1} onClick={() => setPage(current - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
              <span className="pg">หน้า {current} / {pages}</span>
              <button type="button" className="nxr-btn" disabled={current >= pages} onClick={() => setPage(current + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
            </div>
          </div>
        </section>
      </div>

      {/* หน้าต่างเดิมของโมดูล — เปิดจากปุ่มของหน้านี้ */}
      <RegisterFormDialog open={addOpen} onOpenChange={setAddOpen} departments={departments} licenses={licenses} licenseTypes={licenseTypes} trigger="add" />
    </div>
  );
}
