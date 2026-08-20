export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { PhoneDirectoryTable, type PhoneEntry } from "./phone-directory-table";

async function getPhoneDirectory(): Promise<PhoneEntry[]> {
  const assets = await prisma.asset.findMany({
    where: {
      OR: [
        { phoneDetails: { phoneNumber: { not: null } } },
        { mobileDetails: { phoneNumber: { not: null } } },
        { networkDetails: { simNumber: { not: null } } },
      ],
    },
    include: { phoneDetails: true, mobileDetails: true, networkDetails: true, department: true, category: true, site: true },
    orderBy: { assetId: "asc" },
  });

  const entries: PhoneEntry[] = [];
  for (const asset of assets) {
    const common = {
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
  return entries;
}

export default async function PhoneDirectoryPage() {
  const entries = await getPhoneDirectory();

  return (
    <PageShell
      title="ทะเบียนเบอร์โทรภายในองค์กร"
      subtitle="รวมเบอร์จากโทรศัพท์ตั้งโต๊ะ / มือถือ / ซิมเราเตอร์ ในที่เดียว"
    >
      <PhoneDirectoryTable entries={entries} />
    </PageShell>
  );
}
