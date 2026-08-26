/**
 * ⚠️ เหมือน agent-script-template.ts — ข้อความที่ "ถูกเขียนลงไฟล์" (template literal ด้านล่าง) ต้อง
 * เป็น ASCII ล้วนเท่านั้น (ห้ามภาษาไทย/em-dash/สัญลักษณ์พิเศษ) เหตุผลเดียวกัน: PowerShell 5.1 อ่านไฟล์
 * .ps1 ที่ไม่มี BOM เป็น ANSI codepage ของเครื่อง ไม่ใช่ UTF-8 — ตัวอักษรไทยจะกลายเป็น mojibake
 * และทำให้ ParserError รันไม่ได้เลยทั้งไฟล์ คอมเมนต์ภาษาไทย "นอก" template literal ปลอดภัย
 */

/**
 * สคริปต์ผลัก (push) ติดตั้ง agent ไปหลายเครื่องพร้อมกันผ่าน PowerShell Remoting (WinRM) — สำหรับ
 * องค์กรที่ไม่มี Active Directory (workgroup ล้วน) ใช้ credential local admin เดียวกันทุกเครื่อง
 *
 * ไม่ฝัง secret เลย — งานเดียวคือเรียก agent-computers-install.ps1 -Install (ไฟล์ที่ดาวน์โหลดแยก
 * จาก .zip เดิม ซึ่งมี secret ฝังอยู่แล้ว) ผ่าน remoting เข้าไปในแต่ละเครื่องเป้าหมาย — ทำให้จำนวนไฟล์
 * ที่มี secret เป็น plaintext ยังเหลือแค่ไฟล์เดียวต่อการติดตั้ง เหมือนเดิม (ดู auth.ts §1 fix — จุดนี้
 * สำคัญเพราะถ้าสคริปต์นี้ฝัง secret เอง จะมี plaintext secret กระจายอยู่หลายที่โดยไม่จำเป็น)
 *
 * ต้องเรียก agent-computers-install.ps1 ด้วย -FilePath เท่านั้น (ไม่ใช่ -ScriptBlock) เพราะ
 * Install-Agent ในสคริปต์นั้นทำ Copy-Item -Path $PSCommandPath ซึ่งต้องการให้ PowerShell รู้ว่ากำลัง
 * รันจากไฟล์จริง (ดู runbook คู่กันที่ docs/agent-computers-remote-push-runbook.md)
 */
export function renderRemotePushScript(): string {
  return `<#
  Agent Computers - remote push installer - SEMed IT
  Pushes the agent installer to multiple machines over PowerShell Remoting (WinRM).
  Works on a workgroup network (no Active Directory required) using shared local admin
  credentials - see docs/agent-computers-remote-push-runbook.md for one-time setup steps
  (enabling WinRM, TrustedHosts, LocalAccountTokenFilterPolicy).

  Usage:
    .\\agent-computers-remote-push.ps1 -ComputerList computers.txt -InstallerPath .\\agent-computers-install.ps1

  -ComputerList   Text file, one hostname or IP per line.
  -InstallerPath  Path to agent-computers-install.ps1 (from the installer .zip downloaded from
                  the Agent Computers page - it already has the report secret embedded).
#>
param(
  [Parameter(Mandatory=$true)] [string]$ComputerList,
  [Parameter(Mandatory=$true)] [string]$InstallerPath
)

$ErrorActionPreference = "Continue"

if (-not (Test-Path $ComputerList)) {
  Write-Host "Computer list file not found: $ComputerList"
  exit 1
}
if (-not (Test-Path $InstallerPath)) {
  Write-Host "Installer script not found: $InstallerPath"
  exit 1
}
$InstallerPath = (Resolve-Path $InstallerPath).Path

$targets = Get-Content $ComputerList | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith("#") }
if ($targets.Count -eq 0) {
  Write-Host "No targets found in $ComputerList"
  exit 1
}

Write-Host "Targets: $($targets.Count)"
$cred = Get-Credential -Message "Local admin credential (same on every target machine)"

$results = @()
foreach ($target in $targets) {
  Write-Host ""
  Write-Host "=== $target ==="

  $wsman = $false
  try {
    Test-WSMan -ComputerName $target -Credential $cred -Authentication Default -ErrorAction Stop | Out-Null
    $wsman = $true
  } catch {
    Write-Host "[UNREACHABLE] WinRM not reachable: $($_.Exception.Message)"
    $results += [PSCustomObject]@{ Computer = $target; Status = "Unreachable" }
    continue
  }

  if ($wsman) {
    try {
      Invoke-Command -ComputerName $target -Credential $cred -FilePath $InstallerPath -ArgumentList "-Install" -ErrorAction Stop
      Write-Host "[OK] Install command completed on $target"
      $results += [PSCustomObject]@{ Computer = $target; Status = "Succeeded" }
    } catch {
      Write-Host "[FAILED] $($_.Exception.Message)"
      $results += [PSCustomObject]@{ Computer = $target; Status = "Failed" }
    }
  }
}

Write-Host ""
Write-Host "=== Summary ==="
$results | Format-Table -AutoSize
$succeeded = ($results | Where-Object { $_.Status -eq "Succeeded" }).Count
$failed = ($results | Where-Object { $_.Status -eq "Failed" }).Count
$unreachable = ($results | Where-Object { $_.Status -eq "Unreachable" }).Count
Write-Host "Succeeded: $succeeded / Failed: $failed / Unreachable: $unreachable"
Write-Host ""
Write-Host "Check the Agent Computers rollout page on the website in a few minutes to confirm each machine reported in."
`;
}
