export type AgentScriptConfig = {
  serverUrl: string; // base URL, e.g. https://inventory.semed.internal
  sharedSecret: string;
  agentVersion: string;
};

/** เวอร์ชันปัจจุบันของ agent — ใช้ทั้งตอน generate สคริปต์ใหม่และตอนตอบ heartbeat/full-scan
 *  ว่ามีเวอร์ชันใหม่กว่าไหม (สำหรับ self-update และการ์ด "agent เวอร์ชันเก่า" บน dashboard) */
export const AGENT_CURRENT_VERSION = "1.3.0";

/** ชื่อไฟล์ .ps1 ที่ install.bat คาดว่าจะอยู่โฟลเดอร์เดียวกัน — ต้อง sync กับชื่อไฟล์ตอน zip */
export const AGENT_SCRIPT_FILENAME = "agent-computers-install.ps1";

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
$ScriptPath    = Join-Path $DataDir "${AGENT_SCRIPT_FILENAME}"
$UninstallKey  = "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SEMedAgentComputers"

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
  $payload = @{
    deviceUid    = Get-DeviceUid
    hostname     = $env:COMPUTERNAME
    ipAddress    = Get-FirstIPv4
    agentVersion = $AgentVersion
  }
  Invoke-AgentPost -Path "heartbeat" -Payload $payload | Out-Null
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
  if ($Install) { Install-Agent; exit 0 }
  if ($Mode -eq "fullscan") { Send-FullScan } else { Send-Heartbeat }
} catch {
  Write-Host "ERROR: $($_.Exception.Message)"
  Write-AgentLog "ERROR: $($_.Exception.Message)"
  # Never rethrow: this runs unattended from Scheduled Task.
  exit 0
}
`;
}
