// Base64 constants for the icon and CPU-temperature DLL live in separate files (wayfinder
// ticket #4) so this file stays small for editor/type-checker speed — same content, just moved.
import { AGENT_ICON_BASE64 } from "./agent-icon.generated";
import { AGENT_LHM_DLL_BASE64 } from "./agent-lhm-dll.generated";
import { SCAN_PORTS, SCAN_SCHEDULE, SCAN_VLANS } from "@/lib/ip-scanner/vlans";
import { AGENT_HEARTBEAT_MINUTES } from "./thresholds.pure";
export type AgentScriptConfig = {
  serverUrl: string; // base URL, e.g. https://inventory.semed.internal
  sharedSecret: string;
  agentVersion: string;
};

/** เวอร์ชันปัจจุบันของ agent — ใช้ทั้งตอน generate สคริปต์ใหม่และตอนตอบ heartbeat/full-scan
 *  ว่ามีเวอร์ชันใหม่กว่าไหม (สำหรับ self-update และการ์ด "agent เวอร์ชันเก่า" บน dashboard) */
export const AGENT_CURRENT_VERSION = "1.11.0";

/** ชื่อไฟล์ .ps1 ที่ install.bat คาดว่าจะอยู่โฟลเดอร์เดียวกัน — ต้อง sync กับชื่อไฟล์ตอน zip */
export const AGENT_SCRIPT_FILENAME = "agent-computers-install.ps1";

// AGENT_ICON_BASE64 now lives in agent-icon.generated.ts (imported at the top of this file).
// AGENT_LHM_DLL_BASE64 now lives in agent-lhm-dll.generated.ts (imported at the top of this file).
/**
 * ⚠️ ข้อความที่ "ถูกเขียนลงไฟล์" ต้องเป็น ASCII ล้วนเท่านั้น (ห้ามภาษาไทย/em-dash/สัญลักษณ์พิเศษ)
 *
 * เหตุผล: Windows PowerShell 5.1 (powershell.exe ที่ติดมากับ Windows ทุกเครื่อง) อ่านไฟล์ .ps1
 * ที่ไม่มี BOM เป็น ANSI codepage ของเครื่อง ไม่ใช่ UTF-8 — ตัวอักษรไทยจะกลายเป็น mojibake
 * และทำให้ string terminator พัง → ParserError รันไม่ได้เลยทั้งไฟล์
 * ส่วน cmd.exe (.bat) ก็ใช้ OEM codepage (874/437) แสดงไทยไม่ได้ และใส่ BOM ไม่ได้ด้วย
 * (BOM จะทำให้บรรทัด @echo off เพี้ยน)
 *
 * คอมเมนต์ภาษาไทย "นอก" template literal (แบบที่คุณกำลังอ่านอยู่นี้) ปลอดภัย เพราะไม่ถูก emit ลงไฟล์
 */

/**
 * Launcher แบบดับเบิลคลิก — ผู้ใช้ทั่วไปดับเบิลคลิกไฟล์ .ps1 ตรงๆ ไม่ได้ (Windows เปิดด้วย Notepad
 * เป็นค่าเริ่มต้น) จึงห่อด้วย .bat ที่ self-elevate (ขอสิทธิ์ Administrator ผ่าน UAC) แล้วเรียก
 * agent-computers-install.ps1 -Install ให้อัตโนมัติ — สถาปัตยกรรม PowerShell + Scheduled Task
 * ยังเหมือนเดิมทุกอย่าง แค่ทำให้ "ดับเบิลคลิกแล้วติดตั้งเลย" ได้
 */
export function renderInstallBat(): string {
  return `@echo off
net session >nul 2>&1
if %errorLevel% == 0 (
  goto :run
) else (
  echo Requesting Administrator permission...
  powershell -NoProfile -Command "Start-Process '%~f0' -Verb RunAs"
  exit /b
)
:run
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0${AGENT_SCRIPT_FILENAME}" -Install
echo.
echo Press any key to close this window.
pause >nul
`;
}

/**
 * สร้างสคริปต์ PowerShell ของ Agent Computers แบบฝัง secret/URL ตอน generate
 * (ไม่ใช่ไฟล์ static) เพื่อไม่ให้ secret ค้างอยู่ใน path สาธารณะ
 * Plain string interpolation — ไม่ต้องใช้ templating library
 *
 * v1.1: เพิ่ม serial ทุกชิ้น (เครื่อง/mainboard/BIOS/disk/RAM), partition, CPU detail, GPU,
 * disk interface/firmware/SMART health, Windows Update (KB) history, Office license —
 * และแก้ query license เดิมที่ช้า (Filter ApplicationID แล้วกรองใน pipeline, 75 แถว ~14.5s)
 * เป็น WQL ที่กรองใน query เลย (~0.1-1s) ทั้ง Windows และ Office ใช้ query เดียวกัน
 */
export function renderAgentScript(config: AgentScriptConfig): string {
  const { serverUrl, sharedSecret, agentVersion } = config;
  // หน้าสแกน IP: วงที่ดูแล + พอร์ตที่ตรวจ มาจาก lib/ip-scanner/vlans.ts จุดเดียว (ส่งแค่ id/prefix/source ซึ่งเป็น ASCII —
  // ชื่อวงภาษาไทยห้ามลงไฟล์ .ps1 ดูคำเตือนด้านบน)
  const scanVlansJson = JSON.stringify(SCAN_VLANS.map((v) => ({ id: v.id, prefix: v.prefix, source: v.source })));
  // ตารางเวลาสแกนของงานตั้งเวลา — จาก SCAN_SCHEDULE จุดเดียว (หน้าเว็บใช้ค่าเดียวกันคิดว่าข้อมูลสดไหม)
  const scanDays = SCAN_SCHEDULE.days.map((d) => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d]).join(", ");
  const scanStart = `${String(SCAN_SCHEDULE.startHour).padStart(2, "0")}:00`;
  const scanSpanHours = SCAN_SCHEDULE.endHour - SCAN_SCHEDULE.startHour;

  return `#Requires -RunAsAdministrator
<#
  Agent Computers install/report script - SEMed IT
  Modes: -Mode heartbeat (default) | -Mode fullscan | -Mode ipscan | -Mode setup-fortigate | -Install | -Uninstall
  Install/Uninstall must run as Administrator (creates SYSTEM-level Scheduled Tasks +
  a Control Panel > Programs uninstall entry).
#>
param(
  [string]$Mode = "heartbeat",
  [string]$Trigger = "schedule",
  [switch]$Install,
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

$ServerUrl     = "${serverUrl}"
$SharedSecret  = "${sharedSecret}"
$AgentVersion  = "${agentVersion}"

$DataDir       = "C:\\ProgramData\\AgentComputers"
$DeviceIdFile  = Join-Path $DataDir "device-uid.txt"
$DeviceSecretFile = Join-Path $DataDir "device-secret.txt"
$LogFile       = Join-Path $DataDir "agent.log"
$VersionFile   = Join-Path $DataDir "version.txt"
$ScriptPath    = Join-Path $DataDir "${AGENT_SCRIPT_FILENAME}"
$UninstallKey  = "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SEMedAgentComputers"
# New file names (not logo.ico) since the Nexus X mark (2569-11-11): Windows caches shortcut icons
# by path, so rewriting logo.ico in place would keep showing the old mark until the cache is rebuilt.
$IconPngPath   = Join-Path $DataDir "logo-nexus.png"
$IconIcoPath   = Join-Path $DataDir "logo-nexus.ico"
# Icon mark (the website's Nexus X favicon), embedded so the installer is self-contained (no
# separate asset to fetch). Converted to a real .ico at install time via System.Drawing so
# no image tool is needed on the build side - just a base64 PNG.
$IconBase64 = "${AGENT_ICON_BASE64}"

# LibreHardwareMonitorLib.dll (CPU package temperature - see AGENT_LHM_DLL_BASE64 comment in the
# TS source for provenance/verification notes). Written to disk once, reused across fullscans.
$LhmDllPath   = Join-Path $DataDir "LibreHardwareMonitorLib.dll"
$LhmDllBase64 = "${AGENT_LHM_DLL_BASE64}"

# IP scanner (only used on the machine the website marks as the network scanner - see Invoke-IpScan)
$FortiCfgFile  = Join-Path $DataDir "fortigate.json"
$ScannerFlag   = Join-Path $DataDir "scanner.flag"
# Heartbeat interval (minutes) last applied to the AgentComputers-Heartbeat task - see Sync-HeartbeatInterval
$HeartbeatIntervalFile = Join-Path $DataDir "heartbeat-interval.txt"
# Networks this scanner covers, sent by the website in every heartbeat reply (scanNets) and saved here
# for the scheduled scan task (a separate process that never sees the heartbeat reply). The hospital
# scanner covers VLAN 1/20/100; a branch scanner covers its own branch LAN only. $ScanVlansJson below is
# the fallback for the very first scan before any heartbeat reply has been saved (hospital networks).
$ScanNetsFile  = Join-Path $DataDir "scan-nets.json"
$ScanVlansJson = '${scanVlansJson}'
# Service monitor targets (website page /network/monitor), sent in the heartbeat reply to the hospital
# scanner during monitoring hours and saved here for the separate -Mode monitor process.
$MonitorTargetsFile = Join-Path $DataDir "monitor-targets.json"
$ScanPorts     = @(${SCAN_PORTS.join(", ")})

# Renders $srcBitmap into one square PNG (with real alpha, high-quality resize) at each of $sizes,
# then hand-assembles a proper multi-resolution .ico: ICONDIR header + one ICONDIRENTRY per size +
# the raw PNG bytes back to back. Modern Windows (Vista+) accepts PNG-encoded entries directly
# inside an .ico container, which is what every real icon (favicons, app icons) actually ships as -
# this is what [Icon]::FromHandle($bmp.GetHicon()) never gave us (see AGENT_ICON_BASE64 comment).
function New-MultiResIcon([System.Drawing.Bitmap]$srcBitmap, [int[]]$sizes) {
  $pngBlocks = New-Object System.Collections.Generic.List[byte[]]
  foreach ($sz in $sizes) {
    $bmp = New-Object System.Drawing.Bitmap $sz, $sz, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($srcBitmap, 0, 0, $sz, $sz)
    $g.Dispose()
    $ms = New-Object IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $pngBlocks.Add($ms.ToArray())
    $ms.Dispose()
    $bmp.Dispose()
  }

  $out = New-Object IO.MemoryStream
  $bw = New-Object IO.BinaryWriter $out
  $bw.Write([UInt16]0)            # reserved
  $bw.Write([UInt16]1)            # type = icon
  $bw.Write([UInt16]$sizes.Count)
  $dataOffset = 6 + (16 * $sizes.Count)
  for ($i = 0; $i -lt $sizes.Count; $i++) {
    $sz = $sizes[$i]
    $dimByte = if ($sz -ge 256) { 0 } else { [byte]$sz }   # ICO format: 0 means 256
    $bw.Write([byte]$dimByte)     # width
    $bw.Write([byte]$dimByte)     # height
    $bw.Write([byte]0)            # color palette count (0 = no palette, true color)
    $bw.Write([byte]0)            # reserved
    $bw.Write([UInt16]1)          # color planes
    $bw.Write([UInt16]32)         # bits per pixel
    $bw.Write([UInt32]$pngBlocks[$i].Length)
    $bw.Write([UInt32]$dataOffset)
    $dataOffset += $pngBlocks[$i].Length
  }
  foreach ($block in $pngBlocks) { $bw.Write($block) }
  $bw.Flush()
  return $out.ToArray()
}

function Install-IconFile {
  try {
    if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
    $pngBytes = [Convert]::FromBase64String($IconBase64)
    [IO.File]::WriteAllBytes($IconPngPath, $pngBytes)
    Add-Type -AssemblyName System.Drawing
    $src = [System.Drawing.Bitmap]::FromFile($IconPngPath)
    $icoBytes = New-MultiResIcon -srcBitmap $src -sizes @(16, 32, 48, 256)
    $src.Dispose()
    [IO.File]::WriteAllBytes($IconIcoPath, $icoBytes)
    return $true
  } catch {
    Write-AgentLog "icon install failed: $($_.Exception.Message)"
    return $false
  }
}

function Write-AgentLog([string]$Message) {
  try {
    if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
    $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
    Add-Content -Path $LogFile -Value $line -ErrorAction SilentlyContinue
  } catch {}
}

# Human-readable version marker in the install folder - so IT staff can check which version is
# running just by opening C:\ProgramData\AgentComputers, without reading the .ps1 or the website.
# Written on every run (heartbeat/fullscan/install) so it always reflects whichever script version
# is currently executing, including right after a self-update.
function Write-VersionFile([string]$Action) {
  try {
    if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
    $lines = @(
      "Agent Computers version: $AgentVersion",
      "Last run: $(Get-Date -Format "yyyy-MM-dd HH:mm:ss") ($Action)"
    )
    Set-Content -Path $VersionFile -Value $lines
  } catch {}
}

function Get-DeviceUid {
  if (Test-Path $DeviceIdFile) {
    return (Get-Content $DeviceIdFile -Raw).Trim()
  }
  $uid = $null
  try {
    $product = Get-CimInstance Win32_ComputerSystemProduct -ErrorAction Stop
    if ($product.UUID -and $product.UUID -notmatch '^0+-0+') { $uid = $product.UUID }
  } catch {}
  if (-not $uid) { $uid = [guid]::NewGuid().ToString() }
  if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
  Set-Content -Path $DeviceIdFile -Value $uid -NoNewline
  return $uid
}

function Get-FirstIPv4 {
  # Prefer the adapter that actually owns the default route (0.0.0.0/0) - this is the interface the
  # machine really uses to reach the network/internet, and virtual switch adapters (Hyper-V
  # "vEthernet (Default Switch)", VMware, WSL NAT, ...) normally do not have a default route, only
  # the real uplink does. Filtering by adapter name/description is fragile (every vendor names its
  # virtual adapters differently) - the default route is a much more reliable signal.
  try {
    $route = Get-NetRoute -DestinationPrefix "0.0.0.0/0" -AddressFamily IPv4 -ErrorAction Stop |
      Sort-Object -Property RouteMetric | Select-Object -First 1
    if ($route) {
      $ip = Get-NetIPAddress -InterfaceIndex $route.InterfaceIndex -AddressFamily IPv4 -ErrorAction Stop |
        Where-Object { $_.IPAddress -notlike "127.*" } | Select-Object -First 1 -ExpandProperty IPAddress
      if ($ip) { return $ip }
    }
  } catch {}
  # Fallback (no default route found - unusual, e.g. isolated/offline network): old best-effort logic.
  try {
    $ip = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
      Where-Object { $_.IPAddress -notlike "127.*" -and $_.PrefixOrigin -ne "WellKnown" } |
      Select-Object -First 1 -ExpandProperty IPAddress
    if ($ip) { return $ip }
  } catch {}
  try {
    return ([System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
      Where-Object { $_.AddressFamily -eq "InterNetwork" } | Select-Object -First 1).IPAddress
  } catch { return $null }
}

# After auth succeeds via the shared secret, the server issues a per-device token back in the
# response (deviceSecret) - saved here and used instead of SharedSecret from then on. Server still
# accepts SharedSecret too (dual-support) in case this file is lost or the machine gets reset.
# The per-device token must not be readable by normal users (ProgramData is world-readable by default).
# Restrict the file to SYSTEM (S-1-5-18) and Administrators (S-1-5-32-544) only - SIDs, so it works on
# any Windows display language. Runs every time (cheap, idempotent) so machines that graduated before
# this version get fixed on their next scheduled run.
function Protect-DeviceSecretFile {
  try {
    if (Test-Path $DeviceSecretFile) {
      & icacls.exe $DeviceSecretFile /inheritance:r /grant:r "*S-1-5-18:F" "*S-1-5-32-544:F" | Out-Null
    }
  } catch {}
}

function Get-EffectiveSecret {
  if (Test-Path $DeviceSecretFile) {
    Protect-DeviceSecretFile
    $s = (Get-Content $DeviceSecretFile -Raw).Trim()
    if ($s) { return $s }
  }
  return $SharedSecret
}

function Save-DeviceSecret([string]$Secret) {
  if ([string]::IsNullOrWhiteSpace($Secret)) { return }
  Set-Content -Path $DeviceSecretFile -Value $Secret -NoNewline
  Protect-DeviceSecretFile
  Write-AgentLog "upgraded to per-device auth token"
}

# Fetches the latest script and overwrites the file the Scheduled Task points at - no need to
# stop/re-register the task since the arguments (-Mode heartbeat/fullscan) stay the same; the next
# scheduled run just loads the new code. Safe to overwrite the file that is currently running because
# PowerShell reads the whole script into memory before executing it.
function Invoke-SelfUpdate([string]$LatestVersion) {
  try {
    $secret = Get-EffectiveSecret
    $uid = Get-DeviceUid
    $uri = "$ServerUrl/api/agent/latest-script?deviceUid=$([uri]::EscapeDataString($uid))"
    $headers = @{ Authorization = "Bearer $secret" }
    $content = Invoke-RestMethod -Uri $uri -Method Get -Headers $headers
    if ($content) {
      Set-Content -Path $ScriptPath -Value $content -Encoding UTF8
      Write-AgentLog "self-update to $LatestVersion staged, takes effect next scheduled run"
    }
  } catch {
    Write-AgentLog "self-update failed: $($_.Exception.Message)"
  }
}

function Invoke-AgentPost([string]$Path, $Payload) {
  $uri = "$ServerUrl/api/agent/$Path"
  $json = $Payload | ConvertTo-Json -Depth 8
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  $secret = Get-EffectiveSecret
  $headers = @{ Authorization = "Bearer $secret" }
  $response = Invoke-RestMethod -Uri $uri -Method Post -Headers $headers -ContentType "application/json; charset=utf-8" -Body $bytes
  if ($response.issuedSecret) { Save-DeviceSecret $response.issuedSecret }
  if ($response.latestVersion -and $response.latestVersion -ne $AgentVersion) { Invoke-SelfUpdate $response.latestVersion }
  return $response
}

function Send-Heartbeat {
  # Live RAM/CPU usage - sent on every heartbeat (not full scan) because it changes
  # constantly, unlike static hardware specs.
  $ramUsedPercent = $null
  $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
  if ($os -and $os.TotalVisibleMemorySize -gt 0) {
    $ramUsedPercent = [math]::Round((($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / $os.TotalVisibleMemorySize) * 100)
  }
  $cpuUsedPercent = $null
  try {
    $cpuLoads = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -ExpandProperty LoadPercentage
    if ($cpuLoads) { $cpuUsedPercent = [math]::Round(($cpuLoads | Measure-Object -Average).Average) }
  } catch {}

  $payload = @{
    deviceUid      = Get-DeviceUid
    hostname       = $env:COMPUTERNAME
    ipAddress      = Get-FirstIPv4
    agentVersion   = $AgentVersion
    ramUsedPercent = $ramUsedPercent
    cpuUsedPercent = $cpuUsedPercent
  }
  $response = Invoke-AgentPost -Path "heartbeat" -Payload $payload
  Write-AgentLog "heartbeat sent"

  # Admin clicked "request full scan" on the device page - server flags it, we see it on our very
  # next heartbeat and run a full scan right away instead of waiting for the 3am schedule.
  if ($response.forceFullScan) {
    Write-AgentLog "full scan requested by admin - running now"
    Send-FullScan
  }

  try { Sync-ScannerTasks ([bool]$response.scanner) } catch { Write-AgentLog "Sync-ScannerTasks failed: $($_.Exception.Message)" }
  try { Sync-HeartbeatInterval $response.heartbeatMinutes } catch { Write-AgentLog "Sync-HeartbeatInterval failed: $($_.Exception.Message)" }
  if ($response.scanner -and $response.scanNets) {
    try { Save-ScanNets $response.scanNets } catch { Write-AgentLog "Save-ScanNets failed: $($_.Exception.Message)" }
  }
  # "Scan now" on the website - run in a separate hidden process so this heartbeat is not held up.
  if ($response.scanNow) {
    Write-AgentLog "ip scan requested from the website - starting"
    Start-Process -FilePath "powershell.exe" -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode ipscan -Trigger manual"
  }
  # Service monitor round (website page /network/monitor) - also in its own hidden process.
  if ($response.monitorTargets) {
    try {
      Set-Content -Path $MonitorTargetsFile -Value (ConvertTo-Json -InputObject @($response.monitorTargets) -Compress -Depth 3) -Encoding ASCII
      Start-Process -FilePath "powershell.exe" -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode monitor"
    } catch { Write-AgentLog "service monitor start failed: $($_.Exception.Message)" }
  }
}

# ---------------------------------------------------------------------------------------------
# IP scanner (website page /tools/ip-scanner). Runs ONLY on the one machine the website marks as
# the network scanner - the heartbeat reply says scanner=true, and Sync-ScannerTasks then registers
# the hourly scan task (Mon-Sat 08:00-18:00) plus a 5-minute heartbeat so "scan now" is picked up
# fast. Every other PC receives this code but never runs it.
# VLAN 1 (wired, same subnet as the scanner): ping sweep + ARP table + reverse DNS + TCP connect to a
# few well-known ports. VLAN 20/100 (not reachable from the scanner): read the FortiGate ARP table
# and DHCP leases through its REST API with a read-only token that lives ONLY in fortigate.json on
# this machine (created with -Mode setup-fortigate, ACL SYSTEM+Administrators, never sent anywhere).
# ---------------------------------------------------------------------------------------------
function Protect-LocalFile([string]$Path) {
  try {
    if (Test-Path $Path) {
      & icacls.exe $Path /inheritance:r /grant:r "*S-1-5-18:F" "*S-1-5-32-544:F" | Out-Null
    }
  } catch {}
}

# Compiled C# (not a PowerShell scriptblock) because TLS validation callbacks run on .NET threads
# where PowerShell scriptblocks fail in Windows PowerShell 5.1. The FortiGate uses a self-signed
# certificate, so instead of skipping validation we pin its exact SHA-1 thumbprint.
function Initialize-FortiClient {
  if ("SemedForti" -as [type]) { return }
  $src = @'
using System;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
public static class SemedForti {
  public static string Pinned;
  public static bool Validate(object s, X509Certificate c, X509Chain ch, SslPolicyErrors e) {
    return c != null && Pinned != null && string.Equals(c.GetCertHashString(), Pinned, StringComparison.OrdinalIgnoreCase);
  }
  public static bool AcceptAll(object s, X509Certificate c, X509Chain ch, SslPolicyErrors e) { return true; }
  public static string Get(string url, string token, int timeoutMs) {
    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
    req.Method = "GET";
    req.Timeout = timeoutMs;
    req.ReadWriteTimeout = timeoutMs;
    req.Headers.Add("Authorization", "Bearer " + token);
    req.ServerCertificateValidationCallback = Validate;
    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
    using (StreamReader sr = new StreamReader(resp.GetResponseStream())) { return sr.ReadToEnd(); }
  }
  public static string Thumbprint(string host, int port) {
    using (TcpClient tc = new TcpClient()) {
      tc.Connect(host, port);
      using (SslStream ss = new SslStream(tc.GetStream(), false, AcceptAll)) {
        // .NET 4.x defaults SslStream to old TLS versions that FortiOS refuses - ask for TLS 1.2 explicitly
        ss.AuthenticateAsClient(host, null, SslProtocols.Tls12, false);
        return new X509Certificate2(ss.RemoteCertificate).Thumbprint;
      }
    }
  }
}
'@
  Add-Type -TypeDefinition $src
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
}

function Get-FortiConfig {
  if (-not (Test-Path $FortiCfgFile)) { return $null }
  Protect-LocalFile $FortiCfgFile
  try { return (Get-Content $FortiCfgFile -Raw | ConvertFrom-Json) } catch { return $null }
}

# FortiOS changes REST paths between versions - try each candidate, keep the first that answers.
function Invoke-FortiGet($Cfg, [string[]]$Paths) {
  Initialize-FortiClient
  [SemedForti]::Pinned = $Cfg.thumbprint
  # A copied token often carries a trailing newline/space - an HTTP header cannot contain those
  $token = ([string]$Cfg.token) -replace "[\\x00-\\x20\\x7F]", ""
  $lastError = "no path"
  foreach ($p in $Paths) {
    try {
      $raw = [SemedForti]::Get(($Cfg.url + $p), $token, 15000)
      return ($raw | ConvertFrom-Json)
    } catch {
      $ex = $_.Exception
      while ($ex.InnerException) { $ex = $ex.InnerException }
      $lastError = "$p : $($ex.Message)"
    }
  }
  throw $lastError
}

# Flattens a FortiGate "results" payload into rows that have ip + mac (some versions nest leases
# under each interface, so look one level down as well).
function Get-FortiRows($Resp) {
  $rows = New-Object System.Collections.ArrayList
  if (-not $Resp) { return $rows }
  $items = $Resp.results
  if (-not $items) { $items = $Resp }
  foreach ($it in @($items)) {
    if ($it.ip -and $it.mac) { [void]$rows.Add($it); continue }
    foreach ($k in @("list", "leases", "entries")) {
      foreach ($sub in @($it.$k)) { if ($sub -and $sub.ip -and $sub.mac) { [void]$rows.Add($sub) } }
    }
  }
  return $rows
}

function Get-VlanOfIp([string]$Ip, $Vlans) {
  foreach ($v in $Vlans) { if ($Ip -like ($v.prefix + ".*")) { return $v } }
  return $null
}

# Returns @{ ok; error; byVlan = @{ vlanId = list of hosts }; names = @{ MAC = hostname } }.
# Presence comes from the ARP table only - DHCP leases outlive the device, so they only lend names.
function Get-FortiHosts($Vlans) {
  $out = @{ ok = $false; error = $null; byVlan = @{}; names = @{} }
  $cfg = Get-FortiConfig
  if (-not $cfg) { $out.error = "FortiGate not configured on the scanner (run -Mode setup-fortigate)"; return $out }
  try {
    $arp = Get-FortiRows (Invoke-FortiGet $cfg @("/api/v2/monitor/network/arp", "/api/v2/monitor/system/arp"))
    try {
      foreach ($l in (Get-FortiRows (Invoke-FortiGet $cfg @("/api/v2/monitor/system/dhcp")))) {
        if ($l.hostname) { $out.names[([string]$l.mac).ToUpper().Replace("-", ":")] = [string]$l.hostname }
      }
    } catch { Write-AgentLog "fortigate dhcp read failed: $($_.Exception.Message)" }
    foreach ($a in $arp) {
      $ip = [string]$a.ip
      $v = Get-VlanOfIp $ip $Vlans
      if (-not $v -or $v.source -ne "fortigate") { continue }
      $mac = ([string]$a.mac).ToUpper().Replace("-", ":")
      if (-not $out.byVlan.ContainsKey($v.id)) { $out.byVlan[$v.id] = New-Object System.Collections.ArrayList }
      $sources = @("fg_arp")
      $name = $out.names[$mac]
      if ($name) { $sources += "fg_dhcp" }
      [void]$out.byVlan[$v.id].Add(@{ ip = $ip; mac = $mac; hostname = $name; alive = $false; ports = @(); sources = $sources })
    }
    $out.ok = $true
  } catch {
    $msg = "$($_.Exception.Message)"
    if ($msg.Length -gt 250) { $msg = $msg.Substring(0, 250) }
    $out.error = $msg
  }
  return $out
}

function Get-LocalVlanHosts([string]$Prefix) {
  $selfIp = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -like ($Prefix + ".*") } | Select-Object -First 1
  if (-not $selfIp) { throw "scanner is not on $Prefix.0/24" }

  # 1) ping sweep, all 254 at once (async) - mainly to refresh the ARP cache; many Windows PCs drop ICMP
  $pings = New-Object System.Collections.ArrayList
  $tasks = New-Object System.Collections.ArrayList
  for ($i = 1; $i -le 254; $i++) {
    $p = New-Object System.Net.NetworkInformation.Ping
    [void]$pings.Add($p)
    [void]$tasks.Add($p.SendPingAsync(($Prefix + "." + $i), 800))
  }
  try { [void][System.Threading.Tasks.Task]::WaitAll([System.Threading.Tasks.Task[]]$tasks.ToArray(), 8000) } catch {}
  $alive = @{}
  for ($i = 0; $i -lt $tasks.Count; $i++) {
    $tk = $tasks[$i]
    if ($tk.Status -eq "RanToCompletion" -and $tk.Result.Status -eq "Success") { $alive[($Prefix + "." + ($i + 1))] = $true }
    $pings[$i].Dispose()
  }

  # 2) ARP table = who is really there (answers ARP even with ICMP blocked)
  $list = New-Object System.Collections.ArrayList
  $seen = @{}
  $nbrs = Get-NetNeighbor -AddressFamily IPv4 -InterfaceIndex $selfIp.InterfaceIndex -ErrorAction SilentlyContinue | Where-Object {
    $_.IPAddress -like ($Prefix + ".*") -and $_.State -notin @("Incomplete", "Unreachable", "Permanent") -and $_.LinkLayerAddress -and
    $_.LinkLayerAddress -ne "00-00-00-00-00-00" -and $_.LinkLayerAddress -ne "FF-FF-FF-FF-FF-FF"
  }
  foreach ($n in $nbrs) {
    if ($seen.ContainsKey($n.IPAddress)) { continue }
    $seen[$n.IPAddress] = $true
    $isAlive = $alive.ContainsKey($n.IPAddress)
    $sources = @("arp")
    if ($isAlive) { $sources += "ping" }
    [void]$list.Add(@{ ip = $n.IPAddress; mac = $n.LinkLayerAddress.Replace("-", ":"); hostname = $null; alive = $isAlive; ports = (New-Object System.Collections.ArrayList); sources = $sources })
  }
  # The scanner never appears in its own ARP table
  $selfMac = (Get-NetAdapter -InterfaceIndex $selfIp.InterfaceIndex -ErrorAction SilentlyContinue).MacAddress
  if ($selfMac -and -not $seen.ContainsKey($selfIp.IPAddress)) {
    [void]$list.Add(@{ ip = $selfIp.IPAddress; mac = $selfMac.Replace("-", ":"); hostname = $env:COMPUTERNAME; alive = $true; ports = (New-Object System.Collections.ArrayList); sources = @("self") })
  }

  # 3) reverse DNS, all at once, 5 s cap - a missing name is fine (FortiGate DHCP may fill it in)
  $dns = @{}
  foreach ($h in $list) { if (-not $h.hostname) { try { $dns[$h.ip] = [System.Net.Dns]::GetHostEntryAsync($h.ip) } catch {} } }
  if ($dns.Count) { try { [void][System.Threading.Tasks.Task]::WaitAll([System.Threading.Tasks.Task[]]@($dns.Values), 5000) } catch {} }
  foreach ($h in $list) {
    $tk = $dns[$h.ip]
    if ($tk -and $tk.Status -eq "RanToCompletion") {
      $name = [string]$tk.Result.HostName
      if ($name -and $name -ne $h.ip) { $h.hostname = $name.Split(".")[0] }
    }
  }

  # 4) TCP connect to the agreed ports, 200 sockets per batch, 600 ms per batch
  $pairs = New-Object System.Collections.ArrayList
  foreach ($h in $list) { foreach ($port in $ScanPorts) { [void]$pairs.Add(@{ h = $h; port = $port }) } }
  for ($b = 0; $b -lt $pairs.Count; $b += 200) {
    $batch = New-Object System.Collections.ArrayList
    $last = [Math]::Min($b + 199, $pairs.Count - 1)
    foreach ($pr in $pairs[$b..$last]) {
      $c = New-Object System.Net.Sockets.TcpClient
      try { $ar = $c.BeginConnect($pr.h.ip, $pr.port, $null, $null); [void]$batch.Add(@{ pr = $pr; c = $c; ar = $ar }) } catch { $c.Close() }
    }
    $deadline = (Get-Date).AddMilliseconds(600)
    foreach ($x in $batch) {
      $left = [int]([Math]::Max(0, ($deadline - (Get-Date)).TotalMilliseconds))
      [void]$x.ar.AsyncWaitHandle.WaitOne($left)
      if ($x.c.Connected) { [void]$x.pr.h.ports.Add([int]$x.pr.port) }
      $x.c.Close()
    }
  }
  return $list
}

# Saves the website's network list for this scanner (only rewrites the file when it changed).
function Save-ScanNets($Nets) {
  $json = ConvertTo-Json -InputObject @($Nets) -Compress -Depth 3
  $old = $null
  if (Test-Path $ScanNetsFile) { $old = Get-Content -Path $ScanNetsFile -Raw -ErrorAction SilentlyContinue }
  if ($old -and $old.Trim() -eq $json) { return }
  Set-Content -Path $ScanNetsFile -Value $json -Encoding ASCII
  Write-AgentLog "scan networks updated: $json"
}

# Networks to scan: the saved website list if present, else the built-in hospital list.
function Get-ScanNets {
  if (Test-Path $ScanNetsFile) {
    try {
      $nets = @(Get-Content -Path $ScanNetsFile -Raw | ConvertFrom-Json)
      if ($nets.Count -gt 0) { return $nets }
    } catch { Write-AgentLog "scan-nets.json unreadable - using built-in list" }
  }
  return @($ScanVlansJson | ConvertFrom-Json)
}

function Invoke-IpScan([string]$Trigger) {
  # The scheduled scan runs as SYSTEM; a mutex SYSTEM created cannot be opened by an Administrator's
  # process (Access denied) - that also means a scan is running right now, so skip quietly.
  try { $mutex = New-Object System.Threading.Mutex($false, "Global\\SEMedIpScan") }
  catch { Write-AgentLog "ip scan already running (held by another account) - skipped"; return }
  # A previous scan process that was killed leaves the mutex "abandoned" - WaitOne then throws, but we do own it.
  $owned = $false
  try { $owned = $mutex.WaitOne(0) } catch {
    # PowerShell wraps .NET method exceptions (MethodInvocationException) - check the inner one
    $ex = $_.Exception
    if ($ex -is [System.Threading.AbandonedMutexException] -or $ex.InnerException -is [System.Threading.AbandonedMutexException]) { $owned = $true } else { throw }
  }
  if (-not $owned) { Write-AgentLog "ip scan already running - skipped"; $mutex.Dispose(); return }
  try {
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    $vlans = Get-ScanNets
    $results = New-Object System.Collections.ArrayList
    # Branch scanners have no FortiGate networks - do not ask a FortiGate that is not configured there
    $forti = @{ ok = $false; error = "no FortiGate network"; byVlan = @{}; names = @{} }
    if (@($vlans | Where-Object { $_.source -eq "fortigate" }).Count -gt 0) { $forti = Get-FortiHosts $vlans }
    $tForti = $watch.Elapsed.TotalSeconds
    $tLocal = 0
    foreach ($v in $vlans) {
      if ($v.source -eq "local") {
        try {
          $t0 = $watch.Elapsed.TotalSeconds
          $hosts = Get-LocalVlanHosts $v.prefix
          $tLocal = $watch.Elapsed.TotalSeconds - $t0
          foreach ($h in $hosts) {
            if (-not $h.hostname) { $h.hostname = $forti.names[$h.mac] }
            $h.ports = @($h.ports | Sort-Object)
          }
          [void]$results.Add(@{ vlan = $v.id; ok = $true; hosts = @($hosts) })
        } catch {
          [void]$results.Add(@{ vlan = $v.id; ok = $false; error = "$($_.Exception.Message)" })
        }
      } elseif ($forti.ok) {
        $hosts = $forti.byVlan[$v.id]
        if (-not $hosts) { $hosts = @() }
        [void]$results.Add(@{ vlan = $v.id; ok = $true; hosts = @($hosts) })
      } else {
        [void]$results.Add(@{ vlan = $v.id; ok = $false; error = $forti.error })
      }
    }
    $payload = @{
      deviceUid    = Get-DeviceUid
      hostname     = $env:COMPUTERNAME
      agentVersion = $AgentVersion
      trigger      = $Trigger
      durationMs   = [int]$watch.ElapsedMilliseconds
      vlans        = @($results)
    }
    $tPost = $watch.Elapsed.TotalSeconds
    $null = Invoke-AgentPost -Path "ip-scan" -Payload $payload
    Write-AgentLog ("ip scan sent ({0}, {1:N0}s: fortigate {2:N1}s, local {3:N1}s, upload {4:N1}s)" -f $Trigger, $watch.Elapsed.TotalSeconds, $tForti, $tLocal, ($watch.Elapsed.TotalSeconds - $tPost))
  } finally {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
  }
}

# Applies the heartbeat interval the website sends (heartbeat reply "heartbeatMinutes") to the
# AgentComputers-Heartbeat task. Install-Agent sets it once, and self-update only replaces the .ps1, so an
# installed PC would keep the old interval forever without this. A small file remembers the applied value,
# so a normal heartbeat costs one file read - Task Scheduler is only touched when the value changes.
function Sync-HeartbeatInterval($Minutes) {
  if (-not $Minutes) { return }
  $want = [int]$Minutes
  if ($want -lt 5 -or $want -gt 240) { return }
  if ((Test-Path $HeartbeatIntervalFile) -and ((Get-Content -Path $HeartbeatIntervalFile -Raw).Trim() -eq "$want")) { return }
  $task = Get-ScheduledTask -TaskName "AgentComputers-Heartbeat" -ErrorAction SilentlyContinue
  if (-not $task) { return }
  $iso = "PT$($want)M"
  if ($task.Triggers[0].Repetition.Interval -ne $iso) {
    $task.Triggers[0].Repetition.Interval = $iso
    Set-ScheduledTask -InputObject $task | Out-Null
    Write-AgentLog "heartbeat interval changed to $want minutes"
  }
  Set-Content -Path $HeartbeatIntervalFile -Value "$want" -Encoding ASCII
}

# Registers/removes the scanner-only tasks according to the website (heartbeat reply "scanner").
# Self-update only replaces the .ps1, so tasks have to be managed from here, not from Install-Agent.
function Sync-ScannerTasks([bool]$IsScanner) {
  # Non-scanner PCs (all but one) stop here with a single file check - no Task Scheduler queries.
  if (-not $IsScanner -and -not (Test-Path $ScannerFlag)) { return }
  $scanTask = Get-ScheduledTask -TaskName "AgentComputers-IpScan" -ErrorAction SilentlyContinue
  $pollTask = Get-ScheduledTask -TaskName "AgentComputers-IpScanPoll" -ErrorAction SilentlyContinue
  if (-not $IsScanner) {
    if ($scanTask -or $pollTask) {
      Unregister-ScheduledTask -TaskName "AgentComputers-IpScan" -Confirm:$false -ErrorAction SilentlyContinue
      Unregister-ScheduledTask -TaskName "AgentComputers-IpScanPoll" -Confirm:$false -ErrorAction SilentlyContinue
      Write-AgentLog "no longer the network scanner - scan tasks removed"
    }
    Remove-Item -Path $ScannerFlag -Force -ErrorAction SilentlyContinue
    Remove-Item -Path $ScanNetsFile -Force -ErrorAction SilentlyContinue
    return
  }
  if (-not $scanTask) {
    $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek ${scanDays} -At "${scanStart}"
    # Repeat every ${SCAN_SCHEDULE.everyHours} h for ${scanSpanHours} h = ${scanStart} .. ${SCAN_SCHEDULE.endHour}:00. Never TimeSpan::MaxValue (see Install-Agent).
    $trigger.Repetition = (New-ScheduledTaskTrigger -Once -At "${scanStart}" -RepetitionInterval (New-TimeSpan -Hours ${SCAN_SCHEDULE.everyHours}) -RepetitionDuration (New-TimeSpan -Hours ${scanSpanHours})).Repetition
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
    $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode ipscan"
    Register-ScheduledTask -TaskName "AgentComputers-IpScan" -Action $action -Trigger $trigger -Settings $settings -User "SYSTEM" -RunLevel Highest -Force | Out-Null
    Write-AgentLog "network scanner - registered hourly scan task"
  }
  if (-not $pollTask) {
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
    $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode heartbeat"
    Register-ScheduledTask -TaskName "AgentComputers-IpScanPoll" -Action $action -Trigger $trigger -Settings $settings -User "SYSTEM" -RunLevel Highest -Force | Out-Null
    Write-AgentLog "network scanner - registered 5-minute poll task"
  }
  if (-not (Test-Path $ScannerFlag)) { Set-Content -Path $ScannerFlag -Value "network scanner (managed by the website)" }
}

# ---------------------------------------------------------------------------------------------
# Service monitor (website page /network/monitor). Runs ONLY on the hospital network scanner: the
# heartbeat reply carries monitorTargets (during monitoring hours only), Send-Heartbeat saves them
# and starts this in a separate hidden process so the heartbeat is never held up by a slow site.
# Each target: http = GET the URL, 200-399 within the timeout is up (certificate validated normally,
# so an untrusted or expired certificate counts as down); https also reads the certificate dates
# with its own TLS handshake. tcp = host:port accepts a connection.
function Get-ShortError($Err) {
  $ex = $Err.Exception
  while ($ex.InnerException) { $ex = $ex.InnerException }
  $msg = "$($ex.Message)" -replace "[^\\x20-\\x7e]", " "
  if ($msg.Length -gt 280) { $msg = $msg.Substring(0, 280) }
  return $msg.Trim()
}

function Get-TlsCertInfo([string]$Url, [int]$TimeoutMs) {
  $u = [Uri]$Url
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $ar = $client.BeginConnect($u.DnsSafeHost, $u.Port, $null, $null)
    if (-not $ar.AsyncWaitHandle.WaitOne($TimeoutMs)) { return $null }
    $client.EndConnect($ar)
    $box = @{ errors = "None" }
    $cb = { param($s, $c, $ch, $e) $box.errors = [string]$e; return $true }.GetNewClosure()
    $ssl = New-Object System.Net.Security.SslStream($client.GetStream(), $false, ([System.Net.Security.RemoteCertificateValidationCallback]$cb))
    try {
      $ssl.ReadTimeout = $TimeoutMs
      $ssl.WriteTimeout = $TimeoutMs
      $ssl.AuthenticateAsClient($u.DnsSafeHost)
      $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($ssl.RemoteCertificate)
      $simple = [System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName
      return @{
        notBefore = $cert.NotBefore.ToUniversalTime().ToString("o")
        notAfter  = $cert.NotAfter.ToUniversalTime().ToString("o")
        issuer    = ($cert.GetNameInfo($simple, $true) -replace "[^\\x20-\\x7e]", "?")
        subject   = ($cert.GetNameInfo($simple, $false) -replace "[^\\x20-\\x7e]", "?")
        errors    = $box.errors
      }
    } finally { $ssl.Dispose() }
  } catch {
    return $null
  } finally {
    $client.Close()
  }
}

function Test-MonitorTarget($T) {
  $timeout = [int]$T.timeoutMs
  if ($timeout -le 0) { $timeout = 10000 }
  $r = @{ id = [int]$T.id; ok = $false; ms = $null; status = $null; error = $null }
  $watch = [System.Diagnostics.Stopwatch]::StartNew()
  try {
    if ($T.type -eq "tcp") {
      $i = $T.target.LastIndexOf(":")
      $hostName = $T.target.Substring(0, $i)
      $port = [int]$T.target.Substring($i + 1)
      $client = New-Object System.Net.Sockets.TcpClient
      try {
        $ar = $client.BeginConnect($hostName, $port, $null, $null)
        if (-not $ar.AsyncWaitHandle.WaitOne($timeout)) { throw "no answer within $([int]($timeout / 1000)) seconds" }
        $client.EndConnect($ar)
        $r.ok = $true
      } finally { $client.Close() }
    } else {
      $req = [System.Net.HttpWebRequest]::Create($T.target)
      $req.Method = "GET"
      $req.Timeout = $timeout
      $req.ReadWriteTimeout = $timeout
      $req.AllowAutoRedirect = $true
      $req.MaximumAutomaticRedirections = 5
      $req.UserAgent = "NexusServiceMonitor/1.0"
      $resp = $null
      try { $resp = $req.GetResponse() } catch {
        $ex = $_.Exception
        while ($ex.InnerException -and -not ($ex -is [System.Net.WebException])) { $ex = $ex.InnerException }
        if ($ex -is [System.Net.WebException] -and $ex.Response) { $resp = $ex.Response } else { throw }
      }
      try {
        $code = [int]$resp.StatusCode
        $r.status = $code
        $r.ok = ($code -ge 200 -and $code -lt 400)
        if (-not $r.ok) { $r.error = "HTTP $code" }
      } finally { $resp.Close() }
    }
  } catch {
    $r.error = Get-ShortError $_
  }
  $r.ms = [int]$watch.ElapsedMilliseconds
  if ($T.type -eq "http" -and $T.target -like "https://*") {
    $info = Get-TlsCertInfo $T.target $timeout
    if ($info) { $r.ssl = $info }
  }
  return $r
}

function Invoke-ServiceMonitor {
  if (-not (Test-Path $MonitorTargetsFile)) { return }
  try { $mutex = New-Object System.Threading.Mutex($false, "Global\\SEMedServiceMonitor") }
  catch { Write-AgentLog "service monitor already running (held by another account) - skipped"; return }
  $owned = $false
  try { $owned = $mutex.WaitOne(0) } catch {
    $ex = $_.Exception
    if ($ex -is [System.Threading.AbandonedMutexException] -or $ex.InnerException -is [System.Threading.AbandonedMutexException]) { $owned = $true } else { throw }
  }
  if (-not $owned) { Write-AgentLog "service monitor already running - skipped"; $mutex.Dispose(); return }
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    # Not @(Get-Content | ConvertFrom-Json): PowerShell 5.1 emits a JSON array as ONE pipeline object, so
    # @() would wrap it into a nested array and every target becomes the whole list.
    $targets = ConvertFrom-Json (Get-Content -Path $MonitorTargetsFile -Raw)
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    $results = New-Object System.Collections.ArrayList
    foreach ($t in @($targets)) { [void]$results.Add((Test-MonitorTarget $t)) }
    $payload = @{ deviceUid = Get-DeviceUid; agentVersion = $AgentVersion; results = @($results) }
    $null = Invoke-AgentPost -Path "monitor" -Payload $payload
    $down = @($results | Where-Object { -not $_.ok }).Count
    Write-AgentLog ("service monitor sent ({0} targets, {1} failing, {2:N1}s)" -f $results.Count, $down, $watch.Elapsed.TotalSeconds)
  } finally {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
  }
}

# One-time interactive setup on the scanner machine (Administrator PowerShell):
#   powershell -ExecutionPolicy Bypass -File C:\\ProgramData\\AgentComputers\\agent-computers-install.ps1 -Mode setup-fortigate
function Set-FortiConfig {
  Write-Host "Step 1 of 2: FortiGate address. Just press Enter for the default. Do NOT paste the token here."
  while ($true) {
    $url = (Read-Host "FortiGate address [https://192.168.1.1:10443]").Trim()
    if (-not $url) { $url = "https://192.168.1.1:10443" }
    # "192.168.1.1:10443" without a scheme is fine - https is assumed
    if ($url -notmatch "^[a-zA-Z]+://") { $url = "https://" + $url }
    $url = $url.TrimEnd("/")
    # The token is a Bearer header - over plain http it would cross the LAN readable by anyone.
    if ($url -notlike "https://*") { Write-Host "Only https:// is allowed. Try again."; continue }
    $hostPart = ""
    try { $hostPart = ([Uri]$url).Host } catch {}
    if ($hostPart -notmatch "^[0-9.]+$" -and $hostPart -notmatch "\\.") {
      Write-Host "That does not look like an address (did you paste the token here?). The token goes in step 2. Try again."
      continue
    }
    break
  }
  # Ctrl+V does NOT paste into a hidden Read-Host - it inserts a literal ^V control character. So the easy
  # path is: copy the token, press Enter on an empty prompt, and the token is read from the clipboard.
  Write-Host "Step 2 of 2: copy the REST API token to the clipboard, then just press Enter here."
  Write-Host "            (or type it - nothing is shown while typing. Ctrl+V does not work in this prompt)"
  $secure = Read-Host "REST API token" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
  $token = ([string]$token) -replace "[\\x00-\\x20\\x7F]", ""
  $fromClipboard = $false
  if (-not $token) {
    try { $token = ([string](Get-Clipboard -Raw)) -replace "[\\x00-\\x20\\x7F]", ""; $fromClipboard = $true } catch {}
  }
  # FortiGate REST API tokens are ~30 letters/digits - anything much shorter is a paste that did not happen
  if ($token.Length -lt 20 -or $token -notmatch "^[A-Za-z0-9]+$") {
    Write-Host "That does not look like a FortiGate API token (expected about 30 letters and digits) - nothing saved."
    Write-Host "Copy the token again and re-run this command, then press Enter at the token prompt."
    return
  }
  if ($fromClipboard) {
    try { Set-Clipboard -Value " " } catch {}
    Write-Host "Token read from the clipboard ($($token.Length) characters) - clipboard cleared."
  }
  Initialize-FortiClient
  $uri = [Uri]$url
  $port = $uri.Port
  if ($port -le 0) { $port = 443 }
  $thumb = [SemedForti]::Thumbprint($uri.Host, $port)
  Write-Host "FortiGate certificate thumbprint: $thumb"
  Write-Host "(compare it with the certificate shown in the browser for $url before trusting it)"
  if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
  # Lock the (still empty) file down first, then write the token - ProgramData is readable by every user,
  # so writing first and restricting after would leave the token readable for a moment.
  New-Item -ItemType File -Path $FortiCfgFile -Force | Out-Null
  Protect-LocalFile $FortiCfgFile
  @{ url = $url; token = $token; thumbprint = $thumb } | ConvertTo-Json | Set-Content -Path $FortiCfgFile -Encoding ASCII
  $test = Get-FortiHosts ($ScanVlansJson | ConvertFrom-Json)
  if ($test.ok) {
    foreach ($k in $test.byVlan.Keys) { Write-Host ("VLAN {0}: {1} devices in the FortiGate ARP table" -f $k, $test.byVlan[$k].Count) }
    Write-Host ("DHCP names found: {0}" -f $test.names.Count)
    Write-Host "Saved to $FortiCfgFile (readable by SYSTEM and Administrators only)."
  } else {
    Write-Host "Saved, but the test call failed: $($test.error)"
  }
}

function Get-InstalledSoftware {
  $paths = @(
    "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*",
    "HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*",
    "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*"
  )
  $items = foreach ($p in $paths) {
    Get-ItemProperty -Path $p -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName } |
      Select-Object @{n='name';e={$_.DisplayName}}, @{n='version';e={$_.DisplayVersion}},
                    @{n='publisher';e={$_.Publisher}}, @{n='installDate';e={$_.InstallDate}}
  }
  return $items
}

# BIOS/mainboard serial is often an OEM placeholder that was never set (seen on real test
# hardware) - treat it as "no data" rather than storing a fake serial number.
function Test-PlaceholderSerial([string]$Value) {
  if ([string]::IsNullOrWhiteSpace($Value)) { return $true }
  return $Value -match '^(Default string|To be filled by O\.?E\.?M\.?|System Serial Number|None|N/?A|Not Specified|0+)$'
}

function Get-CleanSerial([string]$Value) {
  if (Test-PlaceholderSerial $Value) { return $null }
  return $Value.Trim()
}

# ConvertTo-Json in Windows PowerShell 5.1 serializes [DateTime] as the legacy "/Date(epoch-ms)/"
# format (and WMI-sourced DateTime values sometimes as a nested {value, DateTime} object on top of
# that) - neither parses with JS "new Date(...)" on the server. Format explicitly to ISO 8601 first.
function Format-IsoDate($d) {
  if ($null -eq $d) { return $null }
  return $d.ToString("yyyy-MM-ddTHH:mm:ssK")
}

# License query: Filter ApplicationID='...' then filtering in the pipeline took ~14.5s (75 rows)
# because CIM materializes every instance before filtering - switched to WQL that filters inside
# the query itself (PartialProductKey IS NOT NULL selects only activated licenses), down to ~0.1-1s,
# identical results.
function Get-LicenseInfo([string]$ApplicationId) {
  try {
    $lic = Get-CimInstance -Query ("SELECT Name,LicenseStatus,PartialProductKey,ProductKeyChannel FROM SoftwareLicensingProduct WHERE ApplicationID='$ApplicationId' AND PartialProductKey IS NOT NULL") |
      Select-Object -First 1
    if ($lic) {
      return @{ name = $lic.Name; genuine = ($lic.LicenseStatus -eq 1); channel = $lic.ProductKeyChannel; partialKey = $lic.PartialProductKey }
    }
  } catch {}
  return $null
}

function Get-DiskHealthMap {
  $map = @{}
  try {
    Get-CimInstance -Namespace "root\\Microsoft\\Windows\\Storage" -ClassName MSFT_PhysicalDisk -ErrorAction Stop | ForEach-Object {
      $serial = Get-CleanSerial $_.SerialNumber
      if ($serial) {
        $status = switch ($_.HealthStatus) { 0 {"Healthy"} 1 {"Warning"} 2 {"Unhealthy"} default {"Unknown"} }
        $map[$serial] = $status
      }
    }
  } catch {}
  return $map
}

# AIB brand is not exposed by any WMI class - only the chip name is (e.g. "NVIDIA GeForce GTX 1060").
# Best-effort guess from the PCI Subsystem Vendor ID in PNPDeviceID (SUBSYS_ddddvvvv, last 4 hex = vendor).
# Heuristic, not guaranteed correct (reference-design boards often report the chip vendor's own ID).
function Get-GpuBrand([string]$PnpDeviceId) {
  if ([string]::IsNullOrWhiteSpace($PnpDeviceId)) { return $null }
  if ($PnpDeviceId -notmatch 'SUBSYS_[0-9A-Fa-f]{4}([0-9A-Fa-f]{4})') { return $null }
  $vendorId = $Matches[1].ToUpper()
  $vendorMap = @{
    "1043" = "ASUS"; "1462" = "MSI"; "1458" = "Gigabyte"; "19DA" = "Zotac"
    "3842" = "EVGA"; "1569" = "Palit"; "7377" = "Colorful"; "846D" = "Inno3D"
    "196E" = "PNY"; "174B" = "PC Partner"; "1DA2" = "Sapphire"; "148C" = "PowerColor"
    "1002" = "AMD"; "10DE" = "NVIDIA"; "8086" = "Intel"
  }
  if ($vendorMap.ContainsKey($vendorId)) { return $vendorMap[$vendorId] }
  return $null
}

function Get-ChassisType([int[]]$ChassisTypes) {
  if (-not $ChassisTypes -or $ChassisTypes.Count -eq 0) { return $null }
  $code = $ChassisTypes[0]
  $map = @{
    3 = "Desktop"; 4 = "Desktop"; 5 = "Desktop"; 6 = "Desktop"; 7 = "Desktop"
    8 = "Laptop"; 9 = "Laptop"; 10 = "Laptop"; 14 = "Laptop"; 30 = "Tablet"
    31 = "Laptop"; 32 = "Laptop"; 23 = "Server"; 17 = "Server"; 28 = "Server"
  }
  if ($map.ContainsKey($code)) { return $map[$code] }
  return "Other"
}

# Battery info - only present on laptops, and even then not every vendor/driver combo exposes every
# field (null on failure is expected sometimes, just not for every single laptop in the fleet).
#
# healthPercent/designCapacityMwh/fullChargeCapacityMwh/cycleCount: primary source is
# "powercfg /batteryreport" XML, which reads the same ACPI/EC data Windows itself uses for its own
# battery-health UI. Fallback for healthPercent only: root\wmi BatteryStaticData /
# BatteryFullChargedCapacity - found in 2026-09-11 that these root\wmi classes came back empty on
# every single laptop actually deployed in this fleet (0/4), even though Win32_Battery correctly
# reported a battery present on all of them - those two classes are known to be unreliable across
# vendors/EC firmware, unlike the powercfg report which Windows itself depends on.
#
# chemistry/chargePercent/status: read straight off Win32_Battery instead - that class is reliably
# populated for these (unlike its own DesignCapacity/FullChargeCapacity properties, which this agent
# deliberately does NOT use - same unreliability as the root\wmi fallback above).
function Get-BatteryChemistryName([int]$code) {
  $map = @{ 1 = "Other"; 2 = "Unknown"; 3 = "Lead Acid"; 4 = "Nickel Cadmium"
    5 = "Nickel Metal Hydride"; 6 = "Lithium-ion"; 7 = "Zinc air"; 8 = "Lithium Polymer" }
  if ($map.ContainsKey($code)) { return $map[$code] }
  return $null
}

function Get-BatteryStatusKey([int]$code) {
  # 1/2/10 = Other/Unknown/Undefined, 3 = Fully Charged, 4 = Low, 5 = Critical,
  # 6-9 = Charging (plain/high/low/critical), 11 = Partially Charged (on battery, not charging)
  switch ($code) {
    3 { return "full" }
    4 { return "low" }
    5 { return "critical" }
    6 { return "charging" }
    7 { return "charging" }
    8 { return "charging" }
    9 { return "charging" }
    11 { return "discharging" }
    default { return "unknown" }
  }
}

function Get-BatteryInfo {
  $result = @{
    present = $false; healthPercent = $null
    designCapacityMwh = $null; fullChargeCapacityMwh = $null; cycleCount = $null
    chemistry = $null; chargePercent = $null; status = $null
  }
  $battery = $null
  try {
    $battery = Get-CimInstance Win32_Battery -ErrorAction Stop | Select-Object -First 1
    if (-not $battery) { return $result }
  } catch {
    return $result
  }
  $result.present = $true

  try {
    if ($battery.Chemistry) { $result.chemistry = Get-BatteryChemistryName ([int]$battery.Chemistry) }
    if ($null -ne $battery.EstimatedChargeRemaining) { $result.chargePercent = [int]$battery.EstimatedChargeRemaining }
    if ($null -ne $battery.BatteryStatus) { $result.status = Get-BatteryStatusKey ([int]$battery.BatteryStatus) }
  } catch {
    Write-AgentLog "Get-BatteryInfo (Win32_Battery fields) failed: $($_.Exception.Message)"
  }

  try {
    $reportPath = Join-Path $DataDir "battery-report.xml"
    if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
    powercfg /batteryreport /xml /output $reportPath *> $null
    if (Test-Path $reportPath) {
      [xml]$xml = Get-Content -Path $reportPath -Raw
      Remove-Item -Path $reportPath -Force -ErrorAction SilentlyContinue
      # Namespace/path-agnostic on purpose - the report is XML-schema-versioned by Microsoft and
      # nesting has shifted across Windows releases in the past, local-name() survives that.
      $batteryNodes = $xml.SelectNodes("//*[local-name()='Battery']")
      $designTotal = 0.0
      $fullTotal = 0.0
      $firstCycleCount = $null
      foreach ($node in $batteryNodes) {
        $designNode = $node.SelectSingleNode("*[local-name()='DesignCapacity']")
        $fullNode = $node.SelectSingleNode("*[local-name()='FullChargeCapacity']")
        if ($designNode -and $fullNode) {
          $designTotal += [double]$designNode.InnerText
          $fullTotal += [double]$fullNode.InnerText
        }
        if ($null -eq $firstCycleCount) {
          $cycleNode = $node.SelectSingleNode("*[local-name()='CycleCount']")
          if ($cycleNode -and $cycleNode.InnerText) { $firstCycleCount = [int]$cycleNode.InnerText }
        }
      }
      if ($designTotal -gt 0) {
        $result.healthPercent = [math]::Round(($fullTotal / $designTotal) * 100)
        $result.designCapacityMwh = [math]::Round($designTotal)
        $result.fullChargeCapacityMwh = [math]::Round($fullTotal)
      }
      $result.cycleCount = $firstCycleCount
    }
  } catch {
    Write-AgentLog "Get-BatteryInfo (powercfg) failed: $($_.Exception.Message)"
  }

  if ($null -eq $result.healthPercent) {
    try {
      $design = Get-CimInstance -Namespace "root\\wmi" -ClassName BatteryStaticData -ErrorAction Stop | Select-Object -First 1
      $full = Get-CimInstance -Namespace "root\\wmi" -ClassName BatteryFullChargedCapacity -ErrorAction Stop | Select-Object -First 1
      if ($design.DesignedCapacity -and $full.FullChargedCapacity -and $design.DesignedCapacity -gt 0) {
        $result.healthPercent = [math]::Round(($full.FullChargedCapacity / $design.DesignedCapacity) * 100)
      }
    } catch {}
  }

  return $result
}

# Primary network adapter = the one actually carrying the IP used for Get-FirstIPv4.
function Get-NetworkAdapterInfo {
  $result = @{ macAddress = $null; speedMbps = $null; dhcpEnabled = $null }
  try {
    $nic = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=TRUE" -ErrorAction Stop | Select-Object -First 1
    if (-not $nic) { return $result }
    $result.macAddress = $nic.MACAddress
    $result.dhcpEnabled = $nic.DHCPEnabled
    $phys = Get-CimInstance Win32_NetworkAdapter -Filter "Index=$($nic.Index)" -ErrorAction SilentlyContinue
    if ($phys.Speed) { $result.speedMbps = [math]::Round($phys.Speed / 1000000) }
  } catch {}
  return $result
}

function Get-Gpus {
  $gpus = @()
  try {
    Get-CimInstance Win32_VideoController -ErrorAction Stop | ForEach-Object {
      # active = the one actually rendering right now (has a current resolution), as opposed to a
      # GPU that exists in the machine but isn't in use.
      $active = [bool]($_.CurrentHorizontalResolution -gt 0)
      $gpus += @{
        name = $_.Name
        brand = Get-GpuBrand $_.PNPDeviceID
        # AdapterRAM misreports on some cards with >4GB VRAM (32-bit overflow, a known WMI quirk) - use as-is
        vramMb = if ($_.AdapterRAM) { [math]::Round($_.AdapterRAM / 1MB) } else { $null }
        driverVersion = $_.DriverVersion
        driverDate = Format-IsoDate $_.DriverDate
        videoProcessor = $_.VideoProcessor
        isPrimary = $active
      }
    }
    if (@($gpus | Where-Object { $_.isPrimary }).Count -eq 0 -and $gpus.Count -gt 0) { $gpus[0].isPrimary = $true }
  } catch {}
  return $gpus
}

function Get-NetworkAdapters {
  $result = @()
  try {
    $primaryIp = Get-FirstIPv4
    Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=TRUE" -ErrorAction Stop | ForEach-Object {
      $cfg = $_
      $phys = Get-CimInstance Win32_NetworkAdapter -Filter "Index=$($cfg.Index)" -ErrorAction SilentlyContinue
      if (-not $phys -or -not $phys.MACAddress) { return }
      $ip = if ($cfg.IPAddress) { $cfg.IPAddress | Where-Object { $_ -match '\.' } | Select-Object -First 1 } else { $null }
      $result += @{
        name = $phys.Name
        macAddress = $phys.MACAddress
        adapterType = if ($phys.Name -match 'Wi-?Fi|Wireless|802\.11') { "Wireless" } elseif ($phys.AdapterTypeId -eq 0) { "Ethernet" } else { $phys.AdapterType }
        dhcpEnabled = $cfg.DHCPEnabled
        ipAddress = $ip
        linkSpeedMbps = if ($phys.Speed) { [math]::Round($phys.Speed / 1000000) } else { $null }
        isPrimary = ($ip -and $ip -eq $primaryIp)
      }
    }
  } catch {}
  return $result
}

# SMART-adjacent counters (root\Microsoft\Windows\Storage) - not every disk/controller reports these
# (driver/controller dependent), null on failure rather than a fake zero.
function Get-DiskReliabilityMap {
  $map = @{}
  try {
    Get-CimInstance -Namespace "root\\Microsoft\\Windows\\Storage" -ClassName MSFT_PhysicalDisk -ErrorAction Stop | ForEach-Object {
      $serial = Get-CleanSerial $_.SerialNumber
      if (-not $serial) { return }
      $counters = $null
      try { $counters = $_ | Get-StorageReliabilityCounter -ErrorAction Stop } catch {}
      $map[$serial] = @{
        temperatureC = if ($counters -and $counters.Temperature) { $counters.Temperature } else { $null }
        powerOnHours = if ($counters -and $counters.PowerOnHours) { $counters.PowerOnHours } else { $null }
        wearLevelPercent = if ($counters -and $counters.Wear) { $counters.Wear } else { $null }
      }
    }
  } catch {}
  return $map
}

# CPU package temperature via LibreHardwareMonitorLib (bundled as $LhmDllBase64 above). Windows has
# no user-mode API for the real CPU digital thermal sensor - reading it needs an MSR (ring-0) read,
# which LibreHardwareMonitorLib does by installing a small kernel driver on demand and removing it
# again when Computer.Close() runs below. That install/remove cycle is why this only runs on
# fullscan, not every ~20min heartbeat (Send-Heartbeat).
#
# Fails closed - returns $null rather than throwing - on machines where this cannot work: Secure
# Boot/HVCI blocking unsigned kernel drivers, EDR blocking driver load, missing .NET Framework, no
# named "Package"/"Tctl"/"Tdie" sensor on unusual CPUs, etc. Same null-on-failure pattern as
# Get-DiskReliabilityMap above - do not report a fake reading.
function Get-CpuTemperature {
  try {
    if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
    if (-not (Test-Path $LhmDllPath)) {
      [IO.File]::WriteAllBytes($LhmDllPath, [Convert]::FromBase64String($LhmDllBase64))
    }
    $asm = [Reflection.Assembly]::LoadFrom($LhmDllPath)
    $computer = [Activator]::CreateInstance($asm.GetType("LibreHardwareMonitor.Hardware.Computer"))
    $computer.IsCpuEnabled = $true
    $computer.Open()
    try {
      $temp = $null
      foreach ($hw in $computer.Hardware) {
        if ($hw.HardwareType.ToString() -ne "Cpu") { continue }
        $hw.Update()
        # Prefer the CPU package/die sensor (name varies by vendor: Intel = "CPU Package", AMD =
        # "Core (Tctl/Tdie)") over individual per-core sensors - falls back to the hottest
        # temperature sensor found if no package-level sensor is exposed on this CPU.
        $pkg = $hw.Sensors |
          Where-Object { $_.SensorType.ToString() -eq "Temperature" -and $_.Name -match "Package|Tctl|Tdie" -and $null -ne $_.Value } |
          Select-Object -First 1
        if ($pkg) {
          $temp = [math]::Round([double]$pkg.Value)
        } else {
          $hottest = $hw.Sensors |
            Where-Object { $_.SensorType.ToString() -eq "Temperature" -and $null -ne $_.Value } |
            Sort-Object -Property Value -Descending | Select-Object -First 1
          if ($hottest) { $temp = [math]::Round([double]$hottest.Value) }
        }
      }
      return $temp
    } finally {
      $computer.Close()
    }
  } catch {
    Write-AgentLog "Get-CpuTemperature failed: $($_.Exception.Message)"
    return $null
  }
}

function Get-PartitionStyleMap {
  $map = @{}
  try {
    Get-Disk -ErrorAction Stop | ForEach-Object {
      $serial = Get-CleanSerial $_.SerialNumber
      if ($serial) { $map[$serial] = $_.PartitionStyle.ToString() }
    }
  } catch {}
  return $map
}

# root\SecurityCenter2 is what Windows Security itself uses to track ANY registered AV/EDR product
# (not just Defender) - more reliable than inferring EDR presence from the installed-software list alone.
function Get-SecurityCenterAvNames {
  try {
    $names = Get-CimInstance -Namespace "root\\SecurityCenter2" -ClassName AntiVirusProduct -ErrorAction Stop |
      ForEach-Object { $_.displayName } | Where-Object { $_ }
    if ($names) { return ($names -join ", ") }
  } catch {}
  return $null
}

# USB storage detection is best-effort: WMI has no single clean "USB storage device" class, so this
# filters PNPClass=USB down to entries whose PNPDeviceID starts with USB\ and excludes hub/controller noise.
function Get-Peripherals {
  $items = @()
  try {
    Get-CimInstance Win32_PnPEntity -Filter "PNPClass='USB'" -ErrorAction Stop |
      Where-Object { $_.PNPDeviceID -match '^USB' -and $_.Name -and $_.Name -notmatch '(Hub|Root Hub|Host Controller)' } |
      ForEach-Object { $items += @{ kind = "usb_storage"; name = $_.Name; hardwareId = $_.PNPDeviceID } }
  } catch {}
  try {
    Get-CimInstance Win32_PnPEntity -Filter "PNPClass='Image'" -ErrorAction Stop |
      ForEach-Object { $items += @{ kind = "webcam"; name = $_.Name; hardwareId = $_.PNPDeviceID } }
  } catch {}
  try {
    Get-CimInstance Win32_Printer -ErrorAction Stop | Where-Object { -not $_.Network } |
      ForEach-Object { $items += @{ kind = "printer"; name = $_.Name; hardwareId = $_.PortName } }
  } catch {}
  return $items
}

function Get-TpmInfo {
  $result = @{ present = $false; version = $null; enabled = $null }
  try {
    $tpm = Get-CimInstance -Namespace "root\\cimv2\\Security\\MicrosoftTpm" -ClassName Win32_Tpm -ErrorAction Stop
    if ($tpm) {
      $result.present = $true
      $result.version = $tpm.SpecVersion
      $result.enabled = [bool]$tpm.IsEnabled_InitialValue
    }
  } catch {}
  return $result
}

# Confirm-SecureBootUEFI throws on legacy BIOS (no UEFI) - null means "not applicable/unknown", not "off".
function Get-SecureBootStatus {
  try {
    return [bool](Confirm-SecureBootUEFI -ErrorAction Stop)
  } catch { return $null }
}

# Get-BitLockerVolume needs the BitLocker module, absent on Windows Home - null means "unknown", not "off".
function Get-BitlockerStatus {
  try {
    $vol = Get-BitLockerVolume -MountPoint $env:SystemDrive -ErrorAction Stop
    if ($vol) { return $vol.VolumeStatus.ToString() }
  } catch {}
  return $null
}

# Windows Defender status only - orgs using a third-party EDR (e.g. Sangfor here) commonly disable
# Defender on purpose, so this is informational only, never treated as a problem by itself.
function Get-DefenderStatus {
  $result = @{ enabled = $null; upToDate = $null }
  try {
    $status = Get-MpComputerStatus -ErrorAction Stop
    $result.enabled = [bool]$status.AntivirusEnabled
    $result.upToDate = [bool]($status.AntivirusSignatureAge -le 7)
  } catch {}
  return $result
}

function Get-FirewallStatus {
  try {
    $profiles = Get-NetFirewallProfile -ErrorAction Stop
    return [bool]($profiles | Where-Object { $_.Enabled -eq $true } | Select-Object -First 1)
  } catch { return $null }
}

function Get-PendingRebootStatus {
  try {
    if (Test-Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\RebootPending") { return $true }
    if (Test-Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired") { return $true }
    $pending = Get-ItemProperty "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager" -Name PendingFileRenameOperations -ErrorAction SilentlyContinue
    if ($pending) { return $true }
    return $false
  } catch { return $null }
}

# WmiMonitorID (root\wmi) stores manufacturer/model/serial as arrays of char codes, not plain strings.
function ConvertFrom-WmiMonitorString([byte[]]$Codes) {
  if (-not $Codes) { return $null }
  $chars = $Codes | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }
  $s = -join $chars
  return $s.Trim()
}

function Get-Monitors {
  $monitors = @()
  try {
    Get-CimInstance -Namespace "root\\wmi" -ClassName WmiMonitorID -ErrorAction Stop | ForEach-Object {
      $monitors += @{
        manufacturer = ConvertFrom-WmiMonitorString $_.ManufacturerName
        model        = ConvertFrom-WmiMonitorString $_.UserFriendlyName
        serialNo     = ConvertFrom-WmiMonitorString $_.SerialNumberID
      }
    }
  } catch {}
  return $monitors
}

function Get-LocalAdmins {
  $admins = @()
  try {
    Get-LocalGroupMember -Group "Administrators" -ErrorAction Stop | ForEach-Object {
      $admins += @{ name = $_.Name; source = $_.PrincipalSource.ToString() }
    }
  } catch {}
  return $admins
}

function Get-AutostartEntries {
  $entries = @()
  $regPaths = @(
    @{ path = "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run"; loc = "HKLM Run" }
    @{ path = "HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run"; loc = "HKLM Run (Wow6432Node)" }
    @{ path = "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run"; loc = "HKCU Run" }
  )
  foreach ($p in $regPaths) {
    try {
      $props = Get-ItemProperty -Path $p.path -ErrorAction Stop
      $props.PSObject.Properties |
        Where-Object { $_.Name -notmatch '^PS(Path|ParentPath|ChildName|Provider)$' } |
        ForEach-Object { $entries += @{ name = $_.Name; command = $_.Value.ToString(); location = $p.loc } }
    } catch {}
  }
  try {
    $startupDir = [Environment]::GetFolderPath("Startup")
    Get-ChildItem -Path $startupDir -File -ErrorAction Stop | ForEach-Object {
      $entries += @{ name = $_.BaseName; command = $_.FullName; location = "Startup folder" }
    }
  } catch {}
  return $entries
}

function Send-FullScan {
  # -- system / mainboard / BIOS --
  $cs  = Get-CimInstance Win32_ComputerSystem
  $bios = Get-CimInstance Win32_BIOS
  $board = Get-CimInstance Win32_BaseBoard

  # -- CPU / GPU --
  $cpuInfo = Get-CimInstance Win32_Processor | Select-Object -First 1
  $cpuTempC = Get-CpuTemperature
  $gpus = Get-Gpus
  $primaryGpu = $gpus | Where-Object { $_.isPrimary } | Select-Object -First 1
  $gpuName = if ($primaryGpu) { $primaryGpu.name } else { $null }
  $gpuBrand = if ($primaryGpu) { $primaryGpu.brand } else { $null }

  # -- RAM --
  $ramSticks = Get-CimInstance Win32_PhysicalMemory
  $ramTotalMb = [math]::Round(($ramSticks | Measure-Object -Property Capacity -Sum).Sum / 1MB)
  $ramModules = $ramSticks | ForEach-Object {
    @{
      slot = $_.DeviceLocator; capacityMb = [math]::Round($_.Capacity / 1MB); speedMhz = $_.Speed
      manufacturer = $_.Manufacturer; partNumber = if ($_.PartNumber) { $_.PartNumber.Trim() } else { $null }
      serialNo = Get-CleanSerial $_.SerialNumber
    }
  }
  $ramSlotsTotal = $null
  try {
    $memArray = Get-CimInstance Win32_PhysicalMemoryArray -ErrorAction Stop | Select-Object -First 1
    if ($memArray -and $memArray.MemoryDevices) { $ramSlotsTotal = [int]$memArray.MemoryDevices }
  } catch {}

  # -- Disks (+ SMART health from MSFT_PhysicalDisk, reliability counters, partition style) --
  $diskHealth = Get-DiskHealthMap
  $diskReliability = Get-DiskReliabilityMap
  $partitionStyles = Get-PartitionStyleMap
  $disks = Get-CimInstance Win32_DiskDrive | ForEach-Object {
    $serial = Get-CleanSerial $_.SerialNumber
    $rel = if ($serial -and $diskReliability.ContainsKey($serial)) { $diskReliability[$serial] } else { $null }
    @{
      model = $_.Model; serialNo = $serial; sizeGb = [math]::Round($_.Size / 1GB)
      mediaType = $_.MediaType; interfaceType = $_.InterfaceType; firmware = $_.FirmwareRevision
      healthStatus = if ($serial -and $diskHealth.ContainsKey($serial)) { $diskHealth[$serial] } else { $null }
      partitionStyle = if ($serial -and $partitionStyles.ContainsKey($serial)) { $partitionStyles[$serial] } else { $null }
      temperatureC = if ($rel) { $rel.temperatureC } else { $null }
      powerOnHours = if ($rel) { $rel.powerOnHours } else { $null }
      wearLevelPercent = if ($rel) { $rel.wearLevelPercent } else { $null }
    }
  }

  # -- Partitions (fixed drives only, DriveType=3) --
  $volumes = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {
    @{ driveLetter = $_.DeviceID; sizeGb = [math]::Round($_.Size / 1GB); freeGb = [math]::Round($_.FreeSpace / 1GB); fileSystem = $_.FileSystem }
  }

  # -- OS / patch --
  $os = Get-CimInstance Win32_OperatingSystem
  $verInfo = Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion" -ErrorAction SilentlyContinue
  # Sort on the raw [DateTime] first (chronologically correct), format to ISO only at the end -
  # formatting before sorting would sort lexicographically on a format that is not zero-padded.
  $patchesRaw = Get-CimInstance Win32_QuickFixEngineering
  $lastPatchRaw = $patchesRaw | Where-Object { $_.InstalledOn } | Sort-Object InstalledOn -Descending | Select-Object -First 1
  $patches = $patchesRaw | ForEach-Object {
    @{ kb = $_.HotFixID; description = $_.Description; installedOn = Format-IsoDate $_.InstalledOn }
  }

  # -- License: Windows + Office (same WQL pattern, different ApplicationID) --
  $winLic = Get-LicenseInfo "55c92734-d682-4d71-983e-d6ec3f16059f"
  $officeLic = Get-LicenseInfo "0ff1ce15-a989-479d-af46-f275c6370663"

  $software = Get-InstalledSoftware

  # -- chassis / battery / network / security / monitors / local admins / autostart --
  $enclosure = Get-CimInstance Win32_SystemEnclosure -ErrorAction SilentlyContinue
  $chassisType = Get-ChassisType $enclosure.ChassisTypes
  $chassisSerial = if ($enclosure) { Get-CleanSerial $enclosure.SerialNumber } else { $null }
  $battery = Get-BatteryInfo
  $netInfo = Get-NetworkAdapterInfo
  $networkAdapters = Get-NetworkAdapters
  $tpm = Get-TpmInfo
  $secureBoot = Get-SecureBootStatus
  $bitlocker = Get-BitlockerStatus
  $defender = Get-DefenderStatus
  $firewall = Get-FirewallStatus
  $securityCenterAvNames = Get-SecurityCenterAvNames
  $pendingReboot = Get-PendingRebootStatus
  $monitors = Get-Monitors
  $localAdmins = Get-LocalAdmins
  $autostarts = Get-AutostartEntries
  $peripherals = Get-Peripherals

  $payload = @{
    deviceUid    = Get-DeviceUid
    hostname     = $env:COMPUTERNAME
    ipAddress    = Get-FirstIPv4
    agentVersion = $AgentVersion
    system = @{
      manufacturer = $cs.Manufacturer; model = $cs.Model
      serialNo = Get-CleanSerial $bios.SerialNumber
      baseboard = $board.Product; baseboardSerial = Get-CleanSerial $board.SerialNumber
      mainboardManufacturer = $board.Manufacturer
      biosVersion = $bios.SMBIOSBIOSVersion; biosDate = Format-IsoDate $bios.ReleaseDate
      biosManufacturer = $bios.Manufacturer
      chassisSerial = $chassisSerial
    }
    loggedOnUser = $cs.UserName
    domain       = $cs.Domain
    partOfDomain = [bool]$cs.PartOfDomain
    os = @{
      name = $os.Caption; build = $os.BuildNumber; ubr = $verInfo.UBR; release = $verInfo.DisplayVersion
      installedAt = Format-IsoDate $os.InstallDate
      genuine = if ($winLic) { $winLic.genuine } else { $false }
      licenseChannel = if ($winLic) { $winLic.channel } else { $null }
      partialKey = if ($winLic) { $winLic.partialKey } else { $null }
    }
    office = if ($officeLic) { @{ name = $officeLic.name; genuine = $officeLic.genuine; channel = $officeLic.channel; partialKey = $officeLic.partialKey } } else { $null }
    cpu = @{
      # NumberOfCores from WMI is known to undercount E-cores on hybrid Intel CPUs (12th gen+) on
      # some Windows builds - cores is left as-is (best available), but logical thread count is
      # reliable from [Environment]::ProcessorCount (OS-reported, not the buggy WMI field).
      model = $cpuInfo.Name; cores = $cpuInfo.NumberOfCores; threads = [Environment]::ProcessorCount
      clockMhz = $cpuInfo.MaxClockSpeed; socket = $cpuInfo.SocketDesignation; l3CacheKb = $cpuInfo.L3CacheSize
      tempC = $cpuTempC
    }
    gpuName      = $gpuName
    gpuBrand     = $gpuBrand
    gpus         = @($gpus)
    ramTotalMb   = $ramTotalMb
    ramSlotsUsed = @($ramSticks).Count
    ramSlotsTotal = $ramSlotsTotal
    disks        = @($disks)
    ramModules   = @($ramModules)
    volumes      = @($volumes)
    networkAdapters = @($networkAdapters)
    peripherals     = @($peripherals)
    patches      = @($patches)
    lastPatchKb  = if ($lastPatchRaw) { $lastPatchRaw.HotFixID } else { $null }
    lastPatchAt  = if ($lastPatchRaw) { Format-IsoDate $lastPatchRaw.InstalledOn } else { $null }
    software     = @($software)
    chassisType         = $chassisType
    batteryPresent      = $battery.present
    batteryHealthPercent = $battery.healthPercent
    batteryDesignCapacityMwh = $battery.designCapacityMwh
    batteryFullChargeCapacityMwh = $battery.fullChargeCapacityMwh
    batteryCycleCount   = $battery.cycleCount
    batteryChemistry    = $battery.chemistry
    batteryChargePercent = $battery.chargePercent
    batteryStatus       = $battery.status
    macAddress          = $netInfo.macAddress
    netSpeedMbps        = $netInfo.speedMbps
    dhcpEnabled         = $netInfo.dhcpEnabled
    tpmPresent          = $tpm.present
    tpmVersion          = $tpm.version
    tpmEnabled          = $tpm.enabled
    secureBootEnabled   = $secureBoot
    bitlockerStatus     = $bitlocker
    defenderEnabled     = $defender.enabled
    defenderUpToDate    = $defender.upToDate
    firewallEnabled     = $firewall
    securityCenterAvNames = $securityCenterAvNames
    lastBootAt          = Format-IsoDate $os.LastBootUpTime
    pendingReboot       = $pendingReboot
    monitors            = @($monitors)
    localAdmins         = @($localAdmins)
    autostarts          = @($autostarts)
  }
  Invoke-AgentPost -Path "full-scan" -Payload $payload | Out-Null
  Write-AgentLog "full-scan sent ($($software.Count) software rows, $($patches.Count) patches, $($gpus.Count) gpu, $($networkAdapters.Count) nic, $($peripherals.Count) peripherals)"
}

# Shortcut on the shared/public Desktop (visible to anyone who logs into this machine, not just
# whichever user ran the installer) so a technician standing at the machine can trigger a full-scan
# immediately after a hardware upgrade instead of waiting for the next heartbeat (~20 min) or the
# next 3:00 AM scan - just a thin wrapper around the existing "-Mode fullscan", not a new mechanism.
# Called from both Install-Agent (fresh installs) and the main dispatcher below (already-enrolled
# machines get this shortcut on their next run after self-update picks up this code) - idempotent,
# always checks Test-Path first so it never overwrites on every run.
function Install-FullScanShortcut {
  try {
    $desktop = [Environment]::GetFolderPath("CommonDesktopDirectory")
    # Old name was "SEMed Agent - Scan now.lnk" (renamed 2026-09-03) - always remove the old-named
    # shortcut first so already-enrolled machines don't end up with two shortcuts after self-update.
    $oldShortcutPath = Join-Path $desktop "SEMed Agent - Scan now.lnk"
    if (Test-Path $oldShortcutPath) { Remove-Item -Path $oldShortcutPath -Force -ErrorAction SilentlyContinue }
    # Renamed again 2569-11-11 ("SEMed Nexus Agent" -> "Nexus Agent") - same clean-up of the old name.
    $prevShortcutPath = Join-Path $desktop "SEMed Nexus Agent.lnk"
    if (Test-Path $prevShortcutPath) { Remove-Item -Path $prevShortcutPath -Force -ErrorAction SilentlyContinue }
    $shortcutPath = Join-Path $desktop "Nexus Agent.lnk"
    if (Test-Path $shortcutPath) { return }
    $wsh = New-Object -ComObject WScript.Shell
    $shortcut = $wsh.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = "powershell.exe"
    $shortcut.Arguments = "-NoExit -NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode fullscan"
    $shortcut.WorkingDirectory = $DataDir
    $shortcut.Description = "Sync this machine's data to Nexus immediately - use right after a hardware upgrade instead of waiting ~20 minutes"
    if (Install-IconFile) { $shortcut.IconLocation = $IconIcoPath }
    $shortcut.Save()
    Write-AgentLog "created full-scan desktop shortcut"
  } catch {
    Write-AgentLog "full-scan shortcut creation failed: $($_.Exception.Message)"
  }
}

# Machines enrolled before StartWhenAvailable was added to Install-Agent still have their two
# Scheduled Tasks registered with the old default (StartWhenAvailable=false) - self-update only
# overwrites the .ps1 file, it does not touch already-registered tasks. Repair them here so a
# missed 3:00 AM full-scan actually catches up next boot instead of silently waiting for tomorrow.
# Idempotent - only calls Set-ScheduledTask when the setting is not already correct.
function Repair-ScheduledTaskSettings {
  try {
    foreach ($taskName in @("AgentComputers-Heartbeat", "AgentComputers-FullScan")) {
      $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
      if ($task -and -not $task.Settings.StartWhenAvailable) {
        $fixed = New-ScheduledTaskSettingsSet -StartWhenAvailable
        Set-ScheduledTask -TaskName $taskName -Settings $fixed | Out-Null
        Write-AgentLog "repaired StartWhenAvailable on $taskName"
      }
    }
  } catch {
    Write-AgentLog "Repair-ScheduledTaskSettings failed: $($_.Exception.Message)"
  }
}

function Add-UninstallEntry {
  New-Item -Path $UninstallKey -Force | Out-Null
  Set-ItemProperty $UninstallKey -Name DisplayName     -Value "Nexus Agent"
  Set-ItemProperty $UninstallKey -Name DisplayVersion  -Value $AgentVersion
  Set-ItemProperty $UninstallKey -Name Publisher       -Value "SEMed IT"
  Set-ItemProperty $UninstallKey -Name InstallLocation -Value $DataDir
  if (Install-IconFile) {
    Set-ItemProperty $UninstallKey -Name DisplayIcon -Value $IconIcoPath
  }
  $uninstallCmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Uninstall"
  Set-ItemProperty $UninstallKey -Name UninstallString -Value $uninstallCmd
  Set-ItemProperty $UninstallKey -Name NoModify -Value 1 -Type DWord
  Set-ItemProperty $UninstallKey -Name NoRepair -Value 1 -Type DWord
}

function Install-Agent {
  $ok = $true

  if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
  Copy-Item -Path $PSCommandPath -Destination $ScriptPath -Force

  # StartWhenAvailable: office PCs are routinely off at 3:00 AM - without this, Task Scheduler's
  # default behavior is to silently skip a missed trigger and wait for the *next* scheduled
  # occurrence (tomorrow's 3:00 AM, also likely missed) instead of running it once the machine is
  # next on. With this set, a missed full-scan runs as soon as the machine boots up instead.
  $taskSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable

  $heartbeatArgs = "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode heartbeat"
  $actionHeartbeat = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $heartbeatArgs
  # Do NOT pass -RepetitionDuration ([TimeSpan]::MaxValue): it serializes to P99999999DT23H59M59S,
  # which Task Scheduler rejects ("task XML contains a value which is incorrectly formatted or out of range").
  # Omitting it emits no <Duration> element, which the schema defines as "repeat indefinitely".
  $triggerHeartbeat = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes ${AGENT_HEARTBEAT_MINUTES})
  Register-ScheduledTask -TaskName "AgentComputers-Heartbeat" -Action $actionHeartbeat -Trigger $triggerHeartbeat -Settings $taskSettings -User "SYSTEM" -RunLevel Highest -Force | Out-Null
  Set-Content -Path $HeartbeatIntervalFile -Value "${AGENT_HEARTBEAT_MINUTES}" -Encoding ASCII

  $fullScanArgs = "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode fullscan"
  $actionFullScan = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $fullScanArgs
  $triggerFullScan = New-ScheduledTaskTrigger -Daily -At "03:00AM"
  Register-ScheduledTask -TaskName "AgentComputers-FullScan" -Action $actionFullScan -Trigger $triggerFullScan -Settings $taskSettings -User "SYSTEM" -RunLevel Highest -Force | Out-Null

  Add-UninstallEntry
  Install-FullScanShortcut

  Write-Host ""
  Write-Host "=== Verifying installation ==="

  # 1) Verify the tasks actually exist - do not just trust that the command succeeded
  $t1 = Get-ScheduledTask -TaskName "AgentComputers-Heartbeat" -ErrorAction SilentlyContinue
  $t2 = Get-ScheduledTask -TaskName "AgentComputers-FullScan" -ErrorAction SilentlyContinue
  if ($t1 -and $t2) { Write-Host "[OK] Scheduled tasks registered (heartbeat every 20 min, full scan daily 03:00)" }
  else { Write-Host "[FAIL] Scheduled tasks NOT found after registration"; $ok = $false }

  # 2) Verify the Control Panel entry actually exists
  if (Test-Path $UninstallKey) { Write-Host "[OK] Control Panel > Programs entry created" }
  else { Write-Host "[FAIL] Uninstall registry entry NOT found"; $ok = $false }

  # 3) Actually send the first full scan and confirm the server accepted it (not just fire-and-forget)
  Write-Host "Sending first full scan..."
  try {
    Send-FullScan
    Write-Host "[OK] Server accepted the first scan"
  } catch {
    Write-Host "[FAIL] Server rejected the scan: $($_.Exception.Message)"
    $ok = $false
  }

  Write-Host ""
  if ($ok) {
    Write-Host "Install verified successfully. Check the Agent Computers page on the website - this machine should appear within a few seconds."
  } else {
    Write-Host "Install completed with warnings above. Some steps did NOT verify - see agent.log for details: $LogFile"
  }
}

function Uninstall-Agent {
  Unregister-ScheduledTask -TaskName "AgentComputers-Heartbeat" -Confirm:$false -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName "AgentComputers-FullScan" -Confirm:$false -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName "AgentComputers-IpScan" -Confirm:$false -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName "AgentComputers-IpScanPoll" -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item -Path $UninstallKey -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -Path $DataDir -Recurse -Force -ErrorAction SilentlyContinue
  try {
    $desktop = [Environment]::GetFolderPath("CommonDesktopDirectory")
    # Remove both the old and new shortcut name - a machine uninstalled before its next self-update
    # may still be on the old name.
    Remove-Item -Path (Join-Path $desktop "SEMed Agent - Scan now.lnk") -Force -ErrorAction SilentlyContinue
    Remove-Item -Path (Join-Path $desktop "Nexus Agent.lnk") -Force -ErrorAction SilentlyContinue
    Remove-Item -Path (Join-Path $desktop "SEMed Nexus Agent.lnk") -Force -ErrorAction SilentlyContinue
  } catch {}
  Write-Host "Uninstalled. Scheduled tasks, Control Panel entry, shortcut, and local files removed."
}

try {
  if ($Uninstall) { Uninstall-Agent; exit 0 }
  if ($Install) { Write-VersionFile "install"; Install-Agent; exit 0 }
  if ($Mode -eq "setup-fortigate") { Set-FortiConfig; exit 0 }
  if ($Mode -eq "ipscan") { Invoke-IpScan $Trigger; exit 0 }
  if ($Mode -eq "monitor") { Invoke-ServiceMonitor; exit 0 }
  # Machines enrolled before this shortcut existed get it added here on their next run after
  # self-update picks up this code - Install-FullScanShortcut already checks Test-Path itself.
  Install-FullScanShortcut
  # One-time backfill for machines enrolled before the multi-res icon fix (2569-09-03, replaced
  # the old GetHicon() single-size/1-bit-alpha .ico that looked blurry/jagged at small sizes) -
  # marker file gates it to run exactly once per machine, not every heartbeat forever. The
  # shortcut/uninstall-entry IconLocation already points at this same $IconIcoPath, so rewriting
  # the file's bytes in place is enough - nothing else needs to be redone.
  # v3 (2569-11-11): the icon became the website's Nexus X mark under a new file name, so the
  # shortcut and the Control Panel entry are re-pointed at it here, then the old logo files go.
  $IconV3Marker = Join-Path $DataDir "icon-v3.marker"
  if (-not (Test-Path $IconV3Marker)) {
    if (Install-IconFile) {
      try {
        $lnk = Join-Path ([Environment]::GetFolderPath("CommonDesktopDirectory")) "Nexus Agent.lnk"
        if (Test-Path $lnk) {
          $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
          $sc.IconLocation = $IconIcoPath
          $sc.Save()
        }
        if (Test-Path $UninstallKey) {
          Set-ItemProperty $UninstallKey -Name DisplayIcon -Value $IconIcoPath
          Set-ItemProperty $UninstallKey -Name DisplayName -Value "Nexus Agent"
        }
        foreach ($old in @("logo.ico", "logo.png", "icon-v2.marker")) {
          Remove-Item -Path (Join-Path $DataDir $old) -Force -ErrorAction SilentlyContinue
        }
        New-Item -ItemType File -Path $IconV3Marker -Force | Out-Null
        Write-AgentLog "switched icon to Nexus X mark"
      } catch {
        Write-AgentLog "icon v3 switch failed: $($_.Exception.Message)"
      }
    }
  }
  Repair-ScheduledTaskSettings
  if ($Mode -eq "fullscan") {
    Write-VersionFile "fullscan"
    Send-FullScan
    if ($Host.Name -eq "ConsoleHost" -and [Environment]::UserInteractive) {
      Write-Host ""
      Write-Host "Full scan complete - fresh data sent to Nexus."
    }
  } else {
    Write-VersionFile "heartbeat"; Send-Heartbeat
  }
} catch {
  Write-Host "ERROR: $($_.Exception.Message)"
  Write-AgentLog "ERROR: $($_.Exception.Message)"
  # Never rethrow: this runs unattended from Scheduled Task.
  exit 0
}
`;
}
