import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clientInfoFromHeaders, clientInfoLabel, decodeClientInfo, encodeClientInfo, parseOfficeIps, parseUserAgent } from "./client-info.pure";

const UA = {
  androidChrome: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidLine: "Mozilla/5.0 (Linux; Android 13; SM-A536E Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36 Line/13.21.0/IAB",
  samsung: "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36",
  iphoneSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1",
  iphoneFb: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0]",
  ipadOld: "Mozilla/5.0 (iPad; CPU OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1",
  winEdge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  curl: "curl/8.4.0",
};

describe("parseUserAgent", () => {
  it("Android + Chrome / Samsung / ในแอป LINE", () => {
    assert.deepEqual(parseUserAgent(UA.androidChrome), { kind: "android", os: "Android", browser: "Chrome", inApp: null });
    assert.deepEqual(parseUserAgent(UA.samsung), { kind: "android", os: "Android", browser: "Samsung Internet", inApp: null });
    assert.deepEqual(parseUserAgent(UA.androidLine), { kind: "android", os: "Android", browser: null, inApp: "LINE" });
  });
  it("iPhone: Safari / Chrome บน iOS / ในแอป Facebook · iPad รุ่นเก่า", () => {
    assert.equal(parseUserAgent(UA.iphoneSafari).browser, "Safari");
    assert.equal(parseUserAgent(UA.iphoneSafari).kind, "ios");
    assert.equal(parseUserAgent(UA.iphoneChrome).browser, "Chrome");
    assert.equal(parseUserAgent(UA.iphoneFb).inApp, "Facebook");
    assert.equal(parseUserAgent(UA.ipadOld).kind, "ipad");
  });
  it("คอมพิวเตอร์: Edge บน Windows ไม่ใช่ Chrome · Mac Safari", () => {
    assert.deepEqual(parseUserAgent(UA.winEdge), { kind: "pc", os: "Windows", browser: "Edge", inApp: null });
    assert.deepEqual(parseUserAgent(UA.macSafari), { kind: "pc", os: "macOS", browser: "Safari", inApp: null });
  });
  it("ว่าง/บอท = ไม่ทราบ", () => {
    assert.equal(parseUserAgent(null).kind, "other");
    assert.deepEqual(parseUserAgent(UA.curl), { kind: "other", os: null, browser: "บอท/สคริปต์", inApp: null });
  });
});

describe("encode/decode", () => {
  it("ไป-กลับได้ และขึ้นต้นด้วยชนิด (ใช้กรอง startsWith)", () => {
    const h = new Map([["user-agent", UA.androidLine], ["x-vercel-ip-city", "Nonthaburi"], ["x-vercel-ip-country-region", "12"], ["x-vercel-ip-country", "TH"]]);
    const c = clientInfoFromHeaders({ get: (k) => h.get(k) ?? null });
    const raw = encodeClientInfo(c);
    assert.ok(raw.startsWith("android|"));
    assert.deepEqual(decodeClientInfo(raw), c);
    assert.equal(clientInfoLabel(c), "Android · ในแอป LINE · Nonthaburi");
  });
  it("ชื่อเมืองแบบ URL-encoded ถอดให้ · ตัด | ออก · ไม่เกิน 160", () => {
    const c = clientInfoFromHeaders({ get: (k) => ({ "user-agent": UA.winEdge, "x-vercel-ip-city": "Bang%20Kapi" } as Record<string, string>)[k] ?? null });
    assert.equal(c.city, "Bang Kapi");
    const long = encodeClientInfo({ ...c, city: "a|b".repeat(80) });
    assert.ok(long.length <= 160);
    assert.equal(long.split("|").length, 7);
    assert.equal(decodeClientInfo(null), null);
  });
  it("ป้ายคอมพิวเตอร์บอกระบบ · ต่างประเทศบอกประเทศเมื่อไม่มีเมือง", () => {
    assert.equal(clientInfoLabel({ kind: "pc", os: "Windows", browser: "Edge", inApp: null, city: null, region: null, country: "SG" }), "คอมพิวเตอร์ Windows · Edge · SG");
  });
});

describe("parseOfficeIps", () => {
  it("อ่าน JSON ที่ถูก · ทิ้งค่าที่เพี้ยน", () => {
    assert.deepEqual(parseOfficeIps('[{"ip":"1.2.3.4","label":"115"},{"ip":""},{"x":1}]'), [{ ip: "1.2.3.4", label: "115" }]);
    assert.deepEqual(parseOfficeIps("not json"), []);
    assert.deepEqual(parseOfficeIps(null), []);
  });
});
