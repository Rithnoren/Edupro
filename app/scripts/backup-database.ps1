param(
  [string]$BackupDirectory = (Join-Path $env:LOCALAPPDATA 'Schoolama\Backups'),
  [ValidatePattern('^[A-Za-z0-9_.-]+$')][string]$Container = 'edupro-db',
  [ValidatePattern('^[A-Za-z0-9_.-]+$')][string]$Database = 'edupro',
  [ValidatePattern('^[A-Za-z0-9_.-]+$')][string]$DatabaseUser = 'edupro',
  [int]$RetentionDays = 30
)

$ErrorActionPreference = 'Stop'
if ($RetentionDays -lt 1) { throw 'RetentionDays must be at least one.' }
if (-not (Test-Path -LiteralPath $BackupDirectory -PathType Container)) {
  throw "The private backup directory does not exist: $BackupDirectory"
}
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = Get-Acl -LiteralPath $BackupDirectory
if (-not $acl.AreAccessRulesProtected -or $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $identity.Value) {
  throw 'The backup directory must be owned by this user and have protected permissions.'
}
$rules = $acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])
foreach ($rule in $rules) {
  if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -ne $identity.Value) {
    throw 'The backup directory grants another account access; secure it before continuing.'
  }
}

$timestamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssfffZ')
$name = "schoolama-$timestamp-$([guid]::NewGuid().ToString('N')).dump"
$destination = Join-Path $BackupDirectory $name
$partial = "$destination.partial"

try {
  $start = New-Object System.Diagnostics.ProcessStartInfo
  $start.FileName = 'docker'
  $start.Arguments = "exec $Container pg_dump -U $DatabaseUser --format=custom --no-owner --no-acl $Database"
  $start.UseShellExecute = $false
  $start.CreateNoWindow = $true
  $start.RedirectStandardOutput = $true
  $start.RedirectStandardError = $true
  $process = [System.Diagnostics.Process]::Start($start)
  $errorOutput = $process.StandardError.ReadToEndAsync()
  $file = [System.IO.File]::Open($partial, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
  try { $process.StandardOutput.BaseStream.CopyTo($file) } finally { $file.Dispose() }
  $process.WaitForExit()
  if ($process.ExitCode -ne 0) { throw "pg_dump failed: $($errorOutput.GetAwaiter().GetResult())" }

  $verify = New-Object System.Diagnostics.ProcessStartInfo
  $verify.FileName = 'docker'
  $verify.Arguments = "exec -i $Container pg_restore --list"
  $verify.UseShellExecute = $false
  $verify.CreateNoWindow = $true
  $verify.RedirectStandardInput = $true
  $verify.RedirectStandardOutput = $true
  $verify.RedirectStandardError = $true
  $check = [System.Diagnostics.Process]::Start($verify)
  $checkOutput = $check.StandardOutput.ReadToEndAsync()
  $checkError = $check.StandardError.ReadToEndAsync()
  $inputFile = [System.IO.File]::OpenRead($partial)
  try { $inputFile.CopyTo($check.StandardInput.BaseStream) } finally { $inputFile.Dispose(); $check.StandardInput.Close() }
  $check.WaitForExit()
  if ($check.ExitCode -ne 0) { throw "Backup verification failed: $($checkError.GetAwaiter().GetResult())" }
  if (-not $checkOutput.GetAwaiter().GetResult().Contains('TABLE')) { throw 'Backup contains no table definitions.' }

  [System.IO.File]::Move($partial, $destination)
  $cutoff = (Get-Date).ToUniversalTime().AddDays(-$RetentionDays)
  Get-ChildItem -LiteralPath $BackupDirectory -File | Where-Object {
    $_.Name -match '^schoolama-\d{8}T\d{9}Z-[a-f0-9]{32}\.dump$' -and $_.LastWriteTimeUtc -lt $cutoff
  } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -ErrorAction Stop }
  Write-Output "Backup created and archive checked: $destination"
} finally {
  if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Force }
}
