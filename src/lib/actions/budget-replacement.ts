"use server";

/**
 * วางแผนเปลี่ยนเครื่อง /budget/replacement — สเปก docs/superpowers/specs/2026-10-27-replacement-planner-design.md §4
 * ทุก export เป็น endpoint ที่เบราว์เซอร์เรียกได้ — มี guard ทุกตัว · ฟังก์ชันช่วยอยู่ใน src/lib/lifecycle/*
 */
import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { writeAppSettings } from "@/lib/app-settings-write";
import { todayISOInThailand } from "@/lib/utils";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { validateMoneyAmount } from "@/lib/budget-money";
import { parsePurchaseYearBE } from "@/lib/lifecycle/purchase-year.pure";
import { parseUsefulLifeConfig } from "@/lib/lifecycle/config";
import { parseReplacementConfig, REPLACEMENT_CONFIG_KEY, type ReplacementConfig } from "@/lib/lifecycle/replacement.pure";
import { planReplacementLines, monthKey, type MonthKey } from "@/lib/lifecycle/replacement-plan.pure";
import { loadReplacementRows, USEFUL_LIFE_KEY } from "@/lib/lifecycle/candidates";

type ActionResult = { ok: boolean; error?: string };

const PAGE = "/budget/replacement";
const MONTHS: MonthKey[] = ["m01", "m02", "m03", "m04", "m05", "m06", "m07", "m08", "m09", "m10", "m11", "m12"];
const baht = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

/** กรอก/ล้างปีที่ซื้อ (พ.ศ.) ของเครื่อง — แหล่งอายุลำดับแรกของตัวประมาณ */
export async function setAssetPurchaseYear(input: { assetId: number; yearBE: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("asset:update");
    const parsed = parsePurchaseYearBE(String(input.yearBE ?? ""), todayISOInThailand());
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const before = await prisma.asset.findUnique({ where: { id: input.assetId }, select: { assetId: true, purchaseYear: true } });
    if (!before) return { ok: false, error: "ไม่พบอุปกรณ์" };
    await prisma.asset.update({ where: { id: input.assetId }, data: { purchaseYear: parsed.yearCE } });
    const be = (y: number | null) => (y == null ? "ไม่ระบุ" : String(y + 543));
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: before.assetId, action: "update", byEmail: op.email, summary: `ปีที่ซื้อ ${be(before.purchaseYear)} → ${be(parsed.yearCE)}` });
    revalidatePath(PAGE);
    revalidatePath("/reports/lifecycle");
    revalidatePath(`/assets/item/${before.assetId}`);
    updateTag(PAGE_CACHE_TAGS.assets);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** บันทึกเกณฑ์ — อายุใช้งานเป็นค่าเดียวกับ /settings/lifecycle จึงใช้สิทธิ์แอดมินเท่ากัน */
export async function saveReplacementConfig(input: { config: ReplacementConfig; usefulLife: Record<string, number> }): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const config = parseReplacementConfig(JSON.stringify(input.config ?? {}));
    if (config.cut.watch > config.cut.replace) return { ok: false, error: "เกณฑ์ “เฝ้าดู” ต้องไม่สูงกว่าเกณฑ์ “ควรเปลี่ยน”" };
    if (config.include.length === 0) return { ok: false, error: "ต้องนับอย่างน้อย 1 หมวด" };
    const usefulLife = parseUsefulLifeConfig(JSON.stringify(input.usefulLife ?? {}));
    await writeAppSettings({ [REPLACEMENT_CONFIG_KEY]: JSON.stringify(config), [USEFUL_LIFE_KEY]: JSON.stringify(usefulLife) });
    await logAudit({
      entity: "app_setting", entityRef: REPLACEMENT_CONFIG_KEY, action: "update", byEmail: op.email,
      summary: `ตั้งเกณฑ์วางแผนเปลี่ยนเครื่อง: นับ ${config.include.length} หมวด · น้ำหนัก อายุ ${config.weights.age}/ประกัน ${config.weights.warranty}/ซ่อม ${config.weights.repair}/ดิสก์ ${config.weights.disk} · ควรเปลี่ยน ≥${config.cut.replace} เฝ้าดู ≥${config.cut.watch} · อายุใช้งาน ${Object.entries(usefulLife).map(([k, v]) => `${k}:${v}`).join(" ")}`,
    });
    revalidatePath(PAGE);
    revalidatePath("/reports/lifecycle");
    revalidatePath("/settings/lifecycle");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

class SendError extends Error {}

/** ส่งเครื่องที่เลือกเข้าแผนงบ — 1 แถว CAPEX "เปลี่ยน{หมวด}" ต่อหมวดอุปกรณ์ (มีแถวเดิมในหมวดงบเดียวกัน = บวกเข้าแถวเดิม) */
export async function sendToBudgetPlan(input: {
  budgetYearBE: number;
  month: number;
  budgetCategoryId: number;
  items: { assetId: number; price: number }[];
}): Promise<ActionResult & { lines?: number }> {
  try {
    const op = await requireCap("budget:create");
    const year = Number(input.budgetYearBE);
    const nowYear = currentBudgetYearBE();
    if (!Number.isInteger(year) || year < nowYear || year > nowYear + 2) return { ok: false, error: `ปีงบต้องอยู่ระหว่าง ${nowYear}–${nowYear + 2}` };
    let mk: MonthKey;
    try { mk = monthKey(Number(input.month)); } catch (e) { return { ok: false, error: (e as Error).message }; }
    const items = input.items ?? [];
    if (items.length === 0) return { ok: false, error: "ยังไม่ได้เลือกเครื่อง" };
    if (new Set(items.map((i) => i.assetId)).size !== items.length) return { ok: false, error: "มีเครื่องซ้ำในรายการ" };
    const noPrice = items.filter((i) => !(Number(i.price) > 0)).length;
    if (noPrice) return { ok: false, error: `มี ${noPrice} เครื่องยังไม่มีราคา — ตั้งราคามาตรฐานหรือแก้ราคารายเครื่องก่อนส่ง` };
    for (const i of items) {
      const err = validateMoneyAmount("ราคาเครื่อง", Number(i.price));
      if (err) return { ok: false, error: err };
    }
    const category = await prisma.budgetCategory.findUnique({ where: { id: input.budgetCategoryId }, select: { id: true, nameTh: true } });
    if (!category) return { ok: false, error: "ไม่พบหมวดงบ" };

    // คะแนน/เหตุผลคำนวณใหม่ฝั่ง server — ไม่เชื่อค่าจากหน้า
    const { rows } = await loadReplacementRows({ budgetYearBE: year });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const missing = items.filter((i) => !byId.has(i.assetId));
    if (missing.length) return { ok: false, error: `${missing.length} เครื่องไม่อยู่ในรายการที่นับแล้ว (สถานะหรือหมวดเปลี่ยน) — โหลดหน้าใหม่` };
    const already = items.map((i) => byId.get(i.assetId)!).filter((r) => r.inPlanYear != null);
    if (already.length) return { ok: false, error: `เครื่องต่อไปนี้อยู่ในแผนปี ${year} แล้ว: ${already.map((r) => r.assetId).join(", ")}` };

    const audits: { entityId: number; action: "create" | "update"; summary: string }[] = [];
    await prisma.$transaction(async (tx) => {
      const plan = await tx.budgetPlan.upsert({ where: { fiscalYearBE: year }, update: {}, create: { fiscalYearBE: year } });
      // ล็อกแถวแผนของปีนี้จนจบธุรกรรม — สองคนส่งพร้อมกันต้องรอกันทีละคน ไม่บวกยอดซ้ำ
      await tx.$queryRaw`SELECT id FROM budget_plans WHERE id = ${plan.id} FOR UPDATE`;
      const fresh = await tx.budgetPlan.findUniqueOrThrow({ where: { id: plan.id }, select: { status: true } });
      if (fresh.status === "approved") throw new SendError(`แผนงบ ${year} อนุมัติแล้ว ต้องยื่นคำขอแก้ไขแผนที่หน้าวางแผนงบ`);
      const dup = await tx.budgetReplacementItem.findMany({
        where: { fiscalYearBE: year, assetId: { in: items.map((i) => i.assetId) }, budgetLine: { deletedAt: null } },
        select: { asset: { select: { assetId: true } } },
      });
      if (dup.length) throw new SendError(`เครื่องต่อไปนี้อยู่ในแผนปี ${year} แล้ว: ${dup.map((d) => d.asset.assetId).join(", ")}`);

      const existing = await tx.budgetLine.findMany({
        where: { planId: plan.id, deletedAt: null, name: { startsWith: "เปลี่ยน" } },
        select: { id: true, name: true, categoryId: true, m01: true, m02: true, m03: true, m04: true, m05: true, m06: true, m07: true, m08: true, m09: true, m10: true, m11: true, m12: true },
      });
      const priceOf = new Map(items.map((i) => [i.assetId, Number(i.price)]));
      const groups = planReplacementLines({
        items: items.map((i) => { const r = byId.get(i.assetId)!; return { assetId: i.assetId, categoryCode: r.categoryCode, categoryNameTh: r.categoryNameTh, price: Number(i.price) }; }),
        existingLines: existing.map((l) => ({ id: l.id, name: l.name, categoryId: l.categoryId })),
        budgetCategoryId: category.id,
      });
      let sortOrder = ((await tx.budgetLine.aggregate({ where: { planId: plan.id }, _max: { sortOrder: true } }))._max.sortOrder ?? 0);
      for (const g of groups) {
        let lineId: number;
        const prev = g.existingLineId != null ? existing.find((l) => l.id === g.existingLineId)! : null;
        if (prev) {
          const next = Math.round((Number(prev[mk]) + g.addAmount) * 100) / 100;
          const err = validateMoneyAmount(`ยอดเดือนของแถว "${g.lineName}"`, next);
          if (err) throw new SendError(err);
          await tx.budgetLine.update({ where: { id: prev.id }, data: { [mk]: next } });
          const oldTotal = MONTHS.reduce((s, k) => s + Number(prev[k]), 0);
          lineId = prev.id;
          audits.push({ entityId: lineId, action: "update", summary: `แก้ไขรายการงบ "${g.lineName}" ปีงบ ${year} — เพิ่ม ${g.assetIds.length} เครื่องจากวางแผนเปลี่ยนเครื่อง — ยอดรวมทั้งปี ${baht(oldTotal)} → ${baht(oldTotal + g.addAmount)} บาท` });
        } else {
          const err = validateMoneyAmount(`ยอดของแถว "${g.lineName}"`, g.addAmount);
          if (err) throw new SendError(err);
          const row = await tx.budgetLine.create({
            data: { planId: plan.id, categoryId: category.id, name: g.lineName, capex: "capex", sortOrder: ++sortOrder, [mk]: g.addAmount },
          });
          lineId = row.id;
          audits.push({ entityId: lineId, action: "create", summary: `เพิ่มรายการงบ "${g.lineName}" ปีงบ ${year} (${g.assetIds.length} เครื่อง ${baht(g.addAmount)} บาท) จากวางแผนเปลี่ยนเครื่อง` });
        }
        for (const assetId of g.assetIds) {
          const r = byId.get(assetId)!;
          const data = {
            budgetLineId: lineId, estimatedPrice: priceOf.get(assetId)!, month: Number(input.month),
            score: r.score, reasons: r.reasons.map((x) => x.text), createdByEmail: op.email ?? "", createdAt: new Date(),
          };
          await tx.budgetReplacementItem.upsert({
            where: { fiscalYearBE_assetId: { fiscalYearBE: year, assetId } },
            update: data,
            create: { fiscalYearBE: year, assetId, ...data },
          });
        }
      }
    }, { timeout: 60_000, maxWait: 15_000 });

    for (const a of audits) await logAudit({ entity: "budget_line", entityId: a.entityId, action: a.action, byEmail: op.email, summary: a.summary });
    await logAudit({
      entity: "budget_plan", entityRef: String(year), action: "update", byEmail: op.email,
      summary: `ส่ง ${items.length} เครื่องเข้าแผนงบ ${year} (${audits.length} แถว · ${MONTHS.indexOf(mk) + 1}/${year} · หมวดงบ ${category.nameTh}) จากวางแผนเปลี่ยนเครื่อง: ${items.map((i) => byId.get(i.assetId)!.assetId).join(", ")}`,
    });
    revalidatePath("/budget", "layout");
    return { ok: true, lines: audits.length };
  } catch (e) {
    if (e instanceof SendError) return { ok: false, error: e.message };
    return { ok: false, error: (e as Error).message };
  }
}
