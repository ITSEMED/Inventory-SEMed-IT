"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { Fragment, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, Check, ChevronLeft, Copy, MoreHorizontal, Printer, Undo2 } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { approveLoan, cancelLoan } from "@/lib/actions/loans";
import { accessorySummary, type AccessoryRow, type AnyLoanStatus } from "@/lib/loans/loan-view.pure";
import { CUSTODY_LABELS } from "@/lib/loans/custody-labels";
import { EditLoanDialog } from "./edit-loan-dialog";
import { ExtendLoanDialog } from "./extend-loan-dialog";
import type { BookingRange } from "@/lib/loans/booking-ranges.pure";
import { LoanCustodyDialog, type LoanCustodyDialogData } from "./loan-custody-dialog";
import "@/styles/nx-theme.css";
import "./nx-loans.css";

type Condition = "good" | "minor_flaw" | "damaged";
const CONDITION: Record<Condition, { label: string; tone: string }> = {
  good: { label: "สมบูรณ์", tone: "ok" }, minor_flaw: { label: "มีตำหนิเล็กน้อย", tone: "warn" }, damaged: { label: "ชำรุด", tone: "crit" },
};

/** บันทึกส่งมอบหรือรับคืนหนึ่งครั้ง */
export type LoanCustodyRecord = {
  date: string;
  /** ฝั่ง IT ที่ทำรายการ */
  byName: string | null;
  /** ฝั่งผู้ยืม (ผู้รับเครื่อง / ผู้คืน) */
  toName: string | null;
  condition: Condition | null;
  note: string | null;
  signed: boolean;
  attachments: { id: number; url: string | null; contentType: string | null; fileName: string | null }[];
};

export type LoanDetailData = {
  id: number;
  loanNo: string;
  status: AnyLoanStatus;
  statusLabel: string;
  /** สีของสถานะ: crit เกินกำหนด · warn ใกล้ครบ/คืนช้า · ok ปกติ · dead ยกเลิก · "" ยังไม่เริ่ม */
  tone: "crit" | "warn" | "ok" | "dead" | "";
  headline: string;
  hint: string | null;
  dueText: string;
  dueOverdue: boolean;
  rangeText: string;
  /** null = ยังไม่เริ่มนับเวลา (ยังไม่ส่งมอบ) หรือยกเลิก */
  bar: { pct: number; overflowPct: number; main: string; sub: string } | null;
  borrowerFullName: string;
  borrowerName: string;
  borrowerSurname: string | null;
  borrowerPhone: string | null;
  departmentId: number | null;
  departmentName: string | null;
  purpose: string;
  note: string | null;
  sourceText: string;
  /** yyyy-mm-dd — ค่าตั้งต้นของหน้าต่างแก้ไขวัน */
  startISO: string;
  /** yyyy-mm-dd — ค่าตั้งต้นของหน้าต่างต่ออายุ/แก้ไขวัน */
  endISO: string;
  /** คิวอื่นที่ยังไม่จบของเครื่องเดียวกัน — หน้าต่างต่ออายุใช้ปิดวันที่ชน */
  otherBookings: BookingRange[];
  trackToken: string | null;
  trackCode: string | null;
  asset: { assetId: string; name: string; category: string; serialNo: string | null; baseAccessories: string[] };
  steps: {
    requested: { time: string; by: string | null };
    approved: { state: StepState; time: string; by: string | null };
    handover: { state: StepState; time: string };
    returned: { state: StepState; time: string; alert: boolean };
  };
  extensions: { from: string; to: string; reason: string; by: string | null }[];
  handover: LoanCustodyRecord | null;
  returned: LoanCustodyRecord | null;
  accessories: AccessoryRow[];
};
type StepState = "done" | "next" | "todo";

const RETURN_TEXT: Record<AccessoryRow["returned"], { label: string; tone: string }> = {
  back: { label: "ได้คืน", tone: "ok" }, missing: { label: "ไม่ได้คืน", tone: "crit" }, unlisted: { label: "ไม่อยู่ในรายการรับคืน", tone: "warn" },
  extra: { label: "ได้คืน (ไม่ได้อยู่ในรายการส่งมอบ)", tone: "info" }, pending: { label: "ยังไม่ได้รับคืน", tone: "plain" },
};

export function LoanDetailNxView({ loan, custody, departments, currentUser }: {
  loan: LoanDetailData;
  /** ข้อมูลของแบบบันทึกส่งมอบ/รับคืน — null เมื่อสถานะไม่มีขั้นถัดไปที่ต้องบันทึก */
  custody: LoanCustodyDialogData | null;
  departments: { id: number; name: string }[];
  currentUser: { id: number | null; fullName: string };
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, startTransition] = useTransition();
  // หน้าต่างที่เปิดจากเมนูต้องวาดนอกเมนู (วางใต้ DropdownMenuContent แล้วถูกถอดออกพร้อมเมนู)
  const [dialog, setDialog] = useState<"edit" | "extend" | null>(null);

  const { handover: h, returned: r } = loan;
  const acc = accessorySummary(loan.accessories);
  const canCancel = loan.status === "requested" || loan.status === "approved";
  const canExtend = loan.status === "approved" || loan.status === "picked_up";
  // เปลี่ยนวันในใบได้จนกว่าจะรับเครื่อง (DATE_EDITABLE_STATUSES ใน actions/loans.ts) — หลังจากนั้นใช้ต่ออายุ
  const datesEditable = loan.status === "requested" || loan.status === "approved";

  function run(fn: (id: number) => Promise<{ success: boolean; error?: string }>, okMsg: string) {
    startTransition(async () => {
      const res = await fn(loan.id);
      if (res.success) { toast.success(okMsg); router.refresh(); } else toast.error(res.error ?? "ผิดพลาด");
    });
  }
  // ถามยืนยันให้เสร็จก่อนแล้วค่อยเปิด transition (await confirm ใน startTransition ทำให้กล่องไม่ขึ้น — ดู use-confirm.tsx)
  async function cancel() {
    const ok = await confirm({
      title: loan.status === "requested" ? "ไม่อนุมัติคำขอนี้?" : "ยกเลิกใบยืมนี้?",
      description: `${loan.loanNo} · ${loan.borrowerFullName} ขอยืม ${loan.asset.name} ${loan.rangeText} — ใบจะถูกปิดเป็น "ยกเลิก" และช่วงวันที่จองไว้จะว่างให้คนอื่นยืมได้ ย้อนกลับไม่ได้`,
      confirmLabel: loan.status === "requested" ? "ไม่อนุมัติ" : "ยกเลิกใบยืม",
    });
    if (ok) run(cancelLoan, "ยกเลิกแล้ว");
  }
  async function copyTrackLink() {
    try { await navigator.clipboard.writeText(`${window.location.origin}/track-loan/${loan.trackToken}`); toast.success("คัดลอกลิงก์ติดตามแล้ว"); }
    catch { toast.error("คัดลอกไม่สำเร็จ"); }
  }

  /** ขั้นถัดไปของใบ: ป้าย คำอธิบายว่ากดแล้วเกิดอะไร และปุ่ม (วาดได้หลายที่ — กล่องขั้นถัดไป และแถบล่างของมือถือ) */
  const next: { label: string; detail: string; button: () => ReactNode } | null =
    loan.status === "requested" ? {
      label: "อนุมัติ",
      detail: `อนุมัติแล้วใบจะไปอยู่ในกลุ่มรอมารับเครื่อง และกันเครื่องไว้ในช่วง ${loan.rangeText}`,
      button: () => <button type="button" className="nxln-btn solid" disabled={pending} onClick={() => run(approveLoan, "อนุมัติแล้ว")}><Check aria-hidden="true" />อนุมัติ</button>,
    } : loan.status === "approved" && custody ? {
      label: "ส่งมอบเครื่อง",
      detail: "เปิดแบบบันทึกส่งมอบ: สภาพเครื่อง ของที่ส่งไปด้วย แนบรูป และให้ผู้รับเซ็นชื่อ — เริ่มนับเวลายืมเมื่อบันทึก",
      button: () => <LoanCustodyDialog loan={custody} phase="handover" currentUser={currentUser} trigger={<span className="nxln-btn solid"><ArrowRight aria-hidden="true" />ส่งมอบเครื่อง</span>} />,
    } : loan.status === "picked_up" && custody ? {
      label: "รับคืน",
      detail: `เปิดแบบบันทึกรับคืน: ตรวจสภาพเครื่อง${acc.sent ? ` เช็กของ ${acc.sent} รายการ` : ""} แนบรูป และให้ผู้คืนเซ็นชื่อ`,
      button: () => <LoanCustodyDialog loan={custody} phase="returned" currentUser={currentUser} trigger={<span className="nxln-btn solid"><Undo2 aria-hidden="true" />รับคืน</span>} />,
    } : null;

  const record = (x: LoanCustodyRecord, phase: "handover" | "returned") => {
    const L = CUSTODY_LABELS[phase];
    return (
      <dl className="nxln-rec">
        <div><dt>สภาพเครื่อง</dt><dd>{x.condition ? <b className={`nxln-t ${CONDITION[x.condition].tone}`}>{CONDITION[x.condition].label}</b> : <span className="nxln-lbl">ไม่ได้บันทึก</span>}</dd></div>
        <div><dt>{L.by}</dt><dd>{x.byName ?? <span className="nxln-lbl">ไม่ได้บันทึก</span>}</dd></div>
        <div><dt>{L.to}</dt><dd>{x.toName ?? <span className="nxln-lbl">ไม่ได้บันทึก</span>} · {x.signed ? "เซ็นชื่อแล้ว" : "ไม่ได้เซ็น"}</dd></div>
        <div>
          <dt>รูปสภาพเครื่อง</dt>
          <dd>
            {x.attachments.length === 0 ? <span className="nxln-lbl">ไม่มีรูป</span> : (
              <div className="nxln-thumbs">
                {x.attachments.map((a) => (
                  <ImagePopupLink key={a.id} href={a.url} images={viewerImages(x.attachments)} aria-label={a.fileName ?? "รูปสภาพเครื่อง"}>
                    {a.contentType === "application/pdf" || !a.url
                      ? (a.contentType === "application/pdf" ? "PDF" : "ไฟล์")
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={a.url} alt={a.fileName ?? "รูปสภาพเครื่อง"} />}
                  </ImagePopupLink>
                ))}
              </div>
            )}
          </dd>
        </div>
        {x.note && <div className="wide"><dt>หมายเหตุ</dt><dd>{x.note}</dd></div>}
      </dl>
    );
  };

  const fact = (label: string, value: ReactNode, wide = false) => (
    <div className={wide ? "wide" : undefined}><dt>{label}</dt><dd>{value || <span className="nxln-lbl">ไม่ได้ระบุ</span>}</dd></div>
  );
  const S = loan.steps;

  return (
    <div className="nxln">
      <div className="nxln-page nx-enter">
        <header className="nxln-head">
          <div>
            <Link className="nxln-back" href="/loans"><ChevronLeft aria-hidden="true" />ยืม-คืนอุปกรณ์</Link>
            <h1>ใบยืม {loan.loanNo}</h1>
            <p>{[loan.borrowerFullName, loan.departmentName, loan.asset.name].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="nxln-acts">
            {loan.trackToken && <>
              <span className="nxln-code" title="รหัสติดตามของผู้ยืม">{loan.trackCode}</span>
              <button type="button" className="nxln-btn" onClick={copyTrackLink}><Copy aria-hidden="true" />คัดลอกลิงก์ติดตาม</button>
            </>}
            <Link className="nxln-btn" href={`/loans/${loan.loanNo}/print`}><Printer aria-hidden="true" />พิมพ์ใบยืม</Link>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="nxln-btn ic" aria-label="เพิ่มเติม"><MoreHorizontal aria-hidden="true" /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setDialog("edit")}>{datesEditable ? "แก้ไขใบยืม / เปลี่ยนวัน" : "แก้ไขข้อมูลผู้ยืม"}</DropdownMenuItem>
                {canExtend && <DropdownMenuItem onSelect={() => setDialog("extend")}>ต่ออายุการยืม</DropdownMenuItem>}
                <DropdownMenuItem asChild><Link href={`/assets/item/${loan.asset.assetId}`}>เปิดหน้าอุปกรณ์</Link></DropdownMenuItem>
                {canCancel && <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => { void cancel(); }}>{loan.status === "requested" ? "ไม่อนุมัติ (ยกเลิกคำขอ)" : "ยกเลิกใบยืม"}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <section className="nxln-kpi" aria-label="สรุปของใบยืม">
          <div className={loan.tone}><small>สถานะ</small><b>{loan.statusLabel}</b><span>{loan.headline}</span></div>
          <div className={loan.dueOverdue ? "crit" : undefined}>
            <small>กำหนดคืน</small><b>{loan.dueText}</b>
            <span>{loan.extensions.length ? `ต่ออายุ ${loan.extensions.length} ครั้ง · เดิม ${loan.extensions[0].from}` : `ช่วงที่ขอ ${loan.rangeText}`}</span>
          </div>
          <div>
            <small>เวลาที่ใช้ไป</small>
            {loan.bar ? <>
              <b>{loan.bar.main}</b>
              <div className="nxln-tbar" role="img" aria-label={`${loan.bar.main} ${loan.bar.sub}`}>
                <i style={{ width: `${loan.bar.pct}%` }} />{loan.bar.overflowPct > 0 && <i className="over" style={{ width: `${loan.bar.overflowPct}%` }} />}
              </div>
              <span>{loan.bar.sub}</span>
            </> : <><b className="nxln-lbl" style={{ fontSize: 20 }}>{loan.status === "cancelled" ? "ไม่ได้ยืม" : "ยังไม่เริ่มนับ"}</b><span>{loan.status === "cancelled" ? "ใบถูกยกเลิกก่อนส่งมอบ" : "เริ่มนับเมื่อส่งมอบเครื่อง"}</span></>}
          </div>
          <div className={r && acc.notBack.length ? "warn" : undefined}>
            <small>ของที่ไปกับเครื่อง</small>
            <b>{h ? (acc.sent ? `${acc.sent} รายการ` : "ไม่มี") : (loan.asset.baseAccessories.length ? `${loan.asset.baseAccessories.length} รายการ` : "ไม่มี")}</b>
            <span>{r && acc.sent ? `ได้คืน ${acc.back} จาก ${acc.sent}` : h ? (acc.sent ? "ยังไม่ได้รับคืน" : "ไม่มีของส่งไปด้วย") : loan.status === "cancelled" ? "ใบถูกยกเลิกก่อนส่งมอบ" : loan.asset.baseAccessories.length ? "ค่าตั้งต้นของเครื่อง" : "บันทึกตอนส่งมอบ"}</span>
          </div>
        </section>

        {next && (
          <section className="nxln-next" aria-label="ขั้นถัดไป">
            <div><b>ขั้นถัดไป: {next.label}</b><span>{next.detail}</span></div>
            <div>{next.button()}</div>
          </section>
        )}

        <div className="nxln-cols">
          <div className="nxln-col">
            <section className="nxln-box" aria-label="เส้นเวลาของใบยืม">
              <div className="nxln-cardh"><h2>เส้นเวลาของใบ</h2><span>ใคร ทำอะไร เมื่อไร</span></div>
              <ol className="nxln-tl" style={{ "--c": loan.tone === "crit" ? "var(--nx-crit)" : "var(--nx-info)" } as CSSProperties}>
                <li className="done">
                  <div className="hd"><b>ขอยืม</b><span>{S.requested.time}</span></div>
                  <p>{[S.requested.by, loan.sourceText].filter(Boolean).join(" · ")}</p>
                </li>
                <li className={S.approved.state}>
                  <div className="hd"><b>อนุมัติ</b><span>{S.approved.state === "next" ? <em>{S.approved.time}</em> : S.approved.time}</span></div>
                  {S.approved.by && <p>โดย {S.approved.by}</p>}
                </li>
                <li className={S.handover.state}>
                  <div className="hd"><b>ส่งมอบเครื่อง</b><span>{S.handover.state === "next" ? <em>{S.handover.time}</em> : S.handover.time}</span></div>
                  {h && record(h, "handover")}
                </li>
                {loan.extensions.map((e, i) => (
                  <li className="done" key={i}>
                    <div className="hd"><b>ต่ออายุการยืม</b><span>{e.from} → {e.to}</span></div>
                    <p>{[e.reason, e.by ? `โดย ${e.by}` : null].filter(Boolean).join(" · ")}</p>
                  </li>
                ))}
                <li className={S.returned.state}>
                  <div className="hd"><b>รับเครื่องคืน</b><span>{S.returned.state === "next" || S.returned.alert ? <em>{S.returned.time}</em> : S.returned.time}</span></div>
                  {r && record(r, "returned")}
                </li>
              </ol>
            </section>

            <section className="nxln-box" aria-label="ของที่ไปกับเครื่อง">
              <div className="nxln-cardh">
                <h2>ของที่ไปกับเครื่อง</h2>
                <span>{h ? (acc.sent ? `ส่งไปด้วย ${acc.sent} รายการ${r ? ` · ได้คืน ${acc.back} รายการ` : ""}` : "ไม่มีของส่งไปด้วย") : loan.status === "cancelled" ? "ไม่ได้ส่งมอบ" : "บันทึกตอนส่งมอบ"}</span>
              </div>
              {loan.accessories.length === 0 ? (
                <div className="nxln-empty">{h ? "ใบนี้ไม่มีของที่ส่งไปกับเครื่อง" : loan.status === "cancelled" ? "ใบถูกยกเลิกก่อนส่งมอบ จึงไม่มีรายการของ" : "รายการของจะขึ้นที่นี่เมื่อบันทึกส่งมอบ"}</div>
              ) : (
                <div className="nxln-cmp">
                  <div className="h k" aria-hidden="true" />
                  <div className="h"><b>{h?.date ?? "—"}</b>ส่งมอบเครื่อง</div>
                  <div className="h"><b className={r ? undefined : "no"}>{r?.date ?? "ยังไม่ถึงขั้นนี้"}</b>รับเครื่องคืน</div>
                  {loan.accessories.map((a) => (
                    <Fragment key={a.name}>
                      <div className="k">{a.name}</div>
                      <div>{a.sent ? <span className="nxln-t ok">ส่งไปด้วย</span> : <span className="no">ไม่ได้ส่งไป</span>}</div>
                      <div>
                        <span className={`nxln-t ${RETURN_TEXT[a.returned].tone}`}>{RETURN_TEXT[a.returned].label}</span>
                        {a.reason && <small>{a.reason}</small>}
                      </div>
                    </Fragment>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="nxln-col">
            {h && r && (
              <section className="nxln-box" aria-label="ต่างจากตอนส่งมอบ">
                <div className="nxln-cardh"><h2>ต่างจากตอนส่งมอบ</h2></div>
                <ul className="nxln-diff">
                  {h.condition && r.condition && h.condition === r.condition
                    ? <li><b className="nxln-t ok">สภาพเครื่องเหมือนเดิม</b><small>{CONDITION[r.condition].label}</small></li>
                    : <li>
                        <b className={`nxln-t ${r.condition ? CONDITION[r.condition].tone : "plain"}`}>{h.condition && r.condition ? "สภาพเครื่องเปลี่ยน" : "เทียบสภาพเครื่องไม่ได้"}</b>
                        <small>{h.condition ? CONDITION[h.condition].label : "ไม่ได้บันทึก"} → {r.condition ? CONDITION[r.condition].label : "ไม่ได้บันทึก"}{r.note ? ` · ${r.note}` : ""}</small>
                      </li>}
                  {acc.sent > 0 && (acc.notBack.length
                    ? <li><b className="nxln-t warn">ของกลับมาไม่ครบ {acc.notBack.length} รายการ</b><small>{acc.notBack.join(", ")}</small></li>
                    : <li><b className="nxln-t ok">ของกลับมาครบ</b><small>{acc.sent} รายการ</small></li>)}
                  <li><b className={`nxln-t ${loan.tone === "ok" ? "ok" : "warn"}`}>{loan.headline}</b>{loan.bar && <small>{loan.bar.main}</small>}</li>
                </ul>
              </section>
            )}

            <section className="nxln-box" aria-label="ผู้ยืม">
              <div className="nxln-cardh"><h2>ผู้ยืม</h2></div>
              <dl className="nxln-facts two">
                {fact("ชื่อ", loan.borrowerFullName)}
                {fact("แผนก", loan.departmentName)}
                {fact("เบอร์ติดต่อ", loan.borrowerPhone)}
                {fact("ช่วงที่ขอยืม", loan.rangeText)}
                {fact("วัตถุประสงค์", loan.purpose, true)}
                {fact("หมายเหตุภายใน", loan.note, true)}
              </dl>
            </section>

            <section className="nxln-box" aria-label="อุปกรณ์">
              <div className="nxln-cardh"><h2>อุปกรณ์</h2><Link className="nxln-clear" href={`/assets/item/${loan.asset.assetId}`}>เปิดหน้าอุปกรณ์</Link></div>
              <dl className="nxln-facts two">
                {fact("ชื่อเครื่อง", loan.asset.name)}
                {fact("รหัส", loan.asset.assetId)}
                {fact("หมวดหมู่", loan.asset.category)}
                {fact("Serial No.", loan.asset.serialNo)}
                {fact("ของที่ต้องส่งไปด้วย (ค่าตั้งต้นของเครื่อง)", loan.asset.baseAccessories.length
                  ? <div className="nxln-tags">{loan.asset.baseAccessories.map((b) => <span key={b}>{b}</span>)}</div>
                  : <span className="nxln-lbl">ไม่มีรายการ</span>, true)}
              </dl>
            </section>
          </div>
        </div>

        {next && (
          <div className="nxln-dock">
            {next.button()}
            <Link className="nxln-btn ic" href={`/loans/${loan.loanNo}/print`} aria-label="พิมพ์ใบยืม"><Printer aria-hidden="true" /></Link>
          </div>
        )}
      </div>

      {dialog === "edit" && (
        <EditLoanDialog
          loanId={loan.id} departments={departments}
          dates={datesEditable ? { start: loan.startISO, end: loan.endISO, otherBookings: loan.otherBookings } : undefined}
          initial={{ borrowerName: loan.borrowerName, borrowerSurname: loan.borrowerSurname, borrowerPhone: loan.borrowerPhone, departmentId: loan.departmentId, purpose: loan.purpose, note: loan.note }}
          controlled={{ open: true, onOpenChange: (o) => { if (!o) setDialog(null); } }}
        />
      )}
      {dialog === "extend" && (
        <ExtendLoanDialog loanId={loan.id} currentEnd={loan.endISO} otherBookings={loan.otherBookings} controlled={{ open: true, onOpenChange: (o) => { if (!o) setDialog(null); } }} />
      )}
      {confirmDialog}
    </div>
  );
}
