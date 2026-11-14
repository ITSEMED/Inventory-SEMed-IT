"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, Copy, Paperclip, Pencil, Printer, X } from "lucide-react";
import { RegisterFormDialog } from "@/app/(main)/software/register/register-form-dialog";
import { printSoftwareRegisterEntry } from "@/app/(main)/software/register/register-single-print";
import type { RegisterLicenseOption, RegisterRow } from "@/app/(main)/software/register/register-types";
import { useConfirm } from "@/components/ui/use-confirm";
import { removeSoftwareRegisterAttachment, uploadSoftwareRegisterAttachment } from "@/lib/actions/media";
import { REGISTER_STATUS_LABEL, type DerivedRegisterStatus } from "@/lib/utils/software-register-status";
import { kindLabel, kindOf, platformsOf, splitRegistrationNo } from "@/lib/software/register-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-software.css";
import "./nx-software-register.css";

/** ข้อมูลของหน้ารายละเอียด — ประกอบฝั่ง server ที่ software/register/[registrationNo]/page.tsx (วันที่จัดรูปแล้ว สถานะคิดตามเวลาไทยแล้ว) */
export type RegisterDetail = {
  row: RegisterRow;
  derived: DerivedRegisterStatus;
  /** ติดลบ = เลยวันหมดอายุ · null = ตลอดชีพหรือไม่ได้ระบุวันหมดอายุ */
  daysToExpiry: number | null;
  /** อายุสิทธิ์ผ่านไปแล้วกี่ % (วาดแถบได้เมื่อมีทั้งวันติดตั้งและวันหมดอายุ) */
  elapsedPct: number | null;
  installedLabel: string | null;
  expiryLabel: string | null;
  cancelledLabel: string | null;
  attachments: { id: number; fileName: string | null; contentType: string | null; url: string | null }[];
  license: { id: number; name: string; used: number; total: number | null; expiryLabel: string | null } | null;
  logs: { id: number; actionLabel: string; summary: string; meta: string }[];
  /** ลิงก์เต็มของหน้านี้สำหรับ QR · null = ไม่ได้ตั้ง NEXT_PUBLIC_SITE_URL */
  detailUrl: string | null;
};

const vars = (v: Record<string, string>) => v as CSSProperties;
const STATUS_TONE: Record<DerivedRegisterStatus, string> = {
  active: "var(--nx-ok)", nearExpiry: "var(--nx-warn)", pendingRenewal: "var(--nxr-violet)", expired: "var(--nx-crit)", cancelled: "var(--nx-muted)",
};
const Unset = () => <span className="nxsg-unset">ไม่ได้ระบุ</span>;

/** หน้ารายละเอียดของรายการในทะเบียนซอฟต์แวร์ ISO — แบบ: docs/mockups/software-register-detail-nx-minimal.html */
export function SoftwareRegisterDetailNxView({ detail, departments, licenses, licenseTypes }: {
  detail: RegisterDetail;
  departments: { id: number; name: string }[];
  licenses: RegisterLicenseOption[];
  licenseTypes: string[];
}) {
  const { row, derived, daysToExpiry } = detail;
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [pending, start] = useTransition();
  const [qr, setQr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  useEffect(() => {
    if (!detail.detailUrl) return;
    let alive = true;
    import("qrcode")
      .then((QRCode) => QRCode.default.toDataURL(detail.detailUrl as string, { width: 224, margin: 1, errorCorrectionLevel: "M" }))
      .then((d) => { if (alive) setQr(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, [detail.detailUrl]);

  const no = splitRegistrationNo(row.registrationNo);
  const on = platformsOf(row);
  const cancelled = derived === "cancelled";
  const tone = cancelled || daysToExpiry == null ? null : daysToExpiry <= 30 ? "var(--nx-crit)" : daysToExpiry <= 90 ? "var(--nx-warn)" : null;
  const expired = daysToExpiry != null && daysToExpiry < 0;

  async function copyNo() {
    try { await navigator.clipboard.writeText(row.registrationNo); toast.success("คัดลอกเลขทะเบียนแล้ว"); }
    catch { toast.error("คัดลอกไม่สำเร็จ"); }
  }
  async function handlePrint() {
    setPrinting(true);
    try { await printSoftwareRegisterEntry(row); }
    catch (e) { toast.error(`พิมพ์ใบจดทะเบียนไม่สำเร็จ: ${(e as Error).message}`); }
    finally { setPrinting(false); }
  }
  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadSoftwareRegisterAttachment(row.id, fd);
      if (r.ok) { toast.success("แนบไฟล์เรียบร้อย"); router.refresh(); } else toast.error(r.error ?? "แนบไฟล์ไม่สำเร็จ");
      if (fileRef.current) fileRef.current.value = "";
    });
  }
  // ถามยืนยันให้จบก่อน แล้วค่อยเริ่ม transition (ถามใน transition แล้วหน้าต่างยืนยันไม่ขึ้น)
  async function onRemove(id: number, name: string) {
    const ok = await confirm({ title: "ลบไฟล์หลักฐานนี้", description: `ไฟล์ “${name}” จะถูกลบออกจากรายการนี้ถาวร กู้คืนไม่ได้`, confirmLabel: "ลบไฟล์", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await removeSoftwareRegisterAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ลบไฟล์ไม่สำเร็จ");
    });
  }

  return (
    <div className="nxr nxrp nxsw">
      {confirmDialog}
      <div className="nxr-wrap nx-enter">
        <div className="nxsw-back">
          <div className="nxsw-crumb">
            <Link href="/software/register" className="nxr-btn"><ChevronLeft aria-hidden="true" />ทะเบียนซอฟต์แวร์</Link>
            <b>{row.registrationNo}</b>
          </div>
          <div className="nxsw-acts">
            <button type="button" className="nxr-btn" disabled={printing} onClick={handlePrint}><Printer aria-hidden="true" />{printing ? "กำลังสร้าง…" : "พิมพ์ใบจดทะเบียน"}</button>
            <button type="button" className="nxr-btn pri" onClick={() => setEditOpen(true)}><Pencil aria-hidden="true" />แก้ไขรายการ</button>
          </div>
        </div>

        {cancelled && (
          <p className="nxsg-void">
            <b>รายการนี้ยกเลิกใช้งานแล้ว</b>
            <span>วันที่ยกเลิก: {detail.cancelledLabel ?? "ไม่ได้ระบุ"}</span>
            <span>เหตุผล: {row.cancelledReason?.trim() || "ไม่ได้ระบุ"}</span>
          </p>
        )}

        <section className="nx-card nxsw-cert nxsg-cert" aria-label="ใบจดทะเบียน">
          <div className="nxsw-stub">
            <div className="nxsw-id">
              <span className="nxsw-logo" aria-hidden="true">
                {row.logoUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={row.logoUrl} alt="" />
                  : row.name.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <h1>{row.name}</h1>
                <p>{kindLabel(kindOf(row))}</p>
              </div>
            </div>
            <div className="nxsg-stubfoot">
              <span className="nxsg-regno">
                {no.head}<b>{no.tail}</b>
                <button type="button" className="nxsg-copy" aria-label={`คัดลอกเลขทะเบียน ${row.registrationNo}`} onClick={copyNo}><Copy className="nxsw-ic" aria-hidden="true" /></button>
              </span>
              <span className="nxsw-verdict" style={vars({ "--c": STATUS_TONE[derived] })}>{REGISTER_STATUS_LABEL[derived]}</span>
            </div>
          </div>
          <div className="nxsw-cb">
            <div className="nxsw-ct">
              <div className="nxsw-life">
                <p className="nxsw-h"><span>อายุสิทธิ์</span></p>
                {row.isPerpetual ? (
                  <>
                    <p className="left">ตลอดชีพ</p>
                    <div className="nxsw-span none" />
                    <div className="dates"><span>{detail.installedLabel ? `ติดตั้ง ${detail.installedLabel}` : "ไม่ได้ระบุวันที่ติดตั้ง"}</span><span>ไม่มีวันหมดอายุ</span></div>
                  </>
                ) : daysToExpiry == null ? (
                  <>
                    <p className="left">ไม่ได้ระบุวันหมดอายุ</p>
                    <div className="nxsw-span none" />
                    <div className="dates"><span>{detail.installedLabel ? `ติดตั้ง ${detail.installedLabel}` : "ไม่ได้ระบุวันที่ติดตั้ง"}</span><span /></div>
                  </>
                ) : (
                  <>
                    <p className="left" style={tone ? { color: tone } : undefined}>{expired ? `เลยมา ${-daysToExpiry} วัน` : `เหลือ ${daysToExpiry} วัน`}</p>
                    <div className={`nxsw-span${expired ? " exp" : ""}`} role="img" aria-label={`หมดอายุ ${detail.expiryLabel}`}>
                      {!expired && detail.elapsedPct != null && (
                        <>
                          <i style={vars({ left: `${detail.elapsedPct}%`, ...(tone ? { "--c": tone } : {}) })} />
                          <u style={{ left: `${detail.elapsedPct}%` }} />
                        </>
                      )}
                    </div>
                    <div className="dates"><span>{detail.installedLabel ? `ติดตั้ง ${detail.installedLabel}` : "ไม่ได้ระบุวันที่ติดตั้ง"}</span><span>หมดอายุ {detail.expiryLabel}</span></div>
                  </>
                )}
              </div>
              <dl className="nxsw-facts">
                <div><dt>รายละเอียดการใช้งาน</dt><dd>{row.description?.trim() || <Unset />}</dd></div>
                <div><dt>ประเภทสิทธิ์การใช้งาน</dt><dd>{row.licenseType?.trim() || <Unset />}</dd></div>
                <div><dt>ราคาค่าบริการ</dt><dd>{row.priceNote?.trim() && row.priceNote.trim() !== "-" ? row.priceNote : <Unset />}</dd></div>
                <div><dt>ใช้งานบน</dt><dd>{on.length ? <span className="nxsg-on">{on.map((o) => <span key={o}>{o}</span>)}</span> : <Unset />}</dd></div>
              </dl>
            </div>
          </div>
        </section>

        <div className="nxsw-dt">
          <div className="nxsw-col">
            <section className="nx-card" aria-label="หลักฐานอนุมัติ">
              <div className="nxsw-ch">
                <h2>หลักฐานอนุมัติ</h2>
                <span><b>{detail.attachments.length}</b> ไฟล์ · สแกนเอกสารที่มีลายเซ็นผู้อนุมัติ</span>
              </div>
              {detail.attachments.length === 0 && cancelled ? (
                <p className="nxsg-quiet">ไม่มีไฟล์หลักฐานแนบไว้</p>
              ) : detail.attachments.length === 0 ? (
                <p className="nxsg-noproof">
                  <b>ยังไม่มีหลักฐานอนุมัติ</b>
                  <span>แนบสแกนแบบฟอร์มจดทะเบียนที่มีลายเซ็นผู้ตรวจสอบและผู้อนุมัติ รายการนี้จะหลุดจากกลุ่ม “ยังไม่แนบหลักฐาน” ในทะเบียน</span>
                </p>
              ) : (
                <div className="nxsg-proof">
                  {detail.attachments.map((a) => {
                    const name = a.fileName ?? "ไฟล์แนบ";
                    const isImage = !!a.url && a.contentType !== "application/pdf";
                    return (
                      <div key={a.id} className="nxsg-file">
                        <ImagePopupLink href={a.url} images={viewerImages(detail.attachments)} aria-label={`เปิดไฟล์ ${name}`}>
                          <span className="nxsg-thumb">
                            {isImage
                              // eslint-disable-next-line @next/next/no-img-element
                              ? <img src={a.url as string} alt="" />
                              : a.contentType === "application/pdf" ? "PDF" : "ไฟล์"}
                          </span>
                          <small>{name}</small>
                        </ImagePopupLink>
                        <button type="button" className="rm" disabled={pending} aria-label={`ลบไฟล์ ${name}`} onClick={() => void onRemove(a.id, name)}><i><X className="nxsw-ic" aria-hidden="true" /></i></button>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="nxsw-cfoot">
                <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={onPick} />
                <button type="button" className="nxr-btn" disabled={pending} onClick={() => fileRef.current?.click()}><Paperclip aria-hidden="true" />{pending ? "กำลังบันทึก…" : "แนบไฟล์"}</button>
              </div>
            </section>

            {row.notes?.trim() && (
              <section className="nx-card" aria-label="หมายเหตุ">
                <div className="nxsw-ch"><h2>หมายเหตุ</h2></div>
                <p className="nxsw-note">{row.notes}</p>
              </section>
            )}

            <section className="nx-card" aria-label="ประวัติการเปลี่ยนแปลง">
              <div className="nxsw-ch">
                <h2>ประวัติการเปลี่ยนแปลง</h2>
                {detail.logs.length > 0 && <span><b>{detail.logs.length}</b> ครั้ง</span>}
              </div>
              {detail.logs.length === 0 ? (
                <p className="nxsg-quiet">ยังไม่มีประวัติการเปลี่ยนแปลง</p>
              ) : (
                <ol className="nxsg-log">
                  {detail.logs.map((l) => <li key={l.id}><p>{l.summary}</p><small>{l.actionLabel} · {l.meta}</small></li>)}
                </ol>
              )}
            </section>
          </div>

          <div className="nxsw-col">
            <section className="nx-card nxsw-first" aria-label="หน่วยงานที่ใช้โปรแกรม">
              <div className="nxsw-ch">
                <h2>หน่วยงานที่ใช้โปรแกรม</h2>
                <span><b>{row.departmentNames.length}</b> แผนก</span>
              </div>
              {row.departmentNames.length === 0
                ? <p className="nxsg-quiet">ยังไม่ได้ระบุหน่วยงาน</p>
                : <div className="nxsg-depts">{row.departmentNames.map((d) => <span key={d}>{d}</span>)}</div>}
            </section>

            {detail.license && (
              <section className="nx-card" aria-label="ใบสิทธิ์ที่ผูกไว้">
                <div className="nxsw-ch"><h2>ใบสิทธิ์ที่ผูกไว้</h2></div>
                <div className="nxsg-lic">
                  <Link href={`/software/${detail.license.id}`} className="nxsw-lnk">{detail.license.name}</Link>
                  {detail.license.total != null ? (
                    <div className="nxsw-plan">
                      <span className="nxsw-meter" role="img" aria-label={`ใช้ ${detail.license.used} จากสิทธิ์ ${detail.license.total}`}>
                        <i style={{ width: `${(Math.min(detail.license.used, detail.license.total) / (Math.max(detail.license.used, detail.license.total, 1) * 1.04)) * 100}%` }} />
                        <u style={{ left: `${(detail.license.total / (Math.max(detail.license.used, detail.license.total, 1) * 1.04)) * 100}%` }} />
                      </span>
                      <span className="pv">
                        {detail.license.used} / {detail.license.total}
                        {detail.license.used > detail.license.total
                          ? <small className="over">เกิน {detail.license.used - detail.license.total}</small>
                          : <small>ว่าง {detail.license.total - detail.license.used}</small>}
                      </span>
                    </div>
                  ) : <p className="nxsg-quiet">ใช้อยู่ {detail.license.used} ที่นั่ง · ไม่ได้ระบุจำนวนสิทธิ์</p>}
                  <p className="nxsg-quiet">{detail.license.expiryLabel ? `สิทธิ์ถึง ${detail.license.expiryLabel}` : "ไม่มีวันหมดอายุ"}</p>
                </div>
              </section>
            )}

            {qr && (
              <section className="nx-card" aria-label="QR ของรายการนี้">
                <div className="nxsw-ch"><h2>QR ของรายการนี้</h2></div>
                <div className="nxsg-qr">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="code" src={qr} alt={`QR code ไปยังหน้าของ ${row.registrationNo}`} />
                  <p>สแกนเพื่อเปิดหน้านี้ ใช้ติดคู่กับแบบฟอร์มกระดาษหรือแฟ้มทะเบียน</p>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* หน้าต่างเดิมของโมดูล (ยกเลิก/เปิดใช้งานอีกครั้งอยู่ในหน้าต่างนี้) */}
      <RegisterFormDialog open={editOpen} onOpenChange={setEditOpen} departments={departments} licenses={licenses} licenseTypes={licenseTypes} init={row} trigger="edit" />
    </div>
  );
}
