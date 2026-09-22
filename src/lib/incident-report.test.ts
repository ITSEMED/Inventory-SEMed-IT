import { test } from "node:test";
import assert from "node:assert/strict";
import {
  summarizeIncidents, userImpactMinutes, vendorWaitMinutes, byVendor, monthlyCounts,
  type IncidentReportRow,
} from "./incident-report";

const d = (s: string) => new Date(s);
function row(p: Partial<IncidentReportRow> & { id: number }): IncidentReportRow {
  return {
    id: p.id, title: p.title ?? `เหตุ #${p.id}`,
    category: p.category ?? "network", responsibility: p.responsibility ?? "undetermined",
    detectedAt: p.detectedAt ?? d("2026-09-01T02:00:00.000Z"),
    actionStartedAt: p.actionStartedAt ?? null,
    mitigatedAt: p.mitigatedAt ?? null,
    restoredAt: p.restoredAt ?? null,
    vendorName: p.vendorName ?? null,
    cause: p.cause ?? null,
  };
}

test("เวลาที่ผู้ใช้เดือดร้อน หยุดนับตอนวางทางเลี่ยงได้ ไม่ใช่ตอนระบบกลับมาปกติ", () => {
  const r = row({
    id: 1,
    detectedAt: d("2026-09-01T02:00:00.000Z"),
    mitigatedAt: d("2026-09-01T02:30:00.000Z"),   // วางเน็ตสำรองได้ใน 30 นาที
    restoredAt: d("2026-09-02T02:00:00.000Z"),    // ค่ายฯ ซ่อมเสร็จวันถัดไป
  });
  assert.equal(userImpactMinutes(r), 30, "ผู้ใช้เดือดร้อนแค่ 30 นาที");
  assert.equal(vendorWaitMinutes(r), 23.5 * 60, "ที่เหลือคือเวลารอผู้ให้บริการ");
});

test("ไม่มีทางเลี่ยง → ผู้ใช้เดือดร้อนจนกว่าระบบจะกลับมาปกติจริง และไม่มีเวลารอผู้ให้บริการ", () => {
  const r = row({ id: 2, detectedAt: d("2026-09-01T02:00:00.000Z"), restoredAt: d("2026-09-01T04:00:00.000Z") });
  assert.equal(userImpactMinutes(r), 120);
  assert.equal(vendorWaitMinutes(r), null, "ไม่รู้ว่าช่วงไหนเป็นการรอ ต้องเป็น null ไม่ใช่ 0");
});

test("ยังไม่จบ → คำนวณไม่ได้ ต้องคืน null ไม่ใช่ 0 (0 แปลว่าไม่เสียเวลาเลย)", () => {
  const r = row({ id: 3 });
  assert.equal(userImpactMinutes(r), null);
  assert.equal(vendorWaitMinutes(r), null);
});

test("สรุป: แยกจำนวนตามหมวดและตามความรับผิดชอบ + ไม่บวกเวลาสองชนิดรวมกัน", () => {
  const s = summarizeIncidents([
    row({ id: 1, category: "network", responsibility: "external",
      actionStartedAt: d("2026-09-01T02:10:00.000Z"),
      mitigatedAt: d("2026-09-01T02:30:00.000Z"), restoredAt: d("2026-09-01T06:30:00.000Z") }),
    row({ id: 2, category: "server", responsibility: "internal",
      actionStartedAt: d("2026-09-01T02:20:00.000Z"), restoredAt: d("2026-09-01T03:00:00.000Z") }),
    row({ id: 3, category: "cloud", responsibility: "undetermined" }),
  ]);
  assert.equal(s.total, 3);
  assert.deepEqual(s.byCategory, { network: 1, server: 1, cloud: 1 });
  assert.deepEqual(s.byResponsibility, { internal: 1, external: 1, undetermined: 1 });
  assert.equal(s.avgResponse, 15, "เฉลี่ยจาก 10 กับ 20 นาที — ใบที่ไม่บันทึกเวลาไม่ถ่วง");
  assert.equal(s.noActionTime, 1);
  assert.equal(s.unresolved, 1);
  assert.equal(s.userImpactTotal, 30 + 60, "เดือดร้อน: 30 นาที (มีทางเลี่ยง) + 60 นาที (ไม่มีทางเลี่ยง)");
  assert.equal(s.vendorWaitTotal, 240, "รอผู้ให้บริการเฉพาะใบที่มีทางเลี่ยงแล้วเท่านั้น");
  assert.equal(s.vendorWaitCounted, 1);
});

test("สรุปรายผู้ให้บริการ เรียงตามจำนวนครั้งมากสุดก่อน", () => {
  const rows = [
    row({ id: 1, vendorName: "3BB", mitigatedAt: d("2026-09-01T02:30:00.000Z"), restoredAt: d("2026-09-01T04:30:00.000Z") }),
    row({ id: 2, vendorName: "3BB" }),
    row({ id: 3, vendorName: "Azure" }),
  ];
  const v = byVendor(rows);
  assert.equal(v[0]?.name, "3BB");
  assert.equal(v[0]?.count, 2);
  assert.equal(v[0]?.waitMinutes, 120);
  assert.equal(v[1]?.name, "Azure");
});

test("ความถี่รายเดือนเรียงตามเวลา (หลักฐานหลักตอนเสนอโครงการเน็ตสำรอง)", () => {
  const m = monthlyCounts([
    row({ id: 1, detectedAt: d("2026-10-05T02:00:00.000Z") }),
    row({ id: 2, detectedAt: d("2026-09-05T02:00:00.000Z") }),
    row({ id: 3, detectedAt: d("2026-09-20T02:00:00.000Z") }),
  ], "Asia/Bangkok");
  assert.equal(m.length, 2);
  assert.equal(m[0]?.count, 2, "กันยายนมี 2 ครั้ง และต้องมาก่อนตุลาคม");
  assert.equal(m[1]?.count, 1);
});
