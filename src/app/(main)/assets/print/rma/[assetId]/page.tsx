import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { FormSpec } from "@/lib/export/form-document";

function formatDateTH(date: Date | null) {
  if (!date) return "-";
  return date.toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric", timeZone: TH_TIME_ZONE });
}

function today() {
  return new Date().toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric", timeZone: TH_TIME_ZONE });
}

export default async function RmaPrintPage({ params }: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await params;

  const asset = await prisma.asset.findUnique({
    where: { assetId },
    include: { category: true, department: true, assignedEmployee: true, site: true, computerSpecs: true },
  });

  if (!asset) notFound();

  const pdfSpec: FormSpec = {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบส่งซ่อม / เคลมอุปกรณ์ IT",
    formCode: "FM-IT-20",
    date: today(),
    logo: true,
    accent: "#0E7C7B",
    sections: [
      {
        type: "fields",
        heading: "รายละเอียดอุปกรณ์",
        fields: [
          { label: "Asset ID", value: asset.assetId },
          { label: "ประเภทอุปกรณ์", value: asset.category.nameTh },
          { label: "ยี่ห้อ", value: asset.brand ?? "-" },
          { label: "รุ่น / Series", value: asset.series ?? "-" },
          { label: "Serial No.", value: asset.serialNo ?? "-" },
          { label: "ประกันหมดอายุ", value: formatDateTH(asset.warrantyEnd) },
          { label: "ผู้ใช้งาน", value: asset.assignedEmployee?.fullName ?? "-" },
          { label: "แผนก", value: asset.department?.name ?? "-" },
        ],
      },
      {
        type: "fields",
        heading: "รายละเอียดการส่งซ่อม / เคลม",
        fields: [
          { label: "วันที่ส่งซ่อม", blank: true },
          { label: "ผู้ส่ง", value: asset.assignedEmployee?.fullName, blank: !asset.assignedEmployee },
          { label: "ร้านซ่อม / Vendor", blank: true },
          { label: "Ticket No.", blank: true },
          { label: "วันที่รับคืน", blank: true },
          { label: "ค่าใช้จ่าย (บาท)", blank: true },
        ],
      },
      { type: "box", label: "อาการเสีย / ปัญหา", height: 70 },
      { type: "box", label: "ผลการซ่อม", height: 55 },
    ],
    signatures: [
      { role: "ผู้แจ้งซ่อม" },
      { role: "ผู้รับเรื่อง (IT)" },
      { role: "ผู้รับอุปกรณ์คืน" },
    ],
    footer: "FM-IT-20 · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory",
  };

  return (
    <DocumentPreview
      spec={pdfSpec}
      filename={`rma-${asset.assetId}`}
      title="ใบส่งซ่อม / เคลมอุปกรณ์ IT (FM-IT-20)"
      subtitle={asset.assetId}
      backFallback={`/assets/item/${asset.assetId}`}
    />
  );
}
