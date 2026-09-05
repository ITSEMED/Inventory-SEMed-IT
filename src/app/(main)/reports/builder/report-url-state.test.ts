import { test } from "node:test";
import assert from "node:assert/strict";
import {
  serializeBuilderState, parseBuilderState, builderStateSignature, DEFAULT_BUILDER_STATE,
  FONT_PT_MAX, FONT_PT_MIN,
  type BuilderUrlState,
} from "./report-url-state";

function toParams(patch: Record<string, string | null>): URLSearchParams {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(patch)) if (v != null) p.set(k, v);
  return p;
}

test("default state → no query params written", () => {
  const ser = serializeBuilderState(DEFAULT_BUILDER_STATE);
  assert.deepEqual(Object.values(ser).filter((v) => v !== null), []);
});

test("empty URL → parses back to the default state", () => {
  assert.deepEqual(parseBuilderState(new URLSearchParams()), DEFAULT_BUILDER_STATE);
});

test("round-trip: custom columns, filters, view, groupBy, agg, page", () => {
  const state: BuilderUrlState = {
    columns: ["assetId", "deviceName", "ram"],
    filters: [
      { field: "ram", operator: "lt", value: "9" },
      { field: "department", operator: "contains", value: "พยาบาล" },
    ],
    matchMode: "any",
    view: "summary",
    groupBy: "department",
    agg: "sumPrice",
    page: { size: "A5", orient: "portrait", fontPt: 11 },
  };
  const params = toParams(serializeBuilderState(state));
  assert.deepEqual(parseBuilderState(params), state);
});

test("signature is identical for equivalent state → prevents write/read loop", () => {
  const a: BuilderUrlState = { ...DEFAULT_BUILDER_STATE, view: "summary" };
  const b: BuilderUrlState = { ...DEFAULT_BUILDER_STATE, view: "summary" };
  assert.equal(builderStateSignature(a), builderStateSignature(b));
});

test("matchMode ignored (not written) when there's only one filter", () => {
  const state: BuilderUrlState = { ...DEFAULT_BUILDER_STATE, matchMode: "any", filters: [{ field: "status", operator: "eq", value: "spare" }] };
  const ser = serializeBuilderState(state);
  assert.equal(ser.am, null);
});

test("garbage query params fall back to defaults instead of throwing", () => {
  const params = toParams({ cols: "not-a-real-column,assetId", adv: "bogus:::%", gb: "nope", agg: "??", pg: "weird" });
  const parsed = parseBuilderState(params);
  assert.deepEqual(parsed.columns, ["assetId"]);
  assert.deepEqual(parsed.filters, []);
  assert.equal(parsed.groupBy, "category");
  assert.equal(parsed.agg, "count");
  assert.equal(parsed.page.size, "A4");
});

test("filter value containing ':' and '|' round-trips safely (percent-encoded)", () => {
  const state: BuilderUrlState = { ...DEFAULT_BUILDER_STATE, filters: [{ field: "deviceName", operator: "contains", value: "PC:01|02" }] };
  const params = toParams(serializeBuilderState(state));
  assert.deepEqual(parseBuilderState(params).filters, state.filters);
});

test("page fontPt นอกช่วงที่รองรับถูก clamp (ค่าคือขนาดตัวอักษรในตารางจริง ไม่ใช่ตัวคูณ)", () => {
  assert.equal(parseBuilderState(toParams({ pg: "A4:landscape:99" })).page.fontPt, FONT_PT_MAX);
  assert.equal(parseBuilderState(toParams({ pg: "A4:landscape:1" })).page.fontPt, FONT_PT_MIN);
});
