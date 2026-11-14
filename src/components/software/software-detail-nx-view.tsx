"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Copy, Eye, EyeOff, KeyRound, Loader2, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { SoftwareFormDialog, type SoftwareFormInit } from "@/app/(main)/software/software-form-dialog";
import { LicenseKeysDialog, type KeyLite } from "@/app/(main)/software/license-keys-dialog";
import { useCancelSoftware, useDeleteSoftware } from "@/app/(main)/software/software-row-actions";
import { LicenseAddonDialog } from "@/app/(main)/software/license-addon-dialog";
import { addLicenseManualSeat, deleteLicenseAddon, deleteLicenseManualSeat, revealSoftwareLicenseKey } from "@/lib/actions/software";
import { addonActive, addonBase, addonEndISO, addonOneTime, addonTag, addonYearly, type AddonRow } from "@/lib/software/addons.pure";
import { withVat } from "@/lib/software/annual-cost";
import { formatDate } from "@/lib/utils";
import { type LedgerHolder, type LicenseVerdictKind, type SeatLedger } from "@/lib/software/license-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-software.css";
import { usePolicy } from "@/components/policy-provider";

export type DetailPlan = {
  id: number;
  name: string;
  used: number;
  /** สิทธิ์รวม (แผน + แพ็กเสริมที่ยังมีผล) */
  total: number | null;
  /** สิทธิ์ของแผนเอง ไม่รวมแพ็กเสริม */
  baseTotal: number | null;
  /** ค่าลิขสิทธิ์ต่อปีของแผนนี้รวมแพ็กเสริม ก่อน VAT · null = ซื้อขาดหรือไม่รู้ราคา */
  yearly: number | null;
  /** ค่าต่อปีของแผนเอง / ของแพ็กเสริมรวมกัน */
  baseYearly: number | null;
  addonYearly: number | null;
  /** ป้ายราคาของแผนเอง เช่น "เหมา 10 ที่นั่ง" */
  priceNote: string | null;
  priceIncludesVat: boolean;
  endISO: string | null;
  /** แพ็กเสริมทั้งหมดของแผน (รวมที่หมดอายุแล้ว — แสดงจาง) */
  addons: AddonRow[];
  /** จ่ายครั้งเดียว (ซื้อขาด) */
  oneTime: number | null;
  /** ราคาต่อที่นั่งต่อปี — ใช้คิดค่าใช้จ่ายของแผนกเมื่อดูเฉพาะแผนนี้ */
  perSeatYear: number | null;
  note: string | null;
  hasLegacyKey: boolean;
  keys: KeyLite[];
  form: SoftwareFormInit;
};

/** ใบสิทธิ์ 1 ใบ (ใบแม่ + แผนย่อย) — ประกอบฝั่ง server ที่ software/[id]/page.tsx */
export type LicenseDetail = {
  id: number;
  name: string;
  logoUrl: string | null;
  sub: string;
  verdict: { kind: LicenseVerdictKind; label: string };
  cancelled: boolean;
  startLabel: string | null;
  endLabel: string | null;
  daysToExpiry: number | null;
  /** อายุสิทธิ์ผ่านไปกี่ % · null = วาดแถบไม่ได้ */
  elapsedPct: number | null;
  yearly: number | null;
  /** ค่าต่อปีของแพ็กเสริมทุกแผนรวมกัน */
  addonYearly: number | null;
  oneTime: number | null;
  todayISO: string;
  plans: DetailPlan[];
  ledger: SeatLedger;
  /** ใบที่นับจากเครื่อง (ทุกที่นั่งที่ไม่ใช่บันทึกมือเป็นเครื่อง) */
  machine: boolean;
  /** ฐานที่ใช้นับที่นั่ง · null = ยังไม่ได้ตั้งค่าแหล่งนับ */
  basis: string | null;
  contract: { contractNo: string; title: string | null } | null;
  iso: { registrationNo: string; name: string; cancelled: boolean } | null;
  vendor: string | null;
  vendorContact: string | null;
  department: string | null;
  assignedAsset: { assetId: string; label: string } | null;
  licenseType: string | null;
  /** ฟอร์มเพิ่มแผนใหม่ในซับสคริปชันนี้ (พรีฟิลด์ตามใบแม่ ล็อกแผนแม่ไว้แล้ว) */
  newPlanInit: SoftwareFormInit;
  groupParentOptions: { id: number; label: string }[];
  /** ตัวเลือกแผนแม่ตอนแก้ไขใบที่ยังไม่มีแผนย่อย */
  parentOptions: { id: number; label: string }[];
};

type Computer = { id: number; assetId: string; deviceName: string | null };

const money = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;
const vars = (v: Record<string, string>) => v as CSSProperties;
const TONE: Record<LicenseVerdictKind, string> = {
  ok: "var(--nx-ok)", expiring: "var(--nx-warn)", over: "var(--nx-crit)", expired: "var(--nx-crit)", cancelled: "var(--nx-muted)",
};
/** คลาสของช่อง/จุด/แถบ ตามลำดับแผนของใบ (แผนที่ 3 เป็นต้นไปใช้ชุดเดียวกัน) — สีจริงอยู่ที่ .nxsw-hue ใน nx-software.css */
/** คีย์ในคลังเกินนี้ = การ์ดคีย์โชว์แบบสรุป (ตัวเลข + เฉพาะคีย์ที่ยังว่าง) */
const KEY_LIST_MAX = 8;
const PLAN_CLASS = ["", "b", "c"];
const planClass = (i: number) => PLAN_CLASS[Math.min(i, PLAN_CLASS.length - 1)];

/** base = สิทธิ์ของแผนเองเมื่อมีแพ็กเสริมเพิ่มที่นั่ง — ส่วนที่แพ็กเสริมเพิ่มเป็นลายขีด พร้อมขีดบางแบ่ง */
function Meter({ used, total, base, cls }: { used: number; total: number; base?: number | null; cls?: string }) {
  const max = Math.max(used, total, 1) * 1.04;
  const over = used > total;
  const split = base != null && base < total ? base : null;
  return (
    <span className="nxsw-meter" role="img" aria-label={`ใช้ ${used} จากสิทธิ์ ${total}${split != null ? ` (แพ็กหลัก ${split} แพ็กเสริม ${total - split})` : ""}`}>
      {split != null && <b className="ad" style={{ left: `${(split / max) * 100}%`, width: `${((total - split) / max) * 100}%` }} />}
      <i className={cls || undefined} style={{ width: `${(Math.min(used, total) / max) * 100}%` }} />
      {split != null && <u className="cut" style={{ left: `${(split / max) * 100}%` }} />}
      {over && <i className="over" style={{ left: `${(total / max) * 100}%`, width: `${((used - total) / max) * 100}%` }} />}
      <u style={{ left: `${(total / max) * 100}%` }} />
    </span>
  );
}

/** คีย์ที่เก็บในตัวลิขสิทธิ์ (แบบเก่า) — ดูค่าจริงต้องมีสิทธิ์ secret:reveal และถูกบันทึก audit ทุกครั้ง */
function LegacyKey({ licenseId, label }: { licenseId: number; label: string }) {
  const [value, setValue] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [pending, start] = useTransition();
  const toggle = () => {
    if (shown) { setShown(false); return; }
    if (value !== null) { setShown(true); return; }
    start(async () => {
      const res = await revealSoftwareLicenseKey(licenseId);
      if (res.ok) { setValue(res.value ?? "-"); setShown(true); } else toast.error(res.error ?? "ไม่สามารถแสดงข้อมูลได้");
    });
  };
  return (
    <li>
      <span><code>{shown ? value ?? "-" : "••••••••"}</code><small style={{ display: "block" }}>{label}</small></span>
      <span style={{ display: "flex" }}>
        {shown && value && (
          <button type="button" className="nxsw-icon" aria-label={`คัดลอก${label}`}
            onClick={() => { void navigator.clipboard.writeText(value).then(() => toast.success("คัดลอกแล้ว"), () => toast.error("คัดลอกไม่สำเร็จ")); }}>
            <Copy className="nxsw-ic" aria-hidden="true" />
          </button>
        )}
        <button type="button" className="nxsw-icon" onClick={toggle} disabled={pending} aria-label={shown ? `ซ่อน${label}` : `แสดง${label}`}>
          {pending ? <Loader2 className="nxsw-ic animate-spin" aria-hidden="true" /> : shown ? <EyeOff className="nxsw-ic" aria-hidden="true" /> : <Eye className="nxsw-ic" aria-hidden="true" />}
        </button>
      </span>
    </li>
  );
}

type ShownRow = { key: string; name: string; counts: number[]; total: number; costYear: number | null; holders: LedgerHolder[]; forced: boolean };

/** หน้ารายละเอียดของใบสิทธิ์ `/software/[id]` — แบบ: docs/mockups/software-detail-nx-minimal-c.html */
export function SoftwareDetailNxView({ detail: d, departments, computers, licenseTypes }: {
  detail: LicenseDetail;
  departments: { id: number; name: string }[];
  computers: Computer[];
  licenseTypes: string[];
}) {
  const LICENSE_EXPIRING_DAYS = usePolicy().alertWindows.license;
  const router = useRouter();
  const multi = d.plans.length > 1;
  const root = d.plans[0];
  const unit = d.machine ? "เครื่อง" : "ที่นั่ง";
  const [opened, setOpened] = useState<Set<string>>(() => new Set(d.ledger.rows[0] ? [d.ledger.rows[0].key] : []));
  const [search, setSearch] = useState("");
  /** ดูบัญชีเฉพาะแผน (ลำดับในใบ) · null = ทุกแผน */
  const [planFilter, setPlanFilter] = useState<number | null>(null);
  const [editPlan, setEditPlan] = useState<DetailPlan | null>(null);
  const [addPlanOpen, setAddPlanOpen] = useState(false);
  /** หน้าต่างแพ็กเสริม: "new" = เพิ่ม · AddonRow = แก้ไข · null = ปิด */
  const [addonFor, setAddonFor] = useState<AddonRow | "new" | null>(null);
  const [keysFor, setKeysFor] = useState<DetailPlan | null>(null);
  const [seatFormOpen, setSeatFormOpen] = useState(false);
  const [seatLabel, setSeatLabel] = useState("");
  const [seatNote, setSeatNote] = useState("");
  const [seatPlan, setSeatPlan] = useState(root.id);
  const [seatPending, startSeat] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const delRoot = useDeleteSoftware(() => router.push("/software"));
  const delPlan = useDeleteSoftware();
  const cancel = useCancelSoftware();
  const [addonPending, startAddon] = useTransition();
  const allAddons = d.plans.flatMap((p) => p.addons.map((a) => ({ a, plan: p })));
  // ถามให้จบก่อนค่อยเริ่ม transition (React 19 — เหมือน removeSeat)
  const removeAddon = async (a: AddonRow) => {
    if (!(await confirm({ title: `ลบแพ็กเสริม "${a.name}"?`, description: a.kind === "seats" && a.quantity ? `สิทธิ์จะลดลง ${a.quantity} ที่นั่ง · ลบแล้วกู้คืนไม่ได้` : "ลบแล้วกู้คืนไม่ได้", tone: "destructive" }))) return;
    startAddon(async () => {
      const r = await deleteLicenseAddon(a.id);
      if (r.ok) { toast.success("ลบแพ็กเสริมแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  const q = search.trim().toLowerCase();
  // แผนที่ลบไปแล้วหลัง refresh — ตัวกรองที่ค้างอยู่ชี้แผนที่ไม่มี ให้กลับเป็นทุกแผน
  const pf = planFilter != null && planFilter < d.plans.length ? planFilter : null;

  // บัญชีที่แสดง: กรองตามแผนที่เลือก (จำนวน ช่อง ค่าใช้จ่าย เหลือเฉพาะแผนนั้น) แล้วค้นหา
  // ค้นหา: แถวที่ชื่อแผนกตรงแสดงผู้ถือครบ · แถวที่ผู้ถือตรงกางให้เองและเหลือเฉพาะคนที่ตรง
  const rows = useMemo<ShownRow[]>(() => {
    const all = [...d.ledger.rows, ...(d.ledger.manual ? [d.ledger.manual] : [])];
    const scoped = all.flatMap((r): ShownRow[] => {
      if (pf == null) return [{ ...r, forced: false }];
      const n = r.counts[pf] ?? 0;
      if (!n) return [];
      const per = d.plans[pf].perSeatYear;
      return [{ key: r.key, name: r.name, counts: r.counts.map((c, i) => (i === pf ? c : 0)), total: n, costYear: per != null ? n * per : null, holders: r.holders.filter((h) => h.plan === pf), forced: false }];
    });
    // แถว "ที่นั่งที่บันทึกมือ" อยู่ท้ายเสมอ ที่เหลือเรียงจากมากไปน้อย (ลำดับเดิมของบัญชีคิดจากทุกแผน)
    const sorted = pf == null ? scoped : [...scoped].sort((a, b) => Number(a.key === "__manual") - Number(b.key === "__manual") || b.total - a.total || a.name.localeCompare(b.name, "th"));
    if (!q) return sorted;
    return sorted.flatMap((r) => {
      if (r.name.toLowerCase().includes(q)) return [r];
      const hit = r.holders.filter((h) => h.label.toLowerCase().includes(q) || (h.detail ?? "").toLowerCase().includes(q));
      return hit.length ? [{ ...r, holders: hit, forced: true }] : [];
    });
  }, [d.ledger, d.plans, pf, q]);

  const scope = pf == null ? d.plans : [d.plans[pf]];
  const scopeUsed = scope.reduce((s, p) => s + p.used, 0);
  const scopeEntitled = scope.every((p) => p.total != null) ? scope.reduce((s, p) => s + (p.total ?? 0), 0) : null;
  const scopeFree = pf == null ? d.ledger.freeTotal : d.ledger.free[pf] ?? 0;
  const scopeFreeCost = pf == null ? d.ledger.freeCostYear : d.plans[pf].perSeatYear != null ? scopeFree * (d.plans[pf].perSeatYear as number) : null;
  const scopeOver = scope.reduce((s, p) => s + (p.total != null ? Math.max(0, p.used - p.total) : 0), 0);
  const scopeYearly = pf == null ? d.yearly : d.plans[pf].yearly;
  const scopeManual = pf == null ? d.ledger.manual?.total ?? 0 : d.ledger.manual?.counts[pf] ?? 0;
  const deptCount = rows.filter((r) => r.key !== "__manual").length;

  const addSeat = () => {
    if (!seatLabel.trim()) { toast.error("กรุณาระบุชื่อหรืออีเมลที่ถือที่นั่งนี้"); return; }
    startSeat(async () => {
      const r = await addLicenseManualSeat(seatPlan, seatLabel, seatNote);
      if (r.ok) { toast.success("เพิ่มที่นั่งแล้ว"); setSeatLabel(""); setSeatNote(""); setSeatFormOpen(false); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  // ถามให้จบก่อนค่อยเริ่ม transition (ถามใน transition แล้วหน้าต่างยืนยันไม่ขึ้น — React 19)
  const removeSeat = async (id: number, name: string) => {
    if (!(await confirm({ title: `ลบ "${name}" ออกจากรายการ?`, description: "จำนวนที่นั่งที่ใช้จะลดลง 1", tone: "destructive" }))) return;
    startSeat(async () => {
      const r = await deleteLicenseManualSeat(id);
      if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  const tone = d.cancelled || d.daysToExpiry == null ? null : d.daysToExpiry <= 30 ? "var(--nx-crit)" : d.daysToExpiry <= LICENSE_EXPIRING_DAYS ? "var(--nx-warn)" : null;
  const expired = d.daysToExpiry != null && d.daysToExpiry < 0;
  const leftText = d.endLabel == null ? "ไม่มีวันหมดอายุ" : expired ? `หมดอายุแล้ว ${-(d.daysToExpiry ?? 0)} วัน` : `เหลือ ${d.daysToExpiry} วัน`;
  const manualCount = d.ledger.manual?.total ?? 0;
  const allKeys = d.plans.flatMap((p) => p.keys.map((k) => ({ ...k, plan: p.name })));
  const keyFree = allKeys.filter((k) => k.status === "available").length;
  const keyCompact = allKeys.length > KEY_LIST_MAX;
  const shownKeys = keyCompact ? allKeys.filter((k) => k.status === "available") : allKeys;
  const notes = d.plans.filter((p) => p.note);
  const costShown = d.yearly ?? d.oneTime;
  // แผนที่มีแพ็กเสริมเพิ่มที่นั่ง เช่น "หลัก 10 + เสริม 10"
  const seatSplit = d.plans
    .filter((p) => p.total != null && p.baseTotal !== p.total)
    .map((p) => `${multi ? `${p.name} ` : "หลัก "}${p.baseTotal ?? 0} + เสริม ${(p.total ?? 0) - (p.baseTotal ?? 0)}`)
    .join(" · ");

  return (
    <div className={`nxr nxrp nxsw${multi ? " nxsw-hue" : ""}`}>
      {confirmDialog}
      {delRoot.dialog}
      {delPlan.dialog}
      <div className="nxr-wrap nx-enter">
        <div className="nxsw-back">
          <div className="nxsw-crumb">
            <Link href="/software" className="nxr-btn"><ChevronLeft aria-hidden="true" />กลับทะเบียนลิขสิทธิ์</Link>
            <span>ลิขสิทธิ์ซอฟต์แวร์ / <b>{d.name}</b></span>
          </div>
          <div className="nxsw-acts">
            {!multi && <button type="button" className="nxr-btn" onClick={() => setEditPlan(root)}><Pencil aria-hidden="true" />แก้ไขข้อมูล</button>}
            <DropdownMenu>
              <DropdownMenuTrigger className="nxsw-more" aria-label={`การจัดการอื่นของ ${d.name}`}><MoreHorizontal className="nxsw-ic" aria-hidden="true" /></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem className="min-h-11 text-sm" disabled={cancel.pending} onSelect={() => cancel.toggle(d.id, d.cancelled)}>
                  {d.cancelled ? "เปิดใช้งานอีกครั้ง" : "ยกเลิกการใช้งาน"}
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 text-sm text-destructive focus:text-destructive" disabled={delRoot.pending} onSelect={() => void delRoot.remove(d.id, d.name)}>
                  ลบ (ย้ายไปถังขยะ)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* การ์ดสรุป: ต้นขั้ว (ตัวตนของสิทธิ์) · อายุสิทธิ์ · แถวแผน */}
        <section className={`nx-card nxsw-cert${d.cancelled ? " off" : ""}`}>
          <div className="nxsw-stub">
            <div className="nxsw-id">
              <span className="nxsw-logo" aria-hidden="true">
                {d.logoUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={d.logoUrl} alt="" />
                  : d.name.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <h1>{d.name}</h1>
                <p>{d.sub || "ไม่ได้ระบุผู้ผลิต"}</p>
              </div>
            </div>
            <span className="nxsw-verdict" style={vars({ "--c": TONE[d.verdict.kind] })}>{d.verdict.label}</span>
          </div>
          <div className="nxsw-cb">
            <div className="nxsw-ct">
              <div className="nxsw-life">
                <p className="nxsw-h"><span>อายุสิทธิ์</span></p>
                <p className="left" style={tone ? { color: tone } : undefined}>{leftText}</p>
                {d.endLabel == null ? (
                  <div className="nxsw-span none" />
                ) : (
                  <div className={`nxsw-span${expired ? " exp" : ""}`} role="img" aria-label={d.elapsedPct != null ? `อายุสิทธิ์ผ่านไป ${Math.round(d.elapsedPct)}%` : `หมดอายุ ${d.endLabel}`}>
                    {!expired && d.elapsedPct != null && (
                      <>
                        <i style={vars({ left: `${d.elapsedPct}%`, ...(tone ? { "--c": tone } : {}) })} />
                        <u style={{ left: `${d.elapsedPct}%` }} />
                      </>
                    )}
                  </div>
                )}
                <div className="dates"><span>{d.startLabel ?? "—"}</span><span>{d.endLabel ?? "ไม่มีวันหมดอายุ"}</span></div>
              </div>
              <div className="nxsw-money">
                <div>
                  <small>{d.yearly != null ? "ค่าลิขสิทธิ์ต่อปี (ก่อน VAT)" : d.oneTime != null ? "จ่ายครั้งเดียว (ก่อน VAT)" : "ค่าลิขสิทธิ์"}</small>
                  <b>{d.yearly != null ? money(d.yearly) : d.oneTime != null ? money(d.oneTime) : "—"}</b>
                  {d.yearly != null && d.addonYearly != null && <small>หลัก {money(d.yearly - d.addonYearly)} + เสริม {money(d.addonYearly)}</small>}
                  {costShown != null && <small>รวม VAT {money(withVat(costShown))}</small>}
                </div>
                <div>
                  <small>ที่นั่งที่ใช้อยู่</small>
                  <b>{d.ledger.used}{d.ledger.entitled != null && <> <span>จากสิทธิ์ {d.ledger.entitled}</span></>}</b>
                  {seatSplit && <small>{seatSplit}</small>}
                </div>
              </div>
            </div>
            <div className="nxsw-plans">
              {d.plans.map((p, pi) => {
                const hasAddons = p.addons.length > 0;
                // แผนที่มีแพ็กเสริม: ราคาในแถวนี้เป็นของแผนเอง (แพ็กเสริมแสดงแยกด้านล่าง)
                const perSeat = p.priceNote ?? (p.perSeatYear != null && !hasAddons ? `${money(p.perSeatYear)} ต่อที่นั่ง` : null);
                const ownYearly = hasAddons ? p.baseYearly : p.yearly;
                return (
                  <div key={p.id} className="nxsw-prow">
                    <span className="pn">{multi && <i className={`dot ${planClass(pi)}`.trim()} aria-hidden="true" />}{multi ? p.name : hasAddons ? "แพ็กเกจหลัก" : "สิทธิ์ที่ซื้อ"}</span>
                    {p.total != null ? <Meter used={p.used} total={p.total} base={p.baseTotal} cls={planClass(pi)} /> : <span />}
                    <span className="pv">
                      {p.used}{p.total != null ? ` / ${p.total}` : ""}
                      {p.total == null ? <small>ไม่ได้ระบุจำนวนสิทธิ์</small> : p.used > p.total ? <small className="over">เกิน {p.used - p.total}</small> : <small>ว่าง {p.total - p.used}</small>}
                    </span>
                    <span className="pp">
                      {ownYearly != null ? `${money(ownYearly)} ต่อปี` : p.oneTime != null && !hasAddons ? `${money(p.oneTime)} ซื้อขาด` : "ไม่ได้ระบุราคา"}
                      {perSeat && <small>{perSeat}</small>}
                    </span>
                    <span className="pa">
                      {/* ใบแผนเดียวที่มีแพ็กเสริม: แก้แพ็กหลักได้จากแถวนี้ด้วย (เหมือนแถวแพ็กเสริมด้านล่าง) */}
                      {!multi && hasAddons && (
                        <button type="button" className="nxsw-icon" aria-label="แก้ไขแพ็กเกจหลัก" onClick={() => setEditPlan(p)}><Pencil className="nxsw-ic" aria-hidden="true" /></button>
                      )}
                      {multi && (
                        <>
                          <button type="button" className="nxsw-icon" aria-label={`แก้ไขแผน ${p.name}`} onClick={() => setEditPlan(p)}><Pencil className="nxsw-ic" aria-hidden="true" /></button>
                          {/* ใบแม่ลบจากเมนู … ด้านบน (ลบทั้งใบ) — ตรงนี้ลบได้เฉพาะแผนย่อย */}
                          {p.id !== d.id && (
                            <button type="button" className="nxsw-icon dng" aria-label={`ลบแผน ${p.name}`} disabled={delPlan.pending} onClick={() => void delPlan.remove(p.id, `${d.name} ${p.name}`)}>
                              <Trash2 className="nxsw-ic" aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
              {/* แพ็กเกจเสริม: ซื้อเพิ่มจากแพ็กหลัก ชนิดเพิ่มที่นั่งใช้สิทธิ์ร่วมกับแผนที่ผูก (ต่างจากแผนย่อยที่แยกโควต้า) */}
              {allAddons.length > 0 && (
                <div className="nxsw-pkh">
                  <span>แพ็กเกจเสริม · {allAddons.length} รายการ</span>
                  {d.addonYearly != null && <span>รวม <b>{money(d.addonYearly)}</b> ต่อปี</span>}
                </div>
              )}
              {allAddons.map(({ a, plan }) => {
                const end = addonEndISO(a, plan.endISO);
                const live = addonActive(a, plan.endISO, d.todayISO);
                const tag = addonTag(a);
                const yr = addonYearly(a);
                const once = addonOneTime(a);
                const when = [
                  a.kind === "other" && "ไม่เพิ่มที่นั่ง",
                  multi && `แผน ${plan.name}`,
                  a.startISO && `เริ่ม ${formatDate(a.startISO)}`,
                  !live ? `หมดอายุแล้ว${end ? ` ${formatDate(end)}` : ""}` : a.followMainExpiry ? "หมดอายุพร้อมแพ็กหลัก" : end ? `หมดอายุ ${formatDate(end)}` : null,
                ].filter(Boolean).join(" · ");
                const unitWord = a.kind === "seats" ? "ที่นั่ง" : a.unit || "หน่วย";
                return (
                  <div key={a.id} className={`nxsw-ad${live ? "" : " off"}`}>
                    <span className="an">{tag && <span className={`tag${a.kind === "seats" ? " seat" : ""}`}>{tag}</span>}{a.name}{when && <small>{when}</small>}</span>
                    <span className="pp">
                      {yr != null ? `${money(yr)} ต่อปี` : once != null ? `${money(once)} ครั้งเดียว` : a.billingCycle === "free" ? "ไม่มีค่าใช้จ่าย" : "ไม่ได้ระบุราคา"}
                      {addonBase(a) > 0 && (
                        <small>{a.priceMode === "flat" ? "เหมา" : `${unitWord}ละ`} {money(a.price ?? 0)}{a.billingCycle === "monthly" ? " ต่อเดือน" : a.billingCycle === "annual" ? " ต่อปี" : ""}{a.priceIncludesVat ? " รวม VAT" : ""}</small>
                      )}
                    </span>
                    <span className="pa">
                      <button type="button" className="nxsw-icon" aria-label={`แก้ไขแพ็กเสริม ${a.name}`} onClick={() => setAddonFor(a)}><Pencil className="nxsw-ic" aria-hidden="true" /></button>
                      <button type="button" className="nxsw-icon dng" aria-label={`ลบแพ็กเสริม ${a.name}`} disabled={addonPending} onClick={() => void removeAddon(a)}><Trash2 className="nxsw-ic" aria-hidden="true" /></button>
                    </span>
                  </div>
                );
              })}
              <div className="nxsw-addrow">
                <button type="button" className="nxsw-addp" onClick={() => setAddonFor("new")}><Plus className="nxsw-ic" aria-hidden="true" />เพิ่มแพ็กเกจเสริม</button>
                {/* ซื้อเพิ่มอีกแผนในซับสคริปชันเดียวกันได้ทีหลัง (เช่น เริ่มจาก M365 Basic แล้วเพิ่ม Standard) */}
                <button type="button" className="nxsw-addp" onClick={() => setAddPlanOpen(true)}><Plus className="nxsw-ic" aria-hidden="true" />เพิ่มแผนในซับสคริปชันนี้</button>
              </div>
            </div>
          </div>
        </section>

        <div className="nxsw-dt">
          {/* บัญชีที่นั่งรายแผนก: 1 แถว = 1 แผนก · 1 ช่อง = 1 ที่นั่ง · ปิดด้วยแถวยังว่างและยอดรวม */}
          <section className="nx-card nxsw-ledger">
            <div className="nxsw-lh">
              <div>
                <h2>{d.machine ? "สิทธิ์ไปอยู่ที่เครื่องของแผนกไหน" : "สิทธิ์ไปอยู่ที่แผนกไหน"}</h2>
                <p>
                  {d.basis
                    ? `${deptCount} แผนก · นับจาก${d.basis}${d.machine ? " ใช้แผนกของเครื่องในทะเบียนอุปกรณ์" : ""}${manualCount ? " และที่นั่งที่บันทึกมือ" : ""}`
                    : "ยังไม่ได้ตั้งค่าแหล่งนับที่นั่ง แก้ไขข้อมูลลิขสิทธิ์เพื่อเลือกว่าจะนับจากอะไร"}
                </p>
              </div>
            </div>
            <div className="nxsw-ltools">
              {multi ? (
                <div className="nx-seg" role="group" aria-label="ดูเฉพาะแผน">
                  <button type="button" aria-pressed={pf == null} onClick={() => setPlanFilter(null)}>ทุกแผน {d.ledger.used}</button>
                  {d.plans.map((p, pi) => (
                    <button key={p.id} type="button" aria-pressed={pf === pi} onClick={() => setPlanFilter(pi)}>{p.name} {p.used}</button>
                  ))}
                </div>
              ) : <span />}
              <label className="nxr-search">
                <Search aria-hidden="true" />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={d.machine ? "ค้นหาเครื่อง ผู้ใช้ หรือแผนก" : "ค้นหาชื่อ หรือแผนก"} aria-label="ค้นหาผู้ถือที่นั่ง" />
              </label>
            </div>
            <div className="nxsw-lkey">
              <span>1 ช่อง = 1 ที่นั่ง</span>
              {multi
                ? d.plans.map((p, i) => (pf == null || pf === i ? <span key={p.id}><i className={planClass(i) || undefined} />{p.name}</span> : null))
                : <span><i />ใช้อยู่</span>}
              {scopeManual > 0 && <span><i className="m" />บันทึกมือ</span>}
              {scopeFree > 0 && <span><i className="f" />ยังว่าง</span>}
            </div>

            {rows.length === 0 && (
              <p className="nxsw-empty">{q ? "ไม่พบผู้ถือที่นั่งที่ตรงกับคำค้น" : "ยังไม่มีใครถือที่นั่งของใบนี้"}</p>
            )}
            {rows.map((row) => {
              const isManual = row.key === "__manual";
              const open = row.forced || opened.has(row.key);
              return (
                <div key={row.key}>
                  <button type="button" className="nxsw-lrow" aria-expanded={open}
                    onClick={() => setOpened((prev) => { const n = new Set(prev); if (n.has(row.key)) n.delete(row.key); else n.add(row.key); return n; })}>
                    <ChevronRight className="nxsw-ic" aria-hidden="true" />
                    <span className="dn">{row.name}</span>
                    <span className="nxsw-cellrow" aria-hidden="true">
                      {row.counts.flatMap((n, pi) => Array.from({ length: n }, (_, k) => <i key={`${pi}-${k}`} className={(isManual ? "m" : planClass(pi)) || undefined} />))}
                    </span>
                    <span className="cn">{row.total}<small>{isManual ? "ที่นั่ง" : unit}</small></span>
                    <span className="cm">{row.costYear != null ? `${money(row.costYear)} ต่อปี` : "—"}</span>
                  </button>
                  {open && (
                    <ul className="nxsw-hold">
                      {row.holders.map((h, i) => (
                        <li key={h.manualId != null ? `m${h.manualId}` : i}>
                          <span className="who">{h.label}{h.detail && <small>{h.detail}</small>}</span>
                          {multi ? <span className="pl"><i className={(isManual ? "m" : planClass(h.plan)) || undefined} aria-hidden="true" />{d.plans[h.plan]?.name}</span> : <span />}
                          {h.manualId != null ? (
                            <button type="button" className="nxsw-icon dng" aria-label={`ลบ ${h.label} ออกจากที่นั่ง`} disabled={seatPending} onClick={() => void removeSeat(h.manualId as number, h.label)}>
                              <Trash2 className="nxsw-ic" aria-hidden="true" />
                            </button>
                          ) : <span />}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
            {!q && scopeFree > 0 && (
              <div className="nxsw-lrow free">
                <span />
                <span className="dn">ยังว่าง</span>
                <span className="nxsw-cellrow" aria-hidden="true">{Array.from({ length: scopeFree }, (_, k) => <i key={k} className="f" />)}</span>
                <span className="cn">{scopeFree}<small>{unit}</small></span>
                <span className="cm">{scopeFreeCost != null ? `${money(scopeFreeCost)} ต่อปี` : "—"}</span>
              </div>
            )}
            {!q && (
              <div className={`nxsw-lrow sum${scopeOver > 0 ? " over" : ""}`}>
                <span />
                <span className="dn">
                  {scopeEntitled == null ? "รวมที่ใช้อยู่" : scopeOver > 0 ? `ใช้เกินสิทธิ์ที่ซื้อ ${scopeOver} ${unit}` : "รวมเท่ากับสิทธิ์ที่ซื้อ"}
                  {pf != null && ` ของแผน ${d.plans[pf].name}`}
                </span>
                <span className="eq">
                  {/* ใช้เกินสิทธิ์: ใช้อยู่ + ยังว่าง ไม่เท่ากับสิทธิ์ที่ซื้อ (แผนที่ว่างชดเชยแผนที่เกินไม่ได้) — บอกสองตัวเลขตรง ๆ */}
                  {scopeEntitled == null ? "ไม่ได้ระบุจำนวนสิทธิ์ที่ซื้อ" : scopeOver > 0 ? `ใช้อยู่ ${scopeUsed} · สิทธิ์ที่ซื้อ ${scopeEntitled}` : `ใช้อยู่ ${scopeUsed}${scopeFree ? ` + ยังว่าง ${scopeFree}` : ""}`}
                </span>
                <span className="cn">{scopeEntitled ?? scopeUsed}<small>{unit}</small></span>
                <span className="cm">{scopeYearly != null ? `${money(scopeYearly)} ต่อปี` : "—"}</span>
              </div>
            )}
          </section>

          {/* คอลัมน์ขวา: สิ่งที่ยืนยันสิทธิ์ขึ้นก่อน (จอแคบการ์ดใบนี้ย้ายไปอยู่เหนือบัญชี — กฎ .nxsw-first) */}
          <div className="nxsw-col">
            <section className="nx-card nxsw-first">
              <div className="nxsw-ch"><h2>สิ่งที่ยืนยันสิทธิ์</h2></div>
              <dl className="nxsw-facts">
                {/* เอกสารซื้อ (ใบเสนอราคา/ใบส่งของ/ใบกำกับภาษี) แนบไว้ที่สัญญา ไม่ใช่ที่นี่ — กันแนบไฟล์ซ้ำ 2 ที่ */}
                <div>
                  <dt>สัญญา / เอกสารซื้อ</dt>
                  <dd>{d.contract ? <><Link href={`/contracts/${d.contract.contractNo}`}>{d.contract.contractNo}</Link>{d.contract.title && <small>{d.contract.title}</small>}</> : "ยังไม่ได้ผูกสัญญา"}</dd>
                </div>
                <div>
                  <dt>ทะเบียน ISO</dt>
                  <dd>
                    {d.iso ? (
                      <><Link href={`/software/register/${encodeURIComponent(d.iso.registrationNo)}`}>{d.iso.registrationNo}</Link><small>{d.iso.name} · {d.iso.cancelled ? "ยกเลิกใช้งาน" : "ใช้งานอยู่"}</small></>
                    ) : (
                      <>ยังไม่ได้ขึ้นทะเบียน<small><Link href="/software/register">ไปเพิ่มในทะเบียนซอฟต์แวร์</Link></small></>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>ผู้ขาย</dt>
                  <dd>{d.vendor ?? "—"}{d.vendorContact && <small>ผู้ติดต่อ {d.vendorContact}</small>}</dd>
                </div>
                {d.licenseType && <div><dt>ประเภทลิขสิทธิ์</dt><dd>{d.licenseType}</dd></div>}
                {d.department && <div><dt>แผนกที่ดูแล</dt><dd>{d.department}</dd></div>}
                {d.assignedAsset && <div><dt>ผูกกับอุปกรณ์</dt><dd><Link href={`/assets/item/${d.assignedAsset.assetId}`}>{d.assignedAsset.label}</Link></dd></div>}
              </dl>
            </section>

            <section className="nx-card">
              <div className="nxsw-ch"><h2>คีย์ลิขสิทธิ์</h2><span><b>{allKeys.length}</b> คีย์ในคลัง{allKeys.length > 0 && ` · ว่าง ${keyFree}`}</span></div>
              {/* คีย์เยอะ (เช่น Windows 10 Pro 57 คีย์) ไล่ครบทุกอันจะยืดการ์ดยาวหลายพัน px — คีย์ที่ผูกเครื่องแล้วเห็นใน
                  บัญชีที่นั่งทางซ้ายอยู่แล้ว การ์ดนี้จึงโชว์แค่ตัวเลข + คีย์ที่ยังว่าง ส่วนรายการเต็มอยู่ในหน้าต่าง "จัดการคีย์" */}
              {keyCompact && (
                <div className="nxsw-kc">
                  <dl className="nxsw-ksum">
                    <div><dt>ทั้งหมด</dt><dd>{allKeys.length}</dd></div>
                    <div><dt>ผูกเครื่องแล้ว</dt><dd>{allKeys.length - keyFree}</dd></div>
                    <div><dt>ยังว่าง</dt><dd>{keyFree}</dd></div>
                  </dl>
                  <Meter used={allKeys.length - keyFree} total={allKeys.length} />
                  <p className="nxsw-kh">{keyFree > 0 ? "คีย์ที่ยังว่าง" : "คีย์ผูกเครื่องครบทุกอันแล้ว"}</p>
                </div>
              )}
              <ul className="nxsw-keys">
                {shownKeys.map((k) => (
                  <li key={k.id}>
                    <code>•••••-{k.masked}</code>
                    <small>
                      {multi && `${k.plan} · `}
                      {k.assetId ? <Link href={`/assets/item/${k.assetId}`} className="nxsw-lnk">{k.assetId}{k.deviceName ? ` · ${k.deviceName}` : ""}</Link> : "ยังอยู่ในคลัง"}
                    </small>
                  </li>
                ))}
                {d.plans.filter((p) => p.hasLegacyKey).map((p) => (
                  <LegacyKey key={p.id} licenseId={p.id} label={multi ? `คีย์ที่บันทึกในตัวลิขสิทธิ์ (${p.name})` : "คีย์ที่บันทึกในตัวลิขสิทธิ์"} />
                ))}
                {allKeys.length === 0 && !d.plans.some((p) => p.hasLegacyKey) && <li><small>ยังไม่มีคีย์ในคลัง</small></li>}
              </ul>
              {keyCompact && <p className="nxsw-kn">เครื่องที่ถือคีย์ดูได้ในบัญชีที่นั่งทางซ้าย · ดูหรือถอดคีย์ทีละอันกด “จัดการคีย์”</p>}
              <div className="nxsw-cfoot nxsw-acts">
                {d.plans.map((p) => (
                  <button key={p.id} type="button" className="nxr-btn" onClick={() => setKeysFor(p)}><KeyRound aria-hidden="true" />{multi ? `จัดการคีย์ ${p.name}` : "จัดการคีย์"}</button>
                ))}
              </div>
            </section>

            <section className="nx-card">
              <div className="nxsw-ch"><h2>ที่นั่งที่บันทึกมือ</h2><span><b>{manualCount}</b> รายการ</span></div>
              <div className="nxsw-manual">
                <p>ใช้กับที่นั่งที่ไม่ใช่พนักงานและไม่ใช่เครื่อง เช่น เมลกลางของแผนก ซึ่งกินสิทธิ์จริงแต่นับจากทะเบียนไม่ได้ รายการที่เพิ่มจะขึ้นในบัญชี และลบได้จากแถว “ที่นั่งที่บันทึกมือ” ของบัญชี</p>
                {seatFormOpen ? (
                  <form className="nxsw-mform" onSubmit={(e) => { e.preventDefault(); addSeat(); }}>
                    <input className="nxsw-in" value={seatLabel} onChange={(e) => setSeatLabel(e.target.value)} placeholder="อีเมลหรือชื่อที่ถือที่นั่ง เช่น hr@semed.co.th" aria-label="ชื่อหรืออีเมลที่ถือที่นั่ง" autoFocus />
                    <input className="nxsw-in" value={seatNote} onChange={(e) => setSeatNote(e.target.value)} placeholder="หมายเหตุ (ไม่บังคับ) เช่น เมลกลางแผนกบุคคล" aria-label="หมายเหตุ" />
                    {multi && (
                      <Select className="nxsw-in" value={seatPlan} onChange={(e) => setSeatPlan(Number(e.target.value))} aria-label="แผนที่ที่นั่งนี้ใช้">
                        {d.plans.map((p) => <option key={p.id} value={p.id}>แผน {p.name}</option>)}
                      </Select>
                    )}
                    <div className="nxsw-acts">
                      <button type="submit" className="nxr-btn pri" disabled={seatPending}>เพิ่มที่นั่ง</button>
                      <button type="button" className="nxr-btn" onClick={() => setSeatFormOpen(false)}>ยกเลิก</button>
                    </div>
                  </form>
                ) : (
                  <div><button type="button" className="nxr-btn" onClick={() => setSeatFormOpen(true)}><Plus aria-hidden="true" />เพิ่มที่นั่งที่บันทึกมือ</button></div>
                )}
              </div>
            </section>

            {notes.map((p) => (
              <section key={p.id} className="nx-card">
                <div className="nxsw-ch"><h2>{multi ? `หมายเหตุของแผน ${p.name}` : "หมายเหตุ"}</h2></div>
                <p className="nxsw-note">{p.note}</p>
              </section>
            ))}
          </div>
        </div>
      </div>

      {/* หน้าต่างเดิมของโมดูล — key ให้ค่าตั้งต้นของฟอร์มเริ่มใหม่ทุกครั้งที่เปลี่ยนแผน */}
      {editPlan && (
        <SoftwareFormDialog key={`e${editPlan.id}`} open onOpenChange={(o) => { if (!o) setEditPlan(null); }} init={editPlan.form}
          departments={departments} licenseTypes={licenseTypes} computers={computers}
          parentOptions={multi ? d.groupParentOptions.filter((o) => o.id !== editPlan.id) : d.parentOptions} />
      )}
      {addPlanOpen && (
        <SoftwareFormDialog key="new-plan" open onOpenChange={(o) => { if (!o) setAddPlanOpen(false); }} init={d.newPlanInit}
          departments={departments} licenseTypes={licenseTypes} computers={computers} parentOptions={d.groupParentOptions} />
      )}
      {addonFor && (
        <LicenseAddonDialog key={addonFor === "new" ? "addon-new" : `addon-${addonFor.id}`} open onOpenChange={(o) => { if (!o) setAddonFor(null); }}
          softwareName={d.name} todayISO={d.todayISO} addon={addonFor === "new" ? undefined : addonFor}
          plans={d.plans.map((p) => ({ id: p.id, name: p.name, baseTotal: p.baseTotal, endISO: p.endISO }))} />
      )}
      {keysFor && (
        <LicenseKeysDialog key={`k${keysFor.id}`} open onOpenChange={(o) => { if (!o) setKeysFor(null); }}
          licenseId={keysFor.id} softwareName={multi ? `${d.name} ${keysFor.name}` : d.name}
          // หลังเพิ่ม/ผูกคีย์ หน้า refresh แล้วได้รายการคีย์ชุดใหม่ — อ่านจากข้อมูลล่าสุดของแผนเดียวกัน ไม่ใช่สำเนาตอนกดเปิด
          keys={d.plans.find((p) => p.id === keysFor.id)?.keys ?? keysFor.keys} computers={computers} />
      )}
    </div>
  );
}
