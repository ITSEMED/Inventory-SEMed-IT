export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { PhoneDirectoryTable, type PhoneEntry } from "./phone-directory-table";
import { SimSection, type SimRow } from "./sim-section";
import { listUnlinkedSimAssets } from "@/lib/actions/sim";

const SIM_PAGE_SIZE = 20;

/** เบอร์ตั้งโต๊ะ/เบอร์ลอยอื่นๆ — ไม่รวมมือถือ/ซิมเราเตอร์อีกต่อไป (ย้ายไปโมเดล Sim แล้ว ดู sim-section.tsx) */
async function getOtherPhoneEntries(): Promise<PhoneEntry[]> {
  const [assets, standalone] = await Promise.all([
    prisma.asset.findMany({
      where: { phoneDetails: { phoneNumber: { not: null } } },
      include: { phoneDetails: true, department: true, category: true, site: true },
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
      source: "asset", assetId: asset.id, assetCode: asset.assetId, deviceName: asset.deviceName,
      category: asset.category.nameTh, department: asset.department?.name ?? null, site: asset.site?.name ?? null,
      number: asset.phoneDetails.phoneNumber, kind: "โทรตั้งโต๊ะ",
    });
  }
  for (const e of standalone) {
    entries.push({
      source: "standalone", id: e.id, assetId: null, assetCode: null, deviceName: e.label,
      category: "เบอร์ลอย (ไม่ผูกอุปกรณ์)", department: e.department?.name ?? null, site: e.site?.name ?? null,
      number: e.number, kind: e.kind as PhoneEntry["kind"], note: e.note, departmentId: e.departmentId, siteId: e.siteId,
    });
  }
  return entries;
}

function toSimRow(s: {
  id: number; phoneNumber: string; imei: string | null; carrier: string | null; simType: string | null;
  packageName: string | null; monthlyPrice: unknown; billingCycle: string | null; expiryDate: Date | null;
  companyOwned: boolean; status: string; notes: string | null;
  holderEmployee: { id: number; fullName: string } | null;
  asset: { id: number; assetId: string; deviceName: string | null; category: { nameTh: string } } | null;
}): SimRow {
  return {
    id: s.id, phoneNumber: s.phoneNumber, imei: s.imei, carrier: s.carrier, simType: s.simType,
    packageName: s.packageName, monthlyPrice: s.monthlyPrice != null ? Number(s.monthlyPrice) : null,
    billingCycle: s.billingCycle, expiryDate: s.expiryDate ? s.expiryDate.toISOString().slice(0, 10) : null,
    companyOwned: s.companyOwned, status: s.status, notes: s.notes,
    holderEmployee: s.holderEmployee,
    asset: s.asset ? { id: s.asset.id, assetId: s.asset.assetId, deviceName: s.asset.deviceName, categoryName: s.asset.category.nameTh } : null,
  };
}

export default async function PhoneDirectoryPage({ searchParams }: { searchParams: Promise<{ simPage?: string; simQ?: string }> }) {
  const sp = await searchParams;
  const simPage = Math.max(1, Number(sp.simPage) || 1);
  const simQ = (sp.simQ ?? "").trim();

  const simWhere = {
    deletedAt: null,
    ...(simQ
      ? {
          OR: [
            { phoneNumber: { contains: simQ, mode: "insensitive" as const } },
            { packageName: { contains: simQ, mode: "insensitive" as const } },
            { carrier: { contains: simQ, mode: "insensitive" as const } },
            { holderEmployee: { fullName: { contains: simQ, mode: "insensitive" as const } } },
            { asset: { assetId: { contains: simQ, mode: "insensitive" as const } } },
            { asset: { deviceName: { contains: simQ, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const in30 = new Date(); in30.setDate(in30.getDate() + 30);

  const [entries, departments, sites, simRowsRaw, simTotal, expiringCount, simAssetOptionsRaw] = await Promise.all([
    getOtherPhoneEntries(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.sim.findMany({
      where: simWhere,
      include: { holderEmployee: { select: { id: true, fullName: true } }, asset: { select: { id: true, assetId: true, deviceName: true, category: { select: { nameTh: true } } } } },
      orderBy: { phoneNumber: "asc" },
      take: SIM_PAGE_SIZE,
      skip: (simPage - 1) * SIM_PAGE_SIZE,
    }),
    prisma.sim.count({ where: simWhere }),
    prisma.sim.count({ where: { deletedAt: null, expiryDate: { not: null, lte: in30 } } }),
    listUnlinkedSimAssets(),
  ]);

  const simRows = simRowsRaw.map(toSimRow);
  const simAssetOptions = simAssetOptionsRaw.map((a) => ({ id: a.id, assetId: a.assetId, deviceName: a.deviceName, brand: a.brand, categoryName: a.category.nameTh }));

  return (
    <PageShell
      title="ทะเบียนเบอร์โทรภายในองค์กร"
      subtitle="ซิม (มือถือ/แท็บเล็ต/เราเตอร์) จัดการที่นี่โดยตรง — เบอร์ตั้งโต๊ะ/เบอร์ลอยอื่นๆ อยู่ด้านล่าง"
    >
      <div className="space-y-8">
        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground">ซิม</h2>
          <SimSection sims={simRows} total={simTotal} page={simPage} q={simQ} expiringCount={expiringCount} assetOptions={simAssetOptions} />
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground">เบอร์ตั้งโต๊ะ / เบอร์ลอยอื่นๆ</h2>
          <PhoneDirectoryTable entries={entries} departments={departments} sites={sites} />
        </section>
      </div>
    </PageShell>
  );
}
