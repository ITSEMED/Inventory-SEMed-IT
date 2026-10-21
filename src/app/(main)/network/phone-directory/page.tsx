export const dynamic = "force-dynamic";

import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { listUnlinkedSimAssets } from "@/lib/actions/sim";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { daysUntil } from "@/lib/utils";
import { NxPhoneDirectory } from "./nx-phone-directory";
import type { PhoneEntry, SimKind, SimRow } from "./types";
import { viewGate } from "@/components/layout/require-view";

/** ชนิดของซิมมาจากหมวดของเครื่องที่ผูกอยู่ — รหัสหมวดชุดเดียวกับ MOBILE_CATEGORY_CODES / NETWORK_CATEGORY_CODE ใน actions/sim.ts */
const SIM_KIND_BY_CATEGORY: Record<string, SimKind> = { "07": "แท็บเล็ต", "09": "มือถือ", "13": "เราเตอร์" };

/** เบอร์ตั้งโต๊ะ/เบอร์ลอยอื่นๆ — ไม่รวมมือถือ/ซิมเราเตอร์ (อยู่ในโมเดล Sim) */
async function getOtherPhoneEntries(): Promise<PhoneEntry[]> {
  const [assets, standalone] = await Promise.all([
    prisma.asset.findMany({
      where: { phoneDetails: { phoneNumber: { not: null } } },
      include: { phoneDetails: true, department: true, category: true, site: true, assignedEmployee: { select: { fullName: true } } },
      orderBy: { assetId: "asc" },
    }),
    prisma.phoneDirectoryEntry.findMany({
      where: { deletedAt: null },
      include: { department: true, site: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const entries: PhoneEntry[] = [];
  for (const asset of assets) {
    if (!asset.phoneDetails?.phoneNumber) continue;
    entries.push({
      source: "asset", assetId: asset.id, assetCode: asset.assetId,
      deviceName: asset.deviceName ?? ([asset.brand, asset.series].filter(Boolean).join(" ") || null),
      category: asset.category.nameTh, department: asset.department?.name ?? null, site: asset.site?.name ?? null,
      user: asset.assignedEmployee?.fullName ?? null, location: asset.location?.trim() || null,
      number: asset.phoneDetails.phoneNumber, kind: "โทรตั้งโต๊ะ",
    });
  }
  for (const e of standalone) {
    entries.push({
      source: "standalone", id: e.id, assetId: null, assetCode: null, deviceName: e.label,
      category: "เบอร์ลอย (ไม่ผูกอุปกรณ์)", department: e.department?.name ?? null, site: e.site?.name ?? null,
      user: null, location: null,
      number: e.number, kind: e.kind as PhoneEntry["kind"], note: e.note, departmentId: e.departmentId, siteId: e.siteId,
    });
  }
  return entries;
}

/** แถวซิมที่ยังไม่มีวันคงเหลือ — daysLeft ผูกกับ "วันนี้" จึงเติมนอกฟังก์ชันแคช */
type CachedSimRow = Omit<SimRow, "daysLeft">;

// ครอบ query หนักที่ไม่ผูกกับผู้ใช้คนใดคนหนึ่ง — **ไม่รวม** listUnlinkedSimAssets() เพราะข้างในเรียก requireCap()
// ซึ่งอ่าน cookies() (ใช้ใน unstable_cache ไม่ได้) · ค่าที่คืนเป็น JSON ล้วน (วันที่เป็นข้อความ yyyy-mm-dd)
// revalidate 60 วิ + updateTag(PAGE_CACHE_TAGS.phoneDirectory) ที่ actions/sim.ts และ actions/phone-directory.ts
const getCachedPhoneDirectoryData = unstable_cache(
  async () => {
    const [entries, departments, sites, simRowsRaw] = await Promise.all([
      getOtherPhoneEntries(),
      prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
      prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.sim.findMany({
        where: { deletedAt: null },
        include: {
          holderEmployee: { select: { id: true, fullName: true } },
          asset: {
            select: {
              id: true, assetId: true, deviceName: true, brand: true, series: true,
              category: { select: { nameTh: true, code: true } }, assignedEmployee: { select: { fullName: true } },
            },
          },
        },
        orderBy: { phoneNumber: "asc" },
      }),
    ]);

    const simRows: CachedSimRow[] = simRowsRaw.map((s) => ({
      id: s.id, phoneNumber: s.phoneNumber, imei: s.imei, carrier: s.carrier, simType: s.simType,
      packageName: s.packageName, monthlyPrice: s.monthlyPrice != null ? Number(s.monthlyPrice) : null,
      billingCycle: s.billingCycle, expiryDate: s.expiryDate ? s.expiryDate.toISOString().slice(0, 10) : null,
      companyOwned: s.companyOwned, status: s.status, notes: s.notes,
      holderEmployee: s.holderEmployee,
      assetHolder: s.asset?.assignedEmployee?.fullName ?? null,
      kind: s.asset ? SIM_KIND_BY_CATEGORY[s.asset.category.code] ?? null : null,
      asset: s.asset ? {
        id: s.asset.id, assetId: s.asset.assetId,
        deviceName: s.asset.deviceName ?? ([s.asset.brand, s.asset.series].filter(Boolean).join(" ") || null),
        categoryName: s.asset.category.nameTh,
      } : null,
    }));

    return { entries, departments, sites, simRows };
  },
  ["phone-directory-page-v2"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.phoneDirectory] }
);

/** ทะเบียนเบอร์โทร — หน้าจอ: nx-phone-directory.tsx · ตรรกะ: lib/phone-directory/phone-view.pure.ts */
export default async function PhoneDirectoryPage({ searchParams }: { searchParams: Promise<{ tab?: string; view?: string }> }) {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const { tab, view } = await searchParams;
  const [{ entries, departments, sites, simRows }, simAssetOptionsRaw] = await Promise.all([
    getCachedPhoneDirectoryData(),
    listUnlinkedSimAssets(),
  ]);

  // วันคงเหลือคิดฝั่ง server ตามเวลาไทย แล้วส่งลง client (ไม่คิดซ้ำในเบราว์เซอร์)
  const sims: SimRow[] = simRows.map((s) => ({ ...s, daysLeft: daysUntil(s.expiryDate) }));

  const simAssetOptions = simAssetOptionsRaw.map((a) => ({
    id: a.id, assetId: a.assetId,
    deviceName: [a.deviceName, a.brand, a.series].filter(Boolean).join(" ") || null,
    brand: a.brand, categoryName: a.category.nameTh,
    // สถานที่ · แผนก — แยกเครื่องรุ่นเดียวกันในรายการเลือกได้
    where: [a.location?.trim(), a.department?.name].filter(Boolean).join(" · ") || null,
  }));

  return (
    <PageShell
      title="ทะเบียนเบอร์โทรภายในองค์กร"
      subtitle={`ซิม ${sims.length} เบอร์ · เบอร์โต๊ะ ${entries.length} เบอร์`}
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxPhoneDirectory sims={sims} entries={entries} departments={departments} sites={sites} assetOptions={simAssetOptions}
            initialTab={tab === "desk" ? "desk" : "sim"} initialDeskView={view === "table" ? "table" : "sheet"} />
        </div>
      </div>
    </PageShell>
  );
}
