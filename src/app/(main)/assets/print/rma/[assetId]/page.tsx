import { notFound, redirect } from "next/navigation";
import { currentCodeForPrevious } from "@/lib/assets/previous-code";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { FormSpec } from "@/lib/export/form-document";
import { ORG, ORG_NAME } from "@/lib/export/pdf-theme";
import { viewGate } from "@/components/layout/require-view";

function formatDateTH(date: Date | null) {
  if (!date) return "-";
  return date.toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric", timeZone: TH_TIME_ZONE });
}

function today() {
  return new Date().toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric", timeZone: TH_TIME_ZONE });
}

export default async function RmaPrintPage({ params }: { params: Promise<{ assetId: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const { assetId } = await params;

  const asset = await prisma.asset.findUnique({
    where: { assetId },
    include: { category: true, department: true, assignedEmployee: true, site: true, computerSpecs: true },
  });

  if (!asset) {
    const now = await currentCodeForPrevious(assetId);
    if (now) redirect(`/assets/print/rma/${encodeURIComponent(now)}`);
    notFound();
  }

  const pdfSpec: FormSpec = {
    org: ORG_NAME,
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
          // รวมยี่ห้อ+รุ่น และผู้ใช้+แผนก เป็นแถวเดียว — เดิม 8 แถวทำให้บล็อกลายเซ็นตกไปอยู่หน้า 2 คนเดียว (2569-09-29)
          { label: "ยี่ห้อ / รุ่น", value: [asset.brand, asset.series].filter(Boolean).join(" / ") || "-" },
          { label: "Serial No.", value: asset.serialNo ?? "-" },
          { label: "ประกันหมดอายุ", value: formatDateTH(asset.warrantyEnd) },
          { label: "ผู้ใช้งาน / แผนก", value: [asset.assignedEmployee?.fullName, asset.department?.name].filter(Boolean).join(" / ") || "-" },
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
      // grow = กล่องยืดกินพื้นที่ที่เหลือของหน้า ให้ช่องเขียนใหญ่สุดเท่าที่ยังพิมพ์ลายเซ็นหน้าเดียวกันได้
      { type: "box", label: "อาการเสีย / ปัญหา", height: 30, grow: true },
      { type: "box", label: "ผลการซ่อม", height: 30, grow: true },
    ],
    signatures: [
      { role: "ผู้แจ้งซ่อม" },
      { role: "ผู้รับเรื่อง (IT)" },
      { role: "ผู้รับอุปกรณ์คืน" },
    ],
    footer: `FM-IT-20 · ${ORG} · พิมพ์จากระบบ SEMed Nexus`,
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
