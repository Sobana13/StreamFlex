$ErrorActionPreference = "Stop"

$namespace = "default"
$deployment = "streamflex-canary"
$serviceUrl = "http://localhost:8083"

Write-Host "Checking StreamFlex Canary health..."

try {
    $response = Invoke-WebRequest `
        -Uri $serviceUrl `
        -TimeoutSec 5 `
        -UseBasicParsing

    if ($response.StatusCode -ne 200) {
        throw "Unexpected HTTP status"
    }

    Write-Host "Canary is healthy. No rollback needed."
    exit 0
}
catch {
    Write-Host "Canary health check failed."
    Write-Host "Rollback requires manual confirmation."

    $confirmation = Read-Host "Type ROLLBACK to scale down Canary"

    if ($confirmation -ne "ROLLBACK") {
        Write-Host "Rollback cancelled. Deployment unchanged."
        exit 0
    }

    kubectl scale deployment $deployment `
        --replicas=0 `
        --namespace $namespace

    if ($LASTEXITCODE -ne 0) {
        throw "Rollback command failed."
    }

    Write-Host "Canary rollback completed."
}