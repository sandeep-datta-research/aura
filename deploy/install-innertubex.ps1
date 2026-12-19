param(
  [string]$ProjectId = 'gen-lang-client-0991077567',
  [string]$Region = 'asia-south1',
  [string]$AuraServiceName = 'aura'
)

$ErrorActionPreference = 'Stop'
$SecretName = 'innertubex-service-token'
$RepositoryName = 'aura'
$ImageName = 'innertubex-service'
$RuntimeServiceAccountName = 'innertubex-runtime'
$AuraServiceAccountName = 'aura-runtime'

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  throw 'Google Cloud CLI (gcloud) is required. Install it and authenticate with gcloud auth login.'
}

function Invoke-GCloud {
  param([Parameter(Mandatory)][string[]]$Arguments)
  & gcloud @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "gcloud $($Arguments -join ' ') failed with exit code $LASTEXITCODE"
  }
}

function Ensure-ServiceAccount {
  param([Parameter(Mandatory)][string]$Name)
  $email = "$Name@$ProjectId.iam.gserviceaccount.com"
  & gcloud iam service-accounts describe $email --project $ProjectId --format='value(email)' *> $null
  if ($LASTEXITCODE -ne 0) {
    Invoke-GCloud @('iam','service-accounts','create',$Name,'--project',$ProjectId,'--display-name',"AURA $Name")
  }
  return $email
}

Invoke-GCloud @('services','enable','run.googleapis.com','artifactregistry.googleapis.com','cloudbuild.googleapis.com','secretmanager.googleapis.com','--project',$ProjectId)

$secretExists = $false
& gcloud secrets describe $SecretName --project $ProjectId --format='value(name)' *> $null
if ($LASTEXITCODE -eq 0) { $secretExists = $true }
if (-not $secretExists) {
  Invoke-GCloud @('secrets','create',$SecretName,'--project',$ProjectId,'--replication-policy','automatic')
}

$secretVersions = @(& gcloud secrets versions list $SecretName --project $ProjectId --filter='state=enabled' --format='value(name)')
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the InnerTubeX Secret Manager versions.' }
if ($secretVersions.Count -eq 0) {
  $bytes = New-Object byte[] 48
  $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $random.GetBytes($bytes)
  $random.Dispose()
  $token = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
  $token | & gcloud secrets versions add $SecretName --project $ProjectId --data-file=-
  if ($LASTEXITCODE -ne 0) { throw 'Could not add the generated service token to Secret Manager.' }
  $token = $null
  $bytes = $null
}

$runtimeIdentity = Ensure-ServiceAccount $RuntimeServiceAccountName
Invoke-GCloud @('secrets','add-iam-policy-binding',$SecretName,'--project',$ProjectId,'--member',"serviceAccount:$runtimeIdentity",'--role','roles/secretmanager.secretAccessor')

& gcloud artifacts repositories describe $RepositoryName --project $ProjectId --location $Region *> $null
if ($LASTEXITCODE -ne 0) {
  Invoke-GCloud @('artifacts','repositories','create',$RepositoryName,'--project',$ProjectId,'--repository-format','docker','--location',$Region)
}

$image = "$Region-docker.pkg.dev/$ProjectId/$RepositoryName/$ImageName`:latest"
Invoke-GCloud @('builds','submit','--project',$ProjectId,'--tag',$image,'.\innertubex-service')
Invoke-GCloud @(
  'run','deploy','innertubex-service',
  '--project',$ProjectId,'--region',$Region,'--image',$image,
  '--service-account',$runtimeIdentity,
  '--update-env-vars','INNERTUBEX_REQUIRE_CLOUD_RUN_IAM=true',
  '--set-secrets',"INNERTUBEX_SERVICE_TOKEN=$SecretName`:latest",
  '--port','8080','--memory','512Mi','--cpu','1',
  '--min','0','--max','3','--no-allow-unauthenticated','--quiet'
)
$serviceUrl = (& gcloud run services describe innertubex-service --project $ProjectId --region $Region --format='value(status.url)').Trim()
if (-not $serviceUrl.StartsWith('https://')) { throw 'Cloud Run did not return a valid HTTPS URL for the InnerTubeX service.' }

& gcloud run services describe $AuraServiceName --project $ProjectId --region $Region --format='value(metadata.name)' *> $null
if ($LASTEXITCODE -eq 0) {
  $auraIdentity = (& gcloud run services describe $AuraServiceName --project $ProjectId --region $Region --format='value(spec.template.spec.serviceAccountName)').Trim()
  if (-not $auraIdentity) {
    $projectNumber = (& gcloud projects describe $ProjectId --project $ProjectId --format='value(projectNumber)').Trim()
    $auraIdentity = "$projectNumber-compute@developer.gserviceaccount.com"
  }
  Invoke-GCloud @('secrets','add-iam-policy-binding',$SecretName,'--project',$ProjectId,'--member',"serviceAccount:$auraIdentity",'--role','roles/secretmanager.secretAccessor')
  Invoke-GCloud @('run','services','add-iam-policy-binding','innertubex-service','--project',$ProjectId,'--region',$Region,'--member',"serviceAccount:$auraIdentity",'--role','roles/run.invoker','--quiet')
  Invoke-GCloud @(
    'run','services','update',$AuraServiceName,'--project',$ProjectId,'--region',$Region,
    '--update-env-vars',"INNERTUBEX_SERVICE_URL=$serviceUrl",
    '--update-secrets',"INNERTUBEX_SERVICE_TOKEN=$SecretName`:latest",'--quiet'
  )
} else {
  $auraIdentity = Ensure-ServiceAccount $AuraServiceAccountName
  Invoke-GCloud @('secrets','add-iam-policy-binding',$SecretName,'--project',$ProjectId,'--member',"serviceAccount:$auraIdentity",'--role','roles/secretmanager.secretAccessor')
  Invoke-GCloud @('run','services','add-iam-policy-binding','innertubex-service','--project',$ProjectId,'--region',$Region,'--member',"serviceAccount:$auraIdentity",'--role','roles/run.invoker','--quiet')
  Write-Warning "AURA Cloud Run service '$AuraServiceName' is not installed yet. Its manifest already references the shared Secret Manager secret and its runtime identity is prepared; set INNERTUBEX_SERVICE_URL to $serviceUrl when deploying AURA."
}

Write-Output "InnerTubeX deployed at $serviceUrl. The shared token remains in Secret Manager '$SecretName'."
