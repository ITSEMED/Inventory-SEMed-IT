import type { FormSection, FormSpec, FormSignature } from "./form-document";
import type { RcaCaseDetail } from "@/lib/rca-query";
import { CAPA_KIND_META, CAPA_STATUS_META, RCA_STATUS_META } from "@/lib/rca/status";
import { formatDate } from "@/lib/utils";

/**
 * ใบสรุปเรื่อง RCA/CAPA (1–2 หน้า A4) — หลักฐานให้ผู้ตรวจ ISO: ปัญหา → สาเหตุราก → มาตรการ → ผลตรวจ
 * บริสุทธิ์ (ไม่มี IO) — หน้า /rca/[caseNo]/print ส่งข้อมูลจาก loadRcaCase เข้ามา
 *
 * ⚠️ มาตรการที่ผู้ดำเนินการตรวจผลเอง ต้องขึ้นป้าย "ตรวจโดยผู้ดำเนินการเอง" บนกระดาษด้วย (ตัดสินร่วมกับผู้ใช้ — ผู้ตรวจ ISO ต้องเห็น)
 * ⚠️ ห้ามใช้อักษร ☑/✓ ฟอนต์ Sarabun ไม่มีกลีฟ (ใช้ "X" หรือข้อความ)
 */

export const RCA_SUMMARY_ACCENT = "#7A3E00";

export function buildRcaSummarySpec(d: RcaCaseDetail, preparedBy: { name: string | null; jobTitle: string | null }, printedAt: Date): FormSpec {
  const sections: FormSection[] = [
    {
      type: "fields",
      heading: "ข้อมูลเรื่อง",
      fields: [
        { label: "ชื่อเรื่อง", value: d.title },
        { label: "สถานะ / ผู้รับผิดชอบ", value: `${RCA_STATUS_META[d.status].label} · ${d.ownerName}` },
        { label: "อุปกรณ์ / อ้างอิง", value: [d.assetLabel, d.repairTicket?.ticketNo, d.repairRequest?.requestNo, d.incident ? `เหตุขัดข้อง #${d.incident.id}` : null].filter(Boolean).join(" · ") || "-" },
        { label: "เปิดเรื่องเมื่อ", value: formatDate(d.createdAt) },
      ],
    },
    { type: "text", heading: "ปัญหาที่เกิดขึ้น", value: d.problem, minHeight: 0 },
  ];

  const whys = d.whys.filter((w) => w.question || w.answer);
  if (whys.length > 0) {
    sections.push({
      type: "table",
      heading: "วิเคราะห์ 5 Why",
      columns: [{ key: "no", label: "ข้อ", width: 30, align: "center" }, { key: "q", label: "ทำไม" }, { key: "a", label: "เพราะ" }],
      rows: whys.map((w, i) => ({ no: String(i + 1), q: w.question || "-", a: w.answer || "-" })),
    });
  }

  const fishRows = Object.entries(d.fishbone).filter(([, v]) => v.length > 0);
  if (fishRows.length > 0) {
    sections.push({
      type: "table",
      heading: "ก้างปลา (สาเหตุแยกตามหมวด)",
      columns: [{ key: "cat", label: "หมวด", width: 110 }, { key: "causes", label: "สาเหตุ" }],
      rows: fishRows.map(([cat, causes]) => ({ cat, causes: causes.map((c) => `- ${c}`).join("\n") })),
    });
  }

  sections.push({ type: "text", heading: "สาเหตุราก", value: d.rootCause?.trim() || "ยังไม่ได้สรุปสาเหตุราก", minHeight: 0, emphasis: true });

  if (d.actions.length > 0) {
    sections.push({
      type: "table",
      heading: `มาตรการแก้ไข/ป้องกัน (${d.actions.length} ข้อ)`,
      columns: [
        { key: "no", label: "ข้อ", width: 26, align: "center" },
        { key: "kind", label: "ประเภท", width: 78 },
        { key: "title", label: "มาตรการ / เกณฑ์ได้ผล" },
        { key: "owner", label: "ผู้รับผิดชอบ", width: 84 },
        // 74pt: "31 ต.ค. 2569" ต้องอยู่บรรทัดเดียว — ที่ 62pt ถูกตัดกลาง "ต.ค."
        { key: "due", label: "กำหนด", width: 74 },
        { key: "result", label: "ผล", width: 138 },
      ],
      rows: d.actions.map((a, i) => ({
        no: String(i + 1),
        kind: CAPA_KIND_META[a.kind].label,
        title: [a.title, a.successCriteria ? `เกณฑ์: ${a.successCriteria}` : null, a.evidenceNote ? `หลักฐาน: ${a.evidenceNote}` : null].filter(Boolean).join("\n"),
        owner: a.ownerName,
        due: formatDate(a.dueDateKey),
        result: [
          CAPA_STATUS_META[a.status].label,
          a.verifiedAt ? `ตรวจโดย ${a.verifiedByName ?? "-"} ${formatDate(a.verifiedAt)}` : null,
          a.verifyNote,
          a.selfVerified ? "[ตรวจโดยผู้ดำเนินการเอง]" : null,
          a.cancelReason ? `ยกเลิก: ${a.cancelReason}` : null,
        ].filter(Boolean).join("\n"),
      })),
    });
  } else {
    sections.push({ type: "text", heading: "มาตรการแก้ไข/ป้องกัน", value: "ยังไม่มีมาตรการ", minHeight: 0 });
  }

  if (d.status === "closed" && d.closeSummary) {
    sections.push({ type: "text", heading: `สรุปผลการปิดเรื่อง (${formatDate(d.closedAt)})`, value: d.closeSummary, minHeight: 0 });
  }
  if (d.status === "cancelled" && d.cancelReason) {
    sections.push({ type: "text", heading: "เหตุผลที่ยกเลิกเรื่อง", value: d.cancelReason, minHeight: 0 });
  }

  const signatures: FormSignature[] = [
    { role: "ผู้จัดทำ", mode: "blank", nameValue: preparedBy.name ?? undefined, lines: [{ label: "ตำแหน่ง", value: preparedBy.jobTitle ?? undefined }] },
    { role: "ผู้อนุมัติปิดเรื่อง", mode: "blank", nameValue: d.closedByName ?? undefined, lines: [{ label: "ตำแหน่ง" }] },
  ];

  return {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบสรุปการวิเคราะห์สาเหตุราก (RCA/CAPA)",
    formCode: d.caseNo,
    date: formatDate(printedAt),
    logo: true,
    accent: RCA_SUMMARY_ACCENT,
    keepSignaturesWithLastSection: true,
    sections,
    signatures,
    footer: `${d.caseNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed Nexus`,
  };
}
