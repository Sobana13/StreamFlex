[CmdletBinding()]
param(
    [ValidateSet("smoke", "load", "soak")]
    [string]$Mode = "smoke",

    [ValidateSet("stable", "canary")]
    [string]$Target = "stable",

    [string]$Uri,

    [ValidateRange(1, 2)]
    [int]$VirtualUsers = 1,

    [ValidateRange(0, 300)]
    [int]$DurationSeconds = 0,

    [ValidateRange(1, 100)]
    [int]$RequestCount = 5,

    [ValidateRange(1, 30)]
    [int]$TimeoutSeconds = 5,

    [string]$OutputDirectory
)

if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $OutputDirectory = Join-Path $PSScriptRoot "results"
}

$targetUri = $Uri
if ([string]::IsNullOrWhiteSpace($targetUri)) {
    if ($Target -eq "stable") {
        $targetUri = "http://127.0.0.1:18080/"
    }
    else {
        $targetUri = "http://127.0.0.1:18081/"
    }
}

$parsedUri = $null
if (-not [System.Uri]::TryCreate($targetUri, [System.UriKind]::Absolute, [ref]$parsedUri) -or
    ($parsedUri.Scheme -ne "http" -and $parsedUri.Scheme -ne "https")) {
    throw "Uri must be an absolute HTTP or HTTPS URL."
}

$effectiveDurationSeconds = 0
if ($Mode -ne "smoke") {
    $effectiveDurationSeconds = $DurationSeconds
    if ($effectiveDurationSeconds -eq 0) {
        if ($Mode -eq "load") {
            $effectiveDurationSeconds = 30
        }
        else {
            $effectiveDurationSeconds = 120
        }
    }
}

$workerScript = {
    param(
        [string]$TargetUri,
        [string]$TestMode,
        [int]$UserCount,
        [int]$SmokeRequestCount,
        [int]$RunDurationSeconds,
        [int]$RequestTimeoutSeconds,
        [int]$WorkerIndex,
        [string]$TargetName
    )

    Add-Type -AssemblyName System.Net.Http
    $client = [System.Net.Http.HttpClient]::new()
    $client.Timeout = [TimeSpan]::FromSeconds($RequestTimeoutSeconds)

    function Invoke-RequestSample {
        $startedAt = [DateTime]::UtcNow
        $timer = [System.Diagnostics.Stopwatch]::StartNew()
        $response = $null
        $statusCode = $null
        $requestError = $null
        $success = $false

        try {
            $response = $client.GetAsync($TargetUri).GetAwaiter().GetResult()
            $statusCode = [int]$response.StatusCode
            $null = $response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
            $success = $statusCode -ge 200 -and $statusCode -lt 400
            if (-not $success) {
                $requestError = "HTTP $statusCode"
            }
        }
        catch {
            $requestError = $_.Exception.GetBaseException().Message
        }
        finally {
            $timer.Stop()
            if ($null -ne $response) {
                $response.Dispose()
            }
        }

        [pscustomobject]@{
            timestampUtc   = $startedAt.ToString("o")
            target         = $TargetName
            statusCode     = $statusCode
            success        = $success
            responseTimeMs = [Math]::Round($timer.Elapsed.TotalMilliseconds, 2)
            error          = $requestError
        }
    }

    try {
        if ($TestMode -eq "smoke") {
            for ($requestIndex = $WorkerIndex; $requestIndex -lt $SmokeRequestCount; $requestIndex += $UserCount) {
                Invoke-RequestSample
            }
        }
        else {
            $deadline = [DateTime]::UtcNow.AddSeconds($RunDurationSeconds)
            while ([DateTime]::UtcNow -lt $deadline) {
                Invoke-RequestSample
                Start-Sleep -Seconds 1
            }
        }
    }
    finally {
        $client.Dispose()
    }
}

$jobs = @()
try {
    for ($workerIndex = 0; $workerIndex -lt $VirtualUsers; $workerIndex++) {
        $jobs += Start-Job -ScriptBlock $workerScript -ArgumentList @(
            $targetUri,
            $Mode,
            $VirtualUsers,
            $RequestCount,
            $effectiveDurationSeconds,
            $TimeoutSeconds,
            $workerIndex,
            $Target
        )
    }

    Wait-Job -Job $jobs | Out-Null
    $failedJobs = @($jobs | Where-Object { $_.State -ne "Completed" })
    $results = @()
    foreach ($job in $jobs) {
        $results += @(Receive-Job -Job $job -ErrorAction Continue)
    }
}
finally {
    if ($jobs.Count -gt 0) {
        Remove-Job -Job $jobs -Force -ErrorAction SilentlyContinue
    }
}

if ($failedJobs.Count -gt 0) {
    $jobErrors = $failedJobs | ForEach-Object { "$($_.Name): $($_.State) - $($_.ChildJobs[0].JobStateInfo.Reason)" }
    throw "One or more request workers failed: $($jobErrors -join '; ')"
}

$latencies = @($results | ForEach-Object { [double]$_.responseTimeMs } | Sort-Object)
$averageMs = $null
$medianMs = $null
$p95Ms = $null
$maxMs = $null

if ($latencies.Count -gt 0) {
    $averageMs = [Math]::Round((($latencies | Measure-Object -Average).Average), 2)
    $maxMs = [Math]::Round($latencies[-1], 2)
    if (($latencies.Count % 2) -eq 0) {
        $middle = [int]($latencies.Count / 2)
        $medianMs = [Math]::Round((($latencies[$middle - 1] + $latencies[$middle]) / 2), 2)
    }
    else {
        $medianMs = [Math]::Round($latencies[[int][Math]::Floor($latencies.Count / 2)], 2)
    }

    $p95Index = [int][Math]::Max(0, [Math]::Ceiling($latencies.Count * 0.95) - 1)
    $p95Ms = [Math]::Round($latencies[$p95Index], 2)
}

$successfulRequests = @($results | Where-Object { $_.success }).Count
$failedRequests = $results.Count - $successfulRequests
$successRatePercent = 0
if ($results.Count -gt 0) {
    $successRatePercent = [Math]::Round(($successfulRequests / $results.Count) * 100, 2)
}

$report = [ordered]@{
    generatedAtUtc       = [DateTime]::UtcNow.ToString("o")
    target               = $Target
    uri                  = $targetUri
    mode                 = $Mode
    virtualUsers         = $VirtualUsers
    durationSeconds      = $effectiveDurationSeconds
    requests             = $results.Count
    successfulRequests   = $successfulRequests
    failedRequests       = $failedRequests
    successRatePercent   = $successRatePercent
    averageResponseMs    = $averageMs
    medianResponseMs     = $medianMs
    p95ResponseMs        = $p95Ms
    maxResponseMs        = $maxMs
    errors               = @($results | Where-Object { -not $_.success } | Select-Object timestampUtc, statusCode, responseTimeMs, error)
    samples              = $results
}

New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$reportName = "streamflex-{0}-{1}-{2}.json" -f $Target, $Mode, (Get-Date -Format "yyyyMMdd-HHmmss-fff")
$reportPath = Join-Path $OutputDirectory $reportName
$report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $reportPath -Encoding UTF8

$reportObject = [pscustomobject]$report
$reportObject | Select-Object target, mode, uri, virtualUsers, durationSeconds, requests, successfulRequests, failedRequests, successRatePercent, averageResponseMs, medianResponseMs, p95ResponseMs, maxResponseMs | Format-List
Write-Output "Evidence: $reportPath"

if ($failedRequests -gt 0) {
    exit 1
}
