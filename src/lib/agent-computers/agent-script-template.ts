export type AgentScriptConfig = {
  serverUrl: string; // base URL, e.g. https://inventory.semed.internal
  sharedSecret: string;
  agentVersion: string;
};

/** ชื่อไฟล์ .ps1 ที่ install.bat คาดว่าจะอยู่โฟลเดอร์เดียวกัน — ต้อง sync กับ Content-Disposition ตอน zip */
export const AGENT_SCRIPT_FILENAME = "agent-computers-install.ps1";

/**
 * Launcher แบบดับเบิลคลิก — ผู้ใช้ทั่วไปดับเบิลคลิกไฟล์ .ps1 ตรงๆ ไม่ได้ (Windows เปิดด้วย Notepad
 * เป็นค่าเริ่มต้น) จึงห่อด้วย .bat ที่ self-elevate (ขอสิทธิ์ Administrator ผ่าน UAC) แล้วเรียก
 * agent-computers-install.ps1 -Install ให้อัตโนมัติ — ยังเป็นสถาปัตยกรรม PowerShell + Scheduled Task
 * เดิมทุกอย่าง แค่ทำให้ "ดับเบิลคลิกแล้วติดตั้งเลย" ได้.
 */
export function renderInstallBat(): string {
  return `@echo off
net session >nul 2>&1
if %errorLevel% == 0 (
  goto :run
) else (
  echo กำลังขอสิทธิ์ Administrator...
  powershell -NoProfile -Command "Start-Process '%~f0' -Verb RunAs"
  exit /b
)
:run
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0${AGENT_SCRIPT_FILENAME}" -Install
echo.
echo ติดตั้งเสร็จแล้ว — กด Enter เพื่อปิดหน้าต่างนี้
pause >nul
`;
}

/**
 * สร้างสคริปต์ PowerShell ของ Agent Computers แบบฝัง secret/URL ตอน generate
 * (ไม่ใช่ไฟล์ static) เพื่อไม่ให้ secret ค้างอยู่ใน path สาธารณะ.
 * Plain string interpolation — ไม่ต้องใช้ templating library.
 */
export function renderAgentScript(config: AgentScriptConfig): string {
  const { serverUrl, sharedSecret, agentVersion } = config;

  return `#Requires -RunAsAdministrator
<#
  Agent Computers install/report script — SEMed IT
  โหมด: -Mode heartbeat (default) | -Mode fullscan | -Install | -Uninstall
  ติดตั้ง/ถอนถอน ต้องรันแบบ Administrator เพราะสร้าง/ลบ Scheduled Task ระดับ SYSTEM
#>
param(
  [string]$Mode = "heartbeat",
  [switch]$Install,
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

$ServerUrl     = "${serverUrl}"
$SharedSecret  = "${sharedSecret}"
$AgentVersion  = "${agentVersion}"

$DataDir      = "C:\\ProgramData\\AgentComputers"
$DeviceIdFile = Join-Path $DataDir "device-uid.txt"
$LogFile      = Join-Path $DataDir "agent.log"
$ScriptPath   = Join-Path $DataDir "agent-computers-install.ps1"

function Write-AgentLog([string]$Message) {
  try {
    if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
    $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
    Add-Content -Path $LogFile -Value $line -ErrorAction SilentlyContinue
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

function Invoke-AgentPost([string]$Path, $Payload) {
  $uri = "$ServerUrl/api/agent/$Path"
  $json = $Payload | ConvertTo-Json -Depth 6
  $headers = @{ Authorization = "Bearer $SharedSecret" }
  Invoke-RestMethod -Uri $uri -Method Post -Headers $headers -ContentType "application/json; charset=utf-8" -Body $json | Out-Null
}

function Send-Heartbeat {
  $payload = @{
    deviceUid    = Get-DeviceUid
    hostname     = $env:COMPUTERNAME
    ipAddress    = Get-FirstIPv4
    agentVersion = $AgentVersion
  }
  Invoke-AgentPost -Path "heartbeat" -Payload $payload
  Write-AgentLog "heartbeat sent"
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

function Send-FullScan {
  $cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
  $ramSticks = Get-CimInstance Win32_PhysicalMemory
  $ramTotalMb = [math]::Round(($ramSticks | Measure-Object -Property Capacity -Sum).Sum / 1MB)
  $ramModules = $ramSticks | ForEach-Object {
    @{ slot = $_.DeviceLocator; capacityMb = [math]::Round($_.Capacity / 1MB); speedMhz = $_.Speed; manufacturer = $_.Manufacturer }
  }
  $disks = Get-CimInstance Win32_DiskDrive | ForEach-Object {
    @{ model = $_.Model; sizeGb = [math]::Round($_.Size / 1GB); mediaType = $_.MediaType }
  }
  $os = Get-CimInstance Win32_OperatingSystem

  $osGenuine = $false
  $licenseChannel = $null
  $partialKey = $null
  try {
    $lic = Get-CimInstance SoftwareLicensingProduct -Filter "ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f'" |
      Where-Object { $_.PartialProductKey } | Select-Object -First 1
    if ($lic) {
      $osGenuine = ($lic.LicenseStatus -eq 1)
      $licenseChannel = $lic.ProductKeyChannel
      $partialKey = $lic.PartialProductKey
    }
  } catch {}

  $software = Get-InstalledSoftware

  $payload = @{
    deviceUid    = Get-DeviceUid
    hostname     = $env:COMPUTERNAME
    ipAddress    = Get-FirstIPv4
    agentVersion = $AgentVersion
    os           = @{ name = $os.Caption; build = $os.BuildNumber; genuine = $osGenuine; licenseChannel = $licenseChannel; partialKey = $partialKey }
    cpuModel     = $cpu
    ramTotalMb   = $ramTotalMb
    disks        = @($disks)
    ramModules   = @($ramModules)
    software     = @($software)
  }
  Invoke-AgentPost -Path "full-scan" -Payload $payload
  Write-AgentLog "full-scan sent ($($software.Count) software rows)"
}

function Install-Agent {
  if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
  Copy-Item -Path $PSCommandPath -Destination $ScriptPath -Force

  $heartbeatArgs = "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode heartbeat"
  $actionHeartbeat = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $heartbeatArgs
  $triggerHeartbeat = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 20) -RepetitionDuration ([TimeSpan]::MaxValue)
  Register-ScheduledTask -TaskName "AgentComputers-Heartbeat" -Action $actionHeartbeat -Trigger $triggerHeartbeat -User "SYSTEM" -RunLevel Highest -Force | Out-Null

  $fullScanArgs = "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode fullscan"
  $actionFullScan = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $fullScanArgs
  $triggerFullScan = New-ScheduledTaskTrigger -Daily -At "03:00AM"
  Register-ScheduledTask -TaskName "AgentComputers-FullScan" -Action $actionFullScan -Trigger $triggerFullScan -User "SYSTEM" -RunLevel Highest -Force | Out-Null

  Write-Host "ติดตั้งสำเร็จ — สร้าง Scheduled Task 2 ตัว (Heartbeat ทุก 20 นาที, Full Scan รายวัน 03:00)"
  Write-AgentLog "installed"

  # รันครั้งแรกทันทีเพื่อยืนยันว่าเครื่องขึ้นในระบบ
  & $ScriptPath -Mode fullscan
}

function Uninstall-Agent {
  Unregister-ScheduledTask -TaskName "AgentComputers-Heartbeat" -Confirm:$false -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName "AgentComputers-FullScan" -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item -Path $DataDir -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host "ถอนการติดตั้งสำเร็จ"
}

try {
  if ($Uninstall) { Uninstall-Agent; exit 0 }
  if ($Install) { Install-Agent; exit 0 }
  if ($Mode -eq "fullscan") { Send-FullScan } else { Send-Heartbeat }
} catch {
  Write-AgentLog "ERROR: $($_.Exception.Message)"
  # สคริปต์ต้องไม่ throw ออกไปนอก — เป็นงาน unattended ผ่าน Scheduled Task
  exit 0
}
`;
}
