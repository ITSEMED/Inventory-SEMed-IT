import "server-only";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/app-settings-read";
import { parseUsefulLifeConfig, usefulLifeYears } from "./config";
import { straightLineBookValue, tco, replacementFiscalYearBE } from "./calc";
import { ageFromYear, type AgeSource } from "./age-estimate.pure";
import { loadAgeEstimates, USEFUL_LIFE_KEY } from "./candidates";
import { getAssetRepairAggregates } from "@/lib/queries/asset-repair-cost";
import { currentFiscalYearBE, todayISOInThailand } from "@/lib/utils";

export { USEFUL_LIFE_KEY };

export type LifecycleRow = {
  assetId: string; label: string; categoryCode: string; categoryNameTh: string;
  /** อายุจากปีที่ซื้อแบบประมาณ (age-estimate.pure.ts) — ตัวเดียวกับ /budget/replacement · ageSource บอกแหล่ง */
  ageYears: number | null; ageSource: AgeSource | null; usefulLifeYears: number;
  purchasePrice: number; bookValue: number; repairCost: number; consumableCost: number; tco: number;
  replacementFiscalYearBE: number | null; href: string;
};

export type LifecycleReport = {
  rows: LifecycleRow[];
  forecastByYear: { fiscalYearBE: number; count: number; estimatedCost: number }[];
  totals: { assetCount: number; totalBookValue: number; totalTco: number };
  ok: boolean;
  error?: string;
};

export async function getLifecycleReport(): Promise<LifecycleReport> {
  try {
    const asOf = new Date();
    const currentBE = currentFiscalYearBE(asOf);
    // settings กับ assets ไม่ขึ้นต่อกันเลย — เดิมรอทีละตัว ยิงคู่ขนานแทน
    const [settings, assets] = await Promise.all([
      getAppSettings([USEFUL_LIFE_KEY]),
      prisma.asset.findMany({
        where: { status: { in: ["active", "spare"] } },
        select: {
          id: true, assetId: true, deviceName: true, brand: true, purchasePrice: true,
          category: { select: { code: true, nameTh: true } },
        },
        orderBy: { assetId: "asc" },
      }),
    ]);
    const config = parseUsefulLifeConfig(settings[USEFUL_LIFE_KEY]);

    // ต้นทุนต่อเครื่อง = ซ่อม (ticket) + บำรุงนอกสถานที่ (visit) + วัสดุสิ้นเปลือง (แบต/หมึก) — แหล่งเดียวกับหน้ารายละเอียด
    const [aggregates, ages] = await Promise.all([
      getAssetRepairAggregates(assets.map((a) => a.id)),
      loadAgeEstimates(assets.map((a) => a.id)),
    ]);
    const todayISO = todayISOInThailand(asOf);

    const rows: LifecycleRow[] = assets.map((a) => {
      const price = Number(a.purchasePrice ?? 0);
      const life = usefulLifeYears(config, a.category.code);
      const est = ages.get(a.id) ?? { year: null, source: null };
      const ageYears = ageFromYear(est.year, todayISO);
      const bookValue = ageYears == null ? price : straightLineBookValue({ price, usefulLifeYears: life, ageYears });
      const agg = aggregates.get(a.id);
      const repairCost = agg?.repairCost ?? 0;       // ซ่อม (ticket + visit)
      const consumableCost = agg?.consumableCost ?? 0; // วัสดุสิ้นเปลือง (หมึก + แบต)
      return {
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
        categoryCode: a.category.code,
        categoryNameTh: a.category.nameTh,
        ageYears,
        ageSource: est.source,
        usefulLifeYears: life,
        purchasePrice: price,
        bookValue,
        repairCost,
        consumableCost,
        tco: tco(price, repairCost + consumableCost),
        replacementFiscalYearBE: replacementFiscalYearBE(est.year, life),
        href: `/assets/item/${a.assetId}`,
      };
    });

    const forecastMap = new Map<number, { count: number; estimatedCost: number }>();
    for (const r of rows) {
      if (r.replacementFiscalYearBE == null) continue;
      const bucketYear = Math.max(r.replacementFiscalYearBE, currentBE); // เกินอายุแล้ว → รวมเข้าปีงบปัจจุบัน
      const cur = forecastMap.get(bucketYear) ?? { count: 0, estimatedCost: 0 };
      cur.count += 1;
      cur.estimatedCost += r.purchasePrice;
      forecastMap.set(bucketYear, cur);
    }
    const forecastByYear = [...forecastMap.entries()]
      .map(([fiscalYearBE, v]) => ({ fiscalYearBE, ...v }))
      .sort((a, b) => a.fiscalYearBE - b.fiscalYearBE);

    const totals = {
      assetCount: rows.length,
      totalBookValue: rows.reduce((s, r) => s + r.bookValue, 0),
      totalTco: rows.reduce((s, r) => s + r.tco, 0),
    };

    return { rows, forecastByYear, totals, ok: true };
  } catch (e) {
    return { rows: [], forecastByYear: [], totals: { assetCount: 0, totalBookValue: 0, totalTco: 0 }, ok: false, error: (e as Error).message };
  }
}
