"use client";

import { Document, Page, Text, View, StyleSheet, pdf } from "@react-pdf/renderer";
import { triggerDownload, withTimeout } from "./csv";
import { registerPdfFonts } from "./pdf-fonts";
import { formatDate, formatCurrency } from "@/lib/utils";

/**
 * ใบสรุปสัญญา — เอกสาร react-pdf 1 หน้า A4 แนวตั้ง สำหรับ /contracts/[contractNo]
 * (ยกเครื่องโมดูล vendor/contract 2569-09-23) ไม่ใช่เอกสารที่ต้องเซ็น (มีแค่สรุปข้อมูล ไม่มีลายเซ็น)
 * แต่ยังใช้ react-pdf ตามธรรมเนียมเดียวกับเอกสารพิมพ์อื่นในระบบนี้ — **ห้าม window.print() ของหน้าจอ**
 */

registerPdfFonts();

export type ContractSummaryPdfData = {
  contractNo: string;
  title: string;
  kindLabel: string;
  vendorLabel: string;
  siteLabel: string;
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  value: number | null;
  billingLabel: string | null;
  slaTerms: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  notes: string | null;
  assets: { assetId: string; label: string }[];
  printedAt: string;
};

const st = StyleSheet.create({
  page: { padding: 36, fontFamily: "Sarabun", fontSize: 10, color: "#111827" },
  h1: { fontSize: 16, fontWeight: "bold", marginBottom: 2 },
  h2: { fontSize: 10, color: "#6b7280", marginBottom: 14 },
  sectionTitle: { fontSize: 10, fontWeight: "bold", marginTop: 14, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: "#d1d5db", paddingBottom: 3 },
  row: { flexDirection: "row", marginBottom: 4 },
  col: { width: "50%" },
  label: { color: "#6b7280", fontSize: 9 },
  value: { fontSize: 10, marginTop: 1 },
  table: { marginTop: 4 },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e5e7eb", paddingVertical: 3 },
  thText: { fontSize: 9, fontWeight: "bold", color: "#6b7280" },
  tdCode: { width: "30%", fontSize: 9 },
  tdLabel: { width: "70%", fontSize: 9 },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36, fontSize: 8, color: "#9ca3af", textAlign: "center", borderTopWidth: 0.5, borderTopColor: "#e5e7eb", paddingTop: 6 },
});

function ContractSummaryDoc({ data }: { data: ContractSummaryPdfData }) {
  return (
    <Document title={`สัญญา ${data.contractNo}`}>
      <Page size="A4" style={st.page}>
        <Text style={st.h1}>{data.title}</Text>
        <Text style={st.h2}>เลขที่สัญญา {data.contractNo} · {data.kindLabel}</Text>

        <Text style={st.sectionTitle}>คู่สัญญา</Text>
        <View style={st.row}>
          <View style={st.col}>
            <Text style={st.label}>ผู้ให้บริการ</Text>
            <Text style={st.value}>{data.vendorLabel}</Text>
          </View>
          <View style={st.col}>
            <Text style={st.label}>สาขา</Text>
            <Text style={st.value}>{data.siteLabel}</Text>
          </View>
        </View>
        {(data.contactName || data.contactPhone || data.contactEmail) && (
          <View style={st.row}>
            <View style={{ width: "100%" }}>
              <Text style={st.label}>ผู้ติดต่อของสัญญา</Text>
              <Text style={st.value}>
                {[data.contactName, data.contactPhone, data.contactEmail].filter(Boolean).join("  ·  ")}
              </Text>
            </View>
          </View>
        )}

        <Text style={st.sectionTitle}>เงื่อนไขสัญญา</Text>
        <View style={st.row}>
          <View style={st.col}>
            <Text style={st.label}>ช่วงสัญญา</Text>
            <Text style={st.value}>{formatDate(data.startDate)} – {formatDate(data.endDate)}</Text>
          </View>
          <View style={st.col}>
            <Text style={st.label}>ต่ออายุอัตโนมัติ</Text>
            <Text style={st.value}>{data.autoRenew ? "ใช่" : "ไม่ — ต้องต่อเอง"}</Text>
          </View>
        </View>
        <View style={st.row}>
          <View style={st.col}>
            <Text style={st.label}>มูลค่า</Text>
            <Text style={st.value}>{formatCurrency(data.value)}</Text>
          </View>
          <View style={st.col}>
            <Text style={st.label}>รอบบิล</Text>
            <Text style={st.value}>{data.billingLabel ?? "ไม่ระบุ"}</Text>
          </View>
        </View>
        {data.slaTerms && (
          <View style={st.row}>
            <View style={{ width: "100%" }}>
              <Text style={st.label}>เงื่อนไข SLA</Text>
              <Text style={st.value}>{data.slaTerms}</Text>
            </View>
          </View>
        )}

        <Text style={st.sectionTitle}>เครื่องที่คุ้มครอง ({data.assets.length})</Text>
        {data.assets.length === 0 ? (
          <Text style={{ fontSize: 9, color: "#6b7280" }}>ไม่ได้ผูกกับเครื่องเฉพาะเจาะจง — คุ้มครองทั้งสาขา/ทั้งระบบ</Text>
        ) : (
          <View style={st.table}>
            <View style={st.tr}>
              <Text style={[st.tdCode, st.thText]}>รหัสครุภัณฑ์</Text>
              <Text style={[st.tdLabel, st.thText]}>ชื่อเครื่อง</Text>
            </View>
            {data.assets.map((a) => (
              <View key={a.assetId} style={st.tr} wrap={false}>
                <Text style={st.tdCode}>{a.assetId}</Text>
                <Text style={st.tdLabel}>{a.label}</Text>
              </View>
            ))}
          </View>
        )}

        {data.notes && (
          <>
            <Text style={st.sectionTitle}>หมายเหตุ</Text>
            <Text style={{ fontSize: 9 }}>{data.notes}</Text>
          </>
        )}

        <Text style={st.footer} fixed>
          พิมพ์จากระบบ SEMed Nexus · {formatDate(data.printedAt)}
        </Text>
      </Page>
    </Document>
  );
}

function contractSummaryBlob(data: ContractSummaryPdfData): Promise<Blob> {
  return withTimeout(pdf(<ContractSummaryDoc data={data} />).toBlob(), 30000, "สร้างใบสรุปสัญญา PDF");
}

export async function downloadContractSummaryPdf(data: ContractSummaryPdfData) {
  const blob = await contractSummaryBlob(data);
  triggerDownload(blob, `${data.contractNo}.pdf`);
}
