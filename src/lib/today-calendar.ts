import type { CalendarDetail, CalendarEvent, CalendarStatusTone } from "@/components/shared/event-calendar";

/**
 * แหล่งข้อมูลของ /calendar
 *
 * ฟิลด์ที่เป็น optional คือของที่เพิ่มมาทีหลังเพื่อเติม popup — ผู้เรียกเก่า/เทสต์ที่ไม่ส่งมาก็ยังทำงานได้
 * และแถวไหนไม่มีค่าจะถูกตัดออกจาก popup ไปเลย (ไม่โชว์ "ช่าง: -")
 */
/**
 * 1 ใบงาน = หลายรอบที่ช่างเข้า — ปฏิทินโชว์ทีละรอบ (แต่ทุกจุดลิงก์กลับใบเดียวกัน)
 * ใบที่ช่างมา 3 วันจึงเห็น 3 จุดตามวันจริง แทนที่จะเห็นจุดเดียวที่วันแรก
 */
export type VisitRoundSource = {
  id: number; roundNo: number; visitDate: string;
  scheduledTime?: string | null; startTime?: string | null; endTime?: string | null;
  technicianName?: string | null;
  outcome?: "done" | "hold";
  holdReason?: "parts" | "owner" | "scope" | "other" | null;
  holdNote?: string | null;
};

export type VisitSource = {
  id: number; visitNo: string; visitDate: string; assetLabel: string;
  technicianName: string | null; vendorName: string | null;
  assetId?: string; assetKey?: string; kind?: string; status?: string;
  vendorPhone?: string | null; workSummary?: string | null;
  completedDate?: string | null; attachmentCount?: number;
  /** เว้นไว้ = ใบนี้ยังไม่มีรอบ (ข้อมูลเก่าก่อน migration) → ปฏิทินตกกลับไปใช้ visitDate หัวใบ */
  rounds?: VisitRoundSource[];
};
export type PmSource = {
  id: number; pmNo: string; dueDate: string; deviceName: string;
  status?: string; location?: string | null; assignedToName?: string | null;
  notes?: string | null; assetKey?: string;
};
export type RepairSource = {
  id: number; ticketNo: string; expectedReturn: string; assetLabel: string;
  assetId?: string; assetKey?: string; type?: string; status?: string;
  vendorName?: string | null; vendorPhone?: string | null; technicianName?: string | null;
  symptom?: string | null; sentDate?: string | null; attachmentCount?: number;
};
export type LoanSource = {
  id: number; loanNo: string; startDate: string; endDate: string; borrowerLabel: string;
  departmentName?: string | null; borrowerPhone?: string | null; purpose?: string | null;
  status?: string; assetId?: string; assetLabel?: string | null; assetKey?: string;
};
export type ContractSource = {
  id: number; contractNo: string; title: string; endDate: string; vendorId: number | null;
  vendorName?: string | null; kind?: string; slaTerms?: string | null;
  contactName?: string | null; contactPhone?: string | null;
  autoRenew?: boolean; attachmentCount?: number;
};

/** อุปกรณ์ที่ประกันหมด — ปฏิทินรวมต่อวัน ไม่ใช่ event ต่อเครื่อง (ประกันหมดพร้อมกันทีละหลายสิบเครื่องได้) */
export type WarrantySource = { id: number; assetId: string; assetLabel: string; warrantyEnd: string };
export type LicenseSource = { id: number; name: string; publisher?: string | null; expiryDate: string };

export type DesignDueSource = {
  id: number; requestNo: string; title: string; requesterName: string; committedDueDate: string; status?: string;
};
export type ProjectEndSource = { id: number; name: string; endDate: string; status?: string; departmentName?: string | null };
/** SIM จากทุกแหล่ง (ทะเบียนซิม + ฟิลด์เดิมของมือถือ/เครือข่าย) ที่ผู้เรียก dedupe มาแล้ว */
export type SimExpirySource = { key: string; label: string; expiryDate: string; href: string; holder?: string | null; carrier?: string | null; source: string };
export type BatterySource = { assetKey: string; assetId: string; assetLabel: string; nextBatteryChangeDate: string; batterySerialNo?: string | null };

/** ใบขอเปลี่ยนแปลงระบบที่กำหนดลงมือ (ร่าง/ยกเลิก/ไม่อนุมัติไม่ขึ้นปฏิทิน) — dayKey/time เป็นเวลาไทยจาก server */
export type ChangeSource = {
  id: number; changeNo: string; title: string; systemName: string; dayKey: string; time: string; timeRange: string;
  status: string; statusLabel: string; implementerName: string; downtimeLabel: string;
};

export type TodayCalendarSources = {
  visits: VisitSource[];
  pm: PmSource[];
  repairs: RepairSource[];
  loans: LoanSource[];
  contracts: ContractSource[];
  /** ของใหม่ทั้งหมดเป็น optional — ผู้เรียก/เทสต์เดิมที่ไม่ส่งมายังทำงานได้ */
  warranties?: WarrantySource[];
  licenses?: LicenseSource[];
  designs?: DesignDueSource[];
  projects?: ProjectEndSource[];
  sims?: SimExpirySource[];
  batteries?: BatterySource[];
  changes?: ChangeSource[];
};

const DESIGN_STATUS_TH: Record<string, { label: string; tone: CalendarStatusTone }> = {
  new: { label: "รอรับงาน", tone: "open" },
  accepted: { label: "รับงานแล้ว", tone: "open" },
  in_progress: { label: "กำลังทำ", tone: "warn" },
  waiting_info: { label: "หยุดรอข้อมูล", tone: "warn" },
  review: { label: "รอตรวจ", tone: "warn" },
};
const PROJECT_STATUS_TH: Record<string, { label: string; tone: CalendarStatusTone }> = {
  pending: { label: "รอเริ่ม", tone: "open" },
  in_progress: { label: "กำลังทำ", tone: "warn" },
  delayed: { label: "ล่าช้า", tone: "warn" },
};

/** จำนวนรายการสูงสุดที่ลงใน popup ของ event แบบกลุ่ม — เกินนี้ตัดเป็น "…และอีก N" */
const GROUP_DETAIL_CAP = 10;

/**
 * รวมรายการที่ตกวันเดียวกันเป็น event เดียว ("ประกันหมด 12 เครื่อง")
 * ไม่งั้นวันที่ประกันหลายสิบเครื่องหมดพร้อมกันจะท่วมช่องปฏิทินทั้งช่อง
 */
export function groupByDay<T>(rows: T[], dateOf: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = dateOf(r).slice(0, 10);
    const arr = m.get(k) ?? [];
    arr.push(r);
    m.set(k, arr);
  }
  return m;
}

const groupDetail = (names: string[]): CalendarDetail[] => {
  const shown = names.slice(0, GROUP_DETAIL_CAP);
  const more = names.length - shown.length;
  return [
    ...shown.map((n) => ({ label: "•", value: n })),
    ...(more > 0 ? [{ label: "•", value: `…และอีก ${more} รายการ` }] : []),
  ];
};

/** ทิ้งแถวที่ค่าว่าง — popup ที่มีบรรทัด "ช่าง: -" เต็มไปหมดแย่กว่าไม่มีบรรทัดนั้นเลย */
const facts = (rows: (readonly [string, string | null | undefined, CalendarDetail["kind"]?])[]): CalendarDetail[] =>
  rows
    .filter((r): r is readonly [string, string, CalendarDetail["kind"]?] => !!r[1]?.trim())
    .map(([label, value, kind]) => (kind ? { label, value, kind } : { label, value }));

const assetHref = (key: string | undefined) => (key ? `/assets/item/${key}` : undefined);

/** จำนวนวันที่ของออกจากตึกไปแล้ว — คำถามแรกที่ทุกคนถามเวลาตามของที่ส่งซ่อม */
export function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((b - a) / 86400000);
  return diff < 0 ? null : diff;
}

const VISIT_STATUS_TH: Record<string, { label: string; tone: CalendarStatusTone }> = {
  open: { label: "กำลังดำเนินการ", tone: "open" },
  completed: { label: "เสร็จสิ้น", tone: "done" },
  cancelled: { label: "ยกเลิก", tone: "dead" },
};
const VISIT_KIND_TH: Record<string, string> = { corrective: "ซ่อมเสีย", preventive: "บำรุงรักษา" };

const PM_STATUS_TH: Record<string, { label: string; tone: CalendarStatusTone }> = {
  pending: { label: "รอตรวจ", tone: "open" },
  in_progress: { label: "กำลังตรวจ", tone: "warn" },
  done: { label: "ตรวจแล้ว", tone: "done" },
};

const REPAIR_STATUS_TH: Record<string, { label: string; tone: CalendarStatusTone }> = {
  open: { label: "รอส่ง / เปิดใบงาน", tone: "open" },
  in_progress: { label: "กำลังซ่อม", tone: "warn" },
  returned: { label: "รับคืนแล้ว", tone: "done" },
  cancelled: { label: "ยกเลิก", tone: "dead" },
};
const REPAIR_KIND_TH: Record<string, string> = { repair: "ส่งซ่อมภายนอก", claim: "เคลมประกัน", internal: "ซ่อมภายใน" };

const LOAN_STATUS_TH: Record<string, { label: string; tone: CalendarStatusTone }> = {
  requested: { label: "รออนุมัติ", tone: "open" },
  approved: { label: "อนุมัติแล้ว รอรับของ", tone: "warn" },
  picked_up: { label: "รับของไปแล้ว", tone: "open" },
  returned: { label: "คืนแล้ว", tone: "done" },
  cancelled: { label: "ยกเลิก", tone: "dead" },
};

const CONTRACT_KIND_TH: Record<string, string> = {
  isp: "อินเทอร์เน็ต / ISP", ma: "บำรุงรักษา (MA)", lease: "เช่าเครื่อง",
  support: "สนับสนุนซอฟต์แวร์", other: "อื่นๆ",
};

const HOLD_TH: Record<string, string> = {
  parts: "รออะไหล่",
  owner: "รอนัดเจ้าของเครื่อง / เข้าพื้นที่ไม่ได้",
  scope: "งานใหญ่ ทำไม่จบในรอบเดียว",
  other: "อื่นๆ",
};

/**
 * ใบงานช่าง on-site → หนึ่ง event ต่อหนึ่งรอบ
 *
 * ใบเดียวที่ช่างมา 3 วันต้องเห็น 3 จุดในปฏิทิน ไม่ใช่จุดเดียวที่วันแรก
 * ทุกจุด href ชี้กลับใบเดียวกัน — แยกกันแค่ตอนแสดงผล ไม่ได้แยกใบงาน
 *
 * export ไว้เพราะ /repairs/calendar ใช้ตัวเดียวกัน — สองปฏิทินต้องแสดงเหมือนกัน
 */
export function visitRoundEvents(v: VisitSource): CalendarEvent[] {
  const st = v.status ? VISIT_STATUS_TH[v.status] : undefined;
  // ใบเก่าที่ยังไม่มีรอบ (ก่อน migration) → ปั้นรอบเดียวจากหัวใบ ไม่งั้นใบนั้นหายจากปฏิทิน
  const rounds: VisitRoundSource[] = v.rounds?.length
    ? [...v.rounds].sort((a, b) => a.roundNo - b.roundNo)
    : [{ id: 0, roundNo: 1, visitDate: v.visitDate, technicianName: v.technicianName }];
  const total = rounds.length;

  return rounds.map((r) => {
    const who = r.technicianName ?? v.technicianName ?? v.vendorName ?? "ไม่ระบุช่าง";
    const time = r.scheduledTime ?? r.startTime;
    const held = r.outcome === "hold";
    const holdText = r.holdReason === "other" ? r.holdNote?.trim() || "อื่นๆ" : r.holdReason ? HOLD_TH[r.holdReason] : null;
    return {
      // key ต้องไม่ซ้ำข้ามรอบ ไม่งั้น React วาดซ้อนกันเวลาสองรอบตกวันเดียวกัน
      key: `visit${v.id}r${r.roundNo}`,
      date: r.visitDate,
      kind: "visit",
      // เวลานำหน้าชื่อ — ในช่องปฏิทินแคบ ๆ สิ่งที่คนต้องรู้ก่อนคือ "กี่โมง"
      label: `${time ? `${time} ` : ""}${v.assetLabel} · ${who}${total > 1 ? ` (รอบ ${r.roundNo}/${total})` : ""}`,
      href: `/maintenance/${v.visitNo}`,
      statusLabel: st?.label,
      statusTone: st?.tone,
      assetHref: assetHref(v.assetKey),
      assetLabel: v.assetId,
      attachmentCount: v.attachmentCount,
      sortTime: time ?? null,
      detail: facts([
        ["เลขที่ใบงาน", total > 1 ? `${v.visitNo} · รอบ ${r.roundNo} จาก ${total}` : v.visitNo],
        ["ประเภทงาน", v.kind ? VISIT_KIND_TH[v.kind] ?? v.kind : null],
        ["อุปกรณ์", v.assetId ? `${v.assetId} · ${v.assetLabel}` : v.assetLabel],
        ["เวลานัด", r.scheduledTime],
        ["เข้า – ออก", r.startTime ? `${r.startTime}${r.endTime ? ` – ${r.endTime}` : " (ยังไม่ออก)"}` : null],
        ["ช่างรอบนี้", r.technicianName],
        ["ร้าน", v.vendorName],
        ["เบอร์ร้าน", v.vendorPhone, "phone"],
        ["ผลของรอบนี้", r.outcome ? (held ? "ค้างต่อ — ต้องมาอีกรอบ" : "จบงานในรอบนี้") : null],
        ["ค้างเพราะ", held ? holdText : null],
        ["วันจบงาน", v.completedDate ? v.completedDate.slice(0, 10) : null],
        ["สรุปงาน", v.workSummary, "long"],
      ]),
    };
  });
}

/**
 * map 5 แหล่งข้อมูลของ /calendar เป็น CalendarEvent[] เดียว — แยกเป็น pure function
 * เพื่อเขียนเทสได้โดยไม่ต้องมี DB (การ map 5 แหล่งพร้อมกันเป็นจุดที่พลาดง่ายที่สุดของหน้านี้)
 *
 * `now` รับเข้ามาแทนเรียก new Date() เอง — เพื่อให้เทสต์ผลลัพธ์ที่อิงวันได้แน่นอน
 */
export function buildTodayCalendarEvents(sources: TodayCalendarSources, now: Date = new Date()): CalendarEvent[] {
  return [
    ...[...groupByDay(sources.warranties ?? [], (w) => w.warrantyEnd).entries()].map(([day, rows]): CalendarEvent => ({
      key: `warranty${day}`, date: day, kind: "warranty",
      label: rows.length === 1 ? `ประกันหมด ${rows[0].assetLabel}` : `ประกันหมด ${rows.length} เครื่อง`,
      // เครื่องเดียวไปหน้าเครื่องนั้นตรง ๆ · หลายเครื่องไปหน้าแจ้งเตือนที่มีรายการประกันครบ
      href: rows.length === 1 ? `/assets/item/${rows[0].assetId}` : "/alerts",
      detail: groupDetail(rows.map((r) => `${r.assetId} · ${r.assetLabel}`)),
    })),
    ...[...groupByDay(sources.licenses ?? [], (l) => l.expiryDate).entries()].map(([day, rows]): CalendarEvent => ({
      key: `license${day}`, date: day, kind: "license",
      label: rows.length === 1 ? `ไลเซนส์หมด ${rows[0].name}` : `ไลเซนส์หมด ${rows.length} รายการ`,
      href: rows.length === 1 ? `/software/${rows[0].id}` : "/software",
      detail: groupDetail(rows.map((r) => (r.publisher ? `${r.name} · ${r.publisher}` : r.name))),
    })),
    ...(sources.designs ?? []).map((d): CalendarEvent => {
      const st = d.status ? DESIGN_STATUS_TH[d.status] : undefined;
      return {
        key: `design${d.id}`, date: d.committedDueDate, kind: "design", label: `${d.title} · ${d.requestNo}`, href: `/design/${d.id}`,
        statusLabel: st?.label, statusTone: st?.tone,
        detail: facts([["เลขที่งาน", d.requestNo], ["ชื่องาน", d.title], ["ผู้ขอ", d.requesterName]]),
      };
    }),
    ...(sources.projects ?? []).map((p): CalendarEvent => {
      const st = p.status ? PROJECT_STATUS_TH[p.status] : undefined;
      return {
        key: `project${p.id}`, date: p.endDate, kind: "project", label: `สิ้นสุดโครงการ ${p.name}`, href: `/budget/projects/${p.id}`,
        statusLabel: st?.label, statusTone: st?.tone,
        detail: facts([["โครงการ", p.name], ["แผนก", p.departmentName]]),
      };
    }),
    ...(sources.changes ?? []).map((c): CalendarEvent => ({
      // วันลงมือตามปฏิทินไทยที่ server คิดให้ (เวลา 00:30 น. ถ้าส่ง ISO ตรง ๆ จะเป็นวันก่อนหน้าในเวลา UTC)
      key: `change${c.id}`, date: `${c.dayKey}T00:00:00+07:00`, kind: "change", label: `${c.systemName} · ${c.title}`, href: `/changes/${c.changeNo}`,
      sortTime: c.time, statusLabel: c.statusLabel,
      statusTone: c.status === "pending" ? "warn" : c.status === "done" ? "done" : "open",
      detail: facts([["เลขที่", c.changeNo], ["ระบบ", c.systemName], ["เวลา", `${c.timeRange} น.`], ["ระบบหยุด", c.downtimeLabel], ["ผู้ลงมือ", c.implementerName]]),
    })),
    ...(sources.sims ?? []).map((m): CalendarEvent => ({
      key: `sim${m.key}`, date: m.expiryDate, kind: "sim", label: `SIM หมด ${m.label}`, href: m.href,
      detail: facts([["หมายเลข / อุปกรณ์", m.label], ["ผู้ถือ", m.holder], ["ค่ายมือถือ", m.carrier], ["แหล่งข้อมูล", m.source]]),
    })),
    ...(sources.batteries ?? []).map((b): CalendarEvent => ({
      key: `battery${b.assetKey}`, date: b.nextBatteryChangeDate, kind: "battery", label: `เปลี่ยนแบต ${b.assetLabel}`,
      href: `/assets/item/${b.assetKey}`, assetHref: assetHref(b.assetKey), assetLabel: b.assetId,
      detail: facts([["UPS", `${b.assetId} · ${b.assetLabel}`], ["Serial แบตเตอรี่", b.batterySerialNo]]),
    })),
    ...sources.visits.flatMap((v) => visitRoundEvents(v)),
    ...sources.pm.map((p): CalendarEvent => {
      const st = p.status ? PM_STATUS_TH[p.status] : undefined;
      return {
        key: `pm${p.id}`, date: p.dueDate, kind: "pm", label: p.deviceName, href: `/pm/task/${encodeURIComponent(p.pmNo)}`,
        statusLabel: st?.label, statusTone: st?.tone,
        assetHref: assetHref(p.assetKey),
        detail: facts([
          ["เลขที่ PM", p.pmNo],
          ["เครื่อง", p.deviceName],
          ["สถานที่", p.location],
          ["ผู้รับผิดชอบ", p.assignedToName],
          ["หมายเหตุ", p.notes, "long"],
        ]),
      };
    }),
    ...sources.repairs.map((r): CalendarEvent => {
      const st = r.status ? REPAIR_STATUS_TH[r.status] : undefined;
      const away = daysSince(r.sentDate, now);
      return {
        key: `repair${r.id}`, date: r.expectedReturn, kind: "repair",
        // เดิมเลขที่ใบซ่อมขึ้นก่อน — ในมุมมองเดือน ช่องแคบ (~74px) ตัดคำเหลือแต่เลขเอกสาร ไม่เห็นชื่อ
        // เครื่องเลย สลับให้ส่วนที่มีความหมายขึ้นก่อน เลขที่ตามหลัง (ผู้ใช้แจ้ง 2569-08-20)
        label: `${r.assetLabel} · ${r.ticketNo}`, href: `/repairs/${r.ticketNo}`,
        statusLabel: st?.label, statusTone: st?.tone,
        assetHref: assetHref(r.assetKey), assetLabel: r.assetId,
        attachmentCount: r.attachmentCount,
        detail: facts([
          ["เลขที่ใบซ่อม", r.ticketNo],
          ["ชนิดงาน", r.type ? REPAIR_KIND_TH[r.type] ?? r.type : null],
          ["อุปกรณ์", r.assetId ? `${r.assetId} · ${r.assetLabel}` : r.assetLabel],
          // "ส่งไป 12 วันแล้ว" คือสิ่งที่ใช้ตัดสินใจว่าจะโทรตามร้านหรือยัง
          ["ส่งเมื่อ", away != null ? `${r.sentDate!.slice(0, 10)} (${away} วันแล้ว)` : null],
          ["ร้าน", r.vendorName],
          ["เบอร์ร้าน", r.vendorPhone, "phone"],
          ["ช่าง", r.technicianName],
          ["อาการ", r.symptom, "long"],
        ]),
      };
    }),
    ...sources.loans.map((l): CalendarEvent => {
      const st = l.status ? LOAN_STATUS_TH[l.status] : undefined;
      return {
        key: `loan${l.id}`, date: l.startDate, endDate: l.endDate, kind: "loan",
        label: `${l.borrowerLabel} · ${l.loanNo}`, href: `/loans/${l.loanNo}`,
        statusLabel: st?.label, statusTone: st?.tone,
        assetHref: assetHref(l.assetKey), assetLabel: l.assetId,
        detail: facts([
          ["เลขที่ใบยืม", l.loanNo],
          ["ผู้ยืม", l.borrowerLabel],
          ["เบอร์ผู้ยืม", l.borrowerPhone, "phone"],
          ["แผนก", l.departmentName],
          ["อุปกรณ์", l.assetId ? `${l.assetId}${l.assetLabel ? ` · ${l.assetLabel}` : ""}` : l.assetLabel],
          ["วัตถุประสงค์", l.purpose, "long"],
        ]),
      };
    }),
    ...sources.contracts.map((c): CalendarEvent => ({
      key: `contract${c.id}`, date: c.endDate, kind: "contract", label: `${c.title} · ${c.contractNo}`,
      href: `/contracts/${c.contractNo}`,
      // สัญญาไม่มีสถานะใน DB — สถานะที่มีความหมายคือ "ต่อเองไหม" ซึ่งเปลี่ยนว่าต้องลงมือหรือแค่รับรู้
      statusLabel: c.autoRenew == null ? undefined : c.autoRenew ? "ต่ออัตโนมัติ" : "ต้องต่อเอง",
      statusTone: c.autoRenew == null ? undefined : c.autoRenew ? "done" : "warn",
      attachmentCount: c.attachmentCount,
      detail: facts([
        ["เลขที่สัญญา", c.contractNo],
        ["ชนิดสัญญา", c.kind ? CONTRACT_KIND_TH[c.kind] ?? c.kind : null],
        ["ชื่อสัญญา", c.title],
        ["คู่สัญญา", c.vendorName],
        ["ผู้ติดต่อ", c.contactName],
        ["เบอร์ติดต่อ", c.contactPhone, "phone"],
        ["เงื่อนไข SLA", c.slaTerms, "long"],
      ]),
    })),
  ];
}
