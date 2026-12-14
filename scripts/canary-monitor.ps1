$ErrorActionPreference = "Stop"

$failureCount = 0
$maxFailures = 3

while ($true) {
    Write-Host "`n--- Canary Health Check ---"

    try {
        $response = Invoke-WebRequest `
            -Uri "http://localhost:8083" `
            -TimeoutSec 5 `
            -UseBasicParsing

        if ($response.StatusCode -eq 200) {
            $failureCount = 0
            Write-Host "Canary is healthy. No rollback needed."
        }
        else {
            $failureCount++
            Write-Host "Health check failed. Count: $failureCount"
        }
    }
    catch {
        $failureCount++
        Write-Host "Health check failed. Count: $failureCount"
    }

    if ($failureCount -ge $maxFailures) {
        Write-Host "Three consecutive failures detected."
        Write-Host "Starting canary rollback..."

        & "$PSScriptRoot\canary-rollback.ps1"
        break
    }

    Start-Sleep -Seconds 30
}