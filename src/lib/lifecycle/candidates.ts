import "server-only";
import type { BudgetDocStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/app-settings-read";
import { todayISOInThailand } from "@/lib/utils";
import { getAssetRepairAggregates } from "@/lib/queries/asset-repair-cost";
import { parseUsefulLifeConfig, usefulLifeYears } from "./config";
import { estimatePurchaseYear, ageFromYear, type AgeSource } from "./age-estimate.pure";
import {
  parseReplacementConfig, priceKey, resolveStandardPrice, scoreReplacement, bucketOf,
  REPLACEMENT_CONFIG_KEY, type ReplacementConfig, type Reason, type ReplacementBucket,
} from "./replacement.pure";

/** คีย์ AppSetting อายุใช้งานต่อหมวด — ตัวเดียวกับหน้า /settings/lifecycle (ย้ายมาจาก report.ts ให้ใช้ร่วมกัน) */
export const USEFUL_LIFE_KEY = "lifecycle_useful_life";

/** สถานะที่ยังเป็นทรัพย์สินที่ใช้งาน/รอใช้งาน — เครื่องที่อาจต้องเปลี่ยน */
const LIVE_STATUSES = ["active", "spare", "repair"] as const;

const AGE_SELECT = {
  id: true,
  purchaseYear: true,
  dateAdded: true,
  warrantyEnd: true,
  category: { select: { code: true, nameTh: true } },
  computerSpecs: { select: { cpu: true, deviceType: true } },
  agentDevice: { select: { biosDate: true, disks: { select: { healthStatus: true } } } },
} satisfies Prisma.AssetSelect;

type AgeInputRow = Prisma.AssetGetPayload<{ select: typeof AGE_SELECT }>;

const isoDate = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

function estimateRow(a: AgeInputRow, cfg: ReplacementConfig) {
  return estimatePurchaseYear({
    purchaseYear: a.purchaseYear,
    biosYear: a.agentDevice?.biosDate ? a.agentDevice.biosDate.getUTCFullYear() : null,
    cpuText: a.computerSpecs?.cpu ?? null,
    warrantyEndISO: isoDate(a.warrantyEnd),
    warrantyYears: cfg.warrantyYears[a.category.code] ?? 1,
    dateAddedISO: isoDate(a.dateAdded),
  });
}

/** อายุใช้งานต่อหมวดที่แอดมินตั้งไว้ (/settings/lifecycle) — ส่งเข้า getUsefulLife()/forecastBudget() ของค่าเสื่อม */
export async function loadUsefulLifeConfig(): Promise<Record<string, number>> {
  const s = await getAppSettings([USEFUL_LIFE_KEY]);
  return parseUsefulLifeConfig(s[USEFUL_LIFE_KEY]);
}

async function loadSettings() {
  const s = await getAppSettings([USEFUL_LIFE_KEY, REPLACEMENT_CONFIG_KEY]);
  return { usefulLife: parseUsefulLifeConfig(s[USEFUL_LIFE_KEY]), config: parseReplacementConfig(s[REPLACEMENT_CONFIG_KEY]) };
}

/** ปีที่ซื้อแบบประมาณต่อเครื่อง — แหล่งเดียวของอายุเครื่องสำหรับ /reports/lifecycle และ /budget/replacement */
export async function loadAgeEstimates(assetIds: number[]): Promise<Map<number, { year: number | null; source: AgeSource | null }>> {
  const out = new Map<number, { year: number | null; source: AgeSource | null }>();
  if (assetIds.length === 0) return out;
  const [{ config }, rows] = await Promise.all([
    loadSettings(),
    prisma.asset.findMany({ where: { id: { in: assetIds } }, select: AGE_SELECT }),
  ]);
  for (const a of rows) out.set(a.id, estimateRow(a, config));
  return out;
}

export type ReplacementRow = {
  id: number;
  assetId: string;
  name: string;
  categoryCode: string;
  categoryNameTh: string;
  deviceType: string | null;
  siteCode: string | null;
  departmentName: string | null;
  /** ปีที่ซื้อ (ค.ศ.) ที่ประมาณได้ — แหล่งอยู่ใน ageSource ("manual" = กรอกเอง) */
  purchaseYear: number | null;
  ageSource: AgeSource | null;
  ageYears: number | null;
  lifeYears: number;
  standardPrice: number;
  repairCost: number;
  score: number | null;
  reasons: Reason[];
  bucket: ReplacementBucket;
  /** ปีงบที่เครื่องนี้อยู่ในแผนแล้ว (เฉพาะปีที่กำลังดู) · null = ยังไม่ได้ส่ง */
  inPlanYear: number | null;
};

export type ReplacementData = {
  rows: ReplacementRow[];
  config: ReplacementConfig;
  usefulLife: Record<string, number>;
  medians: Record<string, number>;
  plans: Record<number, BudgetDocStatus>;
};

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** ชนิดเครื่องที่ใช้คิดราคา: คอมใช้ประเภทในสเปก (PC/Notebook/…) หมวดอื่นใช้ itemType */
const deviceTypeOf = (a: { itemType: string | null; computerSpecs: { deviceType: string | null } | null }): string | null =>
  a.computerSpecs?.deviceType?.trim() || a.itemType?.trim() || null;

/** ราคากลางของ purchasePrice ในทะเบียนต่อ priceKey (ทุกสถานะ เพื่อให้มีข้อมูลมากพอ) — ค่าเริ่มต้นของราคามาตรฐาน */
async function loadPriceMedians(include: string[]): Promise<Record<string, number>> {
  const priced = await prisma.asset.findMany({
    where: { purchasePrice: { gt: 0 }, category: { code: { in: include } } },
    select: { purchasePrice: true, itemType: true, category: { select: { code: true } }, computerSpecs: { select: { deviceType: true } } },
  });
  const groups = new Map<string, number[]>();
  const add = (k: string, v: number) => { const g = groups.get(k) ?? []; g.push(v); groups.set(k, g); };
  for (const a of priced) {
    const v = Number(a.purchasePrice);
    add(a.category.code, v);
    const t = deviceTypeOf(a);
    if (t) add(priceKey(a.category.code, t), v);
  }
  return Object.fromEntries([...groups].map(([k, v]) => [k, median(v)]));
}

/** ข้อมูลทั้งหมดของหน้า /budget/replacement — คะแนนคำนวณฝั่ง server · ไม่มี Date ในผลลัพธ์ (ส่งลง client ได้ตรง) */
export async function loadReplacementRows(opts: { budgetYearBE: number }): Promise<ReplacementData> {
  const todayISO = todayISOInThailand();
  const { usefulLife, config } = await loadSettings();
  const [assets, medians, planned, planRows] = await Promise.all([
    prisma.asset.findMany({
      where: { status: { in: [...LIVE_STATUSES] }, category: { code: { in: config.include } } },
      select: {
        ...AGE_SELECT,
        assetId: true, deviceName: true, brand: true, series: true, itemType: true, purchasePrice: true,
        site: { select: { code: true } },
        department: { select: { name: true } },
      },
      orderBy: { assetId: "asc" },
    }),
    loadPriceMedians(config.include),
    prisma.budgetReplacementItem.findMany({
      where: { fiscalYearBE: opts.budgetYearBE, budgetLine: { deletedAt: null } },
      select: { assetId: true },
    }),
    prisma.budgetPlan.findMany({ select: { fiscalYearBE: true, status: true } }),
  ]);
  const repairs = await getAssetRepairAggregates(assets.map((a) => a.id));
  const inPlan = new Set(planned.map((p) => p.assetId));

  const rows: ReplacementRow[] = assets.map((a) => {
    const cat = a.category.code;
    const deviceType = deviceTypeOf(a);
    const est = estimateRow(a, config);
    const ageYears = ageFromYear(est.year, todayISO);
    const lifeYears = usefulLifeYears(usefulLife, cat);
    const standardPrice = resolveStandardPrice(config, medians, cat, deviceType);
    const repairCost = repairs.get(a.id)?.repairCost ?? 0;
    const diskBad = !!a.agentDevice?.disks.some((d) => d.healthStatus === "Warning" || d.healthStatus === "Unhealthy");
    const { score, reasons } = scoreReplacement({
      ageYears, lifeYears, warrantyEndISO: isoDate(a.warrantyEnd), todayISO, repairCost,
      priceBase: Number(a.purchasePrice ?? 0) || standardPrice, diskBad, weights: config.weights,
    });
    return {
      id: a.id,
      assetId: a.assetId,
      name: a.deviceName?.trim() || [a.brand, a.series].filter(Boolean).join(" ").trim() || a.category.nameTh,
      categoryCode: cat,
      categoryNameTh: a.category.nameTh,
      deviceType,
      siteCode: a.site?.code ?? null,
      departmentName: a.department?.name ?? null,
      purchaseYear: est.year,
      ageSource: est.source,
      ageYears,
      lifeYears,
      standardPrice,
      repairCost,
      score,
      reasons,
      bucket: bucketOf(score, config.cut),
      inPlanYear: inPlan.has(a.id) ? opts.budgetYearBE : null,
    };
  });

  return {
    rows,
    config,
    usefulLife,
    medians,
    plans: Object.fromEntries(planRows.map((p) => [p.fiscalYearBE, p.status])),
  };
}
