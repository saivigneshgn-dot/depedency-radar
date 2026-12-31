$ErrorActionPreference = 'Stop'
$dockerCommand = Get-Command docker -ErrorAction SilentlyContinue
if ($dockerCommand) {
    $docker = $dockerCommand.Source
} else {
    $docker = Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
    if (-not (Test-Path -LiteralPath $docker)) {
        $docker = 'C:/Program Files/Docker/Docker/resources/bin/docker.exe'
    }
    if (-not (Test-Path -LiteralPath $docker)) {
        throw 'Docker Desktop was not found.'
    }
}

Push-Location $PSScriptRoot
try {
    & $docker info --format '{{.ServerVersion}}'
    if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and try again.' }

    & $docker compose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Compose configuration failed validation.' }

    & $docker compose up --build -d
    if ($LASTEXITCODE -ne 0) { throw 'Compose build or startup failed.' }

    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        try {
            $health = Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 3
            $web = Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:4173/' -TimeoutSec 3
            if ($health.status -eq 'ok' -and $web.StatusCode -eq 200) {
                $ready = $true
                break
            }
        } catch {}
        Start-Sleep -Seconds 3
    }
    if (-not $ready) { throw 'The API or website did not become ready.' }

    & $docker compose exec -T -e 'TEST_DATABASE_URL=postgresql+psycopg://dependencyradar:local-workspace@database:5432/dependencyradar' api python -m unittest discover -v
    if ($LASTEXITCODE -ne 0) { throw 'The application tests failed.' }

    & $docker compose ps
    Write-Output 'Verification passed. Open http://127.0.0.1:4173/'
} finally {
    Pop-Location
}
