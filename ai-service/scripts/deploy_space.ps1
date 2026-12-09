<#
Deploys ai-service/ to a Hugging Face Space (Docker SDK).

One-time setup (see docs/progress/phase-b-thu3-sun6-report.md, section M2):
  1. Create the Space on huggingface.co: SDK "Docker", template "Blank", hardware "CPU basic" (free).
  2. Create a Hugging Face token with WRITE permission (Settings -> Access Tokens).

Run from the repo root:
  powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_space.ps1 -Space <hf-username>/ecoresolve-ai

Git asks for a username (your HF username) and a password (paste the WRITE token).
The Space then builds the Docker image (about 10-15 minutes the first time).
#>
param(
    [Parameter(Mandatory = $true)][string]$Space  # e.g. aakash/ecoresolve-ai
)
$ErrorActionPreference = 'Stop'
$src = Resolve-Path (Join-Path $PSScriptRoot '..')
$work = Join-Path $env:TEMP "hf-space-$([guid]::NewGuid().ToString('N').Substring(0, 8))"

git clone "https://huggingface.co/spaces/$Space" $work
if ($LASTEXITCODE -ne 0) { throw "Could not clone the Space. Does https://huggingface.co/spaces/$Space exist?" }

# Replace the Space's content with the service (keep its .git folder)
Get-ChildItem $work -Force | Where-Object { $_.Name -ne '.git' } | Remove-Item -Recurse -Force
Copy-Item (Join-Path $src 'Dockerfile') $work
Copy-Item (Join-Path $src '.dockerignore') $work
Copy-Item (Join-Path $src 'requirements.txt') $work
Copy-Item (Join-Path $src 'space\README.md') (Join-Path $work 'README.md')
Copy-Item (Join-Path $src 'app') $work -Recurse
Copy-Item (Join-Path $src 'knowledge_base') $work -Recurse
Get-ChildItem $work -Recurse -Directory -Filter '__pycache__' | Remove-Item -Recurse -Force

Push-Location $work
try {
    git add -A
    $commit = (git -C $src rev-parse --short HEAD)
    git commit -m "Deploy ai-service from $commit"
    git push
    Write-Host "Pushed. Watch the build: https://huggingface.co/spaces/$Space"
    $sub = $Space.Replace('/', '-').Replace('_', '-').ToLower()
    Write-Host "When it is Running, check: https://$sub.hf.space/health"
} finally {
    Pop-Location
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
