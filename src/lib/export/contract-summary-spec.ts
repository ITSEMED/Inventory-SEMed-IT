import type { FormSection, FormSpec, FormSignature } from "./form-document";
import { formatDate, formatCurrency } from "@/lib/utils";

/**
 * ใบสรุปสัญญา (Contract summary sheet — ดู CONTEXT.md) — ใบปะหน้าแฟ้มสัญญาตัวจริงเพื่อเป็นหลักฐาน ISO
 * รับรองว่า "ข้อมูลในระบบตรงกับสัญญาที่เซ็นจริง" ไม่ได้อนุมัติสัญญา (การอนุมัติอยู่บนตัวสัญญาเอง)
 *
 * ตัดสินร่วมกับผู้ใช้ 2569-09-23 (/grill-with-docs):
 * - ไม่มีรหัสฟอร์ม ISO — เลขเอกสาร = เลขที่สัญญา (CONTEXT.md "เลขที่เอกสาร")
 * - ไม่พิมพ์สถานะ/วันคงเหลือ — กระดาษอยู่ในแฟ้มเป็นปี ตัวเลขที่เปลี่ยนทุกวันจะผิดตั้งแต่วันรุ่งขึ้น
 *   (เหตุผลเดียวกับที่ไม่พิมพ์สถานะเครื่อง/seat ที่ใช้อยู่จริง)
 * - ขอบเขตของสัญญามี 3 แบบ: เครื่อง / ลิขสิทธิ์ / บริการล้วน — แสดงเฉพาะแบบที่ผูกจริง
 * - ผู้ติดต่อ: ของสัญญาก่อน ไม่มีค่อยใช้ผู้ติดต่อหลักของร้าน พร้อมกำกับที่มา
 * - ลายเซ็น 2 ช่อง ผู้จัดทำ (ชื่อคนกดพิมพ์) + ผู้ตรวจสอบ (เขียนมือ)
 *
 * ไฟล์นี้บริสุทธิ์ (ไม่มี Prisma/IO) — หน้า /contracts/[contractNo]/print query แล้วส่งข้อมูลดิบเข้ามา
 */

export const CONTRACT_SUMMARY_ACCENT = "#1E3A5F";

/** แผนของลิขสิทธิ์ที่นับ seat อัตโนมัติ — ชื่อซอฟต์แวร์ซ้ำกัน (M365 สองแถว) ต้องแยกด้วยแผน
 *  ใช้ทั้งใบพิมพ์และการ์ด "ขอบเขตของสัญญา" บนหน้าสัญญา */
export function licensePlanLabel(seatSource: string | null, licenseType: string | null): string | null {
  const bySource: Record<string, string> = { m365_basic: "Business Basic", m365_standard: "Business Standard" };
  return (seatSource ? bySource[seatSource] : undefined) ?? licenseType;
}

export type ContractSummaryInput = {
  contractNo: string;
  title: string;
  kindLabel: string;
  siteLabel: string | null;
  startDate: Date;
  endDate: Date;
  autoRenew: boolean;
  value: number | null;
  billingCycle: string | null;
  slaTerms: string | null;
  notes: string | null;
  contact: { name: string | null; phone: string | null; email: string | null };
  vendor: {
    name: string;
    taxId: string | null;
    address: string | null;
    /** ผู้ติดต่อหลักของร้าน (VendorContact เรียง isPrimary desc, id asc) — ใช้เมื่อสัญญาไม่ระบุผู้ติดต่อ */
    primaryContact: { name: string; phone: string | null; email: string | null } | null;
  } | null;
  /** ร้านที่พิมพ์ชื่อไว้แต่ไม่ได้ผูก Vendor (สัญญาเก่า) */
  vendorNameFallback: string | null;
  assets: { assetId: string; brand: string | null; model: string | null; deviceName: string | null; serialNo: string | null; location: string | null }[];
  licenses: { name: string; planLabel: string | null; totalSeats: number | null; expiryDate: Date | null }[];
  attachments: { fileName: string | null; createdAt: Date }[];
  preparedBy: { name: string | null; jobTitle: string | null };
  printedAt: Date;
};

const BILLING_LABEL: Record<string, string> = { monthly: "รายเดือน", yearly: "รายปี", "one-time": "จ่ายครั้งเดียว" };

/** อายุสัญญาแบบนับวันสิ้นสุดรวมด้วย — 3 เม.ย. 2569 ถึง 2 เม.ย. 2570 = "1 ปี" (ไม่ใช่ "11 เดือน 30 วัน") */
export function contractTermLabel(start: Date, end: Date): string {
  const endExclusive = new Date(end.getTime());
  endExclusive.setDate(endExclusive.getDate() + 1);
  let months = (endExclusive.getFullYear() - start.getFullYear()) * 12 + (endExclusive.getMonth() - start.getMonth());
  let days = endExclusive.getDate() - start.getDate();
  if (days < 0) {
    months -= 1;
    const prevMonthEnd = new Date(endExclusive.getFullYear(), endExclusive.getMonth(), 0).getDate();
    days += prevMonthEnd;
  }
  if (months < 0) return "-";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [years ? `${years} ปี` : "", rest ? `${rest} เดือน` : "", days ? `${days} วัน` : ""].filter(Boolean);
  return parts.length ? parts.join(" ") : "-";
}

/** ผู้ติดต่อที่จะพิมพ์ + ที่มา — ของสัญญาชนะเสมอ ว่างทั้งสามช่องค่อยใช้ผู้ติดต่อหลักของร้าน */
export function resolveContractContact(input: Pick<ContractSummaryInput, "contact" | "vendor">): {
  name: string | null; phone: string | null; email: string | null; fromVendor: boolean;
} {
  const c = input.contact;
  if (c.name || c.phone || c.email) return { ...c, fromVendor: false };
  const v = input.vendor?.primaryContact;
  if (v) return { name: v.name, phone: v.phone, email: v.email, fromVendor: true };
  return { name: null, phone: null, email: null, fromVendor: false };
}

function coverageSections(input: ContractSummaryInput): FormSection[] {
  const out: FormSection[] = [];
  if (input.assets.length > 0) {
    out.push({
      type: "table",
      heading: `ขอบเขตของสัญญา — เครื่องที่คุ้มครอง (${input.assets.length} เครื่อง)`,
      columns: [
        { key: "no", label: "ลำดับ", width: 34, align: "center" },
        { key: "assetId", label: "รหัสครุภัณฑ์", width: 78 },
        { key: "model", label: "ยี่ห้อ / รุ่น" },
        { key: "serial", label: "Serial No.", width: 110 },
        { key: "location", label: "สถานที่", width: 110 },
      ],
      rows: input.assets.map((a, i) => ({
        no: String(i + 1),
        assetId: a.assetId,
        model: [a.brand, a.model].filter(Boolean).join(" ") || a.deviceName || "-",
        serial: a.serialNo || "-",
        location: a.location || "-",
      })),
    });
  }
  if (input.licenses.length > 0) {
    out.push({
      type: "table",
      heading: `ขอบเขตของสัญญา — ลิขสิทธิ์ซอฟต์แวร์ (${input.licenses.length} รายการ)`,
      columns: [
        { key: "no", label: "ลำดับ", width: 34, align: "center" },
        { key: "name", label: "ซอฟต์แวร์" },
        { key: "plan", label: "แผน / ประเภท", width: 130 },
        { key: "seats", label: "จำนวนที่ซื้อ", width: 78, align: "right" },
        { key: "expiry", label: "หมดอายุ", width: 88 },
      ],
      rows: input.licenses.map((l, i) => ({
        no: String(i + 1),
        name: l.name,
        plan: l.planLabel || "-",
        seats: l.totalSeats != null ? `${l.totalSeats.toLocaleString("th-TH")} สิทธิ์` : "-",
        expiry: l.expiryDate ? formatDate(l.expiryDate) : "-",
      })),
    });
  }
  if (out.length === 0) {
    out.push({
      type: "text",
      heading: "ขอบเขตของสัญญา",
      value: "สัญญาบริการ — ไม่ได้ผูกกับเครื่องหรือลิขสิทธิ์ในระบบ รายละเอียดบริการดูที่เงื่อนไข SLA และหมายเหตุ",
      minHeight: 0,
    });
  }
  return out;
}

export function buildContractSummarySpec(input: ContractSummaryInput): FormSpec {
  const contact = resolveContractContact(input);
  const fromVendorTag = contact.fromVendor ? " (จากข้อมูลร้าน)" : "";
  const billing = input.billingCycle ? (BILLING_LABEL[input.billingCycle] ?? input.billingCycle) : "ไม่ระบุ";

  const sections: FormSection[] = [
    {
      type: "fields",
      heading: "ข้อมูลสัญญา",
      // จับคู่ค่าที่อ่านด้วยกันไว้แถวเดียว — แถวละค่า 13 แถวทำให้บล็อกลายเซ็นหลุดไปหน้า 2 (2569-09-23)
      fields: [
        { label: "ชื่อสัญญา", value: input.title },
        { label: "ประเภท / สาขา", value: `${input.kindLabel} · ${input.siteLabel ?? "ทุกสาขา"}` },
        {
          label: "ระยะเวลาสัญญา",
          value: `${formatDate(input.startDate)} – ${formatDate(input.endDate)} (${contractTermLabel(input.startDate, input.endDate)}) · ${input.autoRenew ? "ต่ออายุอัตโนมัติ" : "ต้องต่ออายุเอง"}`,
        },
        { label: "มูลค่า / รอบการชำระ", value: `${input.value != null ? formatCurrency(input.value) : "ไม่ระบุ"} · ${billing}` },
      ],
    },
    {
      type: "fields",
      heading: "คู่สัญญา",
      fields: [
        { label: "ผู้ให้บริการ", value: input.vendor?.name ?? input.vendorNameFallback ?? "ไม่ระบุ" },
        { label: "เลขประจำตัวผู้เสียภาษี", value: input.vendor?.taxId ?? "-" },
        { label: "ที่อยู่", value: input.vendor?.address ?? "-" },
        {
          label: "ผู้ติดต่อ",
          // ผู้ติดต่อที่ชื่อเดียวกับบริษัท (ข้อมูลเก่าที่ย้ายมาตั้งชื่อตามร้าน) ไม่ต้องพิมพ์ชื่อซ้ำ
          value: [
            contact.name && contact.name !== (input.vendor?.name ?? input.vendorNameFallback) ? contact.name : null,
            contact.phone ? `โทร ${contact.phone}` : null,
            contact.email,
          ].filter(Boolean).join(" · ") + fromVendorTag || "ไม่ระบุ",
        },
      ],
    },
    ...coverageSections(input),
  ];

  if (input.slaTerms?.trim()) sections.push({ type: "text", heading: "เงื่อนไข SLA", value: input.slaTerms.trim(), minHeight: 0 });
  if (input.notes?.trim()) sections.push({ type: "text", heading: "หมายเหตุ", value: input.notes.trim(), minHeight: 0 });

  if (input.attachments.length > 0) {
    sections.push({
      type: "table",
      heading: `เอกสารประกอบในระบบ (${input.attachments.length} ไฟล์)`,
      columns: [
        { key: "no", label: "ลำดับ", width: 34, align: "center" },
        { key: "file", label: "ชื่อไฟล์" },
        { key: "date", label: "วันที่แนบ", width: 88 },
      ],
      rows: input.attachments.map((a, i) => ({ no: String(i + 1), file: a.fileName || "ไฟล์แนบ", date: formatDate(a.createdAt) })),
    });
  } else {
    sections.push({
      type: "text",
      heading: "เอกสารประกอบในระบบ",
      value: "ยังไม่มีสำเนาสัญญาในระบบ — สแกนสัญญาฉบับจริงแนบที่หน้าสัญญาก่อนเข้าแฟ้ม",
      emphasis: true,
      minHeight: 0,
    });
  }

  const signatures: FormSignature[] = [
    {
      role: "ผู้จัดทำ",
      mode: "blank",
      nameValue: input.preparedBy.name ?? undefined,
      lines: [{ label: "ตำแหน่ง", value: input.preparedBy.jobTitle ?? undefined }],
    },
    { role: "ผู้ตรวจสอบ", mode: "blank", lines: [{ label: "ตำแหน่ง" }] },
  ];

  return {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบสรุปสัญญา",
    formCode: input.contractNo,
    date: formatDate(input.printedAt),
    logo: true,
    accent: CONTRACT_SUMMARY_ACCENT,
    sections,
    signatures,
    signatureNote: "ได้ตรวจสอบแล้วว่าข้อมูลข้างต้นตรงกับสัญญาฉบับจริง",
    footer: `${input.contractNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed Nexus`,
  };
}
