import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_AGENT_HEALTH_THRESHOLDS, formatMbAsGb, parseAgentHealthThresholds } from "./health-thresholds";

test("ไม่มีค่าตั้งไว้ → ค่าเริ่มต้น 70% / 8 GB", () => {
  assert.deepEqual(parseAgentHealthThresholds(null), DEFAULT_AGENT_HEALTH_THRESHOLDS);
  assert.deepEqual(parseAgentHealthThresholds(""), DEFAULT_AGENT_HEALTH_THRESHOLDS);
});

test("อ่านค่าที่ตั้งไว้ได้", () => {
  assert.deepEqual(parseAgentHealthThresholds(JSON.stringify({ batteryHealthMinPercent: 80, ramMinMb: 16384 })), {
    batteryHealthMinPercent: 80,
    ramMinMb: 16384,
  });
});

test("ค่าเสีย/นอกขอบเขต ตกกลับเป็นค่าเริ่มต้น *เฉพาะช่องนั้น* ไม่ทิ้งทั้งก้อน", () => {
  const r = parseAgentHealthThresholds(JSON.stringify({ batteryHealthMinPercent: 999, ramMinMb: 16384 }));
  assert.equal(r.batteryHealthMinPercent, DEFAULT_AGENT_HEALTH_THRESHOLDS.batteryHealthMinPercent);
  assert.equal(r.ramMinMb, 16384);
});

test("JSON พัง / ไม่ใช่ object → ค่าเริ่มต้น ไม่ throw (หน้าภาพรวมต้องไม่พังเพราะค่าตั้งค่าเสีย)", () => {
  assert.deepEqual(parseAgentHealthThresholds("{ไม่ใช่ json"), DEFAULT_AGENT_HEALTH_THRESHOLDS);
  assert.deepEqual(parseAgentHealthThresholds("42"), DEFAULT_AGENT_HEALTH_THRESHOLDS);
  assert.deepEqual(parseAgentHealthThresholds("null"), DEFAULT_AGENT_HEALTH_THRESHOLDS);
});

test("formatMbAsGb", () => {
  assert.equal(formatMbAsGb(8192), "8 GB");
  assert.equal(formatMbAsGb(4096), "4 GB");
  assert.equal(formatMbAsGb(1536), "1.5 GB");
});
