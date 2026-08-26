export type AgentScriptConfig = {
  serverUrl: string; // base URL, e.g. https://inventory.semed.internal
  sharedSecret: string;
  agentVersion: string;
};

/** เวอร์ชันปัจจุบันของ agent — ใช้ทั้งตอน generate สคริปต์ใหม่และตอนตอบ heartbeat/full-scan
 *  ว่ามีเวอร์ชันใหม่กว่าไหม (สำหรับ self-update และการ์ด "agent เวอร์ชันเก่า" บน dashboard) */
export const AGENT_CURRENT_VERSION = "1.6.0";

/** ชื่อไฟล์ .ps1 ที่ install.bat คาดว่าจะอยู่โฟลเดอร์เดียวกัน — ต้อง sync กับชื่อไฟล์ตอน zip */
export const AGENT_SCRIPT_FILENAME = "agent-computers-install.ps1";

/** Base64 PNG (128x128) of the icon mark cropped from public/semed-logo.png — embedded here so
 *  the generated installer is self-contained. Used for the Control Panel Programs-and-Features
 *  entry icon (converted to a real .ico at install time via System.Drawing, see Install-IconFile
 *  in the PS1 template below). Regenerate: sharp crop 335x360 from top-left corner of the logo,
 *  resize to 128x128 with white background. */
const AGENT_ICON_BASE64 = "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";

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

  return `#Requires -RunAsAdministrator
<#
  Agent Computers install/report script - SEMed IT
  Modes: -Mode heartbeat (default) | -Mode fullscan | -Install | -Uninstall
  Install/Uninstall must run as Administrator (creates SYSTEM-level Scheduled Tasks +
  a Control Panel > Programs uninstall entry).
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

$DataDir       = "C:\\ProgramData\\AgentComputers"
$DeviceIdFile  = Join-Path $DataDir "device-uid.txt"
$DeviceSecretFile = Join-Path $DataDir "device-secret.txt"
$LogFile       = Join-Path $DataDir "agent.log"
$VersionFile   = Join-Path $DataDir "version.txt"
$ScriptPath    = Join-Path $DataDir "${AGENT_SCRIPT_FILENAME}"
$UninstallKey  = "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SEMedAgentComputers"
$IconPngPath   = Join-Path $DataDir "logo.png"
$IconIcoPath   = Join-Path $DataDir "logo.ico"
# Icon mark cropped from the SEMed logo, embedded so the installer is self-contained (no
# separate asset to fetch). Converted to a real .ico at install time via System.Drawing so
# no image tool is needed on the build side - just a base64 PNG.
$IconBase64 = "${AGENT_ICON_BASE64}"

function Install-IconFile {
  try {
    if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
    [IO.File]::WriteAllBytes($IconPngPath, [Convert]::FromBase64String($IconBase64))
    Add-Type -AssemblyName System.Drawing
    $bmp = [System.Drawing.Bitmap]::FromFile($IconPngPath)
    $icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
    $fs = [IO.File]::Create($IconIcoPath)
    $icon.Save($fs)
    $fs.Close()
    $bmp.Dispose()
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
function Get-EffectiveSecret {
  if (Test-Path $DeviceSecretFile) {
    $s = (Get-Content $DeviceSecretFile -Raw).Trim()
    if ($s) { return $s }
  }
  return $SharedSecret
}

function Save-DeviceSecret([string]$Secret) {
  if ([string]::IsNullOrWhiteSpace($Secret)) { return }
  Set-Content -Path $DeviceSecretFile -Value $Secret -NoNewline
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

# Battery health via root\wmi (design vs full-charge capacity) - only present on laptops.
# Not available on all systems even when a battery exists (vendor/driver dependent) - null on failure.
function Get-BatteryInfo {
  $result = @{ present = $false; healthPercent = $null }
  try {
    $battery = Get-CimInstance Win32_Battery -ErrorAction Stop | Select-Object -First 1
    if (-not $battery) { return $result }
    $result.present = $true
    $design = Get-CimInstance -Namespace "root\\wmi" -ClassName BatteryStaticData -ErrorAction Stop | Select-Object -First 1
    $full = Get-CimInstance -Namespace "root\\wmi" -ClassName BatteryFullChargedCapacity -ErrorAction Stop | Select-Object -First 1
    if ($design.DesignedCapacity -and $full.FullChargedCapacity -and $design.DesignedCapacity -gt 0) {
      $result.healthPercent = [math]::Round(($full.FullChargedCapacity / $design.DesignedCapacity) * 100)
    }
  } catch {}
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

function Add-UninstallEntry {
  New-Item -Path $UninstallKey -Force | Out-Null
  Set-ItemProperty $UninstallKey -Name DisplayName     -Value "SEMed IT - Agent Computers"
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

  $heartbeatArgs = "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode heartbeat"
  $actionHeartbeat = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $heartbeatArgs
  # Do NOT pass -RepetitionDuration ([TimeSpan]::MaxValue): it serializes to P99999999DT23H59M59S,
  # which Task Scheduler rejects ("task XML contains a value which is incorrectly formatted or out of range").
  # Omitting it emits no <Duration> element, which the schema defines as "repeat indefinitely".
  $triggerHeartbeat = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 20)
  Register-ScheduledTask -TaskName "AgentComputers-Heartbeat" -Action $actionHeartbeat -Trigger $triggerHeartbeat -User "SYSTEM" -RunLevel Highest -Force | Out-Null

  $fullScanArgs = "-NoProfile -ExecutionPolicy Bypass -File ""$ScriptPath"" -Mode fullscan"
  $actionFullScan = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $fullScanArgs
  $triggerFullScan = New-ScheduledTaskTrigger -Daily -At "03:00AM"
  Register-ScheduledTask -TaskName "AgentComputers-FullScan" -Action $actionFullScan -Trigger $triggerFullScan -User "SYSTEM" -RunLevel Highest -Force | Out-Null

  Add-UninstallEntry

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
  Remove-Item -Path $UninstallKey -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -Path $DataDir -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host "Uninstalled. Scheduled tasks, Control Panel entry, and local files removed."
}

try {
  if ($Uninstall) { Uninstall-Agent; exit 0 }
  if ($Install) { Write-VersionFile "install"; Install-Agent; exit 0 }
  if ($Mode -eq "fullscan") { Write-VersionFile "fullscan"; Send-FullScan } else { Write-VersionFile "heartbeat"; Send-Heartbeat }
} catch {
  Write-Host "ERROR: $($_.Exception.Message)"
  Write-AgentLog "ERROR: $($_.Exception.Message)"
  # Never rethrow: this runs unattended from Scheduled Task.
  exit 0
}
`;
}
