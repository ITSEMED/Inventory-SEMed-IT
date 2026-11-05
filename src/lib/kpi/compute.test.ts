import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BUSINESS_HOURS, makeBusinessHours } from "@/lib/business-hours";
import {
  type AutoInput,
  type MetricSpec,
  AUTO_CALCULATORS,
  computePeriod,
  formatKpiValue,
  judge,
  judgeYearSummary,
  summarizeYear,
  valueFromInputs,
} from "./compute";
import { AUTO_SOURCES, isEffectiveIn } from "./definitions";

const th = (y: number, m: number, d: number, hh = 0, mm = 0) =>
  new Date(Date.UTC(y, m - 1, d, hh, mm) - 7 * 60 * 60 * 1000);

/** ก.ย. 2569 (2026) — เดือนแรกที่ชุด KPI ใหม่มีผล */
const SEP = { from: th(2026, 9, 1, 0, 0), to: th(2026, 9, 30, 23, 59) };
const PERIOD = { year: 2026, month: 9 };

function metric(over: Partial<MetricSpec> = {}): MetricSpec {
  return {
    key: "m2",
    cadence: "monthly",
    unit: "percent",
    direction: "higher",
    targetValue: 90,
    valueMode: "ratio",
    numeratorKey: "ontime",
    denominatorKey: "total",
    valueKey: null,
    autoSourceKey: null,
    inputs: [
      { key: "ontime", label: "เสร็จภายใน SLA" },
      { key: "total", label: "เรื่องที่แจ้งทั้งหมด" },
    ],
    ...over,
  };
}

function autoInput(over: Partial<AutoInput> = {}): AutoInput {
  return {
    range: SEP,
    businessHours: DEFAULT_BUSINESS_HOURS,
    slaMinutes: { high: 4 * 60, medium: 24 * 60, low: 72 * 60 },
    slaDefaultMinutes: 24 * 60,
    now: th(2026, 10, 1, 9, 0),
    // M2 (ticket_sla_closed) เป็น scope:"stream" — ค่าเริ่มต้นของ fixture ต้องไม่ว่าง ไม่งั้น
    // computePeriod จะคืน unavailable ตามกติกาจริง (ดูเทสต์ท้ายไฟล์ที่ทดสอบเคสว่างโดยตรง)
    streamCodes: ["it_support"],
    ...over,
  };
}

// ── สูตรพื้นฐาน ─────────────────────────────────────────────────────────────

test("ratio คำนวณเป็นเปอร์เซ็นต์", () => {
  assert.equal(valueFromInputs(metric(), { ontime: 9, total: 10 }), 90);
});

test("ตัวหารเป็นศูนย์ → null ไม่ใช่ 0% (เลี่ยง #DIV/0! แบบไฟล์ Excel เดิม)", () => {
  assert.equal(valueFromInputs(metric(), { ontime: 0, total: 0 }), null);
});

test("กรอกไม่ครบ → null", () => {
  assert.equal(valueFromInputs(metric(), { ontime: 5, total: null }), null);
});

test("ตัวหารรวมหลายช่องด้วย + ได้ (เคส Antivirus ของฟอร์มเดิม)", () => {
  const m = metric({
    numeratorKey: "installed_total",
    denominatorKey: "pc_required+nb_required",
    inputs: [
      { key: "installed_total", label: "ติดตั้งแล้ว" },
      { key: "pc_required", label: "พีซีที่ต้องติดตั้ง" },
      { key: "nb_required", label: "โน้ตบุ๊กที่ต้องติดตั้ง" },
    ],
  });
  // ตัวเลขจริงจากฟอร์มปี 2569: 100 ÷ (90+27) = 85.47%
  const v = valueFromInputs(m, { installed_total: 100, pc_required: 90, nb_required: 27 });
  assert.equal(Math.round((v ?? 0) * 100) / 100, 85.47);
});

test("valueMode sum และ input", () => {
  const sum = metric({ valueMode: "sum", unit: "count", inputs: [
    { key: "network", label: "n" }, { key: "server", label: "s" }, { key: "cloud", label: "c" },
  ] });
  assert.equal(valueFromInputs(sum, { network: 1, server: 2, cloud: 0 }), 3);
  const one = metric({ valueMode: "input", valueKey: "approved", unit: "count", inputs: [
    { key: "proposed", label: "p" }, { key: "approved", label: "a" },
  ] });
  assert.equal(valueFromInputs(one, { proposed: 5, approved: 4 }), 4);
});

test("judge ตัดสินตามทิศทางที่ตั้งไว้", () => {
  assert.equal(judge(metric(), 90), "pass");
  assert.equal(judge(metric(), 89.9), "fail");
  const lower = metric({ direction: "lower", targetValue: 30, unit: "minutes" });
  assert.equal(judge(lower, 30), "pass");
  assert.equal(judge(lower, 31), "fail");
  assert.equal(judge(metric({ targetValue: null }), 50), "no_target");
  assert.equal(judge(metric(), null), "empty");
});

test("formatKpiValue คงรูปแบบเดียวกันทุกหน่วย", () => {
  assert.equal(formatKpiValue(null, "percent"), "—");
  assert.equal(formatKpiValue(85.466, "percent"), "85.47%");
  assert.equal(formatKpiValue(45, "minutes"), "45 นาที");
  assert.equal(formatKpiValue(90, "minutes"), "1.5 ชม.");
  assert.equal(formatKpiValue(4, "count"), "4");
});

// ── M2: กฎ 3 กอง ────────────────────────────────────────────────────────────

const M2 = metric({ autoSourceKey: "ticket_sla_closed" });

test("M2 นับตามเดือนที่แจ้ง ไม่ใช่เดือนที่ปิด", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      tickets: [
        // แจ้ง ก.ย. ปิด ต.ค. — ต้องนับอยู่ในเดือน ก.ย.
        { createdAt: th(2026, 9, 30, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 10, 1, 9, 0) },
        // แจ้ง ส.ค. — นอกงวด ไม่นับ
        { createdAt: th(2026, 8, 30, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 9, 0) },
      ],
    }),
  });
  assert.equal(r.inputs.total, 1);
});

test("M2 กองที่ 3: ยังไม่ปิดและยังไม่เลย SLA → ตัดออกจากทั้งตัวเศษและตัวหาร", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    // ตัดยอดตอน 30 ก.ย. 10:00 — งานที่แจ้ง 30 ก.ย. 09:00 (SLA 24 ชม.ทำการ) ยังไม่ครบกำหนด
    now: th(2026, 9, 30, 10, 0),
    auto: autoInput({
      now: th(2026, 9, 30, 10, 0),
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 12, 0) },
        { createdAt: th(2026, 9, 30, 9, 0), priority: "medium", streamCode: "it_support", closedAt: null },
      ],
    }),
  });
  assert.equal(r.inputs.ontime, 1);
  assert.equal(r.inputs.total, 1, "งานที่ยังไม่ถึงกำหนดต้องไม่อยู่ในตัวหาร");
  assert.equal(r.value, 100);
  assert.deepEqual(
    r.extras?.map((e) => [e.key, e.value]),
    [["waiting", 1]],
    "ต้องแสดง 'รอผล' แยกให้เห็น ไม่ใช่ซ่อนหายไป"
  );
});

test("M2 ยังไม่ปิดแต่เลย SLA ไปแล้ว → นับเป็นไม่ผ่าน", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      tickets: [{ createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", closedAt: null }],
    }),
  });
  assert.equal(r.inputs.ontime, 0);
  assert.equal(r.inputs.total, 1);
  assert.equal(r.value, 0);
  assert.equal(r.status, "fail");
});

test("M2 records: เก็บรายการทุกใบ (ผ่าน+ตก+รอผล) พร้อมลิงก์ไปหน้าใบ — recordCount ไม่ต้องเปิด withRecords", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      withRecords: true,
      tickets: [
        { id: 1, requestNo: "RQ-0001", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 5, 9, 0) }, // ปิดเกิน SLA
        { id: 2, requestNo: "RQ-0002", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", closedAt: null }, // ยังไม่ปิด เกิน SLA
        { id: 3, requestNo: "RQ-0003", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 1, 11, 0) }, // ผ่าน
      ],
    }),
  });
  assert.equal(r.status, "fail");
  assert.equal(r.recordCount, 3);
  assert.equal(r.records?.length, 3, "ต้องเห็นทั้งใบที่ผ่านด้วย ไม่ใช่แค่ที่ตก");
  assert.deepEqual(r.records?.map((o) => o.id).sort(), [1, 2, 3]);
  assert.ok(r.records?.every((o) => o.href === `/repairs/requests/${o.id}`));
  assert.equal(r.records?.find((o) => o.id === 1)?.outcome, "missed");
  assert.equal(r.records?.find((o) => o.id === 2)?.outcome, "missed");
  assert.equal(r.records?.find((o) => o.id === 3)?.outcome, "counted");
  assert.deepEqual(r.records?.find((o) => o.id === 3)?.countsToward.sort(), ["ontime", "total"]);
  assert.deepEqual(r.records?.find((o) => o.id === 1)?.countsToward, ["total"]);
});

test("M2 withRecords ไม่เปิด → records undefined แต่ recordCount ยังตรง (กันสร้าง array โดยไม่จำเป็น)", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      tickets: [
        { id: 1, requestNo: "RQ-0001", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 5, 9, 0) },
      ],
    }),
  });
  assert.equal(r.records, undefined);
  assert.equal(r.recordCount, 1);
});

test("M2 ใช้ SLA แก้ไขเสร็จต่อ stream (นาที) ทับค่ากลาง — ต้องตรงกับที่กระดานติดธง", () => {
  const r = AUTO_CALCULATORS.ticket_sla_closed(
    autoInput({
      // ค่ากลาง medium = 24 ชม. แต่ stream นี้ตั้งไว้ 120 นาที (2 ชม.) → ปิดที่ 3 ชม. ต้องเป็น "ไม่ผ่าน"
      streamResolveMinutes: { it_support: { high: 30, medium: 120, low: 480 } },
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 12, 0) },
      ],
    })
  );
  assert.equal(r.inputs.ontime, 0);
  assert.equal(r.inputs.total, 1);
});

test("M2 ไม่มีค่าต่อ stream → ตกไปใช้ค่ากลาง (ชั่วโมง) เหมือนเดิม", () => {
  const r = AUTO_CALCULATORS.ticket_sla_closed(
    autoInput({
      streamResolveMinutes: {},
      tickets: [
        // ค่ากลาง medium = 24 ชม. → ปิดที่ 3 ชม. ต้องผ่าน
        { createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 12, 0) },
      ],
    })
  );
  assert.equal(r.inputs.ontime, 1);
  assert.equal(r.inputs.total, 1);
});

test("M2 นาฬิกาหยุดตอนส่งซ่อมนอก (handedOffAt)", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      tickets: [
        // ส่งซ่อมนอกภายใน SLA แล้วเครื่องกลับมาอีก 2 สัปดาห์ — ต้องนับว่าทัน
        { createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 20, 9, 0), handedOffAt: th(2026, 9, 1, 14, 0) },
      ],
    }),
  });
  assert.equal(r.value, 100);
});

test("M2 นาฬิกาหยุดระหว่างรออะไหล่ — เวลารอของไม่นับเข้า SLA", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      tickets: [
        // ค่ากลาง medium = 24 ชม.ทำการ · แจ้ง 1 ก.ย. 09:00 ทำงานได้ 1 ชม. แล้วสั่งของ (หยุดนาฬิกา)
        // ของมาถึงอีก 2 วันทำการ ปิดงาน 4 ก.ย. 11:00 — เวลาที่ใช้จริงแค่ ~3 ชม.ทำการ ต้องนับว่าทัน
        {
          createdAt: th(2026, 9, 1, 9, 0),
          priority: "medium",
          streamCode: "it_support",
          closedAt: th(2026, 9, 4, 11, 0),
          pauses: [{ startedAt: th(2026, 9, 1, 10, 0), endedAt: th(2026, 9, 4, 9, 0) }],
        },
      ],
    }),
  });
  assert.equal(r.value, 100);
});

test("M2 หยุดนาฬิการอของ ไม่ได้แปลว่ารอดตลอด — ทำงานช้าเองหลังของมาถึงยังตกได้", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      tickets: [
        // ของมาถึง 2 ก.ย. 09:00 แต่ปล่อยทิ้งไว้จนปิด 10 ก.ย. — หักเวลารอของแล้วยังเกิน 24 ชม.ทำการ
        {
          createdAt: th(2026, 9, 1, 9, 0),
          priority: "medium",
          streamCode: "it_support",
          closedAt: th(2026, 9, 10, 16, 0),
          pauses: [{ startedAt: th(2026, 9, 1, 10, 0), endedAt: th(2026, 9, 2, 9, 0) }],
        },
      ],
    }),
  });
  assert.equal(r.value, 0);
});

test("M2 ใบที่ยังรออะไหล่อยู่ (ช่วงยังไม่ปิด) ไม่ถูกตราหน้าว่าเกิน SLA", () => {
  const r = AUTO_CALCULATORS.ticket_sla_closed(
    autoInput({
      now: th(2026, 9, 10, 9, 0),
      tickets: [
        {
          createdAt: th(2026, 9, 1, 9, 0),
          priority: "medium",
          streamCode: "it_support",
          closedAt: null,
          pauses: [{ startedAt: th(2026, 9, 1, 10, 0), endedAt: null }],
        },
      ],
    })
  );
  // ยังไม่ปิดและ (หลังหักเวลาที่รอของ) ยังไม่เลย SLA → ตัดออกจากทั้งตัวเศษและตัวหาร
  assert.equal(r.inputs.total, 0);
  assert.equal(r.extras?.[0]?.key, "waiting");
});

test("M2 รออะไหล่นานเกิน 10 วันทำการ ยังไม่นับเป็นเกิน SLA — คำร้องไม่มีเพดานหยุดนาฬิกา (ต่างจากงานกราฟิก)", () => {
  // เคสจริง RQ-20260914-0001: ต่ำ 8 ชม.ทำการ ใช้ไป 5 ชม. แล้วรออะไหล่เคลมค้างยาว ๆ
  // เดิมติดเพดาน 10 วันทำการของงานกราฟิก นาฬิกากลับมาเดินเองแล้วขึ้นเกิน SLA ทั้งที่ยังรอของ
  const r = AUTO_CALCULATORS.ticket_sla_closed(
    autoInput({
      now: th(2026, 10, 20, 9, 0),
      tickets: [
        {
          createdAt: th(2026, 9, 14, 10, 49),
          priority: "low",
          streamCode: "it_support",
          closedAt: null,
          pauses: [{ startedAt: th(2026, 9, 14, 15, 49), endedAt: null }],
        },
      ],
    })
  );
  assert.equal(r.inputs.total, 0);
  assert.equal(r.extras?.[0]?.key, "waiting");
});

test("M2 SLA นับเวลาทำการ: แจ้งบ่ายเสาร์ ปิดเช้าจันทร์ = ทัน (วันอาทิตย์ไม่นับ)", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      tickets: [
        // 12 ก.ย. 2026 = เสาร์ · SLA ด่วนสูง 4 ชม.ทำการ → หมดเวลา 10:00 จันทร์ 14 ก.ย.
        { createdAt: th(2026, 9, 12, 15, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 14, 9, 30) },
      ],
    }),
  });
  assert.equal(r.value, 100, "ถ้านับ 24 ชม. เคสนี้จะกลายเป็นเกิน SLA ทั้งที่ไม่มีใครทำงานวันอาทิตย์");
});

test("M2 วันหยุดองค์กรยืดเส้นตายออกไป (งานที่เดิมเกิน กลายเป็นทัน)", () => {
  // เสาร์ 12 ก.ย. 15:00 · SLA ด่วนสูง 4 ชม.ทำการ
  //   ไม่มีวันหยุด → เหลือ 2 ชม.ของเสาร์ + 2 ชม.เช้าจันทร์ = ครบ 10:00 จันทร์
  //   จันทร์เป็นวันหยุด → เลื่อนไปครบ 10:00 อังคาร
  const ticket = { createdAt: th(2026, 9, 12, 15, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 15, 9, 30) };
  const normal = computePeriod({
    metric: M2, period: PERIOD, stored: {}, now: th(2026, 10, 1, 9, 0),
    auto: autoInput({ tickets: [ticket] }),
  });
  assert.equal(normal.value, 0, "ไม่มีวันหยุด: ปิดเช้าอังคารถือว่าเกินเส้นตายเช้าจันทร์");

  const withHoliday = computePeriod({
    metric: M2, period: PERIOD, stored: {}, now: th(2026, 10, 1, 9, 0),
    auto: autoInput({ businessHours: makeBusinessHours({ holidays: ["2026-09-14"] }), tickets: [ticket] }),
  });
  assert.equal(withHoliday.value, 100, "จันทร์เป็นวันหยุด เส้นตายเลื่อนเป็นอังคาร 10:00 จึงทัน");
});

test("M2 ปิดงานในวันหยุดยังนับว่าปิดจริง (นาฬิกาไม่เดิน แต่การปิดเกิดขึ้นแล้ว)", () => {
  const r = computePeriod({
    metric: M2, period: PERIOD, stored: {}, now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      businessHours: makeBusinessHours({ holidays: ["2026-09-14"] }),
      tickets: [{ createdAt: th(2026, 9, 12, 15, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 14, 9, 30) }],
    }),
  });
  assert.equal(r.value, 100);
});

test("M2 เดือนที่ไม่มีคำร้องเลย → ว่าง ไม่ใช่ 0%", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({ tickets: [] }),
  });
  assert.equal(r.value, null);
  assert.equal(r.status, "empty");
});

test("M2 งวดก่อน ก.ย. 2569 → บอกว่าไม่มีข้อมูลต้นทาง ไม่ใช่ 0%", () => {
  const r = computePeriod({
    metric: M2,
    period: { year: 2026, month: 5 },
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({ tickets: [] }),
  });
  assert.equal(r.status, "unavailable");
  assert.match(r.reason ?? "", /Google Sheet/);
});

// ── M2: กรอง stream (เพิ่มพร้อม RequestStream — กันคำร้อง HIS/CRM ปนเข้า KPI ของ IT support) ──

test("M2 นับเฉพาะ stream ที่กำหนด — คำร้อง HIS/CRM ต้องไม่ถูกนับปนเข้ามา", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      streamCodes: ["it_support"],
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 10, 0) },
        { createdAt: th(2026, 9, 2, 9, 0), priority: "medium", streamCode: "his", closedAt: th(2026, 9, 2, 10, 0) },
        { createdAt: th(2026, 9, 3, 9, 0), priority: "medium", streamCode: "crm", closedAt: th(2026, 9, 3, 10, 0) },
      ],
    }),
  });
  assert.equal(r.inputs.total, 1, "ต้องนับแค่ใบของ it_support ไม่ใช่ทั้ง 3 ใบ");
});

test("fixture เดิม streamCodes ว่าง บน metric ที่ไม่ใช่ scope:\"stream\" ยังนับทุก stream เหมือนเดิม (เข้ากันได้ย้อนหลัง)", () => {
  // จำลอง metric สมมติที่ autoSourceKey ชี้ไปที่ ticket_sla_closed เหมือนกันแต่ไม่ผ่าน computePeriod
  // (เรียก calculator ตรง ๆ) เพื่อพิสูจน์ว่าตัวกรองใน computeTicketSla เอง default เป็น "นับทุก
  // stream" เมื่อไม่ได้ระบุ streamCodes มา — คนละชั้นกับ guard ที่ computePeriod ซึ่งบังคับเฉพาะ
  // source ที่ประกาศ scope:"stream" เท่านั้น (ticket_sla_closed ประกาศไว้ จึงต้อง route ผ่าน guard
  // เสมอในการใช้งานจริง — เทสต์นี้ตรวจแค่ default ของฟังก์ชันคำนวณเอง)
  const result = AUTO_CALCULATORS.ticket_sla_closed(
    autoInput({
      streamCodes: undefined,
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 10, 0) },
        { createdAt: th(2026, 9, 2, 9, 0), priority: "medium", streamCode: "his", closedAt: th(2026, 9, 2, 10, 0) },
      ],
    })
  );
  assert.equal(result.inputs.total, 2, "streamCodes ไม่ได้ส่งมา = ไม่กรอง นับทุก stream");
});

test("source scope:\"stream\" ที่ streamCodes ว่าง → unavailable ไม่ใช่นับทุก stream ปนกัน", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      streamCodes: [],
      tickets: [{ createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 10, 0) }],
    }),
  });
  assert.equal(r.status, "unavailable");
  assert.match(r.reason ?? "", /ประเภทคำร้อง/);
});

test("ทุก AutoSourceKey ต้องมีทั้งใน AUTO_SOURCES และ AUTO_CALCULATORS (กันความล้มเหลวเงียบ)", () => {
  const sourceKeys = AUTO_SOURCES.map((s) => s.key).sort();
  const calcKeys = Object.keys(AUTO_CALCULATORS).sort();
  assert.deepEqual(sourceKeys, calcKeys, "ลืมลงทะเบียนฝั่งใดฝั่งหนึ่ง = metric กลับไปเป็นกรอกมือเงียบ ๆ โดยไม่มี type error");
});

test("ทุก AutoSourceKey ยกเว้น onboarding_ontime ต้องมี recordColumns (มีปุ่ม \"ดูรายการ\") — onboarding_ontime ต้องไม่มี (เลิกใช้แล้ว)", () => {
  for (const s of AUTO_SOURCES) {
    if (s.key === "onboarding_ontime") {
      assert.equal(s.recordColumns, undefined, "onboarding_ontime เลิกใช้แล้ว (ทุกงวดเป็น not_effective ตลอดไป) ไม่ควรมี recordColumns");
    } else {
      assert.ok(s.recordColumns && s.recordColumns.length > 0, `${s.key} ต้องมี recordColumns ให้หน้า drill-down ใช้`);
    }
  }
});

// ── P1: request_ack_sla (ตอบรับคำขอ/บั๊กภายใน SLA) ────────────────────────────

const P1 = metric({
  key: "p1",
  autoSourceKey: "request_ack_sla",
  inputs: [
    { key: "ontime", label: "ตอบรับทันเวลา" },
    { key: "total", label: "เรื่องที่แจ้งทั้งหมด" },
  ],
});

test("P1: ตอบรับภายใน SLA ของ stream นั้น → ผ่าน", () => {
  const r = AUTO_CALCULATORS.request_ack_sla(
    autoInput({
      streamCodes: ["his", "crm"],
      streamRespondMinutes: { his: { high: 30, medium: 120, low: 480 } },
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: th(2026, 9, 1, 9, 20), closedAt: null },
      ],
    })
  );
  assert.equal(r.inputs.ontime, 1);
  assert.equal(r.inputs.total, 1);
});

test("P1: ตอบรับเกิน SLA → ไม่ผ่าน", () => {
  const r = AUTO_CALCULATORS.request_ack_sla(
    autoInput({
      streamCodes: ["his", "crm"],
      streamRespondMinutes: { his: { high: 30, medium: 120, low: 480 } },
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: th(2026, 9, 1, 10, 0), closedAt: null },
      ],
    })
  );
  assert.equal(r.inputs.ontime, 0);
  assert.equal(r.inputs.total, 1);
});

test("P1 records: เก็บรายการทั้งที่ตอบรับทันเวลาและเกิน SLA พร้อมลิงก์ไปหน้าใบ", () => {
  const r = AUTO_CALCULATORS.request_ack_sla(
    autoInput({
      withRecords: true,
      streamCodes: ["his", "crm"],
      streamRespondMinutes: { his: { high: 30, medium: 120, low: 480 } },
      tickets: [
        { id: 10, requestNo: "HIS-0001", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: th(2026, 9, 1, 10, 0), closedAt: null },
        { id: 11, requestNo: "HIS-0002", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: th(2026, 9, 1, 9, 10), closedAt: null },
      ],
    })
  );
  assert.equal(r.recordCount, 2);
  assert.equal(r.records?.length, 2);
  const late = r.records?.find((o) => o.id === 10);
  const ontime = r.records?.find((o) => o.id === 11);
  assert.equal(late?.outcome, "missed");
  assert.equal(late?.href, "/repairs/requests/10");
  assert.equal(late?.outcomeLabel, "ตอบรับเกิน SLA");
  assert.equal(ontime?.outcome, "counted");
  assert.deepEqual(ontime?.countsToward.sort(), ["ontime", "total"]);
});

test("P1: ยังไม่ตอบรับและยังไม่เลย SLA → ตัดออกทั้งคู่ ขึ้น extras \"รอผล\"", () => {
  const r = AUTO_CALCULATORS.request_ack_sla(
    autoInput({
      streamCodes: ["his", "crm"],
      streamRespondMinutes: { his: { high: 30, medium: 120, low: 480 } },
      now: th(2026, 9, 1, 9, 10),
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: null, closedAt: null },
      ],
    })
  );
  assert.equal(r.inputs.ontime, 0);
  assert.equal(r.inputs.total, 0);
  assert.equal(r.extras?.[0]?.value, 1);
});

test("P1: กรองเฉพาะ stream ที่ตั้งไว้ (his/crm) ไม่ปนคำร้อง it_support", () => {
  const r = AUTO_CALCULATORS.request_ack_sla(
    autoInput({
      streamCodes: ["his", "crm"],
      streamRespondMinutes: { his: { high: 30, medium: 120, low: 480 } },
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: th(2026, 9, 1, 9, 20), closedAt: null },
        { createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", respondedAt: th(2026, 9, 1, 9, 20), closedAt: null },
      ],
    })
  );
  assert.equal(r.inputs.total, 1, "ต้องนับแค่ใบ his ไม่ใช่ทั้ง 2 ใบ");
});

test("P1: ไม่มี SLA ตั้งไว้สำหรับ stream/ระดับนั้นเลย → fallback 24 ชม. ไม่ throw", () => {
  const r = AUTO_CALCULATORS.request_ack_sla(
    autoInput({
      streamCodes: ["his", "crm"],
      streamRespondMinutes: {},
      tickets: [
        { createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: th(2026, 9, 1, 10, 0), closedAt: null },
      ],
    })
  );
  assert.equal(r.inputs.ontime, 1, "ตอบใน 1 ชม. < fallback 24 ชม. ต้องผ่าน");
});

test("P1 ผ่าน computePeriod: streamCodes ว่าง → unavailable (guard scope:\"stream\" เดียวกับ M2)", () => {
  const r = computePeriod({
    metric: P1,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({ streamCodes: [], tickets: [] }),
  });
  assert.equal(r.status, "unavailable");
});

// ── M1: onboarding ──────────────────────────────────────────────────────────

const M1 = metric({
  key: "m1",
  targetValue: 95,
  autoSourceKey: "onboarding_ontime",
  numeratorKey: "ontime",
  denominatorKey: "total",
  inputs: [
    { key: "ontime", label: "ทันเวลา" },
    { key: "total", label: "พนักงานใหม่ทั้งหมด" },
  ],
});

test("M1 นับ 1 วันทำการจากวันอนุมัติครบ ไม่ใช่วันเริ่มงาน", () => {
  const r = computePeriod({
    metric: M1,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      onboardings: [
        // อนุมัติครบ ศุกร์ 14:00 → ครบกำหนด เสาร์ 14:00 · ทำเสร็จ เสาร์ 10:00 = ทัน
        { approvedAt: th(2026, 9, 11, 14, 0), completedAt: th(2026, 9, 12, 10, 0) },
        // อนุมัติครบ ศุกร์ 14:00 → ทำเสร็จ จันทร์ 09:00 = เกิน
        { approvedAt: th(2026, 9, 11, 14, 0), completedAt: th(2026, 9, 14, 9, 0) },
      ],
    }),
  });
  assert.equal(r.inputs.ontime, 1);
  assert.equal(r.inputs.total, 2);
  assert.equal(r.value, 50);
});

test("M1 คนที่ยังทำรายการไม่ครบ นับเป็นไม่ทัน และแสดงแยกให้เห็น", () => {
  const r = computePeriod({
    metric: M1,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      onboardings: [
        { approvedAt: th(2026, 9, 1, 9, 0), completedAt: th(2026, 9, 1, 10, 0) },
        { approvedAt: th(2026, 9, 2, 9, 0), completedAt: null },
      ],
    }),
  });
  assert.equal(r.inputs.ontime, 1);
  assert.equal(r.inputs.total, 2);
  assert.deepEqual(r.extras?.map((e) => e.key), ["incomplete"]);
});

test("M1 ใบที่ยังไม่อนุมัติครบ ไม่นับเข้าเดือนไหนเลย (คอขวดอยู่ต้นน้ำ)", () => {
  const r = computePeriod({
    metric: M1,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({ onboardings: [{ approvedAt: null, completedAt: null }] }),
  });
  assert.equal(r.status, "empty");
});

// ── M3: incident response ───────────────────────────────────────────────────

const M3 = metric({
  key: "m3",
  unit: "minutes",
  direction: "lower",
  targetValue: 30,
  valueMode: "auto",
  numeratorKey: null,
  denominatorKey: null,
  autoSourceKey: "incident_response_time",
  inputs: [
    { key: "network", label: "Network" },
    { key: "server", label: "Server" },
    { key: "cloud", label: "Cloud" },
  ],
});

test("M3 ค่า KPI = เวลาเริ่มดำเนินการเฉลี่ย · ค่าดิบ = จำนวนเหตุแยกประเภท ครบทั้ง 3 หมวด", () => {
  const r = computePeriod({
    metric: M3,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      incidents: [
        { category: "network", detectedAt: th(2026, 9, 5, 9, 0), actionStartedAt: th(2026, 9, 5, 9, 10) },
        { category: "server", detectedAt: th(2026, 9, 6, 9, 0), actionStartedAt: th(2026, 9, 6, 9, 30) },
      ],
    }),
  });
  assert.equal(r.inputs.network, 1);
  // หมวด server กลับเข้ามาตั้งแต่ ก.ย. 2569 (ยังมีเซิร์ฟเวอร์แลป/การตลาด/บัญชี + NAS — docs/adr/0019)
  assert.equal(r.inputs.server, 1);
  assert.equal(r.inputs.cloud, 0);
  // ค่าเฉลี่ยรวมทั้ง network (10 นาที) และ server (30 นาที) = 20 นาที
  assert.equal(r.value, 20);
  assert.equal(r.status, "pass");
});

test("M3: เวลาที่ผู้ใช้กลับมาทำงานได้เป็นข้อมูลประกอบ ไม่ถ่วงค่า KPI (docs/adr/0019)", () => {
  const r = computePeriod({
    metric: M3,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      incidents: [
        // รู้เหตุ 09:00 → เริ่มลงมือ 09:10 (ค่า KPI) → กู้สถานการณ์ได้ 09:40 (ข้อมูลประกอบ)
        { category: "network", detectedAt: th(2026, 9, 5, 9, 0), actionStartedAt: th(2026, 9, 5, 9, 10), mitigatedAt: th(2026, 9, 5, 9, 40) },
      ],
    }),
  });
  assert.equal(r.value, 10, "ค่า KPI ต้องยังเป็นเวลาเริ่มลงมือเท่านั้น");
  const extra = r.extras?.find((e) => e.key === "user_impact_minutes");
  assert.equal(extra?.value, 40, "เวลาที่ผู้ใช้เดือดร้อน = รู้เหตุ → กู้สถานการณ์ได้");
});

test("M3 records: เหตุที่ยังไม่บันทึกเวลาขึ้นก่อน แล้วช้าสุด→เร็วสุด ทุกแถวมี href ไป /incidents/[id]", () => {
  const r = computePeriod({
    metric: M3,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      withRecords: true,
      incidents: [
        { id: 1, category: "network", detectedAt: th(2026, 9, 5, 9, 0), actionStartedAt: th(2026, 9, 5, 9, 10) }, // 10 นาที
        { id: 2, category: "cloud", detectedAt: th(2026, 9, 6, 9, 0), actionStartedAt: th(2026, 9, 6, 10, 0) }, // 60 นาที — ช้าสุด
        { id: 3, category: "network", detectedAt: th(2026, 9, 7, 9, 0), actionStartedAt: null }, // ยังไม่บันทึก
      ],
    }),
  });
  assert.equal(r.recordCount, 3);
  assert.equal(r.records?.length, 3);
  assert.equal(r.records?.every((o) => o.href === `/incidents/${o.id}`), true);
  // เหตุที่ยังไม่บันทึกเวลาต้องอยู่ก่อน แล้วตามด้วยที่ช้าที่สุดก่อน
  assert.equal(r.records?.[0].id, 3);
  assert.equal(r.records?.[0].outcome, "excluded");
  assert.equal(r.records?.[1].id, 2);
  assert.equal(r.records?.[1].outcome, "counted");
  assert.equal(r.records?.[2].id, 1);
});

test("M3 เหตุที่ยังไม่บันทึกเวลาเริ่มดำเนินการ ไม่ถ่วงค่าเฉลี่ย แต่ต้องเตือน", () => {
  const r = computePeriod({
    metric: M3,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      incidents: [
        { category: "network", detectedAt: th(2026, 9, 5, 9, 0), actionStartedAt: th(2026, 9, 5, 9, 10) },
        { category: "cloud", detectedAt: th(2026, 9, 7, 9, 0), actionStartedAt: null },
      ],
    }),
  });
  assert.equal(r.value, 10);
  assert.deepEqual(r.extras?.map((e) => e.key), ["no_action_time"]);
});

test("M3 fiber ขาดข้ามวัน: เวลารอผู้ให้บริการไม่ถูกนับเข้า KPI", () => {
  const r = computePeriod({
    metric: M3,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      incidents: [
        // รู้เหตุ 16:00 แจ้งผู้ให้บริการ 16:10 ช่างมาแก้เสร็จบ่ายวันถัดไป
        { category: "network", detectedAt: th(2026, 9, 8, 16, 0), actionStartedAt: th(2026, 9, 8, 16, 10) },
      ],
    }),
  });
  assert.equal(r.value, 10, "ถ้าวัด MTTR เต็มเวลาจะได้ ~1,400 นาที ทั้งที่ IT ทำครบใน 10 นาที");
  assert.equal(r.status, "pass");
});

// ── ค่าที่ล็อกไว้ ───────────────────────────────────────────────────────────

test("ค่าที่ล็อกไว้ชนะค่าคำนวณสดเสมอ (ตัวเลขที่เซ็นส่ง QMR ต้องไม่เปลี่ยน)", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    locked: { inputs: { ontime: 8, total: 10 }, value: 80 },
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      tickets: [{ createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 10, 0) }],
    }),
  });
  assert.equal(r.value, 80);
  assert.equal(r.inputs.total, 10);
  assert.equal(r.status, "fail");
});

test("งวดล็อก + withRecords: inputs/value เท่า snapshot เป๊ะ แต่มี records สดให้กด และ liveValue ต่างจาก value", () => {
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    locked: { inputs: { ontime: 8, total: 10 }, value: 80 },
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      withRecords: true,
      tickets: [
        { id: 1, requestNo: "RQ-1", createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 10, 0) },
      ],
    }),
  });
  assert.equal(r.value, 80, "value ต้องมาจาก snapshot เป๊ะ ไม่ใช่ผลคำนวณสด");
  assert.deepEqual(r.inputs, { ontime: 8, total: 10 }, "inputs ต้องมาจาก snapshot เป๊ะ");
  assert.equal(r.status, "fail", "status ต้องตัดสินจาก snapshot.value เหมือนเดิม");
  assert.ok(r.records && r.records.length > 0, "ต้องมีรายการสดให้กดดูแม้ค่าตัดสินมาจาก snapshot");
  assert.equal(r.liveValue, 100, "liveValue คือค่าคำนวณสด (ต่างจาก value ที่ล็อกไว้ 80)");
});

test("งวดล็อกที่ไม่เปิด withRecords ต้องยังได้ recordCount (ไม่งั้นปุ่ม \"ดูรายการ\" หายทั้งงวด)", () => {
  // บั๊กจริงที่เจอตอนทดสอบบนเบราว์เซอร์ 2569-09-06: สาขาล็อกเคย gate ทั้งบล็อกด้วย withRecords
  // ทำให้งวดที่ล็อกแล้วไม่มี recordCount → ปุ่มหายไปทั้งแถว ทั้งที่เป็นงวดที่ต้องตรวจย้อนหลังบ่อยที่สุด
  const r = computePeriod({
    metric: M2,
    period: PERIOD,
    stored: {},
    locked: { inputs: { ontime: 8, total: 10 }, value: 80 },
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      // ไม่ตั้ง withRecords — เหมือนที่หน้า /kpi/[metricKey] เรียก loadKpiYear จริง
      tickets: [
        { id: 1, requestNo: "RQ-1", createdAt: th(2026, 9, 1, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 1, 10, 0) },
        { id: 2, requestNo: "RQ-2", createdAt: th(2026, 9, 2, 9, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 2, 10, 0) },
      ],
    }),
  });
  assert.equal(r.recordCount, 2, "recordCount ต้องคำนวณเสมอแม้ไม่เปิด withRecords");
  assert.equal(r.records, undefined, "แต่ array รายการเต็ม (ที่แพง) ต้องยังไม่ถูกสร้าง");
  assert.equal(r.value, 80, "ค่าที่รับรองไว้ต้องไม่เปลี่ยน");
  assert.deepEqual(r.inputs, { ontime: 8, total: 10 });
});

test("งวดล็อกของ metric scope:\"stream\" ที่ streamCodes ว่าง → ไม่คืน records เลย (สูตรบอกเองว่านับไม่ได้)", () => {
  const streamMetric = metric({ ...M2, autoSourceKey: "ticket_sla_closed" });
  const r = computePeriod({
    metric: streamMetric,
    period: PERIOD,
    stored: {},
    locked: { inputs: { ontime: 8, total: 10 }, value: 80 },
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({ withRecords: true, streamCodes: [] }),
  });
  assert.equal(r.records, undefined);
  assert.equal(r.value, 80, "แต่ value/inputs ยังมาจาก snapshot ตามปกติ");
});

test("งวดล็อกที่อยู่ก่อน dataFrom ของ M2 (เช่น ม.ค.-ส.ค. 2569 ที่นำเข้าย้อนหลัง) → ไม่คืน records", () => {
  const r = computePeriod({
    metric: M2,
    period: { year: 2026, month: 3 },
    stored: {},
    locked: { inputs: { ontime: 5, total: 6 }, value: 83.33 },
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({ withRecords: true, range: { from: th(2026, 3, 1), to: th(2026, 3, 31, 23, 59) } }),
  });
  assert.equal(r.records, undefined, "ก่อน dataFrom ของ M2 (ก.ย. 2569) — สูตรบอกเองว่านับไม่ได้ ห้ามโชว์รายการจากข้อมูลที่ไม่น่าเชื่อถือ");
  assert.equal(r.value, 83.33);
});

test("งวดล็อกของ KPI กรอกมือ (ไม่มี auto เลย) → ไม่ throw ไม่มี records", () => {
  const manual = metric({ autoSourceKey: null });
  const r = computePeriod({
    metric: manual,
    period: PERIOD,
    stored: {},
    locked: { inputs: { ontime: 8, total: 10 }, value: 80 },
    now: th(2026, 10, 1, 9, 0),
  });
  assert.equal(r.records, undefined);
  assert.equal(r.value, 80);
});

// ── Y1: โครงการพัฒนาที่ปิดจบสำเร็จ (ปีปฏิทิน) ─────────────────────────────────

const Y1 = metric({
  key: "y1",
  cadence: "yearly",
  targetValue: 4,
  unit: "count",
  valueMode: "input",
  numeratorKey: null,
  denominatorKey: null,
  valueKey: "approved",
  autoSourceKey: "project_completed_count",
  inputs: [
    { key: "proposed", label: "นำเสนอ" },
    { key: "approved", label: "ผ่านอนุมัติ" },
  ],
});
const YEAR_PERIOD = { year: 2026, month: 0 };

test("Y1 นับเฉพาะโครงการของแผนกที่ตั้งไว้ ปิดจบในปีปฏิทินนั้น", () => {
  const r = computePeriod({
    metric: Y1,
    period: YEAR_PERIOD,
    stored: {},
    now: th(2026, 12, 31, 23, 0),
    auto: autoInput({
      range: { from: th(2026, 1, 1), to: th(2026, 12, 31, 23, 59) },
      streamCodes: [],
      itDepartmentIds: [50],
      projects: [
        { completedAt: th(2026, 3, 1), departmentId: 50, docStatus: "approved" }, // ปิดในแผนก IT ปีนี้ + อนุมัติแล้ว — นับ
        { completedAt: th(2026, 6, 1), departmentId: 99, docStatus: "approved" }, // ปิดแต่คนละแผนก — ไม่นับ
        { completedAt: th(2025, 12, 1), departmentId: 50, docStatus: "approved" }, // ปิดปีก่อน — ไม่นับ
        { completedAt: null, departmentId: 50, docStatus: "approved" }, // ยังไม่ปิด — ไม่นับ
      ],
    }),
  });
  assert.equal(r.inputs.approved, 1);
});

test("Y1 เสร็จงานแล้วแต่เอกสารยังไม่อนุมัติ (draft/reviewing) → ยังไม่นับ", () => {
  const r = computePeriod({
    metric: Y1,
    period: YEAR_PERIOD,
    stored: {},
    now: th(2026, 12, 31, 23, 0),
    auto: autoInput({
      range: { from: th(2026, 1, 1), to: th(2026, 12, 31, 23, 59) },
      streamCodes: [],
      itDepartmentIds: [50],
      projects: [
        { completedAt: th(2026, 3, 1), departmentId: 50, docStatus: "draft" },
        { completedAt: th(2026, 4, 1), departmentId: 50, docStatus: "reviewing" },
        { completedAt: th(2026, 5, 1), departmentId: 50, docStatus: "approved" }, // ตัวเดียวที่นับ
      ],
    }),
  });
  assert.equal(r.inputs.approved, 1);
});

test("Y1 records: โครงการที่ยังไม่อนุมัติขึ้นเป็น excluded ไม่นับเข้า approved · โครงการนอกแผนก IT ไม่โผล่เลย", () => {
  const r = computePeriod({
    metric: Y1,
    period: YEAR_PERIOD,
    stored: {},
    now: th(2026, 12, 31, 23, 0),
    auto: autoInput({
      withRecords: true,
      range: { from: th(2026, 1, 1), to: th(2026, 12, 31, 23, 59) },
      streamCodes: [],
      itDepartmentIds: [50],
      projects: [
        { id: 1, name: "โครงการ A", completedAt: th(2026, 3, 1), departmentId: 50, docStatus: "draft" },
        { id: 2, name: "โครงการ B", completedAt: th(2026, 5, 1), departmentId: 50, docStatus: "approved" },
        { id: 3, name: "โครงการนอกแผนก", completedAt: th(2026, 6, 1), departmentId: 99, docStatus: "approved" },
      ],
    }),
  });
  assert.equal(r.recordCount, 2, "นับเฉพาะแผนก IT ที่ตั้งไว้ — โครงการแผนกอื่นไม่ใช่ขอบเขตของ record เลย");
  assert.equal(r.records?.length, 2);
  assert.deepEqual(r.records?.map((x) => x.id).sort(), [1, 2]);
  const draft = r.records?.find((x) => x.id === 1);
  const approved = r.records?.find((x) => x.id === 2);
  assert.equal(draft?.outcome, "excluded");
  assert.deepEqual(draft?.countsToward, []);
  assert.equal(approved?.outcome, "counted");
  assert.deepEqual(approved?.countsToward, ["approved"]);
});

test("Y1 ไม่ตั้งค่าแผนก IT → unavailable ห้ามเดา", () => {
  const r = computePeriod({
    metric: Y1,
    period: YEAR_PERIOD,
    stored: {},
    now: th(2026, 12, 31, 23, 0),
    auto: autoInput({
      streamCodes: [],
      itDepartmentIds: [],
      projects: [{ completedAt: th(2026, 3, 1), departmentId: 50, docStatus: "approved" }],
    }),
  });
  assert.equal(r.status, "unavailable");
  assert.match(r.reason ?? "", /แผนก IT/);
});

// ── กรอกมือ ─────────────────────────────────────────────────────────────────

test("KPI กรอกมือใช้ค่าที่กรอก และตัดสินผ่าน/ไม่ผ่านได้ตามปกติ", () => {
  const m4 = metric({
    key: "m4",
    targetValue: 100,
    numeratorKey: "handled",
    denominatorKey: "detected",
    inputs: [
      { key: "detected", label: "ตรวจพบ" },
      { key: "handled", label: "จัดการได้" },
    ],
  });
  const r = computePeriod({ metric: m4, period: PERIOD, stored: { detected: 1, handled: 1 }, now: th(2026, 10, 1) });
  assert.equal(r.value, 100);
  assert.equal(r.status, "pass");
});

test("กรอกค่าดิบไม่ครบ → unavailable พร้อมเหตุผล ไม่ใช่ปล่อยว่างเงียบ ๆ", () => {
  const r = computePeriod({ metric: metric(), period: PERIOD, stored: { ontime: 5 }, now: th(2026, 10, 1) });
  assert.equal(r.status, "unavailable");
  assert.match(r.reason ?? "", /ตัวหาร|ไม่ครบ/);
});

// ── สรุปทั้งปี ──────────────────────────────────────────────────────────────

test("สรุปทั้งปีคิดจากผลรวมค่าดิบ ไม่ใช่เฉลี่ยของเปอร์เซ็นต์รายเดือน", () => {
  const results = [
    { period: { year: 2026, month: 1 }, inputs: { ontime: 2, total: 2 }, value: 100, status: "pass" as const },
    { period: { year: 2026, month: 2 }, inputs: { ontime: 100, total: 200 }, value: 50, status: "fail" as const },
  ];
  const s = summarizeYear(metric(), results);
  assert.equal(s.inputs.total, 202);
  // เฉลี่ยของ % จะได้ 75% ซึ่งบิดเบือน — เดือนที่มีงาน 2 ชิ้นไม่ควรมีน้ำหนักเท่าเดือนที่มี 200 ชิ้น
  assert.equal(Math.round((s.value ?? 0) * 100) / 100, 50.5);
});

test("M3 สรุปทั้งปี = ผลรวมนาทีทั้งปี ÷ จำนวนเหตุทั้งปี ไม่ใช่เฉลี่ยของค่าเฉลี่ยรายเดือน · ค่ารายเดือนไม่เปลี่ยน", () => {
  const sep = computePeriod({
    metric: M3, period: PERIOD, stored: {}, now: th(2026, 10, 1, 9, 0),
    // ก.ย. มีเหตุเดียว 60 นาที
    auto: autoInput({ incidents: [{ category: "network", detectedAt: th(2026, 9, 5, 9, 0), actionStartedAt: th(2026, 9, 5, 10, 0) }] }),
  });
  const OCT = { from: th(2026, 10, 1, 0, 0), to: th(2026, 10, 31, 23, 59) };
  const oct = computePeriod({
    metric: M3, period: { year: 2026, month: 10 }, stored: {}, now: th(2026, 11, 1, 9, 0),
    // ต.ค. มี 3 เหตุ 10 นาทีทุกเหตุ
    auto: autoInput({
      range: OCT,
      incidents: [5, 6, 7].map((d) => ({ category: "server" as const, detectedAt: th(2026, 10, d, 9, 0), actionStartedAt: th(2026, 10, d, 9, 10) })),
    }),
  });
  assert.equal(sep.value, 60);
  assert.equal(oct.value, 10);
  assert.deepEqual(sep.meanParts, { sum: 60, count: 1 });
  // (60 + 30) ÷ 4 = 22.5 — เฉลี่ยของค่าเฉลี่ยรายเดือนจะได้ (60 + 10) ÷ 2 = 35 ซึ่งให้น้ำหนักเหตุเดียวเท่ากับ 3 เหตุ
  assert.equal(summarizeYear(M3, [sep, oct]).value, 22.5);
});

test("M3 สรุปทั้งปี: งวดที่ล็อกแล้วใช้ค่าที่ล็อก ถ่วงด้วยจำนวนเหตุจากข้อมูลสด · ไม่รู้จำนวน = ถอยกลับสูตรเดิม", () => {
  const OCT = { from: th(2026, 10, 1, 0, 0), to: th(2026, 10, 31, 23, 59) };
  const locked = computePeriod({
    metric: M3, period: { year: 2026, month: 10 }, stored: {}, now: th(2026, 11, 1, 9, 0),
    locked: { inputs: { network: 0, server: 2, cloud: 0 }, value: 40 },
    auto: autoInput({
      range: OCT,
      incidents: [5, 6].map((d) => ({ category: "server" as const, detectedAt: th(2026, 10, d, 9, 0), actionStartedAt: th(2026, 10, d, 9, 10) })),
    }),
  });
  assert.equal(locked.value, 40, "ค่าที่ล็อกไว้ต้องไม่เปลี่ยน");
  assert.deepEqual(locked.meanParts, { sum: 80, count: 2 });
  const sep = { period: PERIOD, inputs: { network: 1, server: 0, cloud: 0 }, value: 10, status: "pass" as const, meanParts: { sum: 10, count: 1 } };
  // (10 + 80) ÷ 3 = 30
  assert.equal(summarizeYear(M3, [sep, locked]).value, 30);
  // งวดที่ไม่มี meanParts (เช่น ล็อกไว้แต่ข้อมูลสดถูกลบ) → เฉลี่ยของค่ารายเดือนแบบเดิม
  const { meanParts: _drop, ...noParts } = locked;
  assert.equal(summarizeYear(M3, [sep, noParts]).value, 25);
  assert.equal(summarizeYear(M3, []).value, null);
});

// ── G1: design_ontime (ส่งงานกราฟิกตรงกำหนดที่ยืนยันไว้) ──────────────────────

const G1 = metric({
  key: "g1",
  autoSourceKey: "design_ontime",
  numeratorKey: "ontime",
  denominatorKey: "due_total",
  inputs: [
    { key: "ontime", label: "ส่งตรงกำหนด" },
    { key: "due_total", label: "งานที่ครบกำหนดในเดือนนี้" },
  ],
});

test("G1: งานที่ไม่เคยหยุดนาฬิกาเลย ส่งพอดี 17:00 ของวัน due → ต้องผ่าน (ไม่ใช่เกินไปวันถัดไป)", () => {
  const r = AUTO_CALCULATORS.design_ontime(
    autoInput({
      streamCodes: [],
      designRequests: [
        {
          createdAt: th(2026, 9, 1),
          requestedDueDate: th(2026, 9, 30),
          committedDueDate: th(2026, 9, 30),
          deliveredAt: th(2026, 9, 30, 17, 0), // ส่งพอดีเวลาเลิกงาน
          status: "delivered",
          pauses: [],
        },
      ],
    })
  );
  assert.equal(r.inputs.ontime, 1);
  assert.equal(r.inputs.due_total, 1);
});

test("G1: หยุดนาฬิกาค้างเกินเพดาน แล้วไม่เคยส่งงาน → ต้องตก ไม่ใช่หายไปจากตัวหาร", () => {
  const r = AUTO_CALCULATORS.design_ontime(
    autoInput({
      streamCodes: [],
      now: th(2026, 12, 1), // นานหลังกำหนดส่งมาก
      designPauseCapBusinessDays: 1, // เพดานแคบๆ กันเทสต์ยาวไป
      designRequests: [
        {
          createdAt: th(2026, 9, 1),
          requestedDueDate: th(2026, 9, 30),
          committedDueDate: th(2026, 9, 30),
          deliveredAt: null, // ยังไม่ส่งเลย
          status: "waiting_info",
          pauses: [{ startedAt: th(2026, 9, 10), endedAt: null }], // หยุดค้างไม่เคยต่อ
        },
      ],
    })
  );
  assert.equal(r.inputs.ontime, 0);
  assert.equal(r.inputs.due_total, 1); // ยังอยู่ในตัวหาร ไม่ใช่หายไปเงียบๆ
});

test("G1 records: เก็บรายการทั้งที่ส่งตรง/ส่งช้า/เกินกำหนด พร้อมลิงก์ไปหน้างาน", () => {
  const r = AUTO_CALCULATORS.design_ontime(
    autoInput({
      withRecords: true,
      streamCodes: [],
      now: th(2026, 12, 1),
      designRequests: [
        {
          id: 20, requestNo: "DG-0020",
          createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 30), committedDueDate: th(2026, 9, 30),
          deliveredAt: th(2026, 10, 5), status: "delivered", pauses: [], // ส่งช้า
        },
        {
          id: 21, requestNo: "DG-0021",
          createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 30), committedDueDate: th(2026, 9, 30),
          deliveredAt: null, status: "in_progress", pauses: [], // ยังไม่ส่ง เลยกำหนดแล้ว
        },
        {
          id: 22, requestNo: "DG-0022",
          createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 30), committedDueDate: th(2026, 9, 30),
          deliveredAt: th(2026, 9, 30, 17, 0), status: "delivered", pauses: [], // ส่งทัน
        },
      ],
    })
  );
  assert.equal(r.recordCount, 3);
  assert.equal(r.records?.length, 3);
  assert.deepEqual(r.records?.map((o) => o.id).sort(), [20, 21, 22]);
  assert.ok(r.records?.every((o) => o.href === `/design/${o.id}`));
  assert.equal(r.records?.find((o) => o.id === 20)?.outcome, "missed");
  assert.equal(r.records?.find((o) => o.id === 21)?.outcome, "missed");
  assert.equal(r.records?.find((o) => o.id === 22)?.outcome, "counted");
  assert.deepEqual(r.records?.find((o) => o.id === 22)?.countsToward.sort(), ["due_total", "ontime"]);
});

test("G1: ยังไม่ส่งงานและยังไม่เลยกำหนด → ตัดออกทั้งตัวเศษและตัวหาร แสดงเป็น extras", () => {
  const r = AUTO_CALCULATORS.design_ontime(
    autoInput({
      streamCodes: [],
      now: th(2026, 9, 15), // ก่อนกำหนดส่งมาก
      designRequests: [
        {
          createdAt: th(2026, 9, 1),
          requestedDueDate: th(2026, 9, 30),
          committedDueDate: th(2026, 9, 30),
          deliveredAt: null,
          status: "in_progress",
          pauses: [],
        },
      ],
    })
  );
  assert.equal(r.inputs.due_total, 0);
  const waitingExtra = r.extras?.find((x) => x.key === "waiting");
  assert.equal(waitingExtra?.value, 1);
});

test("G1: นับจำนวนครั้งที่หยุดนาฬิกา รายงาน (คอลัมน์) และรวมทั้งงวด (extras) — รวมงานที่ยังไม่ยืนยันวันส่ง", () => {
  const r = AUTO_CALCULATORS.design_ontime(
    autoInput({
      streamCodes: [],
      withRecords: true,
      designRequests: [
        {
          id: 1, createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 30), committedDueDate: th(2026, 9, 30),
          deliveredAt: th(2026, 9, 29), status: "delivered",
          pauses: [
            { startedAt: th(2026, 8, 28), endedAt: th(2026, 9, 2) }, // กดหยุดตั้งแต่เดือนก่อน ก็ยังเป็นของงานนี้
            { startedAt: th(2026, 9, 10), endedAt: th(2026, 9, 11) },
          ],
        },
        {
          id: 2, createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 20), committedDueDate: null,
          deliveredAt: null, status: "waiting_info",
          pauses: [{ startedAt: th(2026, 9, 5), endedAt: null }],
        },
        {
          id: 3, createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 25), committedDueDate: th(2026, 9, 25),
          deliveredAt: th(2026, 9, 24), status: "delivered", pauses: [],
        },
      ],
    })
  );
  const col = AUTO_SOURCES.find((s) => s.key === "design_ontime")!.recordColumns!.indexOf("หยุดนาฬิกา (ครั้ง)");
  assert.ok(col >= 0, "ต้องมีคอลัมน์ หยุดนาฬิกา (ครั้ง)");
  const countOf = (id: number) => r.records?.find((o) => o.id === id)?.cells[col];
  assert.equal(countOf(1), "2");
  assert.equal(countOf(2), "1");
  assert.equal(countOf(3), "0");
  assert.equal(r.extras?.find((x) => x.key === "pause_count")?.value, 3);
});

test("G1: งานที่ยังไม่ยืนยันวันส่ง ไม่เข้าตัวเศษ/ตัวหาร แต่นับใน unconfirmed ตามงวดของ requestedDueDate", () => {
  const r = AUTO_CALCULATORS.design_ontime(
    autoInput({
      streamCodes: [],
      designRequests: [
        {
          createdAt: th(2026, 9, 1),
          requestedDueDate: th(2026, 9, 20), // อยู่ในงวด ก.ย.
          committedDueDate: null, // ยังไม่รับงาน/ยังไม่ยืนยัน
          deliveredAt: null,
          status: "new",
          pauses: [],
        },
      ],
    })
  );
  assert.equal(r.inputs.due_total, 0);
  assert.equal(r.extras?.find((x) => x.key === "unconfirmed")?.value, 1);
});

test("G1: นับ date_negotiated เมื่อ committedDueDate ถูกเลื่อนช้ากว่า requestedDueDate", () => {
  const r = AUTO_CALCULATORS.design_ontime(
    autoInput({
      streamCodes: [],
      designRequests: [
        {
          createdAt: th(2026, 9, 1),
          requestedDueDate: th(2026, 9, 20),
          committedDueDate: th(2026, 9, 25), // เลื่อนช้ากว่าที่ขอ
          deliveredAt: th(2026, 9, 25, 17, 0),
          status: "delivered",
          pauses: [],
        },
        {
          createdAt: th(2026, 9, 1),
          requestedDueDate: th(2026, 9, 20),
          committedDueDate: th(2026, 9, 20), // ยืนยันตามที่ขอเป๊ะ ไม่นับ
          deliveredAt: th(2026, 9, 20, 17, 0),
          status: "delivered",
          pauses: [],
        },
      ],
    })
  );
  assert.equal(r.extras?.find((x) => x.key === "date_negotiated")?.value, 1);
});

test("G1: inputs เหลือแค่ 2 ช่องที่เข้าสูตรจริง (ontime/due_total) ไม่มี unconfirmed/paused_hours/date_negotiated อีก", () => {
  const r = AUTO_CALCULATORS.design_ontime(
    autoInput({
      streamCodes: [],
      designRequests: [
        {
          createdAt: th(2026, 9, 1),
          requestedDueDate: th(2026, 9, 20),
          committedDueDate: th(2026, 9, 20),
          deliveredAt: th(2026, 9, 20, 17, 0),
          status: "delivered",
          pauses: [],
        },
      ],
    })
  );
  assert.deepEqual(Object.keys(r.inputs).sort(), ["due_total", "ontime"]);
});

test("G1: ไม่มีงานเลยในงวด → null ทุกช่อง (empty ไม่ใช่ unavailable)", () => {
  const r = AUTO_CALCULATORS.design_ontime(autoInput({ streamCodes: [], designRequests: [] }));
  assert.equal(r.inputs.ontime, null);
  assert.equal(r.inputs.due_total, null);
});

test("G1: ผ่าน computePeriod เต็มเส้นทาง ได้ % และสถานะถูกต้อง", () => {
  const r = computePeriod({
    metric: G1,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
    auto: autoInput({
      streamCodes: [],
      designRequests: [
        { createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 10), committedDueDate: th(2026, 9, 10), deliveredAt: th(2026, 9, 10, 17, 0), status: "delivered", pauses: [] },
        { createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 15), committedDueDate: th(2026, 9, 15), deliveredAt: th(2026, 9, 16, 9, 0), status: "delivered", pauses: [] },
      ],
    }),
  });
  assert.equal(r.value, 50);
  assert.equal(r.status, "fail");
});

// ── G3: design_delivered_count (จำนวนชิ้นงานที่ส่งมอบ) ────────────────────────

test("G3: ไม่มีงานส่งมอบเลยในงวด → 0 จริง ไม่ใช่ null (ศูนย์มีความหมาย ต่างจากสูตรอื่น)", () => {
  const r = AUTO_CALCULATORS.design_delivered_count(autoInput({ streamCodes: [], designRequests: [] }));
  assert.equal(r.inputs.delivered, 0);
});

test("G3: นับเฉพาะงานที่ deliveredAt ตกในงวด", () => {
  const r = AUTO_CALCULATORS.design_delivered_count(
    autoInput({
      streamCodes: [],
      designRequests: [
        { createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 10), committedDueDate: th(2026, 9, 10), deliveredAt: th(2026, 9, 10, 17, 0), status: "delivered", pauses: [] },
        { createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 20), committedDueDate: th(2026, 9, 20), deliveredAt: th(2026, 9, 25, 9, 0), status: "delivered", pauses: [] },
        { createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 10), committedDueDate: th(2026, 9, 10), deliveredAt: th(2026, 8, 31, 17, 0), status: "delivered", pauses: [] }, // ส่งเดือนก่อน — ไม่นับ
        { createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 10), committedDueDate: th(2026, 9, 10), deliveredAt: null, status: "in_progress", pauses: [] }, // ยังไม่ส่ง — ไม่นับ
      ],
    })
  );
  assert.equal(r.inputs.delivered, 2);
});

test("isEffectiveIn: งวดรายปี (month=0) ต้องเทียบแค่ปี ไม่ใช่แค่เดือน (บั๊กจริงที่เจอกับ Y1)", () => {
  // Y1 จริง: effectiveFromYear=2026, effectiveFromMonth=9, effectiveTo ว่าง — ถ้าเทียบแบบเดือน
  // year*100+0 (งวดรายปี) จะ < year*100+9 (เกณฑ์เริ่ม) เสมอ กลายเป็น not_effective ตลอดกาล
  const y1Range = { effectiveFromYear: 2026, effectiveFromMonth: 9, effectiveToYear: null, effectiveToMonth: null };
  assert.equal(isEffectiveIn(y1Range, { year: 2026, month: 0 }), true);
  assert.equal(isEffectiveIn(y1Range, { year: 2025, month: 0 }), false);
  assert.equal(isEffectiveIn(y1Range, { year: 2027, month: 0 }), true);

  // ตัวชี้วัดรายปีที่ตัดออกทั้งปี (effectiveToYear < ปีที่เช็ค) ต้อง not_effective — งวดรายปี
  // เทียบได้แค่ระดับปี ไม่มีความละเอียดพอจะ "ตัดกลางปี" แบบตัวชี้วัดรายเดือน (เช่น M1)
  const stoppedRange = { effectiveFromYear: 2026, effectiveFromMonth: 9, effectiveToYear: 2025, effectiveToMonth: 12 };
  assert.equal(isEffectiveIn(stoppedRange, { year: 2026, month: 0 }), false);
});

// ── targetScope: "year" (เช่น legacy_improvement_project — เป้าบนกระดาษเป็นรายปี แต่บันทึกรายเดือน) ──

const YEARLY_TARGET_METRIC = metric({
  targetScope: "year",
  targetValue: 1,
  valueMode: "input",
  valueKey: "approved",
  inputs: [
    { key: "proposed", label: "นำเสนอ" },
    { key: "approved", label: "ผ่านอนุมัติ" },
  ],
});

test("targetScope=year: งวดรายเดือนที่มีค่า 0 ต้องได้ annual_target ไม่ใช่ fail แม้ targetValue ถูกตั้ง", () => {
  const r = computePeriod({
    metric: YEARLY_TARGET_METRIC,
    period: PERIOD,
    stored: { proposed: 0, approved: 0 },
    now: th(2026, 10, 1, 9, 0),
  });
  assert.equal(r.value, 0);
  assert.equal(r.status, "annual_target");
});

test("targetScope=year: งวดรายเดือนที่มีค่ามากกว่า 0 ก็ยังเป็น annual_target เหมือนกัน (ไม่ตัดสินทีละงวด)", () => {
  const r = computePeriod({
    metric: YEARLY_TARGET_METRIC,
    period: PERIOD,
    stored: { proposed: 3, approved: 3 },
    now: th(2026, 10, 1, 9, 0),
  });
  assert.equal(r.value, 3);
  assert.equal(r.status, "annual_target");
});

test("targetScope=year: งวดที่ยังไม่กรอกเลยยังคงเป็น empty ตามปกติ (ไม่ถูก override เป็น annual_target)", () => {
  const r = computePeriod({
    metric: YEARLY_TARGET_METRIC,
    period: PERIOD,
    stored: {},
    now: th(2026, 10, 1, 9, 0),
  });
  assert.equal(r.value, null);
  assert.equal(r.status, "empty");
});

test("judgeYearSummary: ตัดสินยอดรวมทั้งปีตรงตาม targetValue/direction — ผ่านเมื่อ >= เป้า", () => {
  assert.equal(judgeYearSummary(YEARLY_TARGET_METRIC, 8), "pass");
  assert.equal(judgeYearSummary(YEARLY_TARGET_METRIC, 1), "pass");
  assert.equal(judgeYearSummary(YEARLY_TARGET_METRIC, 0), "fail");
  assert.equal(judgeYearSummary(YEARLY_TARGET_METRIC, null), "empty");
});

test("targetScope=period (ค่า default) ต้องตัดสินผ่าน/ไม่ผ่านรายงวดเหมือนเดิมทุกประการ — กันไม่ให้ KPI อื่นเปลี่ยนพฤติกรรม", () => {
  const periodMetric = metric({ targetScope: "period", targetValue: 90 });
  const pass = computePeriod({
    metric: periodMetric,
    period: PERIOD,
    stored: { ontime: 9, total: 10 },
    now: th(2026, 10, 1, 9, 0),
  });
  assert.equal(pass.status, "pass");

  const fail = computePeriod({
    metric: periodMetric,
    period: PERIOD,
    stored: { ontime: 5, total: 10 },
    now: th(2026, 10, 1, 9, 0),
  });
  assert.equal(fail.status, "fail");

  // ไม่ระบุ targetScope เลย (undefined) ต้องพฤติกรรมเหมือน "period" เป๊ะ — fixture ของเทสต์อื่นทั้งไฟล์
  // ที่ไม่รู้จัก targetScope มาก่อนต้องไม่พังหรือเปลี่ยนพฤติกรรม
  const undefinedScope = computePeriod({
    metric: metric({ targetValue: 90 }),
    period: PERIOD,
    stored: { ontime: 9, total: 10 },
    now: th(2026, 10, 1, 9, 0),
  });
  assert.equal(undefinedScope.status, "pass");
});

// ── กระทบยอด: records ต้องตรงกับ inputs เสมอ ทุก source (drill-down "ดูรายการ") ────────────────

test("กระทบยอด: records.filter(countsToward.includes(k)).length === inputs[k] ทุก source ที่มี recordColumns", () => {
  const cases: { key: string; res: { inputs: Record<string, number | null>; records?: { countsToward: string[] }[] } }[] = [
    {
      key: "ticket_sla_closed",
      res: AUTO_CALCULATORS.ticket_sla_closed(
        autoInput({
          withRecords: true,
          tickets: [
            { id: 1, requestNo: "RQ-1", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 1, 10, 0) }, // counted
            { id: 2, requestNo: "RQ-2", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 5, 9, 0) }, // missed
            { id: 3, requestNo: "RQ-3", createdAt: th(2026, 9, 29, 9, 0), priority: "low", streamCode: "it_support", closedAt: null }, // waiting/excluded
          ],
        })
      ),
    },
    {
      key: "request_ack_sla",
      res: AUTO_CALCULATORS.request_ack_sla(
        autoInput({
          withRecords: true,
          streamCodes: ["his"],
          streamRespondMinutes: { his: { high: 30, medium: 120, low: 480 } },
          tickets: [
            { id: 10, requestNo: "HIS-1", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: th(2026, 9, 1, 9, 10), closedAt: null }, // counted
            { id: 11, requestNo: "HIS-2", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "his", respondedAt: th(2026, 9, 1, 10, 0), closedAt: null }, // missed
            { id: 12, requestNo: "HIS-3", createdAt: th(2026, 9, 29, 9, 0), priority: "low", streamCode: "his", respondedAt: null, closedAt: null }, // excluded
          ],
        })
      ),
    },
    {
      key: "incident_response_time",
      res: AUTO_CALCULATORS.incident_response_time(
        autoInput({
          withRecords: true,
          incidents: [
            { id: 1, category: "network", detectedAt: th(2026, 9, 5, 9, 0), actionStartedAt: th(2026, 9, 5, 9, 10) }, // counted network
            { id: 2, category: "cloud", detectedAt: th(2026, 9, 6, 9, 0), actionStartedAt: th(2026, 9, 6, 10, 0) }, // counted cloud
            { id: 3, category: "network", detectedAt: th(2026, 9, 7, 9, 0), actionStartedAt: null }, // excluded network
          ],
        })
      ),
    },
    {
      key: "design_ontime",
      res: AUTO_CALCULATORS.design_ontime(
        autoInput({
          withRecords: true,
          streamCodes: [],
          now: th(2026, 12, 1),
          designRequests: [
            { id: 20, requestNo: "DG-20", createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 30), committedDueDate: th(2026, 9, 30), deliveredAt: th(2026, 9, 30, 17, 0), status: "delivered", pauses: [] }, // ontime
            { id: 21, requestNo: "DG-21", createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 30), committedDueDate: th(2026, 9, 30), deliveredAt: th(2026, 10, 5), status: "delivered", pauses: [] }, // missed
            { id: 22, requestNo: "DG-22", createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 30), committedDueDate: null, deliveredAt: null, status: "in_progress", pauses: [] }, // unconfirmed
          ],
        })
      ),
    },
    {
      key: "design_delivered_count",
      res: AUTO_CALCULATORS.design_delivered_count(
        autoInput({
          withRecords: true,
          designRequests: [
            { id: 30, requestNo: "DG-30", createdAt: th(2026, 9, 1), requestedDueDate: th(2026, 9, 30), committedDueDate: th(2026, 9, 15), deliveredAt: th(2026, 9, 20), status: "delivered", pauses: [] },
          ],
        })
      ),
    },
    {
      key: "project_completed_count",
      res: AUTO_CALCULATORS.project_completed_count(
        autoInput({
          withRecords: true,
          range: { from: th(2026, 1, 1), to: th(2026, 12, 31, 23, 59) },
          itDepartmentIds: [50],
          projects: [
            { id: 1, name: "A", completedAt: th(2026, 3, 1), departmentId: 50, docStatus: "approved" },
            { id: 2, name: "B", completedAt: th(2026, 4, 1), departmentId: 50, docStatus: "draft" },
          ],
        })
      ),
    },
  ];

  const coveredKeys = cases.map((c) => c.key).sort();
  const expectedKeys = AUTO_SOURCES.filter((s) => s.key !== "onboarding_ontime").map((s) => s.key).sort();
  assert.deepEqual(coveredKeys, expectedKeys, "เพิ่ม auto source ใหม่ต้องเพิ่ม fixture ที่นี่ด้วย — เทสต์นี้ตั้งใจ exhaustive");

  const WHITELIST_NON_COUNT = new Set(["paused_hours"]);
  for (const { key, res } of cases) {
    const records = res.records ?? [];
    for (const [k, v] of Object.entries(res.inputs)) {
      if (WHITELIST_NON_COUNT.has(k) || v == null) continue;
      const counted = records.filter((r) => r.countsToward.includes(k)).length;
      assert.equal(counted, v, `${key}: records ที่ countsToward รวม "${k}" (${counted}) ต้องเท่ากับ inputs.${k} (${v})`);
    }
  }
});

test("จำนวนคอลัมน์: ทุก record.cells.length ต้องเท่ากับ recordColumns.length ของ source นั้น", () => {
  const r = AUTO_CALCULATORS.ticket_sla_closed(
    autoInput({
      withRecords: true,
      tickets: [{ id: 1, requestNo: "RQ-1", createdAt: th(2026, 9, 1, 9, 0), priority: "high", streamCode: "it_support", closedAt: th(2026, 9, 1, 10, 0) }],
    })
  );
  const source = AUTO_SOURCES.find((s) => s.key === "ticket_sla_closed")!;
  for (const rec of r.records ?? []) {
    assert.equal(rec.cells.length, source.recordColumns?.length, `record ${rec.id} มี cells ไม่ตรงกับ recordColumns ของ ${source.key}`);
  }
});

// ── วันลาของผู้ให้บริการ (เพิ่ม 2569-11-05) ─────────────────────────────────
// อังคาร 8 ก.ย. 2569 IT ลาทั้งวัน · SLA ปานกลาง 120 นาที (08:00–17:00 ไม่มีพัก)
test("M2 วันลา: ใบที่แจ้งวันลาเลื่อนเส้นตายไปวันทำงานถัดไป ยังนับในฐาน และมีป้ายในรายการ", () => {
  const bh = makeBusinessHours({ leaveDays: [{ streamCode: "it_support", date: "2026-09-08", part: "full" }] });
  const tickets = [
    // แจ้งอังคาร 10:00 (วันลา) ปิดพุธ 09:30 → เส้นตายพุธ 10:00 = ทัน (ถ้าไม่มีวันลาจะเกินตั้งแต่อังคาร 12:00)
    { id: 1, requestNo: "RQ-1", createdAt: th(2026, 9, 8, 10, 0), priority: "medium", streamCode: "it_support", closedAt: th(2026, 9, 9, 9, 30) },
    // ช่อง HIS แจ้งเวลาเดียวกัน ปิดเวลาเดียวกัน → วันลาของ IT ไม่มีผล = เกิน
    { id: 2, requestNo: "HIS-1", createdAt: th(2026, 9, 8, 10, 0), priority: "medium", streamCode: "his", closedAt: th(2026, 9, 9, 9, 30) },
  ];
  const sla = { slaMinutes: { high: 60, medium: 120, low: 240 } };
  const it = AUTO_CALCULATORS.ticket_sla_closed(autoInput({ ...sla, businessHours: bh, tickets, streamCodes: ["it_support"], withRecords: true }));
  assert.deepEqual(it.inputs, { ontime: 1, total: 1 });
  assert.match(it.records?.[0]?.outcomeLabel ?? "", /เลื่อนเพราะวันลา/);
  const his = AUTO_CALCULATORS.ticket_sla_closed(autoInput({ ...sla, businessHours: bh, tickets, streamCodes: ["his"], withRecords: true }));
  assert.deepEqual(his.inputs, { ontime: 0, total: 1 });
  assert.doesNotMatch(his.records?.[0]?.outcomeLabel ?? "", /วันลา/);
});
