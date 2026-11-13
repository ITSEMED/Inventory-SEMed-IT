"use server";

import { getCachedAlerts } from "@/lib/alerts";
import { getSharedPulseCounts } from "@/lib/alerts/pulse-counts";
import { dismissedStillCounted, withoutDismissed, type BellAlertLists } from "@/lib/bell-dismiss";
import type { AlertItem } from "@/lib/alerts";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "./_session";
import { isRedTier } from "@/lib/utils/alert-throttle";
import { getPolicy } from "@/lib/policy/policy-server";
import { rankBellGroups } from "@/lib/alerts/bell-urgency";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { effectivePopupCategories, getOrCreateNotifyState } from "@/lib/notify-preference";
import { POPUP_CATEGORY_META, type PopupCategoryKey } from "@/lib/notify-popup";
import { BELL_GROUP_SCOPE, MENU_DOT_SCOPE, resolveBellScope, type BellScopeKey } from "@/lib/notify-scope";

/**
 * ตัวเลขสำหรับกระดิ่ง — ตัวนี้ถูก poll ทุก 60 วิ จึงต้องเบาที่สุด
 *
 * ⚠️ ห้ามเรียก getAlerts() ที่นี่: มันยิง findMany 14 ชุด (สแกน asset/stock/PM/ใบซ่อมทั้งก้อน
 *    พร้อม include) แพงเกินสำหรับงานที่รันตามนาฬิกา — ที่นี่ใช้ `count()` ล้วนบนคอลัมน์ที่มี index
 *    ตัวนับที่ไม่ขึ้นกับผู้ใช้อยู่ที่ alerts/pulse-counts.ts (แคชร่วม 30 วิ) ที่นี่นับสดเฉพาะส่วนที่ผูกผู้ใช้
 *
 * `redCount` = "ต้องลงมือวันนี้" ตามที่ registry กำหนด (redRule !== "never")
 * เดิมกระดิ่งนับแค่ 2 หมวด (คำร้องใหม่ + ซ่อมเกินกำหนด) จาก 17 หมวด — แบตเตอรี่ UPS
 * ประกัน และ SIM ใกล้หมด จึงไม่มีทางไปถึงสายตาใครเลย ทั้งที่เป็น business rule ข้อ 4/5/6
 *
 * หมวดกองงานสะสม (noOwner 92 · ประกันหมดแล้ว 229) ตั้งใจไม่นับ — ทำวันนี้ก็ไม่จบ
 * ถ้านับเข้ามาเลขจะค้างหลักร้อยตลอดจนคนเลิกดู (ดูเหตุผลเต็มใน registry.ts)
 */
export type PopupPulseItem = {
  key: PopupCategoryKey; label: string; href: string; unreadCount: number;
  /** รายการล่าสุดที่เข้ามาในหมวดนี้ (ตั้งแต่ล้างการแจ้งเตือนล่าสุด) — undefined ถ้า unreadCount=0 */
  latest?: { name: string; detail: string };
};
/**
 * จุดแดง "มีงานใหม่ค้างอยู่" ต่อเมนูข้าง — href → จำนวน (0 = ไม่แสดงจุด)
 * เดิมมีแค่ `/repairs/requests` (ตัวเดียวใน sidebar.tsx ผ่าน ALERT_DOT_HREF) ผู้ใช้ขอ 2569-09-18
 * ให้ครบทุกเมนูที่เป็น "กล่องจดหมายรับงานใหม่" — sidebar.tsx อ่านค่านี้แทนค่าคงที่ตัวเดียว
 */
export type MenuDots = Record<string, number>;
export type AlertPulseResult = { newRequests: number; redCount: number; popup: PopupPulseItem[]; menuDots: MenuDots };

export async function getAlertPulse(): Promise<AlertPulseResult> {
  try {
    const op = await requireAuth();

    // ป๊อปอัปกลางจอ/Web Push ใช้ baseline "ล้างการแจ้งเตือนล่าสุด" ของผู้ใช้คนนี้ (sync ทุกเครื่อง
    // ที่ล็อกอินบัญชีเดียวกัน — เก็บใน DB ไม่ใช่ localStorage) แยกจาก redCount โดยสิ้นเชิง: redCount
    // ยังคงหมายถึง "ต้องลงมือวันนี้" ของจริงเหมือนเดิม กดล้างแล้วไม่หาย ไม่งั้นจะดูเหมือนงานหายไป
    // getOrCreateNotifyState ครอบ React cache() — effectivePopupCategories เรียกซ้ำข้างในก็ไม่ยิง query ที่สอง
    const [state, subscribed, shared] = await Promise.all([
      getOrCreateNotifyState(op.email!),
      effectivePopupCategories(op.email!, op),
      // ตัวนับที่ไม่ขึ้นกับผู้ใช้ — แคชร่วมทุกคน 30 วิ (alerts/pulse-counts.ts) เดิมยิงสด ~24 query ต่อ poll ต่อแท็บ
      getSharedPulseCounts(),
    ]);
    const clearedAt = state.clearedAt;
    const {
      newRequests, overdueRepairs, dueTodayRepairs, pmOverdue, pmDueToday, outOfStock, overdueLoan,
      warrantySoon, upsSoon, simSoon, pendingAccessRequests, hisPending, crmPending, designPendingRequests, designOverdue,
      procurementPending, loanPending, nasDegraded, nasOffline, nasLowSpace, pdpaBreachOpen, pdpaRequestDue, facilityPending, screenOffline,
      serviceDown,
    } = shared;

    // ส่วนที่ผูกผู้ใช้ — นับสดเสมอ (ห้ามย้ายเข้าแคชกลาง): "ใหม่ตั้งแต่ล้างการแจ้งเตือนล่าสุด" เฉพาะหมวดที่เปิดป๊อปอัปได้
    const [
      unreadIt, unreadHis, unreadCrm, unreadDesign,
      latestIt, latestHis, latestCrm, latestDesign,
      unreadFacility, latestFacility,
    ] = await Promise.all([
        // ใช้ createdAt (เวลาที่แจ้งเข้ามาจริง) ไม่ใช่ updatedAt (จะเด้งซ้ำทุกครั้งที่มีคนแก้ไขใบเดิม)
        subscribed.includes("pendingRequests")
          ? prisma.repairRequest.count({ where: { status: "new", deletedAt: null, streamId: IT_SUPPORT_STREAM_ID, createdAt: { gt: clearedAt } } })
          : Promise.resolve(0),
        subscribed.includes("hisPendingRequests")
          ? prisma.repairRequest.count({ where: { status: "new", deletedAt: null, stream: { code: "his" }, createdAt: { gt: clearedAt } } })
          : Promise.resolve(0),
        subscribed.includes("crmPendingRequests")
          ? prisma.repairRequest.count({ where: { status: "new", deletedAt: null, stream: { code: "crm" }, createdAt: { gt: clearedAt } } })
          : Promise.resolve(0),
        subscribed.includes("designPendingRequests")
          ? prisma.designRequest.count({ where: { status: "new", deletedAt: null, createdAt: { gt: clearedAt } } })
          : Promise.resolve(0),
        // รายการล่าสุด (ชื่อผู้แจ้ง+อาการย่อ) ให้ป๊อปอัปกลางจอโชว์ — query เบา (findFirst มี index บน
        // createdAt อยู่แล้ว) query เฉพาะหมวดที่ subscribe ไว้เท่านั้นเหมือนตัวนับด้านบน
        subscribed.includes("pendingRequests")
          ? prisma.repairRequest.findFirst({
              where: { status: "new", deletedAt: null, streamId: IT_SUPPORT_STREAM_ID, createdAt: { gt: clearedAt } },
              orderBy: { createdAt: "desc" },
              select: { reporterName: true, reporterSurname: true, description: true },
            })
          : Promise.resolve(null),
        subscribed.includes("hisPendingRequests")
          ? prisma.repairRequest.findFirst({
              where: { status: "new", deletedAt: null, stream: { code: "his" }, createdAt: { gt: clearedAt } },
              orderBy: { createdAt: "desc" },
              select: { reporterName: true, reporterSurname: true, description: true },
            })
          : Promise.resolve(null),
        subscribed.includes("crmPendingRequests")
          ? prisma.repairRequest.findFirst({
              where: { status: "new", deletedAt: null, stream: { code: "crm" }, createdAt: { gt: clearedAt } },
              orderBy: { createdAt: "desc" },
              select: { reporterName: true, reporterSurname: true, description: true },
            })
          : Promise.resolve(null),
        subscribed.includes("designPendingRequests")
          ? prisma.designRequest.findFirst({
              where: { status: "new", deletedAt: null, createdAt: { gt: clearedAt } },
              orderBy: { createdAt: "desc" },
              select: { requesterName: true, title: true },
            })
          : Promise.resolve(null),
        // stream facility — ตัวนับ/รายการล่าสุดของป๊อปอัป แบบเดียวกับ HIS/CRM · ต่อท้ายสุด (destructuring ตามตำแหน่ง)
        subscribed.includes("facilityPendingRequests")
          ? prisma.repairRequest.count({ where: { status: "new", deletedAt: null, stream: { code: "facility" }, createdAt: { gt: clearedAt } } })
          : Promise.resolve(0),
        subscribed.includes("facilityPendingRequests")
          ? prisma.repairRequest.findFirst({
              where: { status: "new", deletedAt: null, stream: { code: "facility" }, createdAt: { gt: clearedAt } },
              orderBy: { createdAt: "desc" },
              select: { reporterName: true, reporterSurname: true, description: true },
            })
          : Promise.resolve(null),
      ]);

    // แจ้งเตือนรายคน: เลขแดง จุดแดงที่เมนู และเสียง/ชื่อแท็บ นับเฉพาะกลุ่มงานของคนนี้ (src/lib/notify-scope.ts)
    // ผลรวมของทุกกลุ่ม = เลขเดิมก่อนมีการแยกรายคน · กองงานสะสม (backlog) ไม่บวกเลขแดงอยู่แล้ว
    const scope = resolveBellScope({ isSystemAdmin: op.isSystemAdmin, scoped: state.bellScoped, keys: state.bellScope });
    const redByScope: Record<BellScopeKey, number> = {
      it: newRequests,
      his: hisPending,
      crm: crmPending,
      facility: facilityPending,
      design: designPendingRequests + designOverdue,
      access: pendingAccessRequests,
      repair: overdueRepairs + dueTodayRepairs + pmOverdue + pmDueToday,
      stock: outOfStock + overdueLoan + procurementPending + loanPending,
      nas: nasDegraded + nasOffline + nasLowSpace,
      expiry: warrantySoon + upsSoon + simSoon,
      pdpa: pdpaBreachOpen + pdpaRequestDue,
      signage: screenOffline,
      monitor: serviceDown,
      backlog: 0,
    };
    // รายการที่ผู้ใช้กด "ล้าง" ไว้และยังค้างอยู่ หักออกจากเลขแดงของคนนี้ (bell-dismiss.ts) — รายการใหม่ยังนับสดจากจำนวนข้างบน
    // ใช้รายการจากแคชกลาง (getCachedAlerts 120 วิ ใช้ร่วมทุกคน) เฉพาะเมื่อเคยกดล้าง — คนที่ไม่เคยกดไม่มีงานเพิ่ม
    if (state.bellDismissed.length) {
      const sub = dismissedStillCounted((await getCachedAlerts()) as unknown as Partial<BellAlertLists>, new Set(state.bellDismissed), (await getPolicy()).redTierDays);
      for (const k of scope) redByScope[k] = Math.max(0, redByScope[k] - (sub[k] ?? 0));
    }
    let redCount = 0;
    for (const k of scope) redCount += redByScope[k];

    // จุดแดงต่อเมนู — คนละหมวดจากป๊อปอัป/กระดิ่ง (นั่นคือ "ใหม่ตั้งแต่ล้างล่าสุด" ที่ผู้ใช้ล้างได้)
    // ตัวนี้คือ "ยังค้างอยู่ตอนนี้" เหมือน newRequests เดิม — หายเองเมื่อมีคนกดรับ ไม่ใช่หายเมื่อกดล้าง
    const allDots: MenuDots = {
      "/repairs/requests": newRequests,
      "/his": hisPending,
      "/crm": crmPending,
      "/facility": facilityPending,
      "/design": designPendingRequests,
      "/access-requests": pendingAccessRequests,
      "/procurement": procurementPending,
      "/loans": loanPending,
      "/pdpa": pdpaBreachOpen + pdpaRequestDue,
      "/network/monitor": serviceDown,
    };
    const menuDots: MenuDots = Object.fromEntries(
      Object.entries(allDots).filter(([href]) => { const k = MENU_DOT_SCOPE[href]; return !k || scope.has(k); }),
    );

    const counts: Record<PopupCategoryKey, number> = {
      pendingRequests: unreadIt, hisPendingRequests: unreadHis, crmPendingRequests: unreadCrm, designPendingRequests: unreadDesign,
      facilityPendingRequests: unreadFacility,
    };
    const fullName = (a?: string | null, b?: string | null) => [a, b].filter(Boolean).join(" ").trim() || "ไม่ระบุชื่อ";
    const latestByKey: Record<PopupCategoryKey, { name: string; detail: string } | null> = {
      pendingRequests: latestIt ? { name: fullName(latestIt.reporterName, latestIt.reporterSurname), detail: latestIt.description } : null,
      hisPendingRequests: latestHis ? { name: fullName(latestHis.reporterName, latestHis.reporterSurname), detail: latestHis.description } : null,
      crmPendingRequests: latestCrm ? { name: fullName(latestCrm.reporterName, latestCrm.reporterSurname), detail: latestCrm.description } : null,
      designPendingRequests: latestDesign ? { name: latestDesign.requesterName || "ไม่ระบุชื่อ", detail: latestDesign.title } : null,
      facilityPendingRequests: latestFacility ? { name: fullName(latestFacility.reporterName, latestFacility.reporterSurname), detail: latestFacility.description } : null,
    };
    const popup: PopupPulseItem[] = subscribed.map((key) => ({
      key, label: POPUP_CATEGORY_META[key].label, href: POPUP_CATEGORY_META[key].href, unreadCount: counts[key],
      latest: latestByKey[key] ?? undefined,
    }));

    return { newRequests: scope.has("it") ? newRequests : 0, redCount, popup, menuDots };
  } catch {
    return { newRequests: 0, redCount: 0, popup: [], menuDots: {} };
  }
}

export type AlertTone = "red" | "amber" | "sky" | "slate";
/** today = ต้องลงมือวันนี้ (บวกเลขแดง) · backlog = กองงานสะสม ทำวันนี้ก็ไม่จบ (ไม่บวกเลข) */
export type AlertTier = "today" | "backlog";
export type AlertGroup = {
  key: string;
  label: string;
  tone: AlertTone;
  tier: AlertTier;
  count: number;
  href: string;
  items: { name: string; sub: string; href: string }[]; // ตัวอย่าง 3 อันแรก
  /** หมวด critical ใน "ต้องทำวันนี้" — กระดิ่งแสดงเป็นส่วน "ด่วน" บนสุด (lib/alerts/bell-urgency.ts) */
  urgent?: boolean;
};
export type AlertSummary = { urgentCount: number; newRequests: number; groups: AlertGroup[] };

const top3 = (xs: AlertItem[]) => xs.slice(0, 3).map((x) => ({ name: x.name, sub: x.sub, href: x.href }));

/**
 * สรุปแจ้งเตือนแบบจัดกลุ่ม สำหรับ popover กระดิ่ง
 * ⚠️ แพง: getAlerts() ~45 queries — เรียกได้เฉพาะ "ตอนผู้ใช้เปิด popover" เท่านั้น
 *    ใช้ getCachedAlerts() (แคชกลาง 120 วิ ชุดเดียวกับ /alerts /today /dashboard) — ที่ต้องสดจริงคือ
 *    clearNotifications (จำลายนิ้วมือของรายการที่ผู้ใช้เพิ่งเห็น) กับ cron เท่านั้น
 *    ห้ามเอาไปใส่ setInterval (เคยพลาดมาแล้ว) — งานตามนาฬิกาใช้ getAlertPulse()
 */
export async function getAlertSummary(): Promise<AlertSummary> {
  try {
    const op = await requireAuth();
    const [a, state] = await Promise.all([getCachedAlerts(), getOrCreateNotifyState(op.email!)]);
    const scope = resolveBellScope({ isSystemAdmin: op.isSystemAdmin, scoped: state.bellScoped, keys: state.bellScope });
    const red = (await getPolicy()).redTierDays;

    const g = (
      key: string, label: string, tone: AlertTone, tier: AlertTier, href: string, items: AlertItem[]
    ): AlertGroup | null => (items.length ? { key, label, tone, tier, count: items.length, href, items: top3(items) } : null);

    // รายการที่ผู้ใช้กด "ล้าง" ไว้ไม่แสดงในกระดิ่งของคนนี้ (bell-dismiss.ts)
    const dis = new Set(state.bellDismissed), w = (cat: string, items: AlertItem[]) => withoutDismissed(cat, items, dis);
    const raw: (AlertGroup | null)[] = [
      // ── ต้องลงมือวันนี้ (ตรงกับเลขแดงบนกระดิ่ง) ──
      g("requests", "คำร้องใหม่รอรับเข้า", "red", "today", "/repairs/requests", w("pendingRequests", a.pendingRequests)),
      g("hisRequests", "คำร้องระบบ HIS รอรับเข้า", "red", "today", "/his", w("hisPendingRequests", a.hisPendingRequests)),
      g("crmRequests", "คำร้องระบบ CRM รอรับเข้า", "red", "today", "/crm", w("crmPendingRequests", a.crmPendingRequests)),
      g("facilityRequests", "คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ รอรับเข้า", "red", "today", "/facility", w("facilityPendingRequests", a.facilityPendingRequests)),
      g("accessRequests", "คำขอสิทธิ์รออนุมัติ", "red", "today", "/access-requests", w("pendingAccessRequests", a.pendingAccessRequests)),
      g("designPending", "งานกราฟิกรอรับงาน", "red", "today", "/design", w("designPendingRequests", a.designPendingRequests)),
      g("designOverdue", "งานกราฟิกเลยกำหนดส่ง", "red", "today", "/design", w("designOverdue", a.designOverdue)),
      g("repair", "ส่งซ่อมเกินกำหนดคืน", "red", "today", "/repairs", w("overdueRepair", a.overdueRepair)),
      g("repairToday", "ส่งซ่อมครบกำหนดคืนวันนี้", "amber", "today", "/repairs", w("dueTodayRepair", a.dueTodayRepair)),
      g("loan", "ยืมอุปกรณ์เกินกำหนดคืน", "red", "today", "/loans", w("overdueLoan", a.overdueLoan)),
      g("pm", "PM เกินกำหนด", "amber", "today", "/pm", w("pmOverdue", a.pmOverdue)),
      g("pmToday", "PM ครบกำหนดวันนี้", "amber", "today", "/pm", w("pmDueToday", a.pmDueToday)),
      g("outofstock", "ของสิ้นเปลืองหมด", "red", "today", "/stock", w("outOfStock", a.outOfStock)),
      g("nasDegraded", "NAS ดิสก์หรือ RAID ผิดปกติ", "red", "today", "/network/nas", w("nasDegraded", a.nasDegraded)),
      g("nasOffline", "NAS ข้อมูลไม่เข้าเกิน 3 ชม.", "amber", "today", "/network/nas", w("nasOffline", a.nasOffline)),
      g("nasLowSpace", "NAS พื้นที่เหลือต่ำกว่าเกณฑ์", "amber", "today", "/network/nas", w("nasLowSpace", a.nasLowSpace)),
      g("serviceDown", "บริการล่ม (HIS/CRM/เว็บ)", "red", "today", "/network/monitor", w("serviceDown", a.serviceDown)),
      g("screenOffline", "จอประชาสัมพันธ์หลุดในเวลาเปิด", "amber", "today", "/signage", w("screenOffline", a.screenOffline)),
      g("pdpaBreach", "เหตุละเมิด PDPA ยังไม่แจ้ง สคส.", "red", "today", "/pdpa?tab=breach", w("pdpaBreachUnreported", a.pdpaBreachUnreported)),
      g("pdpaRequest", "คำขอเจ้าของข้อมูลใกล้ครบ 30 วัน", "amber", "today", "/pdpa?tab=dsr", w("pdpaRequestDue", a.pdpaRequestDue)),
      // นับถอยหลังที่เข้าเกณฑ์แดงแล้ว (≤ RED_TIER_DAYS) — ไกลกว่านั้นอยู่กลุ่ม backlog ด้านล่าง
      g("expirySoon", `ประกัน / SIM / แบต UPS ใกล้หมด (≤${red} วัน)`, "sky", "today", "/alerts", [
        ...w("warranty", a.warranty).filter((w) => isRedTier(w.days, red)),
        ...w("sim", a.sim).filter((s) => isRedTier(s.days, red)),
        ...w("upsBattery", a.upsBattery).filter((u) => isRedTier(u.days, red)),
        ...w("software", a.software).filter((s) => isRedTier(s.days, red)),
        ...w("componentWarranty", a.componentWarranty).filter((c) => isRedTier(c.days, red)),
        ...w("ispContract", a.ispContract).filter((i) => isRedTier(i.days, red)),
        ...w("contractExpiring", a.contractExpiring).filter((c) => isRedTier(c.days, red)),
        ...w("domainExpiring", a.domainExpiring).filter((c) => isRedTier(c.days, red)),
      ]),

      // ── กองงานสะสม — เห็นได้แต่ไม่บวกเลขแดง ทำวันนี้ก็ไม่จบ ──
      g("noowner", "ใช้งานอยู่แต่ตามหาตัวไม่เจอ", "slate", "backlog", "/alerts", w("noOwner", a.noOwner)),
      g("resignedHolding", "ลาออกแล้วยังค้างคืนอุปกรณ์", "slate", "backlog", "/settings?tab=emp", w("resignedHolding", a.resignedHolding)),
      g("restoreDrillDue", "ครบกำหนดซ้อมกู้คืนข้อมูล", "slate", "backlog", "/settings/backup", w("restoreDrillDue", a.restoreDrillDue)),
      g("onboardingNotReady", "ใกล้วันเริ่มงานแต่ยังเตรียมไม่ครบ", "amber", "backlog", "/settings?tab=emp", w("onboardingNotReady", a.onboardingNotReady)),
      g("warrantyExpired", "ประกันหมดไปแล้ว", "slate", "backlog", "/alerts", w("warrantyExpired", a.warrantyExpired)),
      g("lowstock", "ของสิ้นเปลืองใกล้หมด", "slate", "backlog", "/stock", w("lowStock", a.lowStock)),
      g("expiryLater", "ประกัน / สัญญา ใกล้หมดในอีก 1–3 เดือน", "slate", "backlog", "/alerts", [
        ...w("warranty", a.warranty).filter((w) => !isRedTier(w.days, red)),
        ...w("componentWarranty", a.componentWarranty).filter((c) => !isRedTier(c.days, red)),
        ...w("software", a.software).filter((s) => !isRedTier(s.days, red)),
        ...w("ispContract", a.ispContract).filter((i) => !isRedTier(i.days, red)),
        ...w("contractExpiring", a.contractExpiring).filter((c) => !isRedTier(c.days, red)),
        ...w("domainExpiring", a.domainExpiring).filter((c) => !isRedTier(c.days, red)),
      ]),
    ];

    // แจ้งเตือนรายคน: popover แสดงเฉพาะกลุ่มงานของคนนี้ · key ที่ยังไม่ได้จับคู่แสดงให้ทุกคน
    // สี + ลำดับของ "ต้องทำวันนี้" มาจาก severity ใน registry (ด่วนขึ้นก่อน) — tone ที่เขียนไว้ใน g() ด้านบนใช้เฉพาะกลุ่มที่ไม่มีหมวดตรงตัว
    const groups = rankBellGroups((raw.filter(Boolean) as AlertGroup[]).filter((x) => { const k = BELL_GROUP_SCOPE[x.key]; return !k || scope.has(k); }));
    return { urgentCount: a.urgentCount, newRequests: scope.has("it") ? a.pendingRequests.length : 0, groups };
  } catch {
    return { urgentCount: 0, newRequests: 0, groups: [] };
  }
}
