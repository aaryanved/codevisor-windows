& {
  $ErrorActionPreference = "Stop"
  $ProgressPreference = "SilentlyContinue"
  $PSNativeCommandUseErrorActionPreference = $false

  $stableManifestUrl = "https://updates.codevisor.dev/server/stable.json"
  $releaseDownloadBase = "https://github.com/851-labs/codevisor/releases/download"

  function Write-Step($text) {
    Write-Host "==> " -ForegroundColor Green -NoNewline
    Write-Host $text
  }

  function Write-Note($text) { Write-Host "    $text" }

  function Get-Setting($name, $default) {
    $value = [Environment]::GetEnvironmentVariable("CODEVISOR_$name")
    if ($value) { $value } else { $default }
  }

  function Get-Folder($name, $default) {
    $path = Get-Setting $name $default
    $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($path).TrimEnd("\")
  }

  function Save-Url($url, $path) {
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $path -Headers @{ "Cache-Control" = "no-cache" }
  }

  function Resolve-Version {
    $requested = Get-Setting "VERSION"
    if ($requested) { return $requested -replace "^v", "" }
    $manifest = "$tempDir\stable.json"
    try {
      Save-Url $stableManifestUrl $manifest
    } catch {
      throw "could not fetch the latest stable release from $stableManifestUrl; retry or set CODEVISOR_VERSION"
    }
    $stable = (Get-Content -Raw $manifest | ConvertFrom-Json).version
    if ($stable -notmatch "^v?(\d+\.\d+\.\d+)$") {
      throw "could not parse a stable version from $stableManifestUrl; retry or set CODEVISOR_VERSION"
    }
    $Matches[1]
  }

  function Save-ServerArchive {
    $base = Get-Setting "SERVER_ARCHIVE_BASE" "$releaseDownloadBase/v$version"
    $url = "$base/codevisor-server-win32-x64.tar.gz"
    Write-Step "Downloading $url"
    Save-Url $url $archive
    Save-Url "$url.sha256" "$archive.sha256"
    $expected = (-split (Get-Content -Raw "$archive.sha256"))[0]
    $actual = (Get-FileHash -Algorithm SHA256 $archive).Hash
    if ($actual -ne $expected) { throw "checksum mismatch: expected $expected, got $actual" }
    Write-Step "Checksum verified"
  }

  function Remove-Folder($path) {
    if (-not (Test-Path -LiteralPath $path)) { return }
    $longPath = if ($path.StartsWith("\\")) { "\\?\UNC\$($path.Substring(2))" } else { "\\?\$path" }
    Remove-Item -LiteralPath $longPath -Recurse -Force -ErrorAction SilentlyContinue
  }

  function Remove-LeftoverFolders {
    $runIdPattern = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"
    $pattern = "^$([regex]::Escape($installName))\.(old|new)-$runIdPattern$"
    Get-ChildItem -LiteralPath $parentDir -Directory -ErrorAction Ignore |
      Where-Object Name -match $pattern |
      ForEach-Object { Remove-Folder $_.FullName }
  }

  function Expand-ServerArchive {
    Write-Step "Extracting to $installDir"
    New-Item -ItemType Directory -Force $incomingDir | Out-Null
    & "$env:SystemRoot\System32\tar.exe" -xzf $archive -C $incomingDir
    if ($LASTEXITCODE -ne 0) { throw "could not extract $archive" }
  }

  function Test-ServerProcess {
    $recorded = [string](Get-Content -LiteralPath $pidFile -ErrorAction Ignore)
    if ($recorded -notmatch "^\d{1,9}$") { return $false }
    $process = Get-Process -Id $recorded -ErrorAction Ignore | Where-Object Path -eq $node
    if (-not $process) { Remove-Item -LiteralPath $pidFile }
    [bool]$process
  }

  function Stop-InstalledServer {
    if (-not (Test-Path -LiteralPath $cli)) { return $false }
    if (-not (Test-ServerProcess)) {
      & $node $cli status --json @portArguments | Out-Null
      if ($LASTEXITCODE -ne 0) { return $false }
    }
    & $node $cli stop @portArguments | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "could not stop the installed codevisor-server" }
    $true
  }

  function Invoke-WithoutRequestedVersion($command) {
    $requested = $env:CODEVISOR_VERSION
    $env:CODEVISOR_VERSION = $null
    try {
      & $node $cli $command @portArguments
    } finally {
      $env:CODEVISOR_VERSION = $requested
    }
  }

  function Start-InstalledServer {
    Write-Step "Starting codevisor-server"
    Invoke-WithoutRequestedVersion start
    if ($LASTEXITCODE -ne 0) { throw "codevisor-server did not start" }
  }

  function Switch-InstalledServer {
    $replaces = Test-Path -LiteralPath $installDir
    try {
      if ($replaces) { Rename-Item -LiteralPath $installDir $outgoingName }
      Rename-Item -LiteralPath $incomingDir $installName
    } catch {
      $reason = $_.Exception.Message
      if ($replaces -and -not (Test-Path -LiteralPath $installDir)) {
        Rename-Item -LiteralPath "$parentDir\$outgoingName" $installName
      }
      if ($wasRunning) { Start-InstalledServer }
      throw "could not replace $installDir; close the programs running from it and retry ($reason)"
    }
  }

  function Format-CommandPath($path) {
    $escaped = $path.Replace("%", "%%")
    $profileDir = "$env:USERPROFILE\".Replace("%", "%%")
    if (-not $escaped.StartsWith($profileDir, "OrdinalIgnoreCase")) { return $escaped }
    "%USERPROFILE%\" + $escaped.Substring($profileDir.Length)
  }

  function Write-CommandFile($path, $lines) {
    $codePage = Get-ItemPropertyValue "HKLM:\SYSTEM\CurrentControlSet\Control\Nls\CodePage" OEMCP
    $text = -join ($lines | ForEach-Object { "@$_`r`n" })
    $encoding = [Text.Encoding]::GetEncoding([int]$codePage)
    $bytes = $encoding.GetBytes($text)
    if ($encoding.GetString($bytes) -cne $text) {
      throw "$path can't name a folder with characters outside code page $codePage"
    }
    [IO.File]::WriteAllBytes($path, $bytes)
  }

  function Write-Launcher($name) {
    $target = Format-CommandPath "$installDir\bin\$name.cmd"
    Write-CommandFile "$binDir\$name.cmd" "`"$target`" %*"
  }

  function Add-Commands {
    New-Item -ItemType Directory -Force $binDir, $dataDir, $logsDir | Out-Null
    foreach ($name in "codevisor", "codevisor-server", "codevisor-terminal-proxy") {
      Write-Launcher $name
    }
    Write-Step "Added codevisor to $binDir"
  }

  function Register-LogonTask {
    $script = "start-at-logon.cmd"
    Write-CommandFile "$dataDir\$script" @(
      if (Get-Setting "DATA_DIR") { "set `"CODEVISOR_DATA_DIR=$(Format-CommandPath $dataDir)`"" }
      if (Get-Setting "LOGS_DIR") { "set `"CODEVISOR_LOGS_DIR=$(Format-CommandPath $logsDir)`"" }
      "`"$(Format-CommandPath $node)`" `"$(Format-CommandPath $cli)`" $(@("start") + $portArguments)"
    )
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $task = @{
      TaskName = "Codevisor server ($env:USERDOMAIN $env:USERNAME)"
      Description = "Starts the Codevisor server when you sign in"
      Action = New-ScheduledTaskAction "$env:SystemRoot\System32\conhost.exe" `
        "--headless cmd.exe /d /c .\$script" $dataDir
      Trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
      Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -ExecutionTimeLimit 0 -Priority 4
    }
    Register-ScheduledTask @task -Force -ErrorAction Stop | Out-Null
  }

  function Enable-StartAtLogon {
    if ((Get-Setting "NO_SERVICE") -eq "1") { return $false }
    try {
      Register-LogonTask
      Write-Step "codevisor-server starts when you sign in to Windows"
      $true
    } catch {
      Write-Note "note: could not add a task that starts it when you sign in ($($_.Exception.Message))"
      $false
    }
  }

  function Join-Account($invite) {
    Start-InstalledServer
    Write-Step "Joining your Codevisor account"
    $machineName = Get-Setting "MACHINE_NAME"
    $nameArguments = @(if ($machineName) { "--name", $machineName })
    $invite | & $node $cli auth login --invite - @nameArguments @portArguments
    if ($LASTEXITCODE -ne 0) { throw "this machine did not join your account" }
  }

  function Complete-Setup {
    $invite = Get-Setting "INVITE"
    if ($invite) {
      Remove-Item Env:CODEVISOR_INVITE
      try {
        return Join-Account $invite
      } catch {
        $env:CODEVISOR_INVITE = $invite
        throw
      }
    }
    if ($wasRunning -or $startsAtLogon) { Start-InstalledServer }
    $canPrompt = -not ([Console]::IsInputRedirected -or [Console]::IsOutputRedirected)
    if ($canPrompt -and (Get-Setting "NO_SETUP") -ne "1") {
      Write-Step "Finishing setup"
      Invoke-WithoutRequestedVersion setup
      if ($LASTEXITCODE -eq 0) { return }
    }
    Write-Note "Finish onboarding with: $command setup"
  }

  if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64") {
    throw "unsupported architecture: $env:PROCESSOR_ARCHITECTURE (need 64-bit PowerShell on an x64 PC)"
  }
  if ([int][Net.ServicePointManager]::SecurityProtocol -ne 0) {
    [Net.ServicePointManager]::SecurityProtocol =
      [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  }

  $installDir = Get-Folder "INSTALL_DIR" "$env:USERPROFILE\.codevisor\server"
  $binDir = Get-Folder "BIN_DIR" "$env:USERPROFILE\.local\bin"
  $dataDir = Get-Folder "DATA_DIR" "$env:USERPROFILE\.codevisor\data"
  $logsDir = Get-Folder "LOGS_DIR" "$env:USERPROFILE\.codevisor\logs"
  if (Get-Setting "DATA_DIR") { $env:CODEVISOR_DATA_DIR = $dataDir }
  if (Get-Setting "LOGS_DIR") { $env:CODEVISOR_LOGS_DIR = $logsDir }
  $port = Get-Setting "PORT"
  $portArguments = @(if ($port) { "--port", $port })
  $node = "$installDir\bin\node.exe"
  $cli = "$installDir\cli.js"
  $pidFile = "$dataDir\server.pid"
  $parentDir = Split-Path $installDir
  $installName = Split-Path -Leaf $installDir
  $runId = [Guid]::NewGuid()
  $incomingDir = "$installDir.new-$runId"
  $outgoingName = "$installName.old-$runId"
  if ((Get-ChildItem -LiteralPath $installDir -ErrorAction Ignore) -and -not (Test-Path -LiteralPath $cli)) {
    throw "$installDir has files that are not a Codevisor server; move them or set CODEVISOR_INSTALL_DIR"
  }

  $tempDir = Join-Path ([IO.Path]::GetTempPath()) "codevisor-$runId"
  $archive = "$tempDir\codevisor-server.tar.gz"
  New-Item -ItemType Directory $tempDir | Out-Null
  try {
    $version = Resolve-Version
    Write-Step "Installing codevisor-server $version (win32-x64)"
    Save-ServerArchive
    Expand-ServerArchive
    Add-Commands
    $wasRunning = Stop-InstalledServer
    Switch-InstalledServer
  } finally {
    Remove-Folder $tempDir
    Remove-Folder $incomingDir
  }
  Remove-LeftoverFolders

  $command = "codevisor"
  if (($env:PATH -split ";").TrimEnd("\") -notcontains $binDir) {
    $command = "& `"$binDir\codevisor.cmd`""
    Write-Note "note: $binDir is not on your PATH"
  }
  Write-Step "codevisor-server $version installed"
  $startsAtLogon = Enable-StartAtLogon
  if (-not $startsAtLogon) { Write-Note "Start it with: $command start" }
  Complete-Setup
}
