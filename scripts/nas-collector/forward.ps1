# SEMed NAS status forwarder (PowerShell 5.1, ASCII only - do not add non-ASCII text to this file)
#
# Runs as SYSTEM from a Scheduled Task (installed by setup.ps1). Read-only towards the NAS:
#   1. maps the status share with the read-only NAS account
#   2. reads status.json as raw bytes (no ConvertFrom/To-Json - that would truncate deep JSON)
#   3. POSTs the bytes to the web app with the per-NAS bearer token
# If the share cannot be read it still tells the web app ({ok:false,stage,code}) so the page shows
# "forwarder alive, cannot read NAS" instead of going silent.
# Bad SMB credentials write a lock file and stop retrying, so DSM does not auto-block this PC's IP.

param([string]$ConfigDir = (Join-Path $env:ProgramData 'SEMedNasForwarder'))

$ErrorActionPreference = 'Stop'
$MaxBytes = 512KB
$ConfigPath = Join-Path $ConfigDir 'config.json'
$LogPath = Join-Path $ConfigDir 'forward.log'
$LockPath = Join-Path $ConfigDir 'smb.lock'
$DriveName = 'SEMEDNAS'
# Win32 codes that mean "credentials are wrong / account unusable" - retrying only gets this PC blocked
$CredentialErrors = @(5, 86, 1326, 1327, 1330, 1331, 1385, 1909)

function Write-Log([string]$msg) {
    try {
        if ((Test-Path -LiteralPath $LogPath) -and ((Get-Item -LiteralPath $LogPath).Length -gt 200KB)) {
            $tail = Get-Content -LiteralPath $LogPath -Tail 200
            Set-Content -LiteralPath $LogPath -Value $tail -Encoding ASCII
        }
        Add-Content -LiteralPath $LogPath -Value ("{0} {1}" -f (Get-Date).ToString('s'), $msg) -Encoding ASCII
    } catch { }
}

function Unprotect-Text([string]$b64) {
    Add-Type -AssemblyName System.Security
    $bytes = [System.Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($b64), $null, 'LocalMachine')
    return [System.Text.Encoding]::UTF8.GetString($bytes)
}

function Send-Bytes([string]$url, [string]$token, [byte[]]$body) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $req = [Net.HttpWebRequest]::Create($url)
    $req.Method = 'POST'
    $req.ContentType = 'application/json; charset=utf-8'
    $req.Timeout = 60000
    $req.ReadWriteTimeout = 60000
    $req.UserAgent = 'SEMedNasForwarder/1.0'
    $req.Headers.Add('Authorization', 'Bearer ' + $token)
    $req.ContentLength = $body.Length
    $stream = $req.GetRequestStream()
    try { $stream.Write($body, 0, $body.Length) } finally { $stream.Close() }
    try {
        $resp = $req.GetResponse()
    } catch [Net.WebException] {
        if ($_.Exception.Response) { $resp = $_.Exception.Response } else { throw }
    }
    try {
        $reader = New-Object IO.StreamReader($resp.GetResponseStream())
        $text = $reader.ReadToEnd()
        return ("HTTP {0} {1}" -f [int]$resp.StatusCode, $text)
    } finally { $resp.Close() }
}

function Send-CollectorError([string]$url, [string]$token, [string]$stage, [string]$code) {
    $safe = ($code -replace '[^A-Za-z0-9 _.:-]', ' ')
    if ($safe.Length -gt 100) { $safe = $safe.Substring(0, 100) }
    $json = '{"ok":false,"stage":"' + $stage + '","code":"' + $safe + '"}'
    try {
        $r = Send-Bytes $url $token ([System.Text.Encoding]::UTF8.GetBytes($json))
        Write-Log ("reported collector error [{0}: {1}] -> {2}" -f $stage, $safe, $r)
    } catch {
        Write-Log ("could not report collector error [{0}: {1}]: {2}" -f $stage, $safe, $_.Exception.Message)
    }
}

function Get-NativeCode($err) {
    $e = $err.Exception
    while ($e) {
        if ($e -is [System.ComponentModel.Win32Exception]) { return $e.NativeErrorCode }
        $e = $e.InnerException
    }
    return $null
}

if (-not (Test-Path -LiteralPath $ConfigPath)) { Write-Log 'config.json not found - run setup.ps1'; exit 2 }
try {
    $cfg = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
    $token = Unprotect-Text $cfg.TokenEnc
    $url = [string]$cfg.ReportUrl
} catch {
    Write-Log ("cannot load config: {0}" -f $_.Exception.Message)
    exit 2
}

$mapped = $false
try {
    $filePath = Join-Path $cfg.SharePath $cfg.FileName
    if ($cfg.SmbUser) {
        if (Test-Path -LiteralPath $LockPath) {
            Send-CollectorError $url $token 'smb' 'locked after bad credentials - run setup.ps1 again'
            exit 3
        }
        $secure = ConvertTo-SecureString (Unprotect-Text $cfg.SmbPassEnc) -AsPlainText -Force
        $cred = New-Object System.Management.Automation.PSCredential($cfg.SmbUser, $secure)
        try {
            New-PSDrive -Name $DriveName -PSProvider FileSystem -Root $cfg.SharePath -Credential $cred -Scope Script | Out-Null
            $mapped = $true
        } catch {
            $code = Get-NativeCode $_
            if ($code -ne $null -and $CredentialErrors -contains $code) {
                Set-Content -LiteralPath $LockPath -Value ("win32 {0} at {1}" -f $code, (Get-Date).ToString('s')) -Encoding ASCII
            }
            $label = 'connect failed'
            if ($code -ne $null) { $label = 'win32 ' + $code }
            Send-CollectorError $url $token 'smb' $label
            exit 3
        }
        $filePath = $DriveName + ':\' + $cfg.FileName
    }

    try {
        if (-not (Test-Path -LiteralPath $filePath)) { throw 'status file not found' }
        $size = (Get-Item -LiteralPath $filePath).Length
        if ($size -gt $MaxBytes) { throw ('status file too large ' + $size) }
        if ($size -le 0) { throw 'status file empty' }
        [byte[]]$bytes = Get-Content -LiteralPath $filePath -Encoding Byte -ReadCount 0
    } catch {
        Send-CollectorError $url $token 'read' ([string]$_.Exception.Message)
        exit 4
    }

    try {
        $result = Send-Bytes $url $token $bytes
        Write-Log ("sent {0} bytes -> {1}" -f $bytes.Length, $result)
        if ($result -notmatch '^HTTP 2') { exit 5 }
    } catch {
        Write-Log ("send failed: {0}" -f $_.Exception.Message)
        exit 5
    }
} finally {
    if ($mapped) { Remove-PSDrive -Name $DriveName -Force -ErrorAction SilentlyContinue }
}
exit 0
