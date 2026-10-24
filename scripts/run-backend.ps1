# Sobe o backend da InvestIA: LangGraph API em http://127.0.0.1:2024
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$LangGraph = Join-Path $Root "venv\Scripts\langgraph.exe"

Start-Process -FilePath $LangGraph `
    -ArgumentList @("dev", "--port", "2024", "--host", "127.0.0.1", "--no-browser") `
    -WorkingDirectory $Root -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $Root "langgraph-dev.log") `
    -RedirectStandardError (Join-Path $Root "langgraph-dev.log")

Write-Host "Backend:  http://127.0.0.1:2024"
Write-Host "Health:   http://127.0.0.1:2024/ok  (padrao do LangGraph)"
Write-Host "Frontend: o .env.local ja aponta para http://localhost:2024"
