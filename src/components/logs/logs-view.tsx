"use client";

import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { useMemo, useState } from "react";
import Link from "next/link";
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
import { LOGIN_FAIL_ENTITY, type LogActionFilter } from "@/lib/logs-filter";

export type LogRow = {
  id: number;
  entity: string;
  entityId: number | null;
  entityRef: string | null;
  action: "create" | "update" | "delete" | "view";
  summary: string | null;
  byEmail: string | null;
  createdAt: string;
};

const ACTION: Record<string, { label: string; tone: "ok" | "info" | "bad" | "warn" }> = {
  create: { label: "เพิ่ม", tone: "ok" },
  update: { label: "แก้ไข", tone: "info" },
  delete: { label: "ลบ", tone: "bad" },
  view: { label: "เปิดดูความลับ", tone: "warn" },
  login: { label: "เข้าสู่ระบบไม่สำเร็จ", tone: "bad" },
};
const rowAction = (r: LogRow) => (r.entity === LOGIN_FAIL_ENTITY ? "login" : r.action);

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
const WINDOWS = [1, 3, 6, 12, 24];
type Range = "all" | "today" | "7d" | "30d" | "custom";
const CSV_HEADER = ["วันเวลา", "การกระทำ", "ประเภท", "อ้างอิง", "รายละเอียด", "ผู้ใช้"];

const dayKey = (iso: string) => todayISOInThailand(new Date(iso));
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });
/** yyyy-mm-dd ย้อนหลัง n วันจากวันนี้ (ตามปฏิทินไทย) */
const daysBack = (todayIso: string, n: number) => new Date(new Date(`${todayIso}T00:00:00Z`).getTime() - n * 86400000).toISOString().slice(0, 10);

/**
 * บันทึกการใช้งาน (แบบ A): แถวเรียงเป็นวัน อ่านเป็นประโยค · ชิ้นสรุปกดกรองตามการกระทำ
 * ตัวกรองการกระทำ ประเภท ผู้ใช้ และช่วงย้อนหลัง อยู่ใน URL (server กรองให้) — คำค้นและช่วงวันที่กรองในหน้าจากแถวที่โหลดมา
 */
export function LogsView({ logs, todayIso, monthsBack, action, entity, by, entityOptions, byOptions, counts, truncatedAt }: {
  logs: LogRow[]; todayIso: string; monthsBack: number;
  action: LogActionFilter; entity: string; by: string;
  entityOptions: string[]; byOptions: { email: string; name: string }[];
  counts: Record<LogActionFilter, number>;
  /** ไม่ใช่ 0 = แถวถูกตัดที่จำนวนนี้ (ยังมีแถวเก่ากว่านี้ที่ไม่ได้โหลด) */
  truncatedAt: number;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<Range>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const go = (next: { months?: number; action?: LogActionFilter; entity?: string; by?: string }) => {
    const q = new URLSearchParams({ months: String(next.months ?? monthsBack) });
    const a = next.action ?? action, en = next.entity ?? entity, b = next.by ?? by;
    if (a !== "all") q.set("action", a);
    if (en !== "all") q.set("entity", en);
    if (b !== "all") q.set("by", b);
    setPage(1);
    router.push(`/logs?${q.toString()}`, { scroll: false });
  };

  const nameOf = useMemo(() => {
    const m = new Map(byOptions.map((o) => [o.email, o.name]));
    return (email: string | null) => (email ? m.get(email) ?? email : "ระบบ");
  }, [byOptions]);

  const activeRange = range === "custom" ? { from: from || null, to: to || null }
    : range === "today" ? { from: todayIso, to: todayIso }
    : range === "7d" ? { from: daysBack(todayIso, 6), to: todayIso }
    : range === "30d" ? { from: daysBack(todayIso, 29), to: todayIso }
    : { from: null, to: null };

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => logs.filter((l) => {
    if (activeRange.from || activeRange.to) {
      const d = dayKey(l.createdAt);
      if (activeRange.from && d < activeRange.from) return false;
      if (activeRange.to && d > activeRange.to) return false;
    }
    if (q && ![l.summary, l.entityRef, l.byEmail, nameOf(l.byEmail), entityLabel(l.entity)].filter(Boolean).join(" ").toLowerCase().includes(q)) return false;
    return true;
  }), [logs, q, activeRange.from, activeRange.to, nameOf]);

  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const curPage = Math.min(page, pages);
  const show = filtered.slice((curPage - 1) * PER_PAGE, curPage * PER_PAGE);
  const perDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of filtered) { const d = dayKey(l.createdAt); m.set(d, (m.get(d) ?? 0) + 1); }
    return m;
  }, [filtered]);
  const dayTitle = (d: string) => (d === todayIso ? "วันนี้ · " : d === daysBack(todayIso, 1) ? "เมื่อวาน · " : "") + formatDate(`${d}T12:00:00+07:00`);

  const exportCsv = () => downloadCsv(
    `audit-log-${monthsBack}m-${todayIso}`, CSV_HEADER,
    filtered.map((r) => [formatDateTime(r.createdAt), ACTION[rowAction(r)]?.label ?? r.action, entityLabel(r.entity), r.entityRef ?? "", r.summary ?? "", nameOf(r.byEmail)]),
  );

  // ค่าที่มากับลิงก์แต่ไม่อยู่ในตัวเลือก (เช่น "budget_project*" หรือผู้ใช้ที่ไม่มีบันทึกในช่วงนี้) ต้องโชว์ ไม่งั้นช่องเลือกว่าง
  const entityList = entity !== "all" && !entityOptions.includes(entity) ? [entity, ...entityOptions] : entityOptions;
  const sortedEntities = [...entityList].sort((a, b) => entityLabel(a).localeCompare(entityLabel(b), "th"));
  const byList = by !== "all" && !byOptions.some((o) => o.email === by) ? [{ email: by, name: by }, ...byOptions] : byOptions;
  const chips: [LogActionFilter, string][] = [["all", "ทั้งหมด"], ["create", "เพิ่ม"], ["update", "แก้ไข"], ["delete", "ลบ"], ["view", "เปิดดูความลับ"], ["login", "เข้าสู่ระบบไม่สำเร็จ"]];
  const th = (n: number) => n.toLocaleString("th-TH");

  let lastDay = "";
  return (
    <DataPage className="nxac" title="บันทึกการใช้งาน" sub={`ใครทำอะไร เมื่อไร · ย้อนหลัง ${monthsBack < 12 ? `${monthsBack} เดือน` : `${monthsBack / 12} ปี`}`}
      actions={<button type="button" className="nxr-btn" disabled={filtered.length === 0} onClick={exportCsv}><Download aria-hidden="true" />ส่งออก CSV</button>}>
      <div className="nxdm-sum" role="group" aria-label="กรองตามการกระทำ">
        {chips.map(([k, label]) => (
          <button key={k} type="button" className="nxdm-chip" aria-pressed={action === k} onClick={() => go({ action: action === k ? "all" : k })}>
            <b style={k === "delete" || k === "login" ? { color: "var(--nx-crit)" } : undefined}>{th(counts[k])}</b>{label}
          </button>
        ))}
      </div>

      <div className="nxdm-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="ค้นหารายละเอียด เลขอ้างอิง หรือชื่อผู้ใช้" aria-label="ค้นหาบันทึก" />
        </label>
        {/* จอแคบ: ชื่อตัวเลือกยาว (อีเมลเต็ม) ดันช่องเลือกล้นขอบ — ให้ช่องหดได้ */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, minWidth: 0, maxWidth: "100%" }}>
          <Select className="nxdm-in" style={{ flex: "1 1 160px", minWidth: 0 }} value={entity} onChange={(e) => go({ entity: e.target.value })} aria-label="กรองตามประเภท">
            <option value="all">ทุกประเภท</option>
            {sortedEntities.map((e) => <option key={e} value={e}>{e.endsWith("*") ? `${entityLabel(e.slice(0, -1))} (ทุกส่วน)` : entityLabel(e)}</option>)}
          </Select>
          <Select className="nxdm-in" style={{ flex: "1 1 160px", minWidth: 0 }} value={by} onChange={(e) => go({ by: e.target.value })} aria-label="กรองตามผู้ใช้">
            <option value="all">ทุกคน</option>
            {byList.map((o) => <option key={o.email} value={o.email}>{o.name}</option>)}
          </Select>
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", alignItems: "center" }}>
        <div className="nx-seg nxac-seg" role="group" aria-label="ช่วงเวลา">
          {([["all", "ทั้งช่วงที่โหลด"], ["today", "วันนี้"], ["7d", "7 วัน"], ["30d", "30 วัน"]] as [Range, string][]).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={range === k} onClick={() => { setRange(k); setFrom(""); setTo(""); setPage(1); }}>{label}</button>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <DatePicker className="nxdm-in" style={{ width: "auto" }} aria-label="ตั้งแต่วันที่" value={from} onChange={(nv: string) => { setFrom(nv); setRange("custom"); setPage(1); }} max={to || undefined} quick="from" />
          <span className="nxdm-note">ถึง</span>
          <DatePicker className="nxdm-in" style={{ width: "auto" }} aria-label="ถึงวันที่" value={to} onChange={(nv: string) => { setTo(nv); setRange("custom"); setPage(1); }} min={from || undefined} quick="to" />
        </div>
        <label className="nxdm-note" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          โหลดย้อนหลัง
          <Select className="nxdm-in" value={monthsBack} onChange={(e) => go({ months: Number(e.target.value) })} aria-label="โหลดย้อนหลังกี่เดือน">
            {WINDOWS.map((m) => <option key={m} value={m}>{m < 12 ? `${m} เดือน` : `${m / 12} ปี`}</option>)}
          </Select>
        </label>
      </div>

      <section className="nx-card nx-still nxdm-card">
        {show.length === 0 ? (
          <div className="nxdm-empty"><b>ไม่พบบันทึกตามตัวกรอง</b>ลองคำอื่น ขยายช่วงเวลา หรือกด “ทั้งหมด”</div>
        ) : show.map((l) => {
          const d = dayKey(l.createdAt);
          const headRow = d !== lastDay;
          lastDay = d;
          const a = ACTION[rowAction(l)];
          return (
            <div key={l.id} style={{ display: "contents" }}>
              {headRow && <h3 className="nxac-day"><span>{dayTitle(d)}</span><span>{th(perDay.get(d) ?? 0)} รายการ</span></h3>}
              <div className="nxac-log">
                <time dateTime={l.createdAt} title={formatDateTime(l.createdAt)}>{timeOf(l.createdAt)}</time>
                <Tag tone={a?.tone}>{a?.label ?? l.action}</Tag>
                <p>
                  {l.entity !== LOGIN_FAIL_ENTITY && <><b style={{ fontWeight: 500 }}>{entityLabel(l.entity)}</b> · </>}
                  {l.summary ?? "-"}{" "}
                  {l.entityRef && (l.entity === "asset"
                    ? <Link href={`/assets/item/${l.entityRef}`}><code>{l.entityRef}</code></Link>
                    : <code>{l.entityRef}</code>)}
                </p>
                <span>{l.entity === LOGIN_FAIL_ENTITY && !l.byEmail ? "ไม่ทราบผู้ใช้" : nameOf(l.byEmail)}</span>
              </div>
            </div>
          );
        })}
        {filtered.length > PER_PAGE && (
          <div className="nxdm-pager">
            <span>{(curPage - 1) * PER_PAGE + 1}–{Math.min(curPage * PER_PAGE, filtered.length)} จาก {th(filtered.length)} รายการ</span>
            <div>
              <button type="button" className="nxr-btn" disabled={curPage === 1} onClick={() => setPage(curPage - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
              <button type="button" className="nxr-btn" disabled={curPage === pages} onClick={() => setPage(curPage + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
            </div>
          </div>
        )}
      </section>

      <p className="nxdm-note">
        {truncatedAt > 0 && <>โหลดมา {th(truncatedAt)} รายการล่าสุดจากทั้งหมด {th(counts[action])} — คำค้นและช่วงวันที่ค้นเฉพาะที่โหลดมา ลดช่วงย้อนหลังหรือกรองเพิ่มเพื่อดูให้ครบ · </>}
        เลขอ้างอิงของอุปกรณ์กดไปหน้าอุปกรณ์ได้ · ตัวกรองการกระทำ ประเภท และผู้ใช้อยู่ในที่อยู่ของหน้า ส่งลิงก์ต่อได้ · หน้านี้ดูได้เฉพาะผู้ดูแลระบบ
      </p>
    </DataPage>
  );
}
