import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PrintButton } from "@/components/assets/print-button";
import { FormPdfButton } from "@/components/assets/form-pdf-button";
import type { FormSpec } from "@/lib/export/form-document";

function formatDateTH(date: Date | null) {
  if (!date) return "-";
  return date.toLocaleDateString("th-TH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function today() {
  return new Date().toLocaleDateString("th-TH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default async function RmaPrintPage({
  params,
}: {
  params: Promise<{ assetId: string }>;
}) {
  const { assetId } = await params;

  const asset = await prisma.asset.findUnique({
    where: { assetId },
    include: {
      category: true,
      department: true,
      assignedEmployee: true,
      site: true,
      computerSpecs: true,
    },
  });

  if (!asset) notFound();

  const pdfSpec: FormSpec = {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบส่งซ่อม / เคลมอุปกรณ์ IT",
    formCode: "FM-IT-20",
    date: today(),
    logo: true,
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
    <div className="min-h-screen bg-white text-black">
      {/* Toolbar — hidden when printing */}
      <PrintButton hidePrint>
        <FormPdfButton spec={pdfSpec} filename={`rma-${asset.assetId}`} />
      </PrintButton>
      <div className="print:hidden border-b bg-gray-50 px-4 py-2 text-xs text-gray-500">
        ใบส่งซ่อม/เคลม FM-IT-20 · {asset.assetId}
      </div>

      {/* A4 content */}
      <div className="mx-auto max-w-[210mm] p-8 print:p-0">
        {/* Header */}
        <div className="mb-6 flex items-start justify-between border-b-2 border-black pb-4">
          <div>
            <h1 className="text-xl font-bold">โรงพยาบาลซีเมดลีฟวิ่งแคร์</h1>
            <p className="text-sm text-gray-600">ฝ่ายเทคโนโลยีสารสนเทศ</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-bold">ใบส่งซ่อม / เคลมอุปกรณ์ IT</p>
            <p className="text-sm font-semibold text-gray-700">FM-IT-20</p>
            <p className="mt-1 text-sm">วันที่: {today()}</p>
          </div>
        </div>

        {/* Asset details table */}
        <table className="mb-5 w-full border-collapse text-sm">
          <thead>
            <tr className="bg-gray-100">
              <th
                colSpan={4}
                className="border border-gray-400 px-3 py-2 text-left font-semibold"
              >
                รายละเอียดอุปกรณ์
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="w-1/4 border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                Asset ID
              </td>
              <td className="w-1/4 border border-gray-300 px-3 py-2 font-mono">
                {asset.assetId}
              </td>
              <td className="w-1/4 border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ประเภทอุปกรณ์
              </td>
              <td className="w-1/4 border border-gray-300 px-3 py-2">
                {asset.category.nameTh}
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ยี่ห้อ
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.brand ?? "-"}
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                รุ่น / Series
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.series ?? "-"}
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                Serial No.
              </td>
              <td className="border border-gray-300 px-3 py-2 font-mono text-xs">
                {asset.serialNo ?? "-"}
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ประกันหมดอายุ
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {formatDateTH(asset.warrantyEnd)}
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ผู้ใช้งาน
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.assignedEmployee?.fullName ?? "-"}
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                แผนก
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.department?.name ?? "-"}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Repair/claim details */}
        <table className="mb-5 w-full border-collapse text-sm">
          <thead>
            <tr className="bg-gray-100">
              <th
                colSpan={4}
                className="border border-gray-400 px-3 py-2 text-left font-semibold"
              >
                รายละเอียดการส่งซ่อม / เคลม
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium align-top">
                อาการเสีย / ปัญหา
              </td>
              <td className="border border-gray-300 px-3 py-2" colSpan={3}>
                <div className="min-h-[80px] w-full" />
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                วันที่ส่งซ่อม
              </td>
              <td className="border border-gray-300 px-3 py-2">
                ............/............/............
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ผู้ส่ง
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.assignedEmployee?.fullName ??
                  "............................................"}
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ร้านซ่อม / Vendor
              </td>
              <td className="border border-gray-300 px-3 py-2">
                ............................................
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                Ticket No.
              </td>
              <td className="border border-gray-300 px-3 py-2">
                ............................................
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                วันที่รับคืน
              </td>
              <td className="border border-gray-300 px-3 py-2">
                ............/............/............
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ค่าใช้จ่าย (บาท)
              </td>
              <td className="border border-gray-300 px-3 py-2">
                ............................................
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium align-top">
                ผลการซ่อม
              </td>
              <td className="border border-gray-300 px-3 py-2" colSpan={3}>
                <div className="min-h-[60px] w-full" />
              </td>
            </tr>
          </tbody>
        </table>

        {/* Signature area */}
        <div className="grid grid-cols-3 gap-6">
          <div className="space-y-1 text-sm">
            <p className="font-semibold">ผู้แจ้งซ่อม</p>
            <div className="mt-8 border-t border-black pt-1 text-center text-gray-700">
              ลงชื่อ .............................
            </div>
            <p className="text-center text-xs text-gray-600">
              (..................................)
            </p>
            <p className="text-center text-xs text-gray-600">
              วันที่ ......./......./...........
            </p>
          </div>
          <div className="space-y-1 text-sm">
            <p className="font-semibold">ผู้รับเรื่อง (IT)</p>
            <div className="mt-8 border-t border-black pt-1 text-center text-gray-700">
              ลงชื่อ .............................
            </div>
            <p className="text-center text-xs text-gray-600">
              (..................................)
            </p>
            <p className="text-center text-xs text-gray-600">
              วันที่ ......./......./...........
            </p>
          </div>
          <div className="space-y-1 text-sm">
            <p className="font-semibold">ผู้รับอุปกรณ์คืน</p>
            <div className="mt-8 border-t border-black pt-1 text-center text-gray-700">
              ลงชื่อ .............................
            </div>
            <p className="text-center text-xs text-gray-600">
              (..................................)
            </p>
            <p className="text-center text-xs text-gray-600">
              วันที่ ......./......./...........
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 border-t border-gray-300 pt-3 text-center text-xs text-gray-500">
          FM-IT-20 · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory
        </div>
      </div>

      <style>{`
        @media print {
          @page { size: A4; margin: 15mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
    </div>
  );
}
