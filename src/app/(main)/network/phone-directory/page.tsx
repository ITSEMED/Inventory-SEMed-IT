export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { PhoneDirectoryTable, type PhoneEntry } from "./phone-directory-table";

async function getPhoneDirectory(): Promise<PhoneEntry[]> {
  const [assets, standalone] = await Promise.all([
    prisma.asset.findMany({
      where: {
        OR: [
          { phoneDetails: { phoneNumber: { not: null } } },
          { mobileDetails: { phoneNumber: { not: null } } },
          { networkDetails: { simNumber: { not: null } } },
        ],
      },
      include: { phoneDetails: true, mobileDetails: true, networkDetails: true, department: true, category: true, site: true },
      orderBy: { assetId: "asc" },
    }),
    // เบอร์ลอย — ไม่ผูก asset (ผู้ใช้แจ้ง 2569-08-20) ดู PhoneDirectoryEntry ใน schema.prisma
    prisma.phoneDirectoryEntry.findMany({
      where: { deletedAt: null },
      include: { department: true, site: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const entries: PhoneEntry[] = [];
  for (const asset of assets) {
    const common = {
      source: "asset" as const,
      assetId: asset.id,
      assetCode: asset.assetId,
      deviceName: asset.deviceName,
      category: asset.category.nameTh,
      department: asset.department?.name ?? null,
      site: asset.site?.name ?? null,
    };
    if (asset.phoneDetails?.phoneNumber) {
      entries.push({ ...common, number: asset.phoneDetails.phoneNumber, kind: "โทรตั้งโต๊ะ" });
    }
    if (asset.mobileDetails?.phoneNumber) {
      entries.push({ ...common, number: asset.mobileDetails.phoneNumber, kind: "มือถือ" });
    }
    if (asset.networkDetails?.simNumber) {
      entries.push({ ...common, number: asset.networkDetails.simNumber, kind: "ซิมเราเตอร์" });
    }
  }
  for (const e of standalone) {
    entries.push({
      source: "standalone",
      id: e.id,
      assetId: null,
      assetCode: null,
      deviceName: e.label,
      category: "เบอร์ลอย (ไม่ผูกอุปกรณ์)",
      department: e.department?.name ?? null,
      site: e.site?.name ?? null,
      number: e.number,
      kind: e.kind as PhoneEntry["kind"],
      note: e.note,
      departmentId: e.departmentId,
      siteId: e.siteId,
    });
  }
  return entries;
}

export default async function PhoneDirectoryPage() {
  const [entries, departments, sites] = await Promise.all([
    getPhoneDirectory(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <PageShell
      title="ทะเบียนเบอร์โทรภายในองค์กร"
      subtitle="รวมเบอร์จากโทรศัพท์ตั้งโต๊ะ / มือถือ / ซิมเราเตอร์ / เบอร์ลอย ในที่เดียว"
    >
      <PhoneDirectoryTable entries={entries} departments={departments} sites={sites} />
    </PageShell>
  );
}
