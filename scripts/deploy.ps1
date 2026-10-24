# Deploy da InvestIA para Cloud Run.
# Uso:
#   .\scripts\deploy.ps1 -OpenRouterApiKey "sk-..." -InvestiaApiKey "chave-alta-entropia"
# Requisitos: gcloud autenticado no projeto, docker instalado.
param(
    [Parameter(Mandatory = $true)]
    [string]$OpenRouterApiKey,
    [Parameter(Mandatory = $true)]
    [string]$InvestiaApiKey,
    [string]$ProjectId = "portfolio-anderson-agentes",
    [string]$Region = "us-central1",
    [string]$Repo = "investia",
    [string]$ServiceBackend = "investia-backend",
    [string]$ServiceFrontend = "investia-frontend"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Registry = "$Region-docker.pkg.dev/$ProjectId/$Repo"
$TagBackend = "$Registry/backend:latest"
$TagFrontend = "$Registry/frontend:latest"

Write-Host "==> Auth docker com o Artifact Registry ($Registry)"
gcloud auth configure-docker $Region-docker.pkg.dev --quiet

Write-Host "==> Build e push do BACKEND"
Push-Location $Root
try {
    docker build -t $TagBackend -f Dockerfile .
    docker push $TagBackend
} finally {
    Pop-Location
}

Write-Host "==> Deploy do BACKEND ($ServiceBackend)"
gcloud run deploy $ServiceBackend `
    --image $TagBackend `
    --project $ProjectId --region $Region `
    --port 8080 --cpu 1 --memory 1Gi `
    --min-instances 0 --max-instances 1 `
    --allow-unauthenticated `
    --set-env-vars "OPENROUTER_API_KEY=$OpenRouterApiKey,OPENROUTER_MODEL=~deepseek/deepseek-v4-flash-latest,INVESTIA_API_KEY=$InvestiaApiKey,LANGGRAPH_AUTH_TYPE=noop,LANGGRAPH_RUNTIME_EDITION=inmem"

$BackendUrl = gcloud run services describe $ServiceBackend --project $ProjectId --region $Region --format="value(status.url)"
Write-Host "Backend URL: $BackendUrl"

Write-Host "==> Build e push do FRONTEND (same-origin; nginx faz o proxy)"
Push-Location (Join-Path $Root "frontend")
try {
    docker build -t $TagFrontend -f Dockerfile .
    docker push $TagFrontend
} finally {
    Pop-Location
}

Write-Host "==> Deploy do FRONTEND ($ServiceFrontend)"
gcloud run deploy $ServiceFrontend `
    --image $TagFrontend `
    --project $ProjectId --region $Region `
    --port 8080 `
    --allow-unauthenticated `
    --set-env-vars "BACKEND_URL=$BackendUrl,INVESTIA_API_KEY=$InvestiaApiKey"

$FrontendUrl = gcloud run services describe $ServiceFrontend --project $ProjectId --region $Region --format="value(status.url)"
Write-Host ""
Write-Host "Frontend: $FrontendUrl"
Write-Host "Backend:  $BackendUrl"
