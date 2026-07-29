import { test } from "node:test";
import assert from "node:assert/strict";
import { renderAgentScript, renderInstallBat, AGENT_SCRIPT_FILENAME } from "./agent-script-template";

const CONFIG = {
  serverUrl: "https://example.vercel.app",
  sharedSecret: "deadbeef0123456789",
  agentVersion: "1.0.0",
};

/**
 * ตัดคอมเมนต์ PowerShell ออก (block `<# #>` และบรรทัดที่ขึ้นต้นด้วย `#`)
 * เพื่อให้ assertion ตรวจ "โค้ดจริง" ไม่ใช่ข้อความอธิบาย — ไม่งั้นคอมเมนต์ที่เตือนว่า
 * "ห้ามใช้ X" จะถูกนับว่าเป็นการใช้ X เอง
 */
function stripPsComments(s: string): string {
  return s
    .replace(/<#[\s\S]*?#>/g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");
}

/** ตำแหน่งอักขระ non-ASCII ตัวแรก (คืน null ถ้าเป็น ASCII ล้วน) พร้อม context ไว้ debug */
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

// Regression: [TimeSpan]::MaxValue กลายเป็น "P99999999DT23H59M59S" ตอนแปลงเป็น Task XML
// ซึ่ง Task Scheduler ปฏิเสธ ("value which is incorrectly formatted or out of range") → ติดตั้งไม่ผ่าน
// วิธีที่ถูกคือ "ไม่ส่ง" -RepetitionDuration เลย จะได้ XML ที่ไม่มี <Duration> = ทำซ้ำไม่มีกำหนด
test("ps1 ต้องไม่ใช้ TimeSpan::MaxValue เป็น RepetitionDuration (Task Scheduler ไม่รับ)", () => {
  const code = stripPsComments(renderAgentScript(CONFIG));
  assert.ok(
    !code.includes("[TimeSpan]::MaxValue"),
    "ห้ามใช้ [TimeSpan]::MaxValue — Task Scheduler จะปฏิเสธค่า P99999999DT23H59M59S"
  );
  assert.ok(
    !code.includes("-RepetitionDuration"),
    "ห้ามส่ง -RepetitionDuration — ละไว้เพื่อให้ทำซ้ำแบบไม่มีกำหนด"
  );
  assert.ok(code.includes("-RepetitionInterval"), "ยังต้องมี -RepetitionInterval สำหรับ heartbeat");
});

test("ps1 สร้าง Scheduled Task ครบทั้ง heartbeat และ fullscan แบบ SYSTEM", () => {
  const script = renderAgentScript(CONFIG);
  assert.ok(script.includes('-TaskName "AgentComputers-Heartbeat"'));
  assert.ok(script.includes('-TaskName "AgentComputers-FullScan"'));
  // ต้องรันเป็น SYSTEM ไม่ต้องรอผู้ใช้ล็อกอิน
  assert.equal((script.match(/-User "SYSTEM"/g) ?? []).length, 2);
});

// Regression: PowerShell 5.1's ConvertTo-Json serializes [DateTime] as the legacy
// "/Date(epoch-ms)/" format (and for some WMI-sourced DateTime like QuickFixEngineering.InstalledOn,
// a nested {value, DateTime} object on top of that) -- neither parses with JS `new Date(...)` on the
// server, so biosDate/os.installedAt/lastPatchAt silently came back null. Every DateTime property
// read from CIM must go through Format-IsoDate before being placed into the payload.
test("ทุกค่าที่เป็น DateTime จาก CIM ต้องผ่าน Format-IsoDate ก่อนใส่ payload (กัน /Date(...)/ ที่ server parse ไม่ได้)", () => {
  const code = stripPsComments(renderAgentScript(CONFIG));
  assert.ok(code.includes("function Format-IsoDate"), "ต้องมีฟังก์ชัน Format-IsoDate นิยามอยู่");
  assert.ok(code.includes("biosDate = Format-IsoDate $bios.ReleaseDate"), "biosDate ต้องผ่าน Format-IsoDate");
  assert.ok(code.includes("installedAt = Format-IsoDate $os.InstallDate"), "os.installedAt ต้องผ่าน Format-IsoDate");
  assert.ok(code.includes("installedOn = Format-IsoDate $_.InstalledOn"), "patches[].installedOn ต้องผ่าน Format-IsoDate");
  assert.ok(code.includes("lastPatchAt  = if ($lastPatchRaw) { Format-IsoDate $lastPatchRaw.InstalledOn }"), "lastPatchAt ต้องผ่าน Format-IsoDate");
  // ห้ามมีการ assign ค่า [DateTime] ดิบๆ ลง payload โดยไม่ผ่าน Format-IsoDate
  assert.ok(!code.includes("biosDate = $bios.ReleaseDate"), "biosDate ต้องไม่ใช้ค่าดิบ");
  assert.ok(!code.includes("installedAt = $os.InstallDate"), "os.installedAt ต้องไม่ใช้ค่าดิบ");
});

test("install.bat self-elevate ผ่าน UAC แล้วรัน -Install", () => {
  const bat = renderInstallBat();
  assert.ok(bat.includes("-Verb RunAs"), "ต้องมี Start-Process -Verb RunAs สำหรับขอสิทธิ์ admin");
  assert.ok(bat.includes("-Install"), "ต้องเรียกสคริปต์ด้วย -Install");
  assert.ok(bat.includes("-ExecutionPolicy Bypass"), "ต้อง bypass execution policy เฉพาะ process นี้");
});
