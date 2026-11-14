"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { formatDate, formatDateTime, TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";
import { downloadCsv } from "@/lib/export/csv";
import {
  Package, Wrench, User, Boxes, Building2, MapPin, AppWindow, Store, ArrowLeftRight, FileText, Download,
  ClipboardList, ShoppingCart, Wallet, Receipt, Map as MapIcon, Bell, Shield, ListChecks, Award, CalendarClock, LogIn, FileSignature, Puzzle, Ticket, KeyRound,
  ChevronLeft, ChevronRight, Search,
} from "lucide-react";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/settings/nx-settings-access.css";
import { LOGIN_FAIL_ENTITY, LOG_RANGES, LOG_RANGE_DEFAULT, isoDaysBack, logRangeLabel, type LogActionFilter, type LogRange, type LogRangeKey } from "@/lib/logs-filter";
import { CLIENT_KIND_LABEL, clientInfoLabel, type ClientInfo, type ClientKind, type OfficeIp } from "@/lib/client-info.pure";
import { OfficeIpsDialog } from "@/components/logs/office-ips-dialog";
import { Box, Building2 as BuildingIcon, Laptop, MapPinned, Smartphone, Tablet, UserRound, Wifi } from "lucide-react";
import { groupLogRows, humanizeLogSummary, logItemDetail, logTag, logVerb, showLogRef, type AssetBrief, type LogTagKey } from "@/lib/logs-display.pure";

export type LogRow = {
  id: number;
  entity: string;
  entityId: number | null;
  entityRef: string | null;
  action: "create" | "update" | "delete" | "view";
  summary: string | null;
  byEmail: string | null;
  createdAt: string;
  /** แถวของอุปกรณ์: ข้อมูลเครื่องตอนนี้ · null = หาเครื่องไม่เจอแล้ว (ลบถาวร/เปลี่ยนรหัส) · ไม่มี key = ไม่ใช่แถวอุปกรณ์ */
  dev?: AssetBrief | null;
  /** แถวหน้าสาธารณะ/ล็อกอินไม่สำเร็จ: อุปกรณ์ผู้เข้าชม (null = บันทึกก่อนเริ่มเก็บ) + เครือข่าย (null = ยังไม่ตั้ง IP ของบริษัท) */
  visitor?: { client: ClientInfo | null; net: string | null };
};

const TAG: Record<LogTagKey, { label: string; tone?: "ok" | "info" | "bad" | "warn" }> = {
  create: { label: "เพิ่ม", tone: "ok" },
  update: { label: "แก้ไข", tone: "info" },
  delete: { label: "ลบ", tone: "bad" },
  view: { label: "เปิดดูความลับ", tone: "warn" },
  login: { label: "เข้าสู่ระบบไม่สำเร็จ", tone: "bad" },
  lock: { label: "ล็อกงวด", tone: "warn" },
  public: { label: "ค้นจากหน้าสาธารณะ" },
};
const tagOf = (r: LogRow) => {
  const k = logTag(r);
  return k === "lock" && (r.summary ?? "").startsWith("ปลด") ? { label: "ปลดล็อกงวด", tone: "warn" as const } : TAG[k];
};

// เดิมมีแค่ 11 คีย์ ทั้งที่ logAudit() ทั่วระบบใช้ entity string ~30 แบบ — ค่าที่ไม่ match
// (budget_line, login_fail, asset_movement ฯลฯ) หลุดเป็น snake_case ดิบใน dropdown ภาษาไทย
const ENTITY: Record<string, { label: string; icon: typeof Package }> = {
  asset: { label: "อุปกรณ์", icon: Package },
  asset_movement: { label: "การเคลื่อนไหวอุปกรณ์", icon: ArrowLeftRight },
  component: { label: "ชิ้นส่วนอุปกรณ์", icon: Puzzle },
  stock_item: { label: "คลังวัสดุ", icon: Boxes },
  stock: { label: "คลังวัสดุ", icon: Boxes },
  repair: { label: "งานซ่อม", icon: Wrench },
  maintenance_visit: { label: "ช่างเข้าหน้างาน", icon: Wrench },
  repair_request: { label: "คำร้องแจ้งซ่อม", icon: Wrench },
  ticket: { label: "ใบซ่อม", icon: Ticket },
  ticket_upload: { label: "ไฟล์แนบใบซ่อม", icon: Ticket },
  request: { label: "คำร้อง", icon: ClipboardList },
  procurement_request: { label: "คำขอเบิก/จัดซื้อ", icon: ShoppingCart },
  loan: { label: "ยืม-คืน", icon: ClipboardList },
  budget_line: { label: "รายการงบ", icon: Wallet },
  budget_plan: { label: "แผนงบ", icon: Wallet },
  budget_project: { label: "โครงการ (งบ)", icon: Wallet },
  expense: { label: "ค่าใช้จ่าย", icon: Receipt },
  purchase_requisition: { label: "ทะเบียน PR", icon: Receipt },
  contract: { label: "สัญญา", icon: FileSignature },
  user: { label: "ผู้ใช้งาน", icon: User },
  employee: { label: "พนักงาน", icon: User },
  department: { label: "แผนก", icon: Building2 },
  site: { label: "สาขา", icon: MapPin },
  software: { label: "ซอฟต์แวร์", icon: AppWindow },
  vendor: { label: "ผู้ขาย", icon: Store },
  movement: { label: "การเคลื่อนไหว", icon: ArrowLeftRight },
  floorplan: { label: "ผังชั้น", icon: MapIcon },
  rack: { label: "ตู้ Rack", icon: MapIcon },
  network_port: { label: "พอร์ตสวิตช์", icon: MapIcon },
  alert: { label: "การแจ้งเตือน", icon: Bell },
  role: { label: "สิทธิ์ผู้ใช้", icon: Shield },
  pm: { label: "แผน PM", icon: ListChecks },
  stocktake: { label: "ตรวจนับสต็อก", icon: ListChecks },
  performance_skill: { label: "ทักษะ (ผลงาน)", icon: Award },
  employee_skill_level: { label: "ระดับทักษะพนักงาน", icon: Award },
  leave_entry: { label: "วันลา", icon: CalendarClock },
  login_fail: { label: "ล็อกอินไม่สำเร็จ", icon: LogIn },
  access_request: { label: "คำขอสิทธิ์ระบบ", icon: KeyRound },
  access_approval_template: { label: "สายอนุมัติสิทธิ์ระบบ", icon: KeyRound },
  access_system_option: { label: "ระบบที่ขอสิทธิ์ได้", icon: KeyRound },
  access_provision_task_template: { label: "เช็คลิสต์งาน IT (สิทธิ์ระบบ)", icon: KeyRound },
  access_form_template: { label: "แม่แบบฟอร์ม PDF (สิทธิ์ระบบ)", icon: KeyRound },
};
const entityMeta = (e: string) => ENTITY[e] ?? { label: e, icon: FileText };

// entity ที่เพิ่มทีหลัง (ค่าตั้ง สำรองข้อมูล เซสชัน ฯลฯ) — ไม่มีไอคอนเฉพาะ ใช้ชื่อไทยอย่างเดียว
const ENTITY_MORE: Record<string, string> = {
  app_setting: "ค่าตั้งระบบ", backup: "สำรองข้อมูล", session: "เซสชันผู้ใช้", ticket_field: "ฟิลด์ฟอร์มแจ้งปัญหา",
  branch_location: "สถานที่ในสาขา", floor_room: "ห้อง", m365_sync: "เชื่อม Microsoft 365", external_api_key: "API Key",
  request_stream: "ประเภทคำร้อง", design_request: "งานกราฟิก", kpi: "KPI", position: "ตำแหน่งงาน", custom_field: "ช่องเพิ่มเติม",
  signage_screen: "จอประชาสัมพันธ์", signage_media: "สื่อจอประชาสัมพันธ์",
  idea: "ไอเดียปรับปรุง", rca_case: "เรื่อง RCA", price_comparison: "ใบเปรียบเทียบราคา", pm_batch: "รอบ PM", pm_schedule: "แผน PM รายเครื่อง",
  budget_project_activity: "กิจกรรมของโครงการ (งบ)", budget_project_week: "ผลรายสัปดาห์ของโครงการ (งบ)", idea_support: "เสียงสนับสนุนไอเดีย",
  improvement_idea: "ไอเดียปรับปรุง", kpi_form_template: "แม่แบบฟอร์ม KPI", line_link_code: "รหัสผูกบัญชี LINE", nas_device: "เครื่อง NAS",
  org_holiday: "วันหยุดองค์กร", procurement: "คำขอเบิก/จัดซื้อ", software_license: "ลิขสิทธิ์ซอฟต์แวร์", software_register_entry: "ทะเบียนซอฟต์แวร์",
  stock_txn: "รายการเคลื่อนไหวคลัง", system_incident: "เหตุขัดข้องของระบบ", track_lookup: "ค้นหาสถานะคำขอ (หน้าสาธารณะ)",
};
const entityLabel = (e: string) => ENTITY[e]?.label ?? ENTITY_MORE[e] ?? e;

const PER_PAGE = 30;
const CSV_HEADER = ["วันเวลา", "ผู้ใช้", "การกระทำ", "ประเภท", "รายละเอียด", "อ้างอิง", "เครื่อง / อุปกรณ์ผู้เข้าชม"];

/** ข้อความเครื่องสำหรับ CSV */
function deviceText(r: LogRow): string {
  if (r.dev) return [r.dev.cat, r.dev.name, r.dev.model, r.dev.site, r.dev.loc, r.dev.dept, r.dev.user && `ผู้ใช้ ${r.dev.user}`].filter(Boolean).join(" · ");
  if (r.dev === null) return "ไม่อยู่ในทะเบียนแล้ว";
  if (r.visitor) return [r.visitor.client ? clientInfoLabel(r.visitor.client) : "ไม่ทราบอุปกรณ์", r.visitor.net].filter(Boolean).join(" · ");
  return "";
}

const VISITOR_CHIPS: { k: ClientKind; label: string; color: string }[] = [
  { k: "android", label: "Android", color: "var(--nx-ok)" },
  { k: "ios", label: "iPhone", color: "var(--nx-info)" },
  { k: "ipad", label: "iPad", color: "var(--nx-warn)" },
  { k: "pc", label: "คอมพิวเตอร์", color: "var(--nxr-violet, #a78bfa)" },
  { k: "other", label: "ไม่ทราบ", color: "var(--nx-muted)" },
];

/** สัดส่วนอุปกรณ์ที่ใช้เข้าหน้าสาธารณะ (ค้นสถานะคำขอ + ล็อกอินไม่สำเร็จ) ในช่วงเวลาที่เลือก — ชิปกดกรองได้ */
function VisitorPanel({ visitors, dev, onPick }: { visitors: { counts: Record<ClientKind, number>; unknownOld: number; total: number }; dev: string; onPick: (k: ClientKind) => void }) {
  const t = visitors.total;
  // ยังไม่มีแถวที่เก็บอุปกรณ์ในช่วงนี้ — แถบ "ไม่ทราบ 100%" ไม่บอกอะไร แสดงเป็นหมายเหตุบรรทัดเดียวแทน
  if (t - visitors.unknownOld === 0) {
    return <p className="nxdm-note">อุปกรณ์ของผู้เข้าชมหน้าสาธารณะ (Android / iPhone / คอมพิวเตอร์) เริ่มเก็บตั้งแต่ 7 พ.ย. 2569 — ช่วงเวลานี้ยังไม่มีข้อมูล</p>;
  }
  const pct = (n: number) => `${Math.round((n / t) * 100)}%`;
  const shown = VISITOR_CHIPS.filter((c) => visitors.counts[c.k] > 0);
  return (
    <section className="nx-card nx-still nxlg-vis" aria-label="อุปกรณ์ของผู้เข้าชมหน้าสาธารณะ">
      <h3>อุปกรณ์ที่ใช้เข้าหน้าสาธารณะ <small>ค้นสถานะคำขอ + ล็อกอินไม่สำเร็จ · {t.toLocaleString("th-TH")} ครั้งในช่วงนี้</small></h3>
      <div className="nxlg-bar" role="img" aria-label={shown.map((c) => `${c.label} ${pct(visitors.counts[c.k])}`).join(" · ")}>
        {shown.map((c) => <i key={c.k} style={{ width: `${(visitors.counts[c.k] / t) * 100}%`, background: c.color }} />)}
      </div>
      <div className="nxdm-sum" role="group" aria-label="กรองตามอุปกรณ์ผู้เข้าชม">
        {shown.map((c) => (
          <button key={c.k} type="button" className="nxdm-chip" aria-pressed={dev === c.k} onClick={() => onPick(c.k)}>
            <i style={{ background: c.color }} aria-hidden="true" /><b>{visitors.counts[c.k].toLocaleString("th-TH")}</b>{c.label} · {pct(visitors.counts[c.k])}
          </button>
        ))}
      </div>
      <p className="nxdm-note">
        แยกจากข้อมูลที่เบราว์เซอร์ส่งมา บอกได้ระดับชนิดเครื่อง ระบบ เบราว์เซอร์ และแอป LINE/Facebook · บอกรุ่นเครื่องไม่ได้ · iPad รุ่นใหม่แสดงตัวเป็นคอมพิวเตอร์ · เมืองมาจาก IP คลาดได้
        {visitors.unknownOld > 0 && <> · “ไม่ทราบ” รวม {visitors.unknownOld.toLocaleString("th-TH")} ครั้งที่บันทึกก่อนเริ่มเก็บ (7 พ.ย. 2569)</>}
        {" "}· ข้อมูลอุปกรณ์เก็บ 12 เดือนแล้วล้างทิ้งอัตโนมัติ
      </p>
    </section>
  );
}

const dayKey = (iso: string) => todayISOInThailand(new Date(iso));
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });

/** ผู้ทำ — แถวที่ไม่มีอีเมล บอกให้ชัดว่ามาจากไหน แทนคำว่า "ระบบ" ทุกแถว */
const SYSTEM_ACTOR: Record<string, string> = { "system:trash-auto-purge": "ระบบ (ล้างถังขยะอัตโนมัติ)" };

/** บรรทัดที่สองของแถว — ข้อมูลเครื่อง (แถวอุปกรณ์) หรืออุปกรณ์ผู้เข้าชม (แถวหน้าสาธารณะ/ล็อกอินไม่สำเร็จ) */
function DeviceLine({ r }: { r: LogRow }) {
  if (r.dev !== undefined) {
    if ((r.summary ?? "").startsWith("ลบถาวร")) return null; // แถวบอกเองแล้วว่าลบ
    if (r.dev === null) return <div className="nxlg-dev"><span className="gone">เครื่องนี้ไม่อยู่ในทะเบียนแล้ว (ลบถาวรหรือเปลี่ยนรหัส)</span></div>;
    const d = r.dev;
    const nm = [d.name, d.model && d.model !== d.name ? d.model : null].filter(Boolean).join(" · ");
    const where = [d.site, d.loc, d.room].filter(Boolean).join(" · ");
    return (
      <div className="nxlg-dev">
        <span className="now" title="ข้อมูลของเครื่องตอนนี้ ไม่ใช่ตอนเกิดเหตุการณ์">ตอนนี้</span>
        <span><Box aria-hidden="true" /><b>{d.cat}</b>{nm && <> {nm}</>}</span>
        {where && <span><BuildingIcon aria-hidden="true" />{where}</span>}
        {d.dept && <span>{d.dept}</span>}
        {d.user && <span><UserRound aria-hidden="true" />ผู้ใช้ {d.user}</span>}
      </div>
    );
  }
  if (r.visitor) {
    const c = r.visitor.client;
    const Icon = !c ? Smartphone : c.kind === "pc" ? Laptop : c.kind === "ipad" ? Tablet : Smartphone;
    return (
      <div className="nxlg-dev">
        {c ? <span><Icon aria-hidden="true" /><b>{c.kind === "pc" && c.os ? `คอมพิวเตอร์ ${c.os}` : CLIENT_KIND_LABEL[c.kind]}</b>{(c.inApp || c.browser) && <> · {c.inApp ? `ในแอป ${c.inApp}` : c.browser}</>}</span>
          : <span>ไม่ทราบอุปกรณ์ (บันทึกก่อนเริ่มเก็บ 7 พ.ย. 2569)</span>}
        {c?.city && <span><MapPinned aria-hidden="true" />{c.city}{c.country && c.country !== "TH" ? `, ${c.country}` : ""} (โดยประมาณ)</span>}
        {r.visitor.net && <span><Wifi aria-hidden="true" />{r.visitor.net}</span>}
      </div>
    );
  }
  return null;
}

function whoOf(r: LogRow, nameOf: (e: string) => string): { text: string; sys: boolean } {
  // ตัวทำงานของระบบเขียน byEmail เป็น "system:<งาน>" — ไม่ใช่อีเมลคน
  if (r.byEmail?.startsWith("system:")) return { text: SYSTEM_ACTOR[r.byEmail] ?? "ระบบ", sys: true };
  if (r.byEmail) return { text: nameOf(r.byEmail), sys: false };
  if (r.entity === LOGIN_FAIL_ENTITY) return { text: "ไม่ทราบผู้ใช้", sys: true };
  if (r.entity === "track_lookup") return { text: "ผู้ใช้หน้าสาธารณะ", sys: true };
  return { text: "ระบบ", sys: true };
}

/** ข้อความของแถวเดี่ยว — แปลคำดิบของแถวเก่าแล้ว (humanizeLogSummary) */
function LogText({ r }: { r: LogRow }) {
  if (r.entity === LOGIN_FAIL_ENTITY) return <>ล็อกอินผิด{r.entityRef && <> จาก IP <code>{r.entityRef}</code></>}</>;
  if (r.entity === "track_lookup" && !r.summary) return <><span className="ent">{entityLabel(r.entity)} · </span>มีคนค้นสถานะคำขอ{r.entityRef && <> จาก IP <code>{r.entityRef}</code></>}</>;
  return (
    <>
      <span className="ent">{entityLabel(r.entity)} · </span>
      {humanizeLogSummary(r) || "-"}
      {showLogRef(r) && <> <RefCode r={r} /></>}
    </>
  );
}
function RefCode({ r }: { r: LogRow }) {
  return r.entity === "asset" ? <Link href={`/assets/item/${r.entityRef}`}><code>{r.entityRef}</code></Link> : <code>{r.entityRef}</code>;
}

/**
 * บันทึกการใช้งาน (แบบ A "สมุดเหตุการณ์", mockup docs/mockups/logs-nx-a.src.html): แถวเรียงเป็นวัน อ่านเป็นประโยค เวลา → ใคร → ทำอะไร → กับอะไร
 * แถวที่คนเดียวทำเรื่องเดียวซ้ำติดกันรวมเป็นแถวเดียวกางดูได้ (groupLogRows) · ช่วงเวลาชุดเดียว · ทุกตัวกรองรวมคำค้นอยู่ใน URL (server กรองให้)
 */
export function LogsView({ logs, todayIso, range, action, entity, by, q, cat, site, dev, devOpts, visitors, office, myIp, entityOptions, byOptions, counts, truncatedAt }: {
  logs: LogRow[]; todayIso: string; range: LogRange;
  action: LogActionFilter; entity: string; by: string; q: string;
  /** ตัวกรองแถวอุปกรณ์ (รหัสหมวด / รหัสสาขา) และอุปกรณ์ผู้เข้าชม (ClientKind) — "all" = ไม่กรอง */
  cat: string; site: string; dev: string;
  devOpts: { cats: { value: string; label: string }[]; sites: { value: string; label: string }[] };
  visitors: { counts: Record<ClientKind, number>; unknownOld: number; total: number };
  office: OfficeIp[]; myIp: string;
  entityOptions: string[]; byOptions: { email: string; name: string }[];
  counts: Record<LogActionFilter, number>;
  /** ไม่ใช่ 0 = แถวถูกตัดที่จำนวนนี้ (ยังมีแถวเก่ากว่านี้ที่ไม่ได้โหลด) */
  truncatedAt: number;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(q);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  // "กำหนดช่วง" ยังไม่ส่งคำขอจนกว่าจะเลือกวันที่ — แค่เปิดช่องวันที่ให้กรอก
  const [customOpen, setCustomOpen] = useState(range.key === "custom");

  const go = (next: { range?: LogRange; action?: LogActionFilter; entity?: string; by?: string; q?: string; cat?: string; site?: string; dev?: string }, replace = false) => {
    const r = next.range ?? range, a = next.action ?? action, en = next.entity ?? entity, b = next.by ?? by, qq = (next.q ?? q).trim();
    const c = next.cat ?? cat, s = next.site ?? site, dv = next.dev ?? dev;
    const p = new URLSearchParams();
    if (r.key !== LOG_RANGE_DEFAULT) p.set("range", r.key);
    if (r.key === "custom") { if (r.from) p.set("from", r.from); if (r.to) p.set("to", r.to); }
    if (a !== "all") p.set("action", a);
    if (en !== "all") p.set("entity", en);
    if (b !== "all") p.set("by", b);
    if (qq) p.set("q", qq);
    if (c !== "all") p.set("cat", c);
    if (s !== "all") p.set("site", s);
    if (dv !== "all") p.set("dev", dv);
    setPage(1);
    setOpen(new Set());
    const url = p.size ? `/logs?${p.toString()}` : "/logs";
    if (replace) router.replace(url, { scroll: false }); else router.push(url, { scroll: false });
  };

  // คำค้นส่งไปให้ server ค้นทั้งช่วง (หน่วง 400ms ระหว่างพิมพ์) — ไม่ใช่กรองเฉพาะแถวที่โหลดมาเหมือนเดิม
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearch = (v: string) => {
    setQuery(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { if (v.trim() !== q) go({ q: v }, true); }, 400);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const nameOf = useMemo(() => {
    const m = new Map(byOptions.map((o) => [o.email, o.name]));
    return (email: string) => m.get(email) ?? email;
  }, [byOptions]);

  const units = useMemo(() => groupLogRows(logs, dayKey), [logs]);
  const pages = Math.max(1, Math.ceil(units.length / PER_PAGE));
  const curPage = Math.min(page, pages);
  const show = units.slice((curPage - 1) * PER_PAGE, curPage * PER_PAGE);
  const perDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of logs) { const d = dayKey(l.createdAt); m.set(d, (m.get(d) ?? 0) + 1); }
    return m;
  }, [logs]);
  const dayTitle = (d: string) => (d === todayIso ? "วันนี้ · " : d === isoDaysBack(todayIso, 1) ? "เมื่อวาน · " : "") + formatDate(`${d}T12:00:00+07:00`);

  const exportCsv = () => downloadCsv(
    `audit-log-${range.key}-${todayIso}`, CSV_HEADER,
    logs.map((r) => [formatDateTime(r.createdAt), whoOf(r, nameOf).text, tagOf(r).label, entityLabel(r.entity), humanizeLogSummary(r), r.entityRef ?? "", deviceText(r)]),
  );

  // ค่าที่มากับลิงก์แต่ไม่อยู่ในตัวเลือก (เช่น "budget_project*" หรือผู้ใช้ที่ไม่มีบันทึกในช่วงนี้) ต้องโชว์ ไม่งั้นช่องเลือกว่าง
  const entityList = entity !== "all" && !entityOptions.includes(entity) ? [entity, ...entityOptions] : entityOptions;
  const sortedEntities = [...entityList].sort((a, b) => entityLabel(a).localeCompare(entityLabel(b), "th"));
  const byList = by !== "all" && !byOptions.some((o) => o.email === by) ? [{ email: by, name: by }, ...byOptions] : byOptions;
  const chips: [LogActionFilter, string][] = [["all", "ทั้งหมด"], ["create", "เพิ่ม"], ["update", "แก้ไข"], ["delete", "ลบ"], ["view", "เปิดดูความลับ"], ["login", "เข้าสู่ระบบไม่สำเร็จ"]];
  const th = (n: number) => n.toLocaleString("th-TH");
  const pickRange = (k: LogRangeKey) => {
    if (k === "custom") { setCustomOpen(true); return; }
    setCustomOpen(false);
    go({ range: { key: k } });
  };
  const rangePressed = (k: LogRangeKey) => (customOpen ? k === "custom" : range.key === k);

  let lastDay = "";
  return (
    <DataPage className="nxac" title="บันทึกการใช้งาน" sub={`ใครทำอะไร เมื่อไร · ${logRangeLabel(range)}`}
      actions={<><OfficeIpsDialog office={office} myIp={myIp} /><button type="button" className="nxr-btn" disabled={logs.length === 0} onClick={exportCsv}><Download aria-hidden="true" />ส่งออก CSV</button></>}>
      <div className="nxdm-sum" role="group" aria-label="กรองตามการกระทำ">
        {chips.map(([k, label]) => (
          <button key={k} type="button" className="nxdm-chip" aria-pressed={action === k} onClick={() => go({ action: action === k ? "all" : k })}>
            <b style={k === "delete" || k === "login" ? { color: "var(--nx-crit)" } : undefined}>{th(counts[k])}</b>{label}
          </button>
        ))}
      </div>

      <div className="nxlg-when">
        <div className="nx-seg" role="group" aria-label="ช่วงเวลา">
          {LOG_RANGES.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={rangePressed(k)} onClick={() => pickRange(k)}>{label}</button>
          ))}
        </div>
        {customOpen && (
          <div className="nxlg-range">
            <DatePicker className="nxdm-in" aria-label="ตั้งแต่วันที่" value={range.key === "custom" ? range.from ?? "" : ""} max={(range.key === "custom" && range.to) || todayIso}
              onChange={(nv: string) => go({ range: { key: "custom", from: nv || undefined, to: range.key === "custom" ? range.to : undefined } })} quick="from" />
            <span className="nxdm-note">ถึง</span>
            <DatePicker className="nxdm-in" aria-label="ถึงวันที่" value={range.key === "custom" ? range.to ?? "" : ""} min={(range.key === "custom" && range.from) || undefined} max={todayIso}
              onChange={(nv: string) => go({ range: { key: "custom", from: range.key === "custom" ? range.from : undefined, to: nv || undefined } })} quick="to" />
          </div>
        )}
      </div>

      <div className="nxdm-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => onSearch(e.target.value)} placeholder="ค้นหารายละเอียด เลขอ้างอิง หรือชื่อผู้ใช้" aria-label="ค้นหาบันทึก" />
        </label>
        {/* จอแคบ: ชื่อตัวเลือกยาว (อีเมลเต็ม) ดันช่องเลือกล้นขอบ — ให้ช่องหดได้ */}
        <div className="nxlg-picks">
          <Select className="nxdm-in" style={{ flex: "1 1 180px", minWidth: 0 }} value={entity} onChange={(e) => go({ entity: e.target.value })} aria-label="กรองตามประเภท">
            <option value="all">ทุกประเภท</option>
            {sortedEntities.map((e) => <option key={e} value={e}>{e.endsWith("*") ? `${entityLabel(e.slice(0, -1))} (ทุกส่วน)` : entityLabel(e)}</option>)}
          </Select>
          <Select className="nxdm-in" style={{ flex: "1 1 180px", minWidth: 0 }} value={by} onChange={(e) => go({ by: e.target.value })} aria-label="กรองตามผู้ใช้">
            <option value="all">ทุกคน</option>
            {byList.map((o) => <option key={o.email} value={o.email}>{o.name}</option>)}
          </Select>
          <Select className="nxdm-in" style={{ flex: "1 1 180px", minWidth: 0 }} value={cat} onChange={(e) => go({ cat: e.target.value })} aria-label="กรองตามประเภทอุปกรณ์">
            <option value="all">ทุกประเภทอุปกรณ์</option>
            {devOpts.cats.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Select className="nxdm-in" style={{ flex: "1 1 180px", minWidth: 0 }} value={site} onChange={(e) => go({ site: e.target.value })} aria-label="กรองตามสาขาของอุปกรณ์">
            <option value="all">ทุกสาขา</option>
            {devOpts.sites.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </div>
      </div>

      {visitors.total > 0 && <VisitorPanel visitors={visitors} dev={dev} onPick={(k) => go({ dev: dev === k ? "all" : k })} />}

      <section className="nx-card nx-still nxdm-card">
        {show.length === 0 ? (
          <div className="nxdm-empty"><b>ไม่พบบันทึกตามตัวกรอง</b>ลองคำอื่น ขยายช่วงเวลา หรือกด “ทั้งหมด”</div>
        ) : show.map((items) => {
          const l = items[0];
          const n = items.length;
          const d = dayKey(l.createdAt);
          const headRow = d !== lastDay;
          lastDay = d;
          const tag = tagOf(l);
          const who = whoOf(l, nameOf);
          const t1 = timeOf(l.createdAt), t0 = timeOf(items[n - 1].createdAt);
          const span = n > 1 && t0 !== t1 ? `${t0}–${t1}` : t1;
          const isOpen = open.has(l.id);
          const sameRef = n > 1 && !!l.entityRef && items.every((x) => x.entityRef === l.entityRef);
          return (
            <div key={l.id} style={{ display: "contents" }}>
              {headRow && <h3 className="nxac-day"><span>{dayTitle(d)}</span><span>{th(perDay.get(d) ?? 0)} รายการ</span></h3>}
              <div className="nxlg-row">
                <time dateTime={l.createdAt} title={formatDateTime(l.createdAt)}>{t1}</time>
                <span className={`nxlg-who${who.sys ? " sys" : ""}`} title={l.byEmail ?? who.text}>{who.text}</span>
                <Tag tone={tag.tone}>{tag.label}</Tag>
                <div className="nxlg-txt">
                  {n === 1 ? <><p><LogText r={l} /></p><DeviceLine r={l} /></> : (
                    <>
                      <span className="ent">{entityLabel(l.entity)} · </span>
                      {humanizeLogSummary({ entity: l.entity, summary: logVerb(l.summary) })} <span className="n">{th(n)} รายการ</span>
                      {sameRef && !(l.summary ?? "").includes(l.entityRef!) && <> <RefCode r={l} /></>}
                      <br />
                      <button type="button" className="nxlg-more" aria-expanded={isOpen}
                        onClick={() => setOpen((s) => { const x = new Set(s); if (x.has(l.id)) x.delete(l.id); else x.add(l.id); return x; })}>
                        <ChevronRight aria-hidden="true" />{isOpen ? "ซ่อนรายการ" : `ดูทั้ง ${th(n)} รายการ`}<span className="nxdm-note"> · {span} น.</span>
                      </button>
                    </>
                  )}
                </div>
                {n > 1 && isOpen && (
                  <>
                    <ul className="nxlg-list">
                      {items.map((x) => {
                        const det = logItemDetail(x);
                        return <li key={x.id} title={formatDateTime(x.createdAt)}>{det ?? <span className="old">{entityLabel(x.entity)} #{x.entityId ?? x.id} — บันทึกเก่า ไม่มีชื่อ</span>}{!sameRef && det !== x.entityRef && x.entityRef && <> <code>{x.entityRef}</code></>}</li>;
                      })}
                    </ul>
                    {items.some((x) => !logItemDetail(x)) && <p className="nxlg-hint">บันทึกการลบถาวรก่อนปรับปรุงระบบ (6 พ.ย. 2569 ช่วงเย็น) ไม่ได้เก็บชื่อของที่ลบไว้ จึงแสดงได้แค่รหัส</p>}
                  </>
                )}
              </div>
            </div>
          );
        })}
        {units.length > PER_PAGE && (
          <div className="nxdm-pager">
            <span>{(curPage - 1) * PER_PAGE + 1}–{Math.min(curPage * PER_PAGE, units.length)} จาก {th(units.length)} แถว{units.length < logs.length ? ` (รวมจาก ${th(logs.length)} รายการ)` : ""}</span>
            <div>
              <button type="button" className="nxr-btn" disabled={curPage === 1} onClick={() => setPage(curPage - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
              <button type="button" className="nxr-btn" disabled={curPage === pages} onClick={() => setPage(curPage + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
            </div>
          </div>
        )}
      </section>

      <p className="nxdm-note">
        {truncatedAt > 0 && <>แสดง {th(truncatedAt)} รายการล่าสุดจากทั้งหมด {th(counts[action])} — เลือกช่วงเวลาให้แคบลงหรือกรองเพิ่มเพื่อดูส่วนที่เก่ากว่า · </>}
        คำค้นค้นทั้งช่วงเวลาที่เลือก · แถวที่คนเดียวทำเรื่องเดียวซ้ำติดกันรวมเป็นแถวเดียว กดดูรายการได้ · เลขอ้างอิงของอุปกรณ์กดไปหน้าอุปกรณ์ได้ · ตัวกรองอยู่ในที่อยู่ของหน้า ส่งลิงก์ต่อได้ · หน้านี้ดูได้เฉพาะผู้ดูแลระบบ
      </p>
    </DataPage>
  );
}
