# SEMed NAS status forwarder - one-time setup (PowerShell 5.1, ASCII only)
#
# Run ONCE in an elevated PowerShell on the always-on PC in the LAN:
#   powershell -ExecutionPolicy Bypass -File .\setup.ps1 `
#     -ReportUrl https://<site>/api/nas/report -Token nas_xxx `
#     -SharePath \\192.168.1.3\nas-Status -SmbUser svc-nasstatus
# It asks for the SMB password (the read-only NAS account), stores both secrets encrypted with
# machine-scope DPAPI (SYSTEM can decrypt; a user-scope secret could not be read by the task),
# locks the folder down to SYSTEM + Administrators, and registers an hourly task running as SYSTEM.
# Re-running it replaces the config and clears the bad-credentials lock.

param(
    [Parameter(Mandatory = $true)][string]$ReportUrl,
    [Parameter(Mandatory = $true)][string]$Token,
    [Parameter(Mandatory = $true)][string]$SharePath,
    [string]$SmbUser = '',
    [System.Security.SecureString]$SmbPassword,
    [string]$FileName = 'status.json',
    [int]$IntervalMinutes = 60,
    [string]$ConfigDir = (Join-Path $env:ProgramData 'SEMedNasForwarder'),
    [string]$TaskName = 'SEMed NAS Status Forwarder'
)

$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$isAdmin = (New-Object Security.Principal.WindowsPrincipal($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw 'Run this script in an elevated (Administrator) PowerShell window.' }
if ($ReportUrl -notmatch '^https://') { Write-Warning 'ReportUrl is not https - the token would travel unencrypted.' }
if ($IntervalMinutes -lt 15) { throw 'IntervalMinutes must be 15 or more.' }

$source = Join-Path $PSScriptRoot 'forward.ps1'
if (-not (Test-Path -LiteralPath $source)) { throw "forward.ps1 not found next to setup.ps1 ($source)" }

function Protect-Text([string]$text) {
    Add-Type -AssemblyName System.Security
    $bytes = [System.Security.Cryptography.ProtectedData]::Protect([System.Text.Encoding]::UTF8.GetBytes($text), $null, 'LocalMachine')
    return [Convert]::ToBase64String($bytes)
}

$smbPassEnc = ''
if ($SmbUser) {
    if (-not $SmbPassword) { $SmbPassword = Read-Host -AsSecureString ("Password of NAS account '{0}'" -f $SmbUser) }
    $plain = (New-Object System.Management.Automation.PSCredential('x', $SmbPassword)).GetNetworkCredential().Password
    if (-not $plain) { throw 'Empty SMB password.' }
    $smbPassEnc = Protect-Text $plain
    $plain = $null
}

New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null
# SYSTEM + Administrators only (SIDs, so it works on non-English Windows)
& icacls.exe $ConfigDir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not restrict permissions on the config folder.' }

Copy-Item -LiteralPath $source -Destination (Join-Path $ConfigDir 'forward.ps1') -Force
$config = [ordered]@{
    ReportUrl  = $ReportUrl
    SharePath  = $SharePath.TrimEnd('\')
    FileName   = $FileName
    SmbUser    = $SmbUser
    SmbPassEnc = $smbPassEnc
    TokenEnc   = (Protect-Text $Token)
}
$config | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $ConfigDir 'config.json') -Encoding ASCII
Remove-Item -LiteralPath (Join-Path $ConfigDir 'smb.lock') -Force -ErrorAction SilentlyContinue

$forward = Join-Path $ConfigDir 'forward.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}"' -f $forward)
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $IntervalMinutes) -RepetitionDuration (New-TimeSpan -Days 3650)
$boot = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
# StartWhenAvailable: a run missed while the PC was off fires as soon as it is back on
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($repeat, $boot) -Principal $principal -Settings $settings -Force | Out-Null

Write-Host 'Installed. Running the task once as SYSTEM to verify...'
Start-ScheduledTask -TaskName $TaskName
$deadline = (Get-Date).AddSeconds(90)
do {
    Start-Sleep -Seconds 3
    $state = (Get-ScheduledTask -TaskName $TaskName).State
} while ($state -eq 'Running' -and (Get-Date) -lt $deadline)

$exit = (Get-ScheduledTaskInfo -TaskName $TaskName).LastTaskResult
$log = Join-Path $ConfigDir 'forward.log'
if (Test-Path -LiteralPath $log) {
    Write-Host 'Last log lines:'
    Get-Content -LiteralPath $log -Tail 3 | ForEach-Object { Write-Host ('  ' + $_) }
}
if ($exit -eq 0) {
    Write-Host 'OK - the NAS status page should show data now.' -ForegroundColor Green
} else {
    Write-Host ("Task finished with exit code {0} (2=config, 3=share login, 4=read file, 5=send). See {1}" -f $exit, $log) -ForegroundColor Yellow
}
