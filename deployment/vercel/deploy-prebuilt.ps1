<#
.SYNOPSIS
  Deploys a prebuilt HR360 artifact to a client-owned Vercel project
  without exposing Digital Petti's private GitHub repository.
#>
param(
  [Parameter(Mandatory = $true)][string]$VercelToken,
  [Parameter(Mandatory = $true)][string]$VercelOrgId,
  [Parameter(Mandatory = $true)][string]$VercelProjectId,
  [string]$HealthUrl
)

$ErrorActionPreference = "Stop"

$env:VERCEL_ORG_ID = $VercelOrgId
$env:VERCEL_PROJECT_ID = $VercelProjectId

Push-Location (Join-Path $PSScriptRoot "..\..\apps\web")
try {
  Write-Host "Building prebuilt Vercel artifact..."
  npx vercel build --prod --token $VercelToken

  Write-Host "Deploying prebuilt artifact to client Vercel project..."
  $deployUrl = npx vercel deploy --prebuilt --prod --token $VercelToken
  Write-Host "Deployed to: $deployUrl"

  if ($HealthUrl) {
    $res = Invoke-RestMethod -Uri $HealthUrl -Method Get
    Write-Host "Health check response:" ($res | ConvertTo-Json -Compress)
  }
}
finally {
  Pop-Location
}
