import { test } from "node:test";
import assert from "node:assert/strict";
import { renderAgentScript, renderInstallBat, AGENT_SCRIPT_FILENAME } from "./agent-script-template";

const CONFIG = {
  serverUrl: "https://example.vercel.app",
  sharedSecret: "deadbeef0123456789",
  agentVersion: "1.0.0",
};

/** ตำแหน่งอักขระ non-ASCII ตัวแรก (คืน -1 ถ้าเป็น ASCII ล้วน) พร้อม context ไว้ debug */
function firstNonAscii(s: string): { index: number; char: string; context: string } | null {
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 127) {
      return { index: i, char: s[i], context: s.slice(Math.max(0, i - 40), i + 40) };
    }
  }
  return null;
}

// Regression: Windows PowerShell 5.1 อ่าน .ps1 ที่ไม่มี BOM เป็น ANSI codepage ไม่ใช่ UTF-8
// อักขระไทย/em-dash จึงกลายเป็น mojibake จน string terminator พัง → ParserError รันไม่ได้ทั้งไฟล์
test("ps1 ที่ generate ออกมาต้องเป็น ASCII ล้วน (กัน mojibake ใน Windows PowerShell 5.1)", () => {
  const found = firstNonAscii(renderAgentScript(CONFIG));
  assert.equal(found, null, found ? `เจอ non-ASCII "${found.char}" ที่ index ${found.index}: ...${found.context}...` : "");
});

// cmd.exe ใช้ OEM codepage (874/437) แสดงไทยไม่ได้ และใส่ BOM ไม่ได้ (บรรทัด @echo off จะเพี้ยน)
test("install.bat ที่ generate ออกมาต้องเป็น ASCII ล้วน (cmd.exe ใช้ OEM codepage)", () => {
  const found = firstNonAscii(renderInstallBat());
  assert.equal(found, null, found ? `เจอ non-ASCII "${found.char}" ที่ index ${found.index}: ...${found.context}...` : "");
});

test("ps1 ฝัง serverUrl/secret/version ที่ส่งเข้าไปจริง", () => {
  const script = renderAgentScript(CONFIG);
  assert.ok(script.includes(`$ServerUrl     = "${CONFIG.serverUrl}"`));
  assert.ok(script.includes(`$SharedSecret  = "${CONFIG.sharedSecret}"`));
  assert.ok(script.includes(`$AgentVersion  = "${CONFIG.agentVersion}"`));
});

test("install.bat เรียกไฟล์ .ps1 ชื่อเดียวกับที่ zip ใส่ให้ (กันชื่อไฟล์หลุด sync)", () => {
  assert.ok(renderInstallBat().includes(`"%~dp0${AGENT_SCRIPT_FILENAME}"`));
});

test("install.bat self-elevate ผ่าน UAC แล้วรัน -Install", () => {
  const bat = renderInstallBat();
  assert.ok(bat.includes("-Verb RunAs"), "ต้องมี Start-Process -Verb RunAs สำหรับขอสิทธิ์ admin");
  assert.ok(bat.includes("-Install"), "ต้องเรียกสคริปต์ด้วย -Install");
  assert.ok(bat.includes("-ExecutionPolicy Bypass"), "ต้อง bypass execution policy เฉพาะ process นี้");
});
