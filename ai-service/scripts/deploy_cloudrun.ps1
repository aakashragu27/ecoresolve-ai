<#
Deploys ai-service/ to Google Cloud Run (replaces the Hugging Face Space, which
now needs a paid PRO plan for Docker Spaces; see docs/progress/ai-hosting-fix.md).

No Docker needed on this laptop: Cloud Build builds the image from ai-service/Dockerfile.

One-time setup (guide, step B1-B4):
  1. Google Cloud project with billing linked (free tier covers this service).
  2. Google Cloud CLI installed, then:  gcloud auth login
                                       gcloud config set project <project-id>

Run from the repo root:
  powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_cloudrun.ps1
  powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_cloudrun.ps1 -Memory 3Gi   # if the logs show "out of memory"
  powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_cloudrun.ps1 -MinInstances 1  # demo day: no cold starts (billed while idle)
#>
param(
    [string]$Service = 'ecoresolve-ai',
    [string]$Region = 'us-central1',   # a Tier 1 region: cheapest, free tier applies
    [string]$Memory = '2Gi',           # models need about 0.6 GB; 2 GiB leaves room for torch at inference
    [int]$MinInstances = 0,            # 0 = sleeps when idle (free). 1 = always warm, uses trial credit
    [int]$Cpu = 1                      # 2 shortens the cold start (CLIP took 58-81 s to load on 1 vCPU)
)
$ErrorActionPreference = 'Stop'
$src = Resolve-Path (Join-Path $PSScriptRoot '..')

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
    throw 'gcloud not found. Install the Google Cloud CLI (guide step B2) and open a new terminal.'
}
$project = (gcloud config get-value project 2>$null)
if (-not $project) { throw 'No project set. Run: gcloud config set project <project-id>' }
Write-Host "Project: $project  Service: $Service  Region: $Region  Memory: $Memory  CPU: $Cpu  Min instances: $MinInstances"

# APIs that "deploy --source" needs (no-op if already on)
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
if ($LASTEXITCODE -ne 0) { throw 'Could not enable the APIs. Is billing linked to the project?' }

# Source deploys build as the Compute Engine default service account. New projects
# no longer give it any roles automatically, so the build fails with 403
# "default service account is missing required IAM permissions" (issues-log #11).
# Granting the same role twice is harmless, so this runs on every deploy.
$number = (gcloud projects describe $project --format 'value(projectNumber)')
$buildSa = "$number-compute@developer.gserviceaccount.com"
foreach ($role in 'roles/run.builder', 'roles/serviceusage.serviceUsageConsumer') {
    gcloud projects add-iam-policy-binding $project `
        --member "serviceAccount:$buildSa" --role $role --condition None --quiet --format none
    if ($LASTEXITCODE -ne 0) { throw "Could not grant $role to $buildSa. Are you the project Owner?" }
}
Write-Host "Build service account $buildSa has roles/run.builder (new grants take 1-2 min to apply)"

# --max-instances 1 caps cost; --min-instances 0 lets it sleep (free when idle);
# --cpu-boost speeds up the model load on a cold start; --timeout 300 lets a
# request that arrives during a cold start wait for it (the API retries too).
gcloud run deploy $Service `
    --source $src `
    --region $Region `
    --port 7860 `
    --memory $Memory `
    --cpu $Cpu `
    --cpu-boost `
    --min-instances $MinInstances `
    --max-instances 1 `
    --concurrency 4 `
    --timeout 300 `
    --allow-unauthenticated `
    --quiet
if ($LASTEXITCODE -ne 0) { throw 'Deploy failed. Read the Cloud Build log link printed above.' }

$url = (gcloud run services describe $Service --region $Region --format 'value(status.url)')
Write-Host ''
Write-Host "Deployed: $url"
Write-Host "Check:    $url/health   (first call after idle takes 20-40 s)"
Write-Host "Render:   set AI_SERVICE_URL=$url on the server service"
