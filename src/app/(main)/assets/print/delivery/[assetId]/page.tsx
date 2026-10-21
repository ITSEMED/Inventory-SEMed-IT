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

export default async function DeliveryPrintPage({ params }: { params: Promise<{ assetId: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const { assetId } = await params;

  const asset = await prisma.asset.findUnique({
    where: { assetId },
    include: { category: true, department: true, assignedEmployee: true, site: true, computerSpecs: true },
  });

  if (!asset) {
    const now = await currentCodeForPrevious(assetId);
    if (now) redirect(`/assets/print/delivery/${encodeURIComponent(now)}`);
    notFound();
  }

  const pdfSpec: FormSpec = {
    org: ORG_NAME,
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบส่งมอบอุปกรณ์ IT",
    formCode: "FM-IT-19",
    date: today(),
    logo: true,
    accent: "#1D6FB8",
    sections: [
      {
        type: "fields",
        heading: "รายละเอียดอุปกรณ์",
        fields: [
          { label: "Asset ID", value: asset.assetId },
          { label: "ประเภทอุปกรณ์", value: asset.category.nameTh },
          { label: "ชื่ออุปกรณ์", value: asset.deviceName ?? "-" },
          { label: "ประเภทย่อย", value: asset.itemType ?? "-" },
          { label: "ยี่ห้อ", value: asset.brand ?? "-" },
          { label: "รุ่น / Series", value: asset.series ?? "-" },
          { label: "Serial No.", value: asset.serialNo ?? "-" },
          { label: "สถานที่ติดตั้ง", value: asset.location ?? "-" },
          { label: "แผนก", value: asset.department?.name ?? "-" },
          { label: "สาขา", value: asset.site?.name ?? "-" },
          { label: "ผู้รับมอบ", value: asset.assignedEmployee ? `${asset.assignedEmployee.fullName}${asset.assignedEmployee.employeeCode ? ` (${asset.assignedEmployee.employeeCode})` : ""}` : "-" },
          { label: "ประกันหมดอายุ", value: formatDateTH(asset.warrantyEnd) },
        ],
      },
      {
        type: "terms",
        heading: "เงื่อนไขการส่งมอบอุปกรณ์",
        items: [
          "ผู้รับมอบตรวจสอบสภาพอุปกรณ์ก่อนลงนาม หากพบความเสียหายให้แจ้งทันที",
          "อุปกรณ์เป็นทรัพย์สินของบริษัท ต้องรักษาและส่งคืนเมื่อสิ้นสุดการใช้งาน",
          "ห้ามติดตั้งซอฟต์แวร์ที่ไม่ได้รับอนุญาต หรือนำอุปกรณ์ออกนอกสถานที่โดยไม่ได้รับอนุมัติ",
          "หากอุปกรณ์สูญหายหรือเสียหายจากความประมาท ผู้รับผิดชอบต้องชำระค่าเสียหาย",
        ],
      },
    ],
    signatures: [
      { role: "ผู้ส่งมอบ (IT Department)", lines: [{ label: "ตำแหน่ง" }] },
      { role: "ผู้รับมอบ", nameValue: asset.assignedEmployee?.fullName, lines: [{ label: "แผนก", value: asset.department?.name }] },
    ],
    footer: `FM-IT-19 · ${ORG} · พิมพ์จากระบบ SEMed Nexus`,
  };

  return (
    <DocumentPreview
      spec={pdfSpec}
      filename={`delivery-${asset.assetId}`}
      title="ใบส่งมอบอุปกรณ์ IT (FM-IT-19)"
      subtitle={asset.assetId}
      backFallback={`/assets/item/${asset.assetId}`}
    />
  );
}
