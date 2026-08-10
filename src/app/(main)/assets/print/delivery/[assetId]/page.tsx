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

export default async function DeliveryPrintPage({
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
    title: "ใบส่งมอบอุปกรณ์ IT",
    formCode: "FM-IT-19",
    date: today(),
    logo: true,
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
          { label: "อาคาร / Site", value: asset.site?.name ?? "-" },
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
    footer: "FM-IT-19 · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory",
  };

  return (
    <div className="min-h-screen bg-white text-black">
      {/* Toolbar — hidden when printing */}
      <PrintButton hidePrint>
        <FormPdfButton spec={pdfSpec} filename={`delivery-${asset.assetId}`} />
      </PrintButton>
      <div className="print:hidden border-b bg-gray-50 px-4 py-2 text-xs text-gray-500">
        ใบส่งมอบอุปกรณ์ FM-IT-19 · {asset.assetId}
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
            <p className="text-lg font-bold">ใบส่งมอบอุปกรณ์ IT</p>
            <p className="text-sm font-semibold text-gray-700">FM-IT-19</p>
            <p className="mt-1 text-sm">วันที่: {today()}</p>
          </div>
        </div>

        {/* Asset details table */}
        <table className="mb-6 w-full border-collapse text-sm">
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
                ชื่ออุปกรณ์
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.deviceName ?? "-"}
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ประเภทย่อย
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.itemType ?? "-"}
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
                สถานที่ติดตั้ง
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.location ?? "-"}
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                แผนก
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.department?.name ?? "-"}
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                อาคาร / Site
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.site?.name ?? "-"}
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ผู้รับมอบ
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {asset.assignedEmployee
                  ? `${asset.assignedEmployee.fullName}${asset.assignedEmployee.employeeCode ? ` (${asset.assignedEmployee.employeeCode})` : ""}`
                  : "-"}
              </td>
              <td className="border border-gray-300 bg-gray-50 px-3 py-2 font-medium">
                ประกันหมดอายุ
              </td>
              <td className="border border-gray-300 px-3 py-2">
                {formatDateTH(asset.warrantyEnd)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Conditions */}
        <div className="mb-8 rounded border border-gray-300 bg-gray-50 px-4 py-3 text-xs text-gray-700">
          <p className="mb-1 font-semibold">เงื่อนไขการส่งมอบอุปกรณ์:</p>
          <ol className="list-decimal space-y-0.5 pl-4">
            <li>ผู้รับมอบตรวจสอบสภาพอุปกรณ์ก่อนลงนาม หากพบความเสียหายให้แจ้งทันที</li>
            <li>อุปกรณ์เป็นทรัพย์สินของบริษัท ต้องรักษาและส่งคืนเมื่อสิ้นสุดการใช้งาน</li>
            <li>ห้ามติดตั้งซอฟต์แวร์ที่ไม่ได้รับอนุญาต หรือนำอุปกรณ์ออกนอกสถานที่โดยไม่ได้รับอนุมัติ</li>
            <li>หากอุปกรณ์สูญหายหรือเสียหายจากความประมาท ผู้รับผิดชอบต้องชำระค่าเสียหาย</li>
          </ol>
        </div>

        {/* Signature area */}
        <div className="grid grid-cols-2 gap-8">
          <div className="space-y-1">
            <p className="font-semibold">ผู้ส่งมอบ (IT Department)</p>
            <div className="mt-8 border-t border-black pt-1 text-center text-sm text-gray-700">
              ลงชื่อ .......................................
            </div>
            <p className="text-center text-xs text-gray-600">
              (..............................................)
            </p>
            <p className="text-center text-xs text-gray-600">
              ตำแหน่ง .......................................
            </p>
            <p className="text-center text-xs text-gray-600">
              วันที่ ............/............/............
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold">ผู้รับมอบ</p>
            <div className="mt-8 border-t border-black pt-1 text-center text-sm text-gray-700">
              ลงชื่อ .......................................
            </div>
            <p className="text-center text-xs text-gray-600">
              (
              {asset.assignedEmployee?.fullName ??
                "............................................"}
              )
            </p>
            <p className="text-center text-xs text-gray-600">
              แผนก {asset.department?.name ?? "......................................."}
            </p>
            <p className="text-center text-xs text-gray-600">
              วันที่ ............/............/............
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 border-t border-gray-300 pt-3 text-center text-xs text-gray-500">
          FM-IT-19 · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory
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
