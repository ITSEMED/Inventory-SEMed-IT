/**
 * เก็บ "ตัวเลขทอง" ของ M2 (แก้ปัญหาเสร็จภายใน SLA) ปี 2569 ก่อน migrate เพิ่ม RequestStream
 *
 * ทำไมต้องมี: การเพิ่มคอลัมน์ streamId ให้ RepairRequest มีความเสี่ยงสูงสุด 2 จุด — (1) backfill ผิดวิธี
 * จะเด้ง updatedAt ของทุกแถว ซึ่งเป็นตัวแปรที่ handedOffAt (จุดหยุดนาฬิกา SLA) คำนวณสดจากมัน (2) ถ้าลืม
 * เพิ่มตัวกรอง stream เข้า M2 คำร้อง HIS/CRM ใหม่จะถูกนับปนเข้าไปเงียบๆ ตัวเลขนี้คือค่าอ้างอิงที่ใช้ diff
 * เทียบหลัง migrate — ถ้าเดือนไหนขยับแม้แต่เดือนเดียว ต้องหยุดสืบสวนก่อนขึ้นเฟสถัดไป (ดูแผน §การตรวจสอบ)
 *
 * ไม่เรียกผ่าน src/lib/kpi/load.ts ตรงๆ เพราะไฟล์นั้น (business-hours-server.ts, ticket-config.ts→
 * app-settings.ts→_session.ts) มี "server-only" ที่ throw เสมอเมื่อรันนอก Next — ประกอบตรรกะเดียวกัน
 * ขึ้นมาเองจากฟังก์ชัน pure ล้วน (parseTicketConfig / makeBusinessHours / computePeriod) ให้ได้ผล
 * เหมือนกันเป๊ะ โดยอ่าน AppSetting ตรงจาก prisma แทนการเรียกผ่าน action
 *
 * ใช้:  npx tsx scripts/capture-m2-golden.ts
 */
import { prisma } from "../src/lib/prisma";
import {
  makeBusinessHours,
  parseHhMm,
  thDateKey,
  DEFAULT_BUSINESS_HOURS,
} from "../src/lib/business-hours";
import {
  calendarMonthsOf,
  isEffectiveIn,
  isPeriodInFuture,
  periodsOfYear,
} from "../src/lib/kpi/definitions";
import {
  computePeriod,
  summarizeYear,
  type AutoInput,
  type KpiPeriodResult,
  type MetricSpec,
} from "../src/lib/kpi/compute";
import * as fs from "node:fs";
import * as path from "node:path";

const YEAR = 2026; // ค.ศ. ที่ตรงกับ พ.ศ. 2569
const TH_OFFSET_MS = 7 * 60 * 60 * 1000;

function monthRange(year: number, months: number[]): { from: Date; to: Date } {
  const first = Math.min(...months);
  const last = Math.max(...months);
  return {
    from: new Date(Date.UTC(year, first - 1, 1, 0, 0, 0, 0) - TH_OFFSET_MS),
    to: new Date(Date.UTC(year, last, 0, 23, 59, 59, 999) - TH_OFFSET_MS),
  };
}

const BUSINESS_HOURS_KEYS = {
  workdays: "business_hours_workdays",
  start: "business_hours_start",
  end: "business_hours_end",
} as const;

function parseWorkdays(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  const days = raw.split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return days.length ? Array.from(new Set(days)).sort() : null;
}

/** สำเนาย่อของ intOr/parseTicketConfig ใน ticket-config.ts — เอาเฉพาะส่วน SLA ที่ M2 ใช้
 *  (ไม่ import ตัวจริงเพราะไฟล์นั้นลาก getAppSettings→_session.ts ซึ่งมี "server-only" มาด้วย) */
function intOr(val: string | null | undefined, def: number, min: number, max: number): number {
  const n = val == null ? NaN : parseInt(val, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}
type SlaConfig = { slaMinutes: Record<"high" | "medium" | "low", number>; slaDefaultMinutes: number };
/** key ใหม่ (นาที) ก่อน → key เดิม (ชั่วโมง) ×60 → ค่าเริ่มต้น — ต้องตรงกับ minutesOr ใน ticket-config.ts */
function minutesOr(map: Record<string, string | null>, newKey: string, oldKey: string, defMin: number): number {
  const nv = map[newKey] == null ? NaN : parseInt(map[newKey]!, 10);
  if (Number.isFinite(nv)) return Math.min(43200, Math.max(1, nv));
  const ov = map[oldKey] == null ? NaN : parseInt(map[oldKey]!, 10);
  if (Number.isFinite(ov)) return Math.min(43200, Math.max(1, ov) * 60);
  return defMin;
}
function parseSlaConfig(map: Record<string, string | null>): SlaConfig {
  return {
    slaMinutes: {
      high: minutesOr(map, "ticket_sla_resolve_high_min", "ticket_sla_high", 240),
      medium: minutesOr(map, "ticket_sla_resolve_medium_min", "ticket_sla_medium", 1440),
      low: minutesOr(map, "ticket_sla_resolve_low_min", "ticket_sla_low", 4320),
    },
    slaDefaultMinutes: minutesOr(map, "ticket_sla_default_min", "ticket_sla_default", 1440),
  };
}
const SLA_KEYS = [
  "ticket_sla_resolve_high_min", "ticket_sla_resolve_medium_min", "ticket_sla_resolve_low_min", "ticket_sla_default_min",
  "ticket_sla_high", "ticket_sla_medium", "ticket_sla_low", "ticket_sla_default",
];

async function readAppSettings(keys: string[]): Promise<Record<string, string | null>> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: keys } } });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(keys.map((k) => [k, map[k] ?? null]));
}

async function main() {
  const now = new Date();

  const metric = await prisma.kpiMetric.findFirst({
    where: { key: "m2_ticket_sla", deletedAt: null },
    include: { inputs: { orderBy: { sortOrder: "asc" } } },
  });
  if (!metric) {
    console.error("ไม่พบ metric m2_ticket_sla — เช็ค seed ก่อน");
    process.exit(1);
  }

  const [entries, locks, ticketSettings, bhSettings, holidays, requests] = await Promise.all([
    prisma.kpiEntry.findMany({ where: { periodYear: YEAR, metricId: metric.id } }),
    prisma.kpiPeriodLock.findMany({ where: { periodYear: YEAR, metricId: metric.id } }),
    readAppSettings(SLA_KEYS),
    readAppSettings([BUSINESS_HOURS_KEYS.workdays, BUSINESS_HOURS_KEYS.start, BUSINESS_HOURS_KEYS.end]),
    prisma.orgHoliday.findMany({ orderBy: { date: "asc" } }),
    prisma.repairRequest.findMany({
      where: {
        deletedAt: null,
        createdAt: {
          gte: new Date(Date.UTC(YEAR, 0, 1) - TH_OFFSET_MS),
          lte: new Date(Date.UTC(YEAR + 1, 0, 1, 0, 0, 0, -1) - TH_OFFSET_MS),
        },
      },
      select: {
        createdAt: true, priority: true, closedAt: true, status: true, convertedTicketId: true, updatedAt: true,
        stream: { select: { code: true } },
      },
    }),
  ]);

  const cfg = parseSlaConfig(ticketSettings);
  const bhConfig = makeBusinessHours({
    workdays: parseWorkdays(bhSettings[BUSINESS_HOURS_KEYS.workdays]) ?? undefined,
    startMinute: parseHhMm(bhSettings[BUSINESS_HOURS_KEYS.start]) ?? DEFAULT_BUSINESS_HOURS.startMinute,
    endMinute: parseHhMm(bhSettings[BUSINESS_HOURS_KEYS.end]) ?? DEFAULT_BUSINESS_HOURS.endMinute,
    holidays: holidays.map((h) => thDateKey(h.date)),
  });

  const tickets = requests.map((r) => ({
    createdAt: r.createdAt,
    priority: r.priority,
    closedAt: r.closedAt,
    handedOffAt: r.status === "converted" && r.convertedTicketId ? r.updatedAt : null,
    streamCode: r.stream.code,
  }));

  const spec: MetricSpec = {
    key: metric.key,
    cadence: metric.cadence as MetricSpec["cadence"],
    unit: metric.unit as MetricSpec["unit"],
    direction: metric.direction as MetricSpec["direction"],
    targetValue: metric.targetValue == null ? null : Number(metric.targetValue),
    valueMode: metric.valueMode as MetricSpec["valueMode"],
    numeratorKey: metric.numeratorKey,
    denominatorKey: metric.denominatorKey,
    valueKey: metric.valueKey,
    autoSourceKey: metric.autoSourceKey,
    inputs: metric.inputs.map((i) => ({ key: i.key, label: i.label })),
  };

  const entryMap = new Map<string, number>();
  for (const e of entries) entryMap.set(`${e.periodMonth}:${e.inputKey}`, Number(e.valueNum));
  const lockMap = new Map(locks.map((l) => [l.periodMonth, l]));

  const periods = periodsOfYear(YEAR, metric.cadence as MetricSpec["cadence"]);
  const results: (KpiPeriodResult & { status: string; effective: boolean })[] = periods.map((period) => {
    const effective = isEffectiveIn(metric, period);
    const lock = lockMap.get(period.month);
    const stored: Record<string, number | null> = {};
    for (const i of metric.inputs) stored[i.key] = entryMap.get(`${period.month}:${i.key}`) ?? null;

    const auto: AutoInput | undefined = metric.autoSourceKey
      ? {
          range: monthRange(YEAR, calendarMonthsOf(period, metric.cadence as MetricSpec["cadence"])),
          businessHours: bhConfig,
          slaMinutes: cfg.slaMinutes,
          slaDefaultMinutes: cfg.slaDefaultMinutes,
          tickets,
          onboardings: [],
          incidents: [],
          onboardingWindowDays: metric.onboardingWindowDays,
          streamCodes: metric.streamCodes,
          now,
        }
      : undefined;

    const locked = Boolean(lock && !lock.unlockedAt);
    const computed = computePeriod({
      metric: spec,
      period,
      stored,
      auto,
      locked: locked ? (lock!.snapshotJson as { inputs: Record<string, number | null>; value: number | null }) : null,
      now,
    });

    const status = !effective
      ? "not_effective"
      : isPeriodInFuture(period, metric.cadence as MetricSpec["cadence"], now)
        ? "future"
        : computed.status;

    return { ...computed, status, effective };
  });

  const summary = summarizeYear(spec, results.filter((r) => r.effective));

  const rows = results.map((r) => ({ month: r.period.month, status: r.status, value: r.value, inputs: r.inputs }));
  const out = { capturedAt: new Date().toISOString(), year: YEAR, metricKey: "m2_ticket_sla", summary, months: rows };
  const outPath = path.join(__dirname, `kpi-golden-m2-${YEAR}.json`);
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2), "utf-8");
  console.log(`บันทึกแล้ว: ${outPath}`);
  console.table(rows.map((r) => ({ เดือน: r.month, สถานะ: r.status, ค่า: r.value })));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
