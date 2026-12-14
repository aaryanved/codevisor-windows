$global:__codevisor = @{
  Prompt = $function:prompt
  ReadLine = $function:PSConsoleHostReadLine
  Running = $false
  LastError = $null
}

function global:__codevisor_report([string]$Text) {
  $Host.UI.Write("$([char]27)]$Text$([char]7)")
}

function global:__codevisor_title([string]$Text) {
  __codevisor_report "2;$($Text -replace '[\x00-\x1f\x7f]', ' ')"
}

function global:__codevisor_finished([bool]$Succeeded, $ExitCode) {
  $state = $global:__codevisor
  if (-not $state.Running) { return }
  $state.Running = $false
  $status = 0
  if (-not $Succeeded) {
    $programFailed = $ExitCode -and [object]::ReferenceEquals($global:Error[0], $state.LastError)
    $status = if ($programFailed) { $ExitCode } else { 1 }
  }
  __codevisor_report "133;D;$status"
}

function global:__codevisor_folder {
  $location = $ExecutionContext.SessionState.Path.CurrentLocation
  if ($location.Provider.Name -eq 'FileSystem') {
    $folder = [Uri]$location.ProviderPath
    if (-not $folder.IsUnc) { __codevisor_report "7;$($folder.AbsoluteUri)" }
  }
  if ($global:__codevisor.ReadLine) { __codevisor_title $location.Path }
}

function global:prompt {
  $__codevisor_succeeded = $?
  Set-StrictMode -Off
  $__codevisor_exitCode = $global:LASTEXITCODE

  __codevisor_finished $__codevisor_succeeded $__codevisor_exitCode
  if ($global:__codevisor.ReadLine) { __codevisor_report '133;A' }
  __codevisor_folder

  $global:LASTEXITCODE = $__codevisor_exitCode
  if (-not $__codevisor_succeeded) { Write-Error 'failed' -ErrorAction Ignore }
  $__codevisor_text = "$(@(& $global:__codevisor.Prompt)[0])"
  if ($__codevisor_text -eq '') { $__codevisor_text = 'PS>' }
  $global:LASTEXITCODE = $__codevisor_exitCode
  if ($global:__codevisor.ReadLine) { $__codevisor_text += "$([char]27)]133;B$([char]7)" }
  $__codevisor_text
}

if ($global:__codevisor.ReadLine) {
  function global:PSConsoleHostReadLine {
    $line = & $global:__codevisor.ReadLine
    Set-StrictMode -Off
    __codevisor_finished $true 0
    if ("$line".Trim() -ne '') {
      $global:__codevisor.Running = $true
      $global:__codevisor.LastError = $global:Error[0]
      __codevisor_title $line
      __codevisor_report '133;C'
    }
    $line
  }
}
